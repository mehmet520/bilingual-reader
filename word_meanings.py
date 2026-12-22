# word_meanings.py - the meaning of the important words of each sentence, written by an AI engine while the reading file is made
# (Settings > Translation > Word meanings, --word-meanings): for every source paragraph a list of {w: the word as it stands in the
# sentence, l: its dictionary form, m: its meaning in that sentence, in the first target language}. The page embeds the lists
# (buildinfo "words") and its word window shows them without the app and without a network (the phone too). Only words that
# really occur in their paragraph are kept; a malformed answer leaves that part without meanings (a warning event). A rebuilt
# page keeps its lists; a paragraph whose words no longer occur in it (edited, retranslated) gets new ones.
# A technical text (the first request decides) gets its specialised terms explained in its own language with a short equivalent in
# the target language ("k": "term", "t"), and still the meaning of a really rare everyday word. Word level (--word-level, Settings >
# Translation > Word Level; default B1): the words shown are at that CEFR level or above, independent of the translation's level.
# Text type (--text-type, Settings > Translation > Text Type): auto (the engine decides), technical or general (the user decides;
# for one reader an IT article is general). The meanings are written in tgt: Meanings In, or the first translation language.
#   meanings(folder, src, tgt, engines, keys=None, emit, claude_host, level, text_type) -> {key: [{"w", "l", "m", "k", "t"}]}, report
import json, os, re

import translate_engines as E
from translation_check import _ask, _blocks, _sentences

BATCH = 30
MAX_WORDS = 2                                     # per sentence: a reader looks up a few words, not every unknown one
PER_1000 = 30                                     # a safety limit per 1000 words; the engine picks by the criteria (the user, 22.12.2026)


WORD_LEVELS = ("A2", "B1", "B2", "C1", "C2")    # the word level: words at this CEFR level or above (Settings > Translation)
REFERENCE = {"de": "the Goethe-Institut word lists and Profile deutsch", "en": "the English Vocabulary Profile",
             "es": "the Plan Curricular del Instituto Cervantes", "fr": "the Référentiel FLE / DELF word lists",
             "nl": "the CEFR word lists of Dutch as a second language (NT2)"}
NEVER = ("Never list: everyday words; words a learner below that level already knows; internationally known words that look "
         "almost the same in many languages (Internet, E-Mail, App, Smartphone, Computer, Passwort, Video, Hotel, Taxi …); names "
         "and numbers.")


def technical_prompt(src, sample):
    return ("This is a classification task. Do not run commands or read files.\n"
            f"Is the following {E.LANG_NAME.get(src, src)} text written in the language of a specialist field (physics, IT, "
            "medicine, law, engineering, finance …) for adult readers, using that field's terminology? A text for children or "
            "school, a general-knowledge or encyclopedia text, a news report for the general public, a popular explanation or a "
            "text in plain or easy language is not technical, even when its topic is. When in doubt, answer false. Reply only "
            "with JSON {\"technical\": true} or {\"technical\": false}.\n" + json.dumps({"text": sample}, ensure_ascii=False))


