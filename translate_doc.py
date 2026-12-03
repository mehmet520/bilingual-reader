# -*- coding: utf-8 -*-
"""translate_doc.py - translates a reading-file Markdown document into other languages, keeping its structure.

The output Markdown has exactly the same blocks as the source (headings, paragraphs, list items, code), so that
build_reader.py --check accepts it. Only text is translated; Markdown markers, code blocks, inline code and URLs are
kept (inline code and URLs are masked as ⟦n⟧ placeholders).

Pipeline per target language:
  1. units: headings, list items and paragraphs of the source Markdown
  2. sentences: paragraphs are split with Apple's NLTokenizer (bin/apple-text split) and repaired for abbreviations
     and ordinals ("Dr.", "z.B.", "3. Oktober"), which both NLTokenizer and Intl.Segmenter split wrongly (measured
     03.12.2026)
  3. cache: SQLite, key = engine, model, prompt version, languages and sentence
  4. batches to the engine; every reply is validated (ids, empty, unchanged, length, placeholders, ** markers)
  5. bad items: asked again up to 2 times, then the fallback engine, then the sentence stays in the source language
     and is counted (no silent loss)
Progress is reported through emit(dict) (NDJSON events in make_reader.py --events).
"""
import hashlib, json, os, re, sqlite3, subprocess, time

import translate_engines as E

HERE = os.path.dirname(os.path.abspath(__file__))
CACHE = os.environ.get("OKUMA_CACHE", os.path.expanduser("~/Library/Caches/com.myilm.okumadosyasi/translations.sqlite"))
FENCE = re.compile(r"^\s*```")

ABBREV = {
    "de": "Dr Prof Nr Str Std ca bzw usw evtl ggf inkl vgl z.B u.a d.h s.o s.u u.U o.ä Hr Fr Abs Abb Kap Jh Mio Mrd Tel",
    "tr": "Dr Prof Doç Av Op Yrd Uzm Sn Bkz vb vs No No.lu St Cad Sok Mah Apt Tel Yy",
    "en": "Mr Mrs Ms Dr Prof Inc Ltd Jr Sr St vs etc e.g i.e Jan Feb Mar Apr Jun Jul Aug Sep Sept Oct Nov Dec No Fig U.S",
    "es": "Sr Sra Srta Dr Dra Prof etc pág núm Ud Uds",
    "nl": "dhr mevr dr prof bijv d.w.z o.a nr blz enz",
    "ar": "",
}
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
        pieces = [re.split(r"(?<=[.!?…])\s+(?=[\"„“«(]?[A-ZÄÖÜÇĞİŞÁÉÍÓÚÑ0-9])", p) for p in paras]
    return [repair(s, lang) for s in pieces]


def repair(sents, lang):
    """Joins pieces split after an abbreviation or an ordinal number."""
    abbr = {a.lower() for a in ABBREV.get(lang, "").split()}
    out = []
    for s in sents:
        if out:
            prev = out[-1]
            last = re.search(r"(\S+)\.$", prev)
            word = last.group(1).lower() if last else ""
            nxt = s.split()[0].lower().strip("„“\"«(") if s.split() else ""
            if (word in abbr or (word and word.replace(".", "") in abbr)
                    or (re.fullmatch(r"\d{1,2}", word or "") and (nxt in MONTHS or nxt[:1].islower()))
                    or re.fullmatch(r"[A-ZÄÖÜÇĞİŞ]", last.group(1) if last else "")):   # initials "A. Demir"
                out[-1] = prev + " " + s
                continue
        out.append(s)
    return out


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
        return hashlib.sha256(f"{engine}|{model}|{E.PROMPT_VERSION}|{src}|{tgt}|{text}".encode()).hexdigest()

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

def translate_items(items, src, tgt, engines, cache, emit, label):
    """items [{id, t}] -> ({id: text}, {id: engine name}, untranslated ids). engines: list in fallback order."""
    done, by = {}, {}
    todo = []
    first = engines[0]
    for it in items:
        k = Cache.key(first.name, getattr(first, "model", ""), src, tgt, it["t"])
        v = cache.get(k)
        if v is not None:
            done[it["id"]], by[it["id"]] = v, first.name + " (cache)"
        else:
            todo.append(it)
    total, pos = len(items), {it["id"]: n for n, it in enumerate(items)}
    emit({"event": "progress", "stage": "translate", "lang": tgt, "done": len(done), "total": total, "engine": first.name})
    for eng in engines:
        if not todo:
            break
        model = getattr(eng, "model", "")
        pending, unusable = todo, False
        for attempt in range(3):                       # first try + 2 retries for the items that came back bad
            if not pending:
                break
            bad = []
            for b in range(0, len(pending), eng.batch):
                batch = pending[b:b + eng.batch]
                i0, i1 = pos[batch[0]["id"]], pos[batch[-1]["id"]] + 1
                before = [x["t"] for x in items[max(0, i0 - 2):i0]]
                after = [x["t"] for x in items[i1:i1 + 2]]
                try:
                    got = eng.translate(src, tgt, batch, before, after)
                except E.EngineError as e:
                    emit({"event": "warning", "code": "engine_failed", "engine": eng.name, "lang": tgt, "detail": str(e)})
                    unusable = True
                    break
                except (ValueError, KeyError, TypeError):
                    got = {}
                for it in batch:
                    if problems(it["t"], got.get(it["id"])):
                        bad.append(it)
                    else:
                        done[it["id"]] = got[it["id"]].strip().replace("\n", " ")
                        by[it["id"]] = eng.name
                        cache.put(Cache.key(eng.name, model, src, tgt, it["t"]), done[it["id"]], eng.name)
                emit({"event": "progress", "stage": "translate", "lang": tgt, "done": len(done), "total": total,
                      "engine": eng.name})
            if unusable:
                break
            pending = bad
        todo = [it for it in pending if it["id"] not in done]   # left for the next engine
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
    result, report = {}, {"sentences": len(items), "langs": {}}
    for tgt in targets:
        engines = []
        for n in engine_names:
            kw = engine_kw.get(n, {})
            engines.append(E.make(n, **kw))
        try:
            done, by, missing = translate_items(items, src, tgt, engines, cache, emit, tgt)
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
