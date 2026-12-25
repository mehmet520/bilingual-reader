# word_meanings.py - the meaning of the words worth teaching in a text, written by an AI engine while the reading file is made
# (Settings > Words, --word-meanings): for every source paragraph a list of {w: the word as it stands in the sentence, l: its
# dictionary form, m: its meaning in that sentence, r: how much it is worth teaching (10 most … 1 least), x: a short simple example
# sentence of the engine's own with the same meaning, xt: its translation into the meanings' language}. The page embeds the lists
# (buildinfo "words"): "items" are the words marked in the text and listed under "Words and Terms"; "more" are the other ranked
# candidates, shown with them under All Words / All Terms. Only words that really occur in their sentence are kept; a malformed
# answer leaves that part without meanings (a warning event).
# How many: a range per 1000 words, separately for words and terms (--word-range 20-30, --term-range 10-15; the user's choice,
# 23.12.2026: a fixed rate is easier to estimate). The engine ranks candidates per 1000 words of each kind (--word-candidates,
# --term-candidates: at least the range's maximum, so no extra cost unless the reader asks for a longer list); the most worth
# teaching are marked up to the maximum; below the minimum it is asked once more. A rebuilt page keeps its ranked candidates: another
# range takes the next ones from them (or drops the least worth teaching) without asking the engine; only edited paragraphs are asked.
# A technical text gets its specialised terms explained in its own language (at most EXPLAIN_WORDS words) with a short equivalent in
# the meanings' language ("k": "term", "t"); an answer whose terms lack the equivalent goes to the next engine. Word level
# (--word-level; default B1): words at that CEFR level or above. Text type (--text-type): auto (the engine decides), technical or
# general. Structure (--structure, translate_engines.structure()): the meanings show how the source language builds the word.
#   meanings(folder, src, tgt, engines, keys=None, emit, claude_host, level, text_type, ranges, have, technical)
#     -> ({key: [entry]} marked, {key: [entry]} more, report)
import json, math, os, re

import translate_engines as E
from translation_check import _ask, _blocks, _sentences

BATCH = 30
PER_SENTENCE = {"word": 3, "term": 2, "abbr": 2}   # candidates per sentence
RANGES = {"words": (20, 30), "terms": (10, 15)}   # per 1000 words (Settings > Words); the user sets them
EXPLAIN_WORDS = 20                                # a term's explanation: longer ones are cut ("…")
EXAMPLE_WORDS = 12                                # an example sentence longer than this (asked: 10) is left out

WORD_LEVELS = ("A2", "B1", "B2", "C1", "C2")    # the word level: words at this CEFR level or above (Settings > Words)
REFERENCE = {"de": "the Goethe-Institut word lists and Profile deutsch", "en": "the English Vocabulary Profile",
             "es": "the Plan Curricular del Instituto Cervantes", "fr": "the Référentiel FLE / DELF word lists",
             "nl": "the CEFR word lists of Dutch as a second language (NT2)"}
NEVER = ("Never list: everyday words; words a learner below that level already knows; internationally known words that look "
         "almost the same in many languages (Internet, E-Mail, App, Smartphone, Computer, Passwort, Video, Hotel, Taxi …); names "
         "and numbers.")
TEXT_TYPES = ("auto", "technical", "general")


def technical_prompt(src, sample):
    return ("This is a classification task. Do not run commands or read files.\n"
            f"Is the following {E.LANG_NAME.get(src, src)} text written in the language of a specialist field (physics, IT, "
            "medicine, law, engineering, finance …) for adult readers, using that field's terminology? A text for children or "
            "school, a children's encyclopedia, a news report for the general public, a popular explanation or a text in plain or "
            "easy language is not technical, even when its topic is. Reply only with JSON {\"technical\": true} or "
            "{\"technical\": false}.\n" + json.dumps({"text": sample}, ensure_ascii=False))