def prompt(src, tgt, items, level="B1", technical=False):
    level = level if level in WORD_LEVELS else "B1"
    below = "A1" if level == "A2" else "A1–" + WORD_LEVELS[WORD_LEVELS.index(level) - 1]
    sl, tl = E.LANG_NAME.get(src, src), E.LANG_NAME.get(tgt, tgt)
    ref = f" Judge the level of a {sl} word by {REFERENCE[src]}." if src in REFERENCE else ""
    pick = (f"Choose only words worth teaching to a learner who knows the {sl} words of CEFR {below}: words of CEFR level "
            f"{level} or higher.{ref} " + NEVER)
    if technical:
        what = (f"This is a technical text. Give two kinds of entries. (1) Specialised terms of the field that such a learner "
                f"would not know, at most one per sentence: \"k\": \"term\", \"m\": a short explanation in {sl} (at most 12 "
                f"words), \"t\": its usual equivalent in {tl} (1–3 words). A word that is also used in everyday language (Lava, "
                f"Kraft, Strom …) is not a term. (2) Really rare non-technical words, at most one per sentence: \"k\": \"word\", "
                f"\"m\": the meaning in this sentence in {tl}, short (1–4 words). " + pick +
                " Most sentences get no entry at all: return an empty list for them.")
    else:
        what = (f"For each sentence give at most {MAX_WORDS} words, \"k\": \"word\", \"m\": the meaning in this sentence in "
                f"{tl}, short (1–4 words). " + pick + " Most sentences get no word at all: return an empty list for them; on "
                "average fewer than one word in two sentences.")
    return ("This is a vocabulary task, not a translation. Do not run commands or read files.\n" + what +
            " For each word give \"w\": the word exactly as it stands in the sentence, \"l\": its dictionary form (German "
            "nouns with der/die/das, verbs in the infinitive). Names and numbers are never listed. Reply only with JSON "
            "{\"s\":[{\"id\":\"...\",\"w\":[{\"w\":\"...\",\"l\":\"...\",\"m\":\"...\",\"k\":\"word\"}]}]} with every id "
            "exactly once.\n" + json.dumps({"items": items}, ensure_ascii=False))


def mock(text, tgt):
    """Test engine: words of 8 or more letters at word level B1 (7 at A2 … 11 at C2; two per sentence), the lower-case form as the
    dictionary form. Technical when the text has "Quanten"; a term's explanation is "(Erklärung) <word>", its equivalent
    "[<tgt>] <word> (<tgt>)". OKUMA_MOCK_WORDS=badjson: no JSON"""
    if os.environ.get("OKUMA_MOCK_WORDS") == "badjson":
        return "no"
    d = json.loads(text.rstrip().splitlines()[-1])
    if "text" in d:
        return json.dumps({"technical": "Quanten" in d["text"]})
    tech = "This is a technical text" in text
    lv = re.search(r"words of CEFR level (\w\w) or higher", text)
    n = 7 + WORD_LEVELS.index(lv.group(1)) if lv else 8         # a higher word level: longer (rarer) words
    return json.dumps({"s": [{"id": x["id"], "w": [{"w": w, "l": w.lower(), "k": "term" if tech else "word"} |
                                                   ({"m": "(Erklärung) " + w, "t": "[%s] %s (%s)" % (tgt, w.lower(), tgt)} if tech else {"m": "[%s] %s" % (tgt, w.lower())})
                                                   for w in dict.fromkeys(re.findall(r"\w{%d,}" % n, x["t"]))][:1 if tech else MAX_WORDS]}
                             for x in d["items"]]})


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
            out[str(x["id"])] = [w for w in x["w"] if isinstance(w, dict) and all(isinstance(w.get(k), str) and w[k].strip() for k in ("w", "m"))]
    if not out:
        raise ValueError("no answer for the ids asked")
    return out


MARK = re.compile(r"\[[a-z]{2,3}(?::[A-Za-z0-9]+)?\]\s*")   # "[tr]", "[tr:B1]": an engine's or the test engine's tags, never shown


def is_technical(names, src, text, claude_host=None):
    """The first request: is the document technical? (False when no engine answers)"""
    for name in names:
        try:
            reply = mock(technical_prompt(src, text[:3000]), "") if name == "mock" else _ask(name, technical_prompt(src, text[:3000]), claude_host)
            t = reply[reply.find("{"):reply.rfind("}") + 1]
            return bool(json.loads(t).get("technical"))
        except (E.EngineError, ValueError, OSError, KeyError, TypeError):
            continue
    return False


def spread(entries, cap):
    """At most cap entries, spread over the document (every n-th), in document order"""
    if len(entries) <= cap:
        return entries
    return [entries[int(i * len(entries) / cap)] for i in range(cap)]


TEXT_TYPES = ("auto", "technical", "general")


