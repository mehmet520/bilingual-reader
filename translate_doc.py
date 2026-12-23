# -*- coding: utf-8 -*-
"""translate_doc.py - translates a reading-file Markdown document into other languages, keeping its structure.

The output Markdown has exactly the same blocks as the source (headings, paragraphs, list items, code), so that
build_reader.py --check accepts it. Only text is translated; Markdown markers, code blocks, inline code and URLs are
kept (inline code and URLs are masked as ⟦n⟧ placeholders).

Pipeline per target language:
  1. units: headings, list items and paragraphs of the source Markdown
  2. sentences: paragraphs are split with Apple's NLTokenizer (bin/apple-text split) and repaired for abbreviations
     and ordinals ("Dr.", "z.B.", "3. Oktober"), which both NLTokenizer and Intl.Segmenter split wrongly (measured)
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
import hashlib, json, os, re, sqlite3, subprocess, time, unicodedata

import translate_engines as E

HERE = os.path.dirname(os.path.abspath(__file__))
import app_paths  # noqa: E402
CACHE = os.environ.get("OKUMA_CACHE", os.path.join(os.path.expanduser("~/Library/Caches"), app_paths.APP_ID, "translations.sqlite"))
FENCE = re.compile(r"^\s*```")
SURE_P = 0.9
SLOW = float(os.environ.get("OKUMA_SLOW_S") or 90)   # a part that takes longer: the rest goes to the next engine

# Abbreviations per language: the skill's languages.json ("abbr"), the same list the reading page's splitter uses (segCuts),
# so both count the same sentences. The keys are also the languages sentence-language detection chooses from.
def _abbrev():
    try:
        table = json.load(open(os.path.join(app_paths.READER, "languages.json"), encoding="utf-8"))
    except (OSError, ValueError):
        table = []
    have = {x["code"]: " ".join(x.get("abbr", [])) for x in table}
    return {c: have.get(c, "") for c in ("de", "tr", "en", "es", "nl", "ar")}


ABBREV = _abbrev()
MONTHS = ("januar februar märz maerz april mai juni juli august september oktober november dezember "
          "ocak şubat mart nisan mayıs haziran temmuz ağustos eylül ekim kasım aralık "
          "january february march april may june july august september october november december "
          "enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre "
          "januari februari maart april mei juni juli augustus september oktober november december").split()


# ---------------------------------------------------------------------------------------------------------------------
# Structure

def units(md):
    """Source Markdown -> list of lines; translatable lines become dicts {prefix, text}. Consecutive paragraph lines
    are joined into one unit (build_reader joins them anyway)."""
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
        if para is not None:
            para["text"] += " " + line.strip()
        else:
            para = {"prefix": "", "text": line.strip(), "kind": "para"}; out.append(para)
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

def split_sentences(paras, lang, helper=None):
    helper = helper or os.path.join(HERE, "bin", "apple-text")
    pieces = None
    if os.access(helper, os.X_OK) and paras:
        r = subprocess.run([helper, "split"], input=json.dumps({"lang": lang, "paras": paras}, ensure_ascii=False),
                           capture_output=True, text=True, timeout=120)
        try:
            pieces = json.loads(r.stdout)
            if not isinstance(pieces, list) or len(pieces) != len(paras):
                pieces = None
        except ValueError:
            pieces = None
    if pieces is None:                                         # fallback: punctuation + space + capital letter
        # (Arabic script has no capitals: after . ! ? ؟ ۔ any Arabic letter may start the next sentence; ، and ؛ never end one)
        pieces = [re.split(r"(?<=[.!?…؟۔])\s+(?=[\"„“«(]?[A-ZÄÖÜÇĞİŞÁÉÍÓÚÑ0-9\u0600-\u06FF])", p) for p in paras]
    return [repair(s, lang) for s in pieces]


def repair(sents, lang):
    """Joins pieces split after an abbreviation or an ordinal number."""
    abbr = {a.lower() for a in ABBREV.get(lang, "").split()}
    out = []
    for s in sents:
        if out:
            prev = out[-1]
            last = re.search(r"(\S+)\.$", prev.rstrip())
            word = last.group(1).lower().lstrip("(\"„“«") if last else ""
            nxt = s.split()[0].lower().strip("„“\"«(") if s.split() else ""
            # an abbreviation of the language, a number before a month or a small letter, a single Latin letter ("A. Demir",
            # "z. B."; an Arabic letter only when listed, so a year marker م. still ends a sentence): not a sentence end
            # (reader_page.py abbrEnd: the same rule)
            if (word in abbr
                    or (re.fullmatch(r"\d{1,2}", word or "") and (nxt in MONTHS or nxt[:1].islower()))
                    or (len(word) == 1 and word.isalpha() and unicodedata.name(word, "").startswith("LATIN"))):
                out[-1] = prev + ("" if prev[-1:].isspace() else " ") + s
                continue
        out.append(s)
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
    if out is None:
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

def translate_items(items, src, tgt, engines, cache, emit, label, detected=None):
    """items [{id, t}] -> ({id: text}, {id: engine name}, untranslated ids). engines: list in fallback order.
    detected: {id: (lang, p)} for sentences ("u3s2") and paragraphs ("u3"). A sentence's language: its own when the
    recognizer is sure, else its paragraph's, else src. Already in tgt: kept (engine name "kept"); the others are sent
    in batches of one source language each."""
    done, by, own = {}, {}, {}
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
    emit({"event": "progress", "stage": "translate", "lang": tgt, "done": len(done), "total": total, "engine": first.name})
    jump = None                                        # ÖNERİ-275: the engine the user sent the rest to while waiting
    for n_eng, eng in enumerate(engines):
        if not todo:
            break
        if eng.name in E.SKIPPED or (jump and eng.name != jump):
            continue
        jump = None
        E.NEXT[:] = [{"name": x.name, "label": getattr(x, "label", x.name)} for x in engines[n_eng + 1:] if x.name not in E.SKIPPED]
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
                            emit({"event": "warning", "code": "engine_skipped", "engine": eng.name, "lang": tgt, "next": jump or ""})
                            failed.update(own.values())
                            break
                        if getattr(e, "code", "") == "bad_json":
                            # one malformed answer (JSON not matching the schema): this part is asked again in two
                            # halves; what still fails is retried below and only then goes to the next engine, the
                            # engine itself stays for the rest of the job
                            got = {}
                            for part in ([batch[:len(batch) // 2], batch[len(batch) // 2:]] if len(batch) > 1 else []):
                                try:
                                    got.update(eng.translate(s, tgt, part, before, after))
                                except (E.EngineError, ValueError, KeyError, TypeError):
                                    pass
                        else:
                            emit({"event": "warning", "code": "engine_failed", "engine": eng.name, "lang": tgt, "detail": str(e),
                                  "next": engines[n_eng + 1].name if n_eng + 1 < len(engines) else ""})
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
                    emit({"event": "progress", "stage": "translate", "lang": tgt, "done": len(done), "total": total,
                          "engine": eng.name})
                    if time.monotonic() - t0 > SLOW and n_eng < len(engines) - 1:
                        slow = True
                        emit({"event": "warning", "code": "engine_slow", "engine": eng.name, "lang": tgt, "next": engines[n_eng + 1].name,
                              "detail": "a part took %d s; the rest goes to %s" % (time.monotonic() - t0, engines[n_eng + 1].name)})
            pending = [] if slow else [it for it in bad if own[it["id"]] not in failed]
        todo = [it for it in todo if it["id"] not in done]     # left for the next engine
    missing = [it["id"] for it in items if it["id"] not in done]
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
    sents = split_sentences(paras, src)
    items = []
    for ui, ss in enumerate(sents):
        for si, s in enumerate(ss):
            items.append({"id": f"u{ui + 1}s{si + 1}", "t": s})
    emit({"event": "progress", "stage": "split", "done": len(trans_units), "total": len(trans_units),
          "sentences": len(items)})
    # all six languages: a paragraph may be in none of the chosen ones
    detected = detect_langs(items + [{"id": f"u{ui + 1}", "t": t} for ui, t in enumerate(paras)], list(ABBREV))
    for ui, t in enumerate(paras):
        detected["para:" + f"u{ui + 1}"] = sure_lang(t, detected.pop(f"u{ui + 1}", None))
    result, report = {}, {"sentences": len(items), "langs": {}}
    for tgt in targets:
        engines = []
        for n in engine_names:
            kw = engine_kw.get(n, {})
            engines.append(E.make(n, **kw))
        try:
            done, by, missing = translate_items(items, src, tgt, engines, cache, emit, tgt, detected)
        finally:
            for e in engines:
                e.close()
        if missing and len(missing) == len(items):
            raise E.EngineError(f"no engine could translate into {tgt} ({', '.join(engine_names)})")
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
            lines.append(entry["prefix"] + text)
        result[tgt] = "\n".join(lines)
        count = {}
        for v in by.values():
            count[v] = count.get(v, 0) + 1
        report["langs"][tgt] = {"engines": count, "untranslated": len(missing)}
    return result, report