def prompt(src, tgt, items, level="B1", technical=False, aim=(3, 0), avoid=(), more=False, abbr=False):
    """aim: (words, terms) wanted from this part at most; avoid: dictionary forms already listed; more: the second request;
    abbr: abbreviations too, in the same request"""
    level = level if level in WORD_LEVELS else "B1"
    below = "A1" if level == "A2" else "A1–" + WORD_LEVELS[WORD_LEVELS.index(level) - 1]
    sl, tl = E.LANG_NAME.get(src, src), E.LANG_NAME.get(tgt, tgt)
    ref = f" Judge the level of a {sl} word by {REFERENCE[src]}." if src in REFERENCE else ""
    pick = (f"Choose only words worth teaching to a learner who knows the {sl} words of CEFR {below}: words of CEFR level "
            f"{level} or higher.{ref} " + NEVER)
    if more:
        pick += " The text still needs more: this time also words slightly below that level may be given."
    rank = (" Give each entry \"r\": how much it is worth teaching to this learner, 10 most … 1 least; the list is a ranked list of "
            "candidates, the reader is shown the best of them. Sentences without such a word get an empty list.")
    struct = (f" Write each meaning so that it shows how the {sl} word is built and how a {sl} speaker perceives it (a reflexive "
              f"verb, a preposition or case it governs, a separable verb, the parts of a compound, a fixed phrase), not the natural "
              f"{tl} that hides this; the natural {tl} follows in parentheses, e.g. sich erinnern → \"kendine hatırlatmak "
              f"(hatırlamak)\", zuständig sein für → \"için yetkili olmak (-den sorumlu olmak)\". Never write \"=\" or \"…\"."
              ) if E.structure() else ""
    word = f"\"k\": \"word\", \"m\": the meaning in this sentence in {tl}, short (1–4 words)"
    example = (f" For every entry also \"x\": a short, simple {sl} example sentence of your own (at most 10 words) that uses the word "
               f"with the same meaning as in the text but is not taken from the text, and \"xt\": its translation into {tl}"
               + (" written the same structure-showing way" if E.structure() else "") + ".")
    if technical:
        what = (f"This is a technical text. Give two kinds of entries. (1) Specialised terms of the field that a university "
                f"graduate from another field would need explained; never basic or general words every educated reader knows "
                f"(Funktion, System, Prozess, Daten, Energie, Methode, Analyse, Technologie, Speicher), at most {PER_SENTENCE['term']} per sentence, up to {aim[1]} in all: \"k\": \"term\", \"m\": a "
                f"short explanation in {sl} (at most {EXPLAIN_WORDS} words), \"t\": its usual equivalent in {tl} (1–4 words; always "
                f"give it). An everyday word that the text uses in its field's technical sense is a term (in physics Kraft, Strom, "
                f"Spannung, Leistung); used in its everyday sense it is not. (2) Rare "
                f"non-technical words, at most {PER_SENTENCE['word']} per sentence, up to {aim[0]} in all: {word}. " + pick)
    else:
        what = f"Give at most {PER_SENTENCE['word']} words per sentence, up to {aim[0]} in all: {word}. " + pick
    if abbr:                                     # Settings > Words > Abbreviations: in the same request, no extra call
        what += (f" Also abbreviations a reader of this text might not know, at most {PER_SENTENCE['abbr']} per sentence: \"k\": "
                 f"\"abbr\", \"al\": the code of the language the abbreviation comes from (en for DRAM in a {sl} text), \"e\": its full "
                 f"form in that language, whose word initials give the abbreviation (DRAM: Dynamic Random-Access Memory), \"m\": the "
                 f"full form in {sl} (the same as \"e\" when the abbreviation is {sl}), \"t\": the full form in {tl}; never common ones "
                 f"every reader knows (EU, USA, UNO, z. B., usw., e.g., km, kg, Nr.); no \"r\", \"x\" or \"xt\" for them.")
    if avoid:
        what += " Already listed, do not give again: " + ", ".join(sorted(avoid)[:300]) + "."
    return ("This is a vocabulary task, not a translation. Do not run commands or read files.\n" + what + struct + example + rank +
            " For each word give \"w\": the word exactly as it stands in the sentence, \"l\": its dictionary form (German "
            "nouns with der/die/das, verbs in the infinitive). Names and numbers are never listed. Reply only with JSON "
            "{\"s\":[{\"id\":\"...\",\"w\":[{\"w\":\"...\",\"l\":\"...\",\"m\":\"...\",\"k\":\"word\",\"r\":7,\"x\":\"...\",\"xt\":\"...\"}]}]} with every id "
            "exactly once.\n" + json.dumps({"items": items}, ensure_ascii=False))


