# word_meanings.py - the meaning of the important words of each sentence, written by an AI engine while the reading file is made
# (Settings > Translation > Word meanings, --word-meanings): for every source paragraph a list of {w: the word as it stands in the
# sentence, l: its dictionary form, m: its meaning in that sentence, in the first target language}. The page embeds the lists
# (buildinfo "words") and its word window shows them without the app and without a network (the phone too). Only words that
# really occur in their paragraph are kept; a malformed answer leaves that part without meanings (a warning event). A rebuilt
# page keeps its lists; a paragraph whose words no longer occur in it (edited, retranslated) gets new ones.
#   meanings(folder, src, tgt, engines, keys=None, emit, claude_host) -> {key: [{"w", "l", "m"}]}, report
import json, os, re

import translate_engines as E
from translation_check import _ask, _blocks, _sentences

BATCH = 30
MAX_WORDS = 2                                     # per sentence: a reader looks up a few words, not every unknown one
PER_1000 = 30                                     # a safety limit per 1000 words; the engine picks by the criteria (the user, 22.12.2026)


def technical_prompt(src, sample):
    return ("This is a classification task. Do not run commands or read files.\n"
            f"Is the following {E.LANG_NAME.get(src, src)} text a technical or scientific text (physics, IT, medicine, law, "
            "engineering …) whose reader mainly wants to understand its terms? Reply only with JSON {\"technical\": true} or "
            "{\"technical\": false}.\n" + json.dumps({"text": sample}, ensure_ascii=False))


def prompt(src, tgt, items, level="B1", technical=False):
    lv = E.LEVELS.get(level, E.LEVELS["B1"])
    if technical:
        what = (f"This is a technical text. For each sentence give at most one technical term with a short explanation in "
                f"{E.LANG_NAME.get(src, src)} (\"k\": \"term\", \"m\": the explanation, at most 12 words), and at most one "
                f"really rare non-technical word with its meaning in {E.LANG_NAME.get(tgt, tgt)} (\"k\": \"word\"). Most sentences "
                "need nothing: return an empty list for them.")
    else:
        what = (f"For each sentence give at most {MAX_WORDS} words that are hard for a learner at {lv}, or belong to a higher "
                f"level; leave out everything such a learner knows. Most sentences need nothing: return an empty list for them. "
                f"\"m\": the meaning in this sentence in {E.LANG_NAME.get(tgt, tgt)}, short (1–4 words).")
    return ("This is a vocabulary task, not a translation. Do not run commands or read files.\n" + what +
            " For each word give \"w\": the word exactly as it stands in the sentence, \"l\": its dictionary form (German "
            "nouns with der/die/das, verbs in the infinitive). Names and numbers are never listed. Reply only with JSON "
            "{\"s\":[{\"id\":\"...\",\"w\":[{\"w\":\"...\",\"l\":\"...\",\"m\":\"...\",\"k\":\"word\"}]}]} with every id "
            "exactly once.\n" + json.dumps({"items": items}, ensure_ascii=False))


def mock(text, tgt):
    """Test engine: words of 8 or more letters (two per sentence), the lower-case form as the dictionary form. Technical when
    the text has "Quanten"; a term's explanation is "(Erklärung) <word>". OKUMA_MOCK_WORDS=badjson: no JSON"""
    if os.environ.get("OKUMA_MOCK_WORDS") == "badjson":
        return "no"
    d = json.loads(text.rstrip().splitlines()[-1])
    if "text" in d:
        return json.dumps({"technical": "Quanten" in d["text"]})
    tech = "This is a technical text" in text
    return json.dumps({"s": [{"id": x["id"], "w": [{"w": w, "l": w.lower(), "m": ("(Erklärung) " + w) if tech else "[%s] %s" % (tgt, w.lower()),
                                                    "k": "term" if tech else "word"}
                                                   for w in dict.fromkeys(re.findall(r"\w{8,}", x["t"]))][:1 if tech else MAX_WORDS]}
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


def meanings(folder, src, tgt, engines, keys=None, emit=lambda e: None, claude_host=None, level=None):
    names = [e for e in engines if e != "apple"]
    report = {"engine": None, "sentences": 0, "words": 0, "failed": [], "chars_in": 0, "chars_out": 0, "technical": False}
    with open(os.path.join(folder, src + ".md"), encoding="utf-8") as f:
        blocks = [(k, t) for k, t in _blocks(f.read()) if keys is None or k in keys]
    if not blocks or not names:
        return {}, report
    sents = _sentences([t for _, t in blocks], src)
    level = level or E.level() or "B1"
    technical = report["technical"] = is_technical(names, src, " ".join(t for _, t in blocks), claude_host)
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
                if e["m"]:
                    found.append((k, e))
    words = sum(len(re.findall(r"\w+", t)) for _, t in blocks)
    out = {}
    for k, e in spread(found, max(3, round(words * PER_1000 / 1000))):
        out.setdefault(k, []).append(e)
    report["words"] = sum(len(v) for v in out.values())
    report["source_words"] = words
    return out, report


def still_valid(md, words):
    """A rebuilt page's lists: the paragraphs whose words still all stand in them, and the keys that need new ones"""
    have = dict(_blocks(md))
    keep = {k: v for k, v in (words or {}).items() if k in have and all(w["w"] in have[k] for w in v)}
    return keep, [k for k in have if k not in keep]
