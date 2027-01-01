# level_source.py - the source text rewritten at a language level (the window's Level with "Simplify the source", --level-mode
# simplify): an AI engine rewrites each source sentence at the chosen CEFR level (or in everyday spoken language), keeping
# its meaning, names and numbers; the simplified text is then translated faithfully. Each sentence stays one sentence unit:
# when the engine answers with several sentences for one item, they are joined with "; " so the reading page pairs it with
# its translation as before. Headings, list markers and code stay. A malformed answer for a part keeps that part unchanged
# (a warning event); Apple has no free prompt and is skipped.
#   simplify_markdown(md, lang, level, engines, emit, claude_host) -> (md, report {"engine", "sentences", "changed", "kept"})
import json, os, re

import translate_engines as E
import translate_doc as TD
from translation_check import _ask

BATCH = 40


def prompt(lang, level, items):
    return ("This is a rewriting task, not a translation. Do not run commands or read files.\n"
            f"Rewrite each {E.LANG_NAME.get(lang, lang)} sentence below in {E.LANG_NAME.get(lang, lang)} at {E.LEVELS[level]}. "
            "Keep the meaning, names, numbers and dates; drop nothing important. Keep placeholders like ⟦1⟧ and ** markers. "
            "Each item stays ONE sentence: use commas or 'and' instead of starting a new sentence. Reply only with JSON "
            "{\"s\":[{\"id\":\"...\",\"t\":\"...\"}]} with every id exactly once.\n"
            + json.dumps({"items": items}, ensure_ascii=False))


def mock(text):
    """Test engine: '(B1) sentence'; OKUMA_MOCK_SPLIT=1 answers the first item with two sentences, =badjson with no JSON"""
    d = json.loads(text.rstrip().splitlines()[-1])
    if os.environ.get("OKUMA_MOCK_SPLIT") == "badjson":
        return "Here you are."
    lv = re.search(r" at (CEFR level (\w+)|everyday)", text)
    tag = lv.group(2) if lv and lv.group(2) else "conv"
    out = [{"id": x["id"], "t": "(%s) %s" % (tag, x["t"])} for x in d["items"]]
    if os.environ.get("OKUMA_MOCK_SPLIT") == "1" and out:
        out[0]["t"] = out[0]["t"].rstrip(".") + ". It is short."
    return json.dumps({"s": out})


def one_sentence(t, lang):
    """Several sentences for one item: joined into one (the unit pairs with one translated sentence)"""
    parts = TD.split_sentences([t], lang)[0]
    if len(parts) < 2:
        return t
    out = parts[0].rstrip()
    for p in parts[1:]:
        out = re.sub(r"[.!?…]+$", "", out) + "; " + (p[0].lower() + p[1:] if p[:1].isupper() and not p[1:2].isupper() else p)
    return out


def simplify_markdown(md, lang, level, engines, emit=lambda e: None, claude_host=None):
    names = [e for e in engines if e != "apple"]
    report = {"engine": None, "sentences": 0, "changed": 0, "kept": 0, "failed": []}
    if level not in E.LEVELS or not names:
        return md, report
    structure = TD.units(md)
    units = [u for u in structure if isinstance(u, dict)]
    masked = [TD.mask(u["text"]) for u in units]
    sents = TD.split_sentences([m[0] for m in masked], lang, long=False)
    items = [{"id": f"u{ui}s{si}", "t": s} for ui, ss in enumerate(sents) for si, s in enumerate(ss)]
    report["sentences"] = len(items)
    done = {}
    emit({"event": "progress", "stage": "simplify", "done": 0, "total": len(items)})
    for b0 in range(0, len(items), BATCH):
        part = items[b0:b0 + BATCH]
        for name in names:
            try:
                got = E.parse_reply(mock(prompt(lang, level, part)) if name == "mock" else _ask(name, prompt(lang, level, part), claude_host),
                                    [x["id"] for x in part])
                if set(got) != {x["id"] for x in part} or any(not v.strip() for v in got.values()):
                    raise ValueError("%d of %d ids answered" % (len(got), len(part)))
                done.update({k: one_sentence(v.strip(), lang) for k, v in got.items()})
                report["engine"] = report["engine"] or name
                break
            except (E.EngineError, ValueError, OSError, KeyError, TypeError) as e:
                report["failed"].append(("%s: %s" % (name, e))[:200])
        else:
            report["kept"] += len(part)
            emit({"event": "warning", "code": "simplify_failed", "detail": "; ".join(report["failed"][-2:])[:300]})
        emit({"event": "progress", "stage": "simplify", "done": min(b0 + BATCH, len(items)), "total": len(items)})
    for ui, (u, (t, saved)) in enumerate(zip(units, masked)):
        new = [done.get(f"u{ui}s{si}", s) for si, s in enumerate(sents[ui])]
        report["changed"] += sum(1 for si, s in enumerate(sents[ui]) if f"u{ui}s{si}" in done and done[f"u{ui}s{si}"] != s)
        u["text"] = TD.unmask(" ".join(x.strip() for x in new), saved)
    out = "\n".join(x if isinstance(x, str) else x["prefix"] + x["text"] + x.get("suffix", "") for x in structure)
    return out, report