def mock(text, tgt):
    """Test engine: words of 8 or more letters at word level B1 (7 at A2 … 11 at C2; three per sentence), the lower-case form as the
    dictionary form, r = 9 for 12 letters or more, else 5. Technical when the text has "Quanten"; then one term per sentence (its
    explanation "(Erklärung) <word>", its equivalent "[<tgt>] <word> (<tgt>)") and its other long words as words.
    OKUMA_MOCK_WORDS=badjson: no JSON; noterm: terms without the equivalent"""
    if os.environ.get("OKUMA_MOCK_WORDS") == "badjson":
        return "no"
    d = json.loads(text.rstrip().splitlines()[-1])
    if "text" in d:
        return json.dumps({"technical": "Quanten" in d["text"]})
    tech = "This is a technical text" in text
    lv = re.search(r"words of CEFR level (\w\w) or higher", text)
    n = 7 + WORD_LEVELS.index(lv.group(1)) if lv else 8         # a higher word level: longer (rarer) words
    if "slightly below that level" in text:
        n -= 2
    avoid = set(re.findall(r"Already listed, do not give again: (.*?)\.(?: |$)", text)[0].split(", ")) if "Already listed" in text else set()
    out, ex = [], lambda w: {"x": "Beispiel mit %s hier." % w, "xt": "[%s] örnek: %s" % (tgt, w.lower())}
    for x in d["items"]:
        ws = [w for w in dict.fromkeys(re.findall(r"\w{%d,}" % n, x["t"])) if w.lower() not in avoid]
        r = lambda w: 9 if len(w) >= 12 else 5
        if tech:
            es = [{"w": w, "l": w.lower(), "k": "term", "m": "(Erklärung) " + w, "r": r(w)} | ex(w) |
                  ({} if os.environ.get("OKUMA_MOCK_WORDS") == "noterm" else {"t": "[%s] %s (%s)" % (tgt, w.lower(), tgt)}) for w in ws[:1]]
            es += [{"w": w, "l": w.lower(), "k": "word", "m": "[%s] %s" % (tgt, w.lower()), "r": r(w)} | ex(w) for w in ws[1:4]]
        else:
            es = [{"w": w, "l": w.lower(), "k": "word", "m": "[%s] %s" % (tgt, w.lower()), "r": r(w)} | ex(w) for w in ws[:PER_SENTENCE["word"]]]
        if "Also abbreviations" in text:          # 2–6 capital letters: an English abbreviation (EU is common, never given)
            bad = os.environ.get("OKUMA_MOCK_WORDS") == "badabbr" and "_retry" not in os.environ.get("OKUMA_MOCK_STATE", "")
            full = lambda a: "Wrong Thing" if bad else " ".join(c + "xx" for c in a)    # its initials give the abbreviation
            es += [{"w": a, "k": "abbr", "al": "en", "e": full(a), "m": "(Langform) " + full(a), "t": "[%s] %s (%s)" % (tgt, full(a), tgt)}
                   for a in dict.fromkeys(re.findall(r"\b[A-Z]{2,6}\b", x["t"])) if a not in ("EU", "USA") and a.lower() not in avoid][:2]
            if bad:
                os.environ["OKUMA_MOCK_STATE"] = "_retry"          # the engine asked again answers right
        out.append({"id": x["id"], "w": es})
    return json.dumps({"s": out})


def stands_in(word, sentence):
    """The word as a whole word of the sentence ("haus" is not in "Krankenhaus")"""
    return re.search(r"(?<!\w)" + re.escape(word) + r"(?!\w)", sentence) is not None


def norm(t):
    return " ".join(re.findall(r"\w+", t.lower()))