def meanings(folder, src, tgt, engines, keys=None, emit=lambda e: None, claude_host=None, level=None, text_type="auto"):
    names = [e for e in engines if e != "apple"]
    report = {"engine": None, "sentences": 0, "words": 0, "failed": [], "chars_in": 0, "chars_out": 0, "technical": False}
    with open(os.path.join(folder, src + ".md"), encoding="utf-8") as f:
        blocks = [(k, t) for k, t in _blocks(f.read()) if keys is None or k in keys]
    if not blocks or not names:
        return {}, report
    sents = _sentences([t for _, t in blocks], src)
    level = level if level in WORD_LEVELS else "B1"
    report["level"] = level
    if text_type in ("technical", "general"):                   # the user's choice overrides the engine
        technical = report["technical"] = text_type == "technical"
    else:
        technical = report["technical"] = is_technical(names, src, " ".join(t for _, t in blocks), claude_host)
    report["text_type"] = text_type if text_type in TEXT_TYPES else "auto"
    items = [{"id": "%d.%d" % (bi, si), "t": s} for bi, ss in enumerate(sents) for si, s in enumerate(ss)]
    report["sentences"] = len(items)
    got = {}
    emit({"event": "progress", "stage": "words", "done": 0, "total": len(items)})
    for b0 in range(0, len(items), BATCH):
        part = items[b0:b0 + BATCH]
        p = prompt(src, tgt, part, level, technical)
        for name in names:
            try:
                reply = mock(p, tgt) if name == "mock" else _ask(name, p, claude_host)
                got.update(parse(reply, {x["id"] for x in part}))
                report["chars_in"] += len(p); report["chars_out"] += len(reply)
                report["engine"] = report["engine"] or name
                break
            except (E.EngineError, ValueError, OSError, KeyError, TypeError) as e:
                report["failed"].append(("%s: %s" % (name, e))[:200])
        else:
            emit({"event": "warning", "code": "words_failed", "detail": "; ".join(report["failed"][-2:])[:300]})
        emit({"event": "progress", "stage": "words", "done": min(b0 + BATCH, len(items)), "total": len(items)})
    found, lemmas = [], set()                                     # (key, entry) in document order, each lemma once
    for bi, (k, text) in enumerate(blocks):
        for si, s_ in enumerate(sents[bi]):
            per = {"word": 0, "term": 0}
            for w in got.get("%d.%d" % (bi, si), []):
                ws, kind = w["w"].strip(), ("term" if w.get("k") == "term" else "word")
                lm = (w.get("l") or "").strip()
                if ws not in s_ or (lm or ws).lower() in lemmas or per[kind] >= (1 if technical else MAX_WORDS):
                    continue                                             # only words that stand in their sentence
                per[kind] += 1; lemmas.add((lm or ws).lower())
                e = {"w": ws, "m": MARK.sub("", w["m"]).strip()} | ({"l": lm} if lm and lm != ws else {}) | ({"k": "term"} if kind == "term" else {})
                t = MARK.sub("", w.get("t") or "").strip() if kind == "term" and isinstance(w.get("t"), str) else ""
                if t and t.lower() != ws.lower():
                    e["t"] = t                                           # a term's equivalent in the target language
                if e["m"]:
                    found.append((k, si, e))
    words = sum(len(re.findall(r"\w+", t)) for _, t in blocks)
    out = {}
    chosen = spread(found, max(3, round(words * PER_1000 / 1000)))
    for k, _, e in chosen:
        out.setdefault(k, []).append(e)
    per_sentence = {}
    for k, si, _ in chosen:
        per_sentence[(k, si)] = per_sentence.get((k, si), 0) + 1
    report["words"] = sum(len(v) for v in out.values())
    report["max_per_sentence"] = max(per_sentence.values(), default=0)
    report["source_words"] = words
    return out, report


def still_valid(md, words):
    """A rebuilt page's lists: the paragraphs whose words still all stand in them, and the keys that need new ones"""
    have = dict(_blocks(md))
    keep = {k: v for k, v in (words or {}).items() if k in have and all(w["w"] in have[k] for w in v)}
    return keep, [k for k in have if k not in keep]
