# -*- coding: utf-8 -*-
"""translate_doc.py - translates a reading-file Markdown document into other languages, keeping its structure.

The output Markdown has exactly the same blocks as the source (headings, paragraphs, list items, code), so that
build_reader.py --check accepts it. Only text is translated; Markdown markers, code blocks, inline code and URLs are
kept (inline code and URLs are masked as ⟦n⟧ placeholders).

Pipeline per target language:
  1. units: headings, list items and paragraphs of the source Markdown
  2. sentences: the page core's rule (sayfa-cekirdegi page_sentences.py), on the text as the page shows it, so that the translation has the
     sentences the page counts; only a long Arabic one, which the page shows in parts, goes to the engine whole
  3. cache: SQLite, key = engine, model, prompt version, languages and sentence
  4. batches to the engine; every reply is validated (ids, empty, unchanged, length, placeholders, ** markers)
  4a. every sentence gets its own language (Apple NLLanguageRecognizer over the six languages; p >= SURE_P and >= 4 words
     of 2+ letters; a shorter or unsure sentence takes its paragraph's language, then the document language). A sentence already in the target language is kept as it is (the
     engine returned it unchanged and it was counted as untranslated); the others are sent with their own source
     language, so a Turkish paragraph in an Arabic poster is translated from Turkish
  5. bad items: asked again up to 2 times, then the fallback engine, then the sentence stays in the source language
     and is counted (no silent loss)
Progress is reported through emit(dict) (NDJSON events in make_reader.py --events).
"""
import hashlib, json, os, re, sqlite3, subprocess, sys, time

import engine_messages as M
import translate_engines as E

HERE = os.path.dirname(os.path.abspath(__file__))
import app_paths  # noqa: E402
sys.path[:0] = [app_paths.CORE, app_paths.CORRECTIONS]
import page_sentences  # noqa: E402
from text_corrections.shown import Shown  # noqa: E402
CACHE = os.environ.get("OKUMA_CACHE", os.path.join(os.path.expanduser("~/Library/Caches"), app_paths.APP_ID, "translations.sqlite"))
FENCE = re.compile(r"^\s*```")
SURE_P = 0.9
SLOW = float(os.environ.get("OKUMA_SLOW_S") or 90)   # a part that takes longer: the rest goes to the next engine

# The languages a sentence's own language is chosen from (Apple's recognizer)
DETECT = ("de", "tr", "en", "es", "nl", "ar")


# ---------------------------------------------------------------------------------------------------------------------
# Structure

def units(md):
    """Source Markdown -> list of lines; translatable lines become dicts {prefix, text}. Consecutive paragraph lines
    are joined into one unit (build_reader joins them anyway); a hard line break ("\\" at the end of a line) ends one and stays
    (suffix): the page shows that line by itself and counts it as one sentence."""
    out, code, para = [], False, None
    for line in md.split("\n"):
        if FENCE.match(line):
            code = not code; para = None; out.append(line); continue
        if code or not line.strip():
            para = None; out.append(line); continue
        m = (re.match(r"^(#{1,6}\s+)(.*)$", line) or re.match(r"^(\s*[-*+]\s+)(.*)$", line)
             or re.match(r"^(\s*\d{1,3}[.)]\s+)(.*)$", line) or re.match(r"^(​)(.*)$", line))
        if m:
            para = None; out.append({"prefix": m.group(1), "text": m.group(2), "kind": "line"}); continue
        text, brk = line.strip(), line.rstrip().endswith("\\")
        text = text[:-1].rstrip() if brk else text
        if para is not None:
            para["text"] += " " + text
        else:
            para = {"prefix": "", "text": text, "kind": "para"}; out.append(para)
        if brk:
            para["suffix"], para = "\\", None
    return out


MASK = re.compile(r"`[^`\n]+`|\]\([^)\s]+\)|https?://[^\s)\]]+")


def mask(text):
    saved = []

    def sub(m):
        s = m.group(0)
        if s.startswith("]("):
            saved.append(s[2:-1]); return f"](⟦{len(saved)}⟧)"
        saved.append(s); return f"⟦{len(saved)}⟧"
    return MASK.sub(sub, text), saved


def unmask(text, saved):
    return re.sub(r"⟦(\d+)⟧", lambda m: saved[int(m.group(1)) - 1] if 0 < int(m.group(1)) <= len(saved) else m.group(0), text)


# ---------------------------------------------------------------------------------------------------------------------
# Sentences