def parse(reply, ids):
    t = re.sub(r"^```(?:json)?\s*|\s*```$", "", (reply or "").strip())
    a, b = t.find("{"), t.rfind("}")
    if a < 0 or b <= a:
        raise ValueError("no JSON")
    d = json.loads(t[a:b + 1]).get("s")
    if not isinstance(d, list):
        raise ValueError("no list")
    out = {}
    for x in d:
        if isinstance(x, dict) and str(x.get("id")) in ids and isinstance(x.get("w"), list):
            good = [w for w in x["w"] if isinstance(w, dict) and all(isinstance(w.get(k), str) and w[k].strip() for k in ("w", "m"))
                    and all(isinstance(w[k], str) for k in ("l", "k", "t", "x", "xt") if w.get(k) is not None)]   # a malformed entry is dropped
            if good or not x["w"]:                       # entries that were all malformed: not answered (the next engine)
                out[str(x["id"])] = good
    if not out:
        raise ValueError("no answer for the ids asked")
    return out


MARK = re.compile(r"\[[a-z]{2,3}(?::[A-Za-z0-9]+)?\]\s*")   # "[tr]", "[tr:B1]": an engine's or the test engine's tags, never shown


FUNCTION_WORDS = {"of", "and", "for", "the", "a", "an", "in", "on", "to", "und", "für", "der", "die", "das", "des", "von", "mit", "zur",
                  "zum", "de", "la", "le", "el", "y", "et", "en", "van", "het", "voor", "ve", "ile", "için"}


def abbr_ok(a, full, compound=False):
    """Strict: each part of the abbreviation is the start of the next word or hyphenated part of the full form, in order, and
    every such word is used; a part is an upper-case letter with the lower-case letters after it (FeNAND: Fe·N·A·N·D) and a word
    written in capitals may stand for several letters (Ferroelectric NAND). Function words (of, für, mit …) are skipped. A full
    form of one word is a compound whose parts give the letters in order (Kfz ↔ Kraftfahrzeug). A dotted form (z. B., Nr.):
    the first letter only. DRAM ↔ Dynamic Random-Access Memory passes, ↔ Dynamischer Speicher mit wahlfreiem Zugriff does not.
    compound (an abbreviation in the text's own language): a word may also give further letters, in order, from the starts of its
    compound parts (BRD ↔ Bundesrepublik Deutschland); each word still starts with the next letter"""
    letters = "".join(c for c in a if c.isalpha())
    words = re.findall(r"[^\W\d_]+", full or "")
    if not letters or not words:
        return False
    if "." in a:                                   # z. B., Nr.: the first letter only
        return words[0][0].lower() == letters[0].lower()
    toks = [w for w in words if w.lower() not in FUNCTION_WORDS] or words
    low = letters.lower()
    if len(toks) == 1:                             # one word: a compound (Kfz, Lkw); its letters in order
        t, pos = toks[0].lower(), 1
        if t[0] != low[0]:
            return False
        for c in low[1:]:
            pos = t.find(c, pos)
            if pos < 0:
                return False
            pos += 1
        return True
    groups = re.findall(r"[A-Z][a-z]*|[a-z]", letters) if not letters.islower() else list(letters)
    bounds = [0]
    for g in groups:
        bounds.append(bounds[-1] + len(g))

    def go(p, j):
        if p == len(low) or j == len(toks):
            return p == len(low) and j == len(toks)
        t = toks[j]
        if len(t) > 1 and t.isupper() and low.startswith(t.lower(), p) and p + len(t) in bounds and go(p + len(t), j + 1):
            return True                            # a word in capitals stands for its letters
        q = bounds[bounds.index(p) + 1] if p in bounds else p + 1
        if t.lower().startswith(low[p:q]) and go(q, j + 1):
            return True
        if compound and t[0].lower() == low[p]:      # further letters from inside the word (its compound parts), in order
            pos, r = 1, p + 1
            while r < len(low):
                pos = t.lower().find(low[r], pos)
                if pos < 0:
                    break
                pos += 1; r += 1
                if go(r, j + 1):
                    return True
        return False
    return go(0, 0)


