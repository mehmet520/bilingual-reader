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
MAX_WORDS = 8


def prompt(src, tgt, items):
    return ("This is a vocabulary task, not a translation. Do not run commands or read files.\n"
            f"For each {E.LANG_NAME.get(src, src)} sentence below, list the words a learner would look up: nouns, verbs, "
            "adjectives, adverbs and fixed phrases; leave out names, numbers and the most common words (articles, pronouns, "
            f"auxiliary verbs, 'and', 'is'). At most {MAX_WORDS} per sentence. For each give \"w\": the word exactly as it "
            "stands in the sentence, \"l\": its dictionary form (German nouns with der/die/das, verbs in the infinitive), "
            f"\"m\": its meaning in this sentence in {E.LANG_NAME.get(tgt, tgt)}, short (1–4 words). Reply only with JSON "
            "{\"s\":[{\"id\":\"...\",\"w\":[{\"w\":\"...\",\"l\":\"...\",\"m\":\"...\"}]}]} with every id exactly once.\n"
            + json.dumps({"items": items}, ensure_ascii=False))


def mock(text, tgt):
    """Test engine: every word of 6 or more letters, its lower-case form as the dictionary form (OKUMA_MOCK_WORDS=badjson: no JSON)"""
    if os.environ.get("OKUMA_MOCK_WORDS") == "badjson":
        return "no"
    d = json.loads(text.rstrip().splitlines()[-1])
    return json.dumps({"s": [{"id": x["id"], "w": [{"w": w, "l": w.lower(), "m": "[%s] %s" % (tgt, w.lower())}
                                                    for w in dict.fromkeys(re.findall(r"\w{6,}", x["t"]))][:MAX_WORDS]} for x in d["items"]]})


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


def meanings(folder, src, tgt, engines, keys=None, emit=lambda e: None, claude_host=None):
    names = [e for e in engines if e != "apple"]
    report = {"engine": None, "sentences": 0, "words": 0, "failed": [], "chars_in": 0, "chars_out": 0}
    with open(os.path.join(folder, src + ".md"), encoding="utf-8") as f:
        blocks = [(k, t) for k, t in _blocks(f.read()) if keys is None or k in keys]
    if not blocks or not names:
        return {}, report
    sents = _sentences([t for _, t in blocks], src)
    items = [{"id": "%d.%d" % (bi, si), "t": s} for bi, ss in enumerate(sents) for si, s in enumerate(ss)]
    report["sentences"] = len(items)
    got = {}
    emit({"event": "progress", "stage": "words", "done": 0, "total": len(items)})
    for b0 in range(0, len(items), BATCH):
        part = items[b0:b0 + BATCH]
        p = prompt(src, tgt, part)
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
    out = {}
    for bi, (k, text) in enumerate(blocks):
        seen, lst = set(), []
        for si, s in enumerate(sents[bi]):
            for w in got.get("%d.%d" % (bi, si), []):
                ws = w["w"].strip()
                if ws.lower() in seen or ws not in s:              # only words that stand in their sentence
                    continue
                seen.add(ws.lower())
                lm = (w.get("l") or "").strip()
                lst.append({"w": ws, "m": w["m"].strip()} | ({"l": lm} if lm and lm != ws else {}))   # l only when it differs
        if lst:
            out[k] = lst
    report["words"] = sum(len(v) for v in out.values())
    return out, report


def still_valid(md, words):
    """A rebuilt page's lists: the paragraphs whose words still all stand in them, and the keys that need new ones"""
    have = dict(_blocks(md))
    keep = {k: v for k, v in (words or {}).items() if k in have and all(w["w"] in have[k] for w in v)}
    return keep, [k for k in have if k not in keep]