def split_sentences(paras, lang, long=None):
    """The sentences of each paragraph, as Markdown -> [[sentence]]. They are found in the text the reader sees and cut out of the Markdown between the space
    before a sentence and the marks it opens with: "**Wichtig.** Dann" ends after the two stars. A paragraph with hard line breaks (a block's "\n") has its
    lines for sentences, as on the page. long=False: a long Arabic sentence stays whole; the page cuts it at its clauses, which is a place to pause, not
    the end of a sentence, and an engine translates the whole one better (measured with codex, five prayers of 330 to 900 letters)"""
    out = []
    for p in paras:
        if "\n" in p.strip():
            out.append([x.strip() for x in p.split("\n") if x.strip()]); continue
        s = Shown(p)
        cuts = [s.at[a - 1][-1] + 1 if a and s.text[a - 1] == " " else s.at[a][0] for a, _ in page_sentences.sentences(s.text, lang, long=long)[1:]]
        out.append([x for x in (p[a:b].strip() for a, b in zip([0] + cuts, cuts + [len(p)])) if x])
    return out


def detect_langs(items, langs, helper=None):
    """{id: (lang, probability)} for items [{id, t}]; {} if the helper is missing or fails."""
    helper = helper or os.path.join(HERE, "bin", "apple-text")
    if not (os.access(helper, os.X_OK) and items):
        return {}
    try:
        r = subprocess.run([helper, "detect"], input=json.dumps({"langs": langs, "items": items}, ensure_ascii=False),
                           capture_output=True, text=True, timeout=120)
        return {d["id"]: (d["lang"], d["p"]) for d in json.loads(r.stdout)["items"]}
    except (ValueError, KeyError, TypeError, subprocess.SubprocessError):
        return {}


def sure_lang(text, lang_p):
    """The sentence's own language if the recognizer is sure, else None."""
    words = [w for w in text.split() if len(re.sub(r"[\W\d_]", "", w)) >= 2]    # emoji, dashes, "(f)" do not count
    return lang_p[0] if lang_p and lang_p[1] >= SURE_P and len(words) >= 4 else None


def in_target(text, lang_p, tgt):
    """True if the sentence is already written in the target language."""
    return sure_lang(text, lang_p) == tgt


# ---------------------------------------------------------------------------------------------------------------------
# Validation

def problems(src, out):
    """Why a translation is not acceptable, or '' if it is."""
    if not isinstance(out, str):                      # nothing, or something that is no text
        return "missing"
    o = out.strip()
    if not o:
        return "empty"
    letters = re.sub(r"[\W\d_]", "", src)
    if o == src.strip() and len(letters) > 12 and len(src.split()) > 3:
        return "unchanged"
    if len(src) >= 25:
        r = len(o) / max(1, len(src))
        if r < 0.3 or r > 3.0:
            return "length %.1fx" % r
    if sorted(re.findall(r"⟦\d+⟧", src)) != sorted(re.findall(r"⟦\d+⟧", o)):
        return "placeholders"
    if src.count("**") != o.count("**"):
        return "bold markers"
    return ""


# ---------------------------------------------------------------------------------------------------------------------
# Cache

class Cache:
    def __init__(self, path=CACHE):
        self.db = None
        if path == "off":
            return
        try:
            os.makedirs(os.path.dirname(path), exist_ok=True)
            self.db = sqlite3.connect(path)
            self.db.execute("create table if not exists t (k text primary key, v text, engine text, ts integer)")
        except sqlite3.Error:
            self.db = None

    @staticmethod
    def key(engine, model, src, tgt, text):
        lv = E.level()                                   # a translation at a level is another translation
        st = "|structure%d" % E.STRUCTURE_VERSION if E.structure() else ""   # so is one that shows the original's structure
        return hashlib.sha256(f"{engine}|{model}|{E.PROMPT_VERSION}|{src}|{tgt}|{text}{'|' + lv if lv else ''}{st}".encode()).hexdigest()

    def get(self, k):
        if not self.db:
            return None
        r = self.db.execute("select v from t where k=?", (k,)).fetchone()
        return r[0] if r else None

    def put(self, k, v, engine):
        if self.db:
            self.db.execute("insert or replace into t values (?,?,?,?)", (k, v, engine, int(time.time())))
            self.db.commit()


# ---------------------------------------------------------------------------------------------------------------------