def check_abbr(got, stats, src=""):
    """Abbreviations whose full form does not give them are dropped; -> the ids that had one (asked again)"""
    bad = set()
    for k, v in got.items():
        keep = []
        for w in v:
            own = (w.get("al") or src or "").lower() == (src or "").lower()   # in the text's own language: compound parts too
            if w.get("k") == "abbr" and not abbr_ok(w["w"], w.get("e") or w.get("m"), compound=own):
                bad.add(k); stats["abbr_mismatch"] = stats.get("abbr_mismatch", 0) + 1
            else:
                keep.append(w)
        got[k] = keep
    return bad


def check_terms(got, src, tgt, stats):
    """An answer whose terms mostly lack the equivalent in the meanings' language does not follow the instructions: ValueError
    (the next engine is asked); single terms without it are dropped; explanations longer than EXPLAIN_WORDS + 2 words are cut"""
    terms = [w for v in got.values() for w in v if w.get("k") == "term"]
    if src != tgt:
        bad = [w for w in terms if not (isinstance(w.get("t"), str) and MARK.sub("", w["t"]).strip())]
        stats["terms"] += len(terms); stats["no_equivalent"] += len(bad)
        if len(terms) >= 2 and len(bad) * 2 >= len(terms):
            raise ValueError("%d of %d terms without an equivalent in %s" % (len(bad), len(terms), tgt))
        for k in got:
            got[k] = [w for w in got[k] if w.get("k") != "term" or not any(w is b for b in bad)]
    for v in got.values():
        for w in v:
            if w.get("k") == "term" and len(w["m"].split()) > EXPLAIN_WORDS + 2:
                w["m"] = " ".join(w["m"].split()[:EXPLAIN_WORDS]).rstrip(",;:") + " …"; stats["long"] += 1
    return got


def is_technical(names, src, text, claude_host=None):
    """The first request: is the document technical? (None when no engine gives a true or false)"""
    for name in names:
        try:
            reply = mock(technical_prompt(src, text[:3000]), "") if name == "mock" else _ask(name, technical_prompt(src, text[:3000]), claude_host)
            t = reply[reply.find("{"):reply.rfind("}") + 1]
            v = json.loads(t).get("technical")
            if isinstance(v, bool):
                return v
        except (E.EngineError, ValueError, OSError, KeyError, TypeError, AttributeError):
            continue
    return None


def norm_ranges(ranges):
    out = {}
    for kind, (lo, hi) in RANGES.items():
        v = (ranges or {}).get(kind) or (lo, hi)
        a, b = max(0, int(v[0])), max(0, int(v[1]))
        out[kind] = (min(a, b), max(a, b))
    return out


def limits(ranges, words):
    """(min, max) per kind for a file of this many words: the range is per 1000 words; at least one when the maximum is not 0"""
    out = {}
    for k, (lo, hi) in ranges.items():
        a, b = round(lo * words / 1000), round(hi * words / 1000)
        out[k] = (a, max(a, b, 1 if hi and words else 0))
    return out


def kind_of(e):
    return e.get("k") if e.get("k") in ("term", "abbr") else "word"


def cands_of(ranges, candidates):
    """Candidates per 1000 words and kind: the reader's number, never below the range's maximum (no upper limit: the reader
    decides, 23.12.2026); OKUMA_CANDIDATES overrides it (tests with tiny texts)"""
    if os.environ.get("OKUMA_CANDIDATES"):
        return {k: int(os.environ["OKUMA_CANDIDATES"]) for k in ("word", "term")}
    return {k: max(ranges[k + "s"][1], int((candidates or {}).get(k + "s") or 0)) for k in ("word", "term")}


def select(blocks, pool_in, found, ranges, cands=None):
    """Per kind the candidates most worth teaching (r, then document order): marked up to the maximum, the next ones (up to
    the candidates per 1000 words) kept as "more". pool_in: {key: [entry]} the page's candidates (marked and more); found: [(key,
    sentence index, entry)] new ones. -> (marked {key: [entry]}, more {key: [entry]}, counts, the most marked in one sentence)"""
    order, text = {k: i for i, (k, _) in enumerate(blocks)}, dict(blocks)
    words = sum(len(re.findall(r"\w+", t)) for _, t in blocks)
    at = lambda k, e: (order.get(k, 1e9), text.get(k, "").find(e["w"]))       # document order: the paragraph, then the place in it
    pool = {"word": [], "term": [], "abbr": []}
    for k, v in (pool_in or {}).items():
        for j, e in enumerate(v):
            pool[kind_of(e)].append((e.get("r", 5), at(k, e) + (j,), k, None, e))
    for j, (k, si, e) in enumerate(found):
        pool[kind_of(e)].append((e.get("r", 5), at(k, e) + (j,), k, si, e))
    lim, cands = limits(ranges, words), cands or cands_of(ranges, None)
    marked, more, per_sentence, counts, rows = {}, {}, {}, {}, []
    for kind, v in pool.items():
        if kind == "abbr":                                      # abbreviations: all of them, outside the numbers
            rows += [(x[1], x[2], x[3], x[4], True) for x in v]; counts[kind] = (len(v), len(v)); continue
        hi = lim[kind + "s"][1]
        ranked = sorted(v, key=lambda x: (-x[0], x[1]))[:max(hi, round(cands[kind] * words / 1000), 1)]
        counts[kind] = (min(hi, len(ranked)), len(ranked))
        top = set(id(x[4]) for x in ranked[:hi])
        rows += [(x[1], x[2], x[3], x[4], id(x[4]) in top) for x in ranked]
    for o, k, si, e, on in sorted(rows, key=lambda x: x[0]):       # words and terms together in document order
        (marked if on else more).setdefault(k, []).append(e)
        if on and si is not None and kind_of(e) != "abbr":
            per_sentence[(k, si)] = per_sentence.get((k, si), 0) + 1
    srt = lambda d: {k: d[k] for k in sorted(d, key=lambda k: order.get(k, 1e9))}
    return srt(marked), srt(more), counts, max(per_sentence.values(), default=0)