def translate_items(items, src, tgt, engines, cache, emit, label, detected=None, why=None):
    """items [{id, t}] -> ({id: text}, {id: engine name}, untranslated ids). engines: list in fallback order.
    detected: {id: (lang, p)} for sentences ("u3s2") and paragraphs ("u3"). A sentence's language: its own when the
    recognizer is sure, else its paragraph's, else src. Already in tgt: kept (engine name "kept"); the others are sent
    in batches of one source language each. why: a list that gets what stopped each engine (engine_messages.reason).
    An engine's failure is told when the next one has translated something, or at the end when sentences stay untranslated; an engine that is not set up is
    passed over silently while another one does the work (without a key, Groq before Apple is no fault). Nothing at all translated: the caller tells it."""
    done, by, own = {}, {}, {}
    why, open_ = [] if why is None else why, []                # open_: failures not told yet

    def tell(nxt):
        for f in [f for f in open_ if nxt is None or f["engine"] != nxt.name]:
            if nxt is None or f["code"] not in M.NOT_SET_UP:
                open_.remove(f)
                emit({"event": "warning", "code": "engine_failed", "lang": tgt, **M.told(f), "next": nxt.name if nxt else "", "next_label": M.name(nxt.name) if nxt else ""})
    todo = []
    first = engines[0]
    for it in items:
        det = detected or {}
        lang = sure_lang(it["t"], det.get(it["id"])) or det.get("para:" + it["id"].split("s")[0])
        if lang == tgt:
            done[it["id"]], by[it["id"]] = it["t"], "kept"
            continue
        own[it["id"]] = lang or src
        k = Cache.key(getattr(first, "cache_name", first.name), getattr(first, "cache_model", getattr(first, "model", "")), own[it["id"]], tgt, it["t"])
        v = cache.get(k)
        if v is not None:
            done[it["id"]], by[it["id"]] = v, first.name + " (cache)"
        else:
            todo.append(it)
    total, pos = len(items), {it["id"]: n for n, it in enumerate(items)}
    emit({"event": "progress", "stage": "translate", "lang": tgt, "done": len(done), "total": total, "engine": first.name, "label": M.name(first.name)})
    jump = None                                        # ÖNERİ-275: the engine the user sent the rest to while waiting
    for n_eng, eng in enumerate(engines):
        if not todo:
            break
        if eng.name in E.SKIPPED or (jump and eng.name != jump):
            why.append({"engine": eng.name, "code": "skip"})
            continue
        jump = None
        E.NEXT[:] = [{"name": x.name, "label": M.name(x.name)} for x in engines[n_eng + 1:] if x.name not in E.SKIPPED]
        model = getattr(eng, "cache_model", getattr(eng, "model", ""))
        pending, failed = todo, set()                  # failed: source languages this engine cannot do
        slow = False                                   # a chunk took longer than SLOW: the rest goes to the next engine
        for attempt in range(3):                       # first try + 2 retries for the items that came back bad
            if not pending or slow:
                break
            bad = []
            for s in dict.fromkeys(own[it["id"]] for it in pending):
                if s in failed:                        # this engine gave up on that language (failed, or left by the user)
                    continue
                group = [it for it in pending if own[it["id"]] == s]
                for b in range(0, len(group), eng.batch):
                    if slow:
                        break
                    batch = group[b:b + eng.batch]
                    i0, i1 = pos[batch[0]["id"]], pos[batch[-1]["id"]] + 1
                    before = [x["t"] for x in items[max(0, i0 - 2):i0]]
                    after = [x["t"] for x in items[i1:i1 + 2]]
                    t0 = time.monotonic()
                    try:
                        got = eng.translate(s, tgt, batch, before, after)
                    except E.EngineError as e:
                        if getattr(e, "code", "") == "skip":
                            # the user chose another engine instead of waiting for this one's limit: the rest of the job
                            # (this language and the next ones) goes to it at once
                            E.SKIPPED.add(eng.name)
                            jump = getattr(e, "target", None)
                            emit({"event": "warning", "code": "engine_skipped", "engine": eng.name, "label": M.name(eng.name), "lang": tgt, "next": jump or "", "next_label": M.name(jump) if jump else ""})
                            why.append({"engine": eng.name, "code": "skip"})
                            failed.update(own.values())
                            break
                        if getattr(e, "code", "") in E.AI.BAD_REPLY:
                            # one malformed answer (JSON not matching the schema, cut off, empty): this part is asked again in two
                            # halves; what still fails is retried below and only then goes to the next engine, the
                            # engine itself stays for the rest of the job
                            got = {}
                            for part in ([batch[:len(batch) // 2], batch[len(batch) // 2:]] if len(batch) > 1 else []):
                                try:
                                    got.update(eng.translate(s, tgt, part, before, after))
                                except (E.EngineError, ValueError, KeyError, TypeError):
                                    pass
                        else:
                            why.append({"engine": eng.name, "code": e.code, "detail": str(e), "src": s, "tgt": tgt})
                            open_.append(why[-1])
                            failed.add(s)
                            break
                    except (ValueError, KeyError, TypeError):
                        got = {}
                    for it in batch:
                        if problems(it["t"], got.get(it["id"])):
                            bad.append(it)
                        else:
                            done[it["id"]] = got[it["id"]].strip().replace("\n", " ")
                            by[it["id"]] = getattr(eng, "report_name", eng.name)
                            cache.put(Cache.key(getattr(eng, "cache_name", eng.name), model, s, tgt, it["t"]), done[it["id"]], eng.name)
                    if any(it["id"] in done for it in batch):
                        tell(eng)
                    emit({"event": "progress", "stage": "translate", "lang": tgt, "done": len(done), "total": total,
                          "engine": eng.name, "label": M.name(eng.name)})
                    if time.monotonic() - t0 > SLOW and n_eng < len(engines) - 1:
                        slow = True
                        emit({"event": "warning", "code": "engine_slow", "engine": eng.name, "label": M.name(eng.name), "lang": tgt,
                              "next": engines[n_eng + 1].name, "next_label": M.name(engines[n_eng + 1].name), "detail": "a part took %d s; the rest goes to %s" % (time.monotonic() - t0, engines[n_eng + 1].name)})
            pending = [] if slow else [it for it in bad if own[it["id"]] not in failed]
        if not any(f["engine"] == eng.name for f in why) and not any(it["id"] in done for it in todo):
            why.append({"engine": eng.name, "code": "bad_json"})         # it answered, and nothing of it was a translation
        todo = [it for it in todo if it["id"] not in done]     # left for the next engine
    missing = [it["id"] for it in items if it["id"] not in done]
    if missing and done:
        tell(None)
    return done, by, missing


def translate_markdown(md, src, targets, engine_names, emit=lambda e: None, cache_path=None, **engine_kw):
    """Returns ({lang: markdown}, report). engine_names: e.g. ["groq", "apple"] (fallback order)."""
    cache = Cache(cache_path or CACHE)
    structure = units(md)
    trans_units = [u for u in structure if isinstance(u, dict)]
    masked = []
    for u in trans_units:
        t, saved = mask(u["text"])
        masked.append((t, saved))
    emit({"event": "progress", "stage": "split", "done": 0, "total": len(trans_units)})
    paras = [m[0] for m in masked]
    sents = split_sentences(paras, src, long=False)
    items = []
    for ui, ss in enumerate(sents):
        for si, s in enumerate(ss):
            items.append({"id": f"u{ui + 1}s{si + 1}", "t": s})
    emit({"event": "progress", "stage": "split", "done": len(trans_units), "total": len(trans_units),
          "sentences": len(items)})
    # all six languages: a paragraph may be in none of the chosen ones
    detected = detect_langs(items + [{"id": f"u{ui + 1}", "t": t} for ui, t in enumerate(paras)], list(DETECT))
    for ui, t in enumerate(paras):
        detected["para:" + f"u{ui + 1}"] = sure_lang(t, detected.pop(f"u{ui + 1}", None))
    result, report = {}, {"sentences": len(items), "langs": {}}
    for tgt in targets:
        engines = []
        for n in engine_names:
            kw = engine_kw.get(n, {})
            engines.append(E.make(n, **kw))
        why = []
        try:
            done, by, missing = translate_items(items, src, tgt, engines, cache, emit, tgt, detected, why)
        finally:
            for e in engines:
                e.close()
        if missing and len(missing) == len(items):
            raise M.NoEngine(src, tgt, why)
        if missing:
            emit({"event": "warning", "code": "untranslated_sentences", "lang": tgt, "count": len(missing)})
        index = {id(u): n for n, u in enumerate(trans_units)}
        lines = []
        for entry in structure:
            if not isinstance(entry, dict):
                lines.append(entry); continue
            ui = index[id(entry)]
            parts = [done.get(f"u{ui + 1}s{si + 1}", s) for si, s in enumerate(sents[ui])]
            text = unmask(" ".join(parts), masked[ui][1])
            lines.append(entry["prefix"] + text + entry.get("suffix", ""))
        result[tgt] = "\n".join(lines)
        count = {}
        for v in by.values():
            count[v] = count.get(v, 0) + 1
        report["langs"][tgt] = {"engines": count, "untranslated": len(missing)}
    return result, report