def meanings(folder, src, tgt, engines, keys=None, emit=lambda e: None, claude_host=None, level=None, text_type="auto",
             ranges=None, have=None, technical=None, exclude=(), candidates=None, abbr=False):
    """keys: the paragraphs to ask about (None: all; an empty list: none, only the range is applied); have: the page's candidates
    (marked and more), kept, their lemmas not asked again; technical: the page's earlier decision (None: asked when auto)"""
    names = [e for e in engines if e != "apple"]
    ranges = norm_ranges(ranges)
    cands = cands_of(ranges, candidates)
    report = {"engine": None, "sentences": 0, "words": 0, "failed": [], "chars_in": 0, "chars_out": 0, "technical": False,
              "engines": {}, "ranges": {k: list(v) for k, v in ranges.items()}}
    with open(os.path.join(folder, src + ".md"), encoding="utf-8") as f:
        blocks = _blocks(f.read())
    have = {k: v for k, v in (have or {}).items() if k in dict(blocks)}
    level = level if level in WORD_LEVELS else "B1"
    report["level"], report["text_type"] = level, text_type if text_type in TEXT_TYPES else "auto"
    ask = [(k, t) for k, t in blocks if keys is None or k in keys]
    if text_type in ("technical", "general"):                   # the user's choice overrides the engine
        technical = text_type == "technical"
    elif technical is None:
        technical = is_technical(names, src, " ".join(t for _, t in blocks), claude_host) if ask and names else False
        if technical is None:                                    # no engine said: words only, and the window says so
            emit({"event": "warning", "code": "words_type", "detail": "; ".join(report["failed"][-2:])[:300]})
            report["technical_unknown"] = True
    report["technical"] = bool(technical)
    if not technical:                                            # a general text has no terms (Text type changed on a rebuild)
        have = {k: [e for e in v if kind_of(e) != "term"] for k, v in have.items()}
    if not abbr:                                                 # Abbreviations switched off: none kept
        have = {k: [e for e in v if kind_of(e) != "abbr"] for k, v in have.items()}
    lemmas = {(e.get("l") or e["w"]).strip().lower() for v in have.values() for e in v} | set(exclude)   # exclude: removed by the reader
    found, per_sent = [], {}                                     # per_sent: (key, sentence, kind) -> candidates, both requests
    words_all = sum(len(re.findall(r"\w+", t)) for _, t in blocks)
    all_sents = {norm(s) for ss in _sentences([t for _, t in blocks], src) for s in ss}   # an example is none of them

    def ask_engine(part_blocks, aim_of, more=False):
        """Asks about these blocks in batches; adds the candidates that stand in their sentence to found"""
        sents = _sentences([t for _, t in part_blocks], src)
        items = [{"id": "%d.%d" % (bi, si), "t": s} for bi, ss in enumerate(sents) for si, s in enumerate(ss)]
        report["sentences"] += len(items)
        emit({"event": "progress", "stage": "words", "done": 0, "total": len(items)})
        got = {}
        for b0 in range(0, len(items), BATCH):
            pending = items[b0:b0 + BATCH]                       # sentences an engine has not answered yet
            for name in names:
                st = report["engines"].setdefault(name, {"answers": 0, "rejected": 0, "terms": 0, "no_equivalent": 0, "long": 0})
                for attempt in (1, 2):                   # an abbreviation whose full form does not give it: asked once more
                    p = prompt(src, tgt, pending, level, technical, aim_of([x["t"] for x in pending]), lemmas, more, abbr and not more)
                    try:
                        reply = mock(p, tgt) if name == "mock" else _ask(name, p, claude_host)
                        ans = check_terms(parse(reply, {x["id"] for x in pending}), src, tgt, st)
                        redo = check_abbr(ans, st, src)
                        got.update(ans)
                        st["answers"] += 1
                        report["chars_in"] += len(p); report["chars_out"] += len(reply)
                        report["engine"] = report["engine"] or name
                    except (E.EngineError, ValueError, OSError, KeyError, TypeError, AttributeError) as e:
                        st["rejected"] += 1
                        report["failed"].append(("%s: %s" % (name, e))[:200])
                        ans, redo = {}, set()
                        break
                    pending = [x for x in pending if x["id"] not in ans or x["id"] in redo]
                    if not redo:
                        break
                    report["failed"].append(("%s: %d abbreviations whose full form does not give them" % (name, len(redo)))[:200])
                if not pending:
                    break
                report["failed"].append(("%s: %d of the sentences not answered" % (name, len(pending)))[:200])
            if pending:
                report["missing"] = report.get("missing", 0) + len(pending)
                emit({"event": "warning", "code": "words_failed", "detail": "; ".join(report["failed"][-2:])[:300]})
            emit({"event": "progress", "stage": "words", "done": min(b0 + BATCH, len(items)), "total": len(items)})
        for bi, (k, text) in enumerate(part_blocks):
            for si, s_ in enumerate(sents[bi]):
                for w in got.get("%d.%d" % (bi, si), []):
                    ws, kind = w["w"].strip(), ("term" if w.get("k") == "term" and technical else "abbr" if w.get("k") == "abbr" else "word")
                    lm = (w.get("l") or "").strip()
                    if kind == "abbr":                           # an abbreviation: its full form and that in the meanings' language
                        t = MARK.sub("", w.get("t") or "").strip()
                        if abbr and stands_in(ws, s_) and ws.lower() not in lemmas and per_sent.get((k, si, kind), 0) < PER_SENTENCE[kind] and w["m"].strip():
                            e = {"w": ws, "k": "abbr", "m": MARK.sub("", w["m"]).strip()} | ({"t": t} if t else {})
                            al, ex = (w.get("al") or "").strip().lower(), MARK.sub("", w.get("e") or "").strip()
                            if al and ex and al != src and ex.lower() != e["m"].lower():   # from another language: its own full form first
                                e |= {"al": al, "e": ex}
                            per_sent[(k, si, kind)] = per_sent.get((k, si, kind), 0) + 1; lemmas.add(ws.lower())
                            found.append((k, si, e))
                        continue
                    if not stands_in(ws, s_) or (lm or ws).lower() in lemmas or per_sent.get((k, si, kind), 0) >= PER_SENTENCE[kind]:
                        continue                                         # only words that stand in their sentence, each lemma once
                    e = {"w": ws, "m": MARK.sub("", w["m"]).strip()} | ({"l": lm} if lm and lm != ws else {})
                    if E.structure():                        # "(natural)" that repeats the words before it says nothing
                        e["m"] = E.prune_twins(e["m"])
                    if kind == "term":
                        e["k"] = "term"
                        t = MARK.sub("", w.get("t") or "").strip() if isinstance(w.get("t"), str) else ""
                        if t and t.lower() != ws.lower():
                            e["t"] = t                                   # a term's equivalent in the meanings' language
                    x_ = MARK.sub("", w.get("x") or "").strip()
                    if x_ and len(x_.split()) <= EXAMPLE_WORDS and norm(x_) not in all_sents:   # short, not a sentence of the text
                        for f_ in ("x", "xt"):                  # the example and its translation
                            if isinstance(w.get(f_), str) and MARK.sub("", w[f_]).strip():
                                e[f_] = MARK.sub("", w[f_]).strip()
                        if E.structure() and e.get("xt"):
                            e["xt"] = E.prune_twins(e["xt"])
                    r = w.get("r")
                    e["r"] = max(1, min(10, int(r))) if (isinstance(r, (int, float)) and math.isfinite(r)) or (isinstance(r, str) and r.isdigit()) else 5
                    if e["m"]:
                        per_sent[(k, si, kind)] = per_sent.get((k, si, kind), 0) + 1; lemmas.add((lm or ws).lower())
                        found.append((k, si, e))

    def aim_of(sents, need=None):
        """Candidates to ask from a part: cands per 1000 words of it (the second request: what is missing, with room)"""
        n = sum(len(re.findall(r"\w+", s)) for s in sents)
        if need:
            share = n / max(words_all, 1)
            return (math.ceil(need[0] * share * 1.5), math.ceil(need[1] * share * 1.5) if technical else 0)
        nz = lambda c: max(1, math.ceil(c * n / 1000)) if c else 0      # a kind whose numbers are all 0 is not asked
        return (nz(cands["word"]), nz(cands["term"]) if technical else 0)

    if not (cands["word"] or (technical and cands["term"]) or abbr):   # nothing to ask: every number is 0
        ask = []
    if ask and names:
        ask_engine(ask, aim_of)
        if keys is None:                                         # below the minimum: once more, without the lemmas found
            _, _, counts, _ = select(blocks, have, found, ranges, cands)
            lim = limits(ranges, words_all)
            need = (max(0, lim["words"][0] - counts["word"][1]), max(0, lim["terms"][0] - counts["term"][1]) if technical else 0)
            if need[0] or need[1]:
                ask_engine(blocks, lambda ss: aim_of(ss, need), more=True)
    marked, more, counts, report["max_per_sentence"] = select(blocks, have, found, ranges, cands)
    report["asked_candidates"] = cands
    report["words"] = sum(len(v) for v in marked.values())
    report["candidates"] = {k: v[1] for k, v in counts.items() if k != "abbr"}
    report["abbreviations"] = counts.get("abbr", (0, 0))[0]
    report["source_words"] = words_all
    return marked, more, report


def hashes(md):
    """{key: a short hash of the paragraph's text}: the page records them, a rebuild sees which paragraphs changed"""
    import hashlib
    return {k: hashlib.sha1(t.encode("utf-8")).hexdigest()[:10] for k, t in _blocks(md)}


def still_valid(md, words, old_hashes=None):
    """A rebuilt page's lists: the entries of the unchanged paragraphs, and the keys of the changed and new paragraphs (to be
    asked). With the page's paragraph hashes a paragraph is unchanged when its text is the same; a page made before them: when
    its words still all stand in it as whole words (then every paragraph without entries counts as new, once)"""
    have = dict(_blocks(md))
    if old_hashes:
        now = hashes(md)
        same = {k for k in have if old_hashes.get(k) == now[k]}
    else:
        same = {k for k, v in (words or {}).items() if k in have and v and all(stands_in(w["w"], have[k]) for w in v)}
    keep = {k: v for k, v in (words or {}).items() if k in same}
    return keep, [k for k in have if k not in same]
