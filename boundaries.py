# boundaries.py - optional check of paragraph breaks by a language model (Settings > Translation > "Check paragraph breaks").
# A text from a PDF or a picture can have a paragraph break inside a sentence (the line ended there on the page). The
# mechanical rules (make_reader.pdf_md) fix most of them; this check asks the chosen engine about the remaining suspicious
# breaks: a paragraph that ends without a sentence end, followed by a plain paragraph. The model only answers which breaks
# are inside a sentence ({"join": ["2", "5"]}); it never writes text. The joined text must equal the old one apart from
# whitespace (checked), so the check can only regroup the text, not change it. One short request per document; the engines
# are tried in the chain's order (Apple has no free prompt and is skipped). Sentences inside a paragraph are split the same
# way by the translation and by the page (Intl.Segmenter and the shared abbreviation list): a break between two sentences
# inside a paragraph is not asked.
#   check(md, lang, engines, emit, claude_host=None) -> (md, joined block indexes, report)
#   join(md, indexes) -> md with block i and i + 1 joined for each index (also for the translations of a rebuilt file)
import json, re

import translate_engines as E

END = re.compile(r'[.!?:;…"”»)\]]\s*$')
NOT_PLAIN = re.compile(r"^(#{1,6}\s|[-*+]\s|\d{1,3}[.)]\s|```|\||>|!\[|<|\u200b)")
CONTEXT = 160                                      # characters on each side of a break
MAX_BREAKS = 120                                   # one request: the first ones only


def blocks(md):
    return md.split("\n\n")


def candidates(md):
    """[(block index, text before, text after)] for the suspicious breaks"""
    b, out = blocks(md), []
    for i in range(len(b) - 1):
        a, c = b[i].strip(), b[i + 1].strip()
        if a and c and not NOT_PLAIN.match(a) and not NOT_PLAIN.match(c) and not END.search(a):
            out.append((i, a[-CONTEXT:], c[:CONTEXT]))
    return out[:MAX_BREAKS]


def join(md, idx):
    b = blocks(md)
    for i in sorted(set(idx), reverse=True):
        if 0 <= i < len(b) - 1:
            b[i:i + 2] = [b[i].rstrip() + " " + b[i + 1].lstrip()]
    return "\n\n".join(b)


def prompt(lang, cands):
    items = [{"id": str(n + 1), "before": a, "after": c} for n, (_, a, c) in enumerate(cands)]
    return ("This is not a translation task. Do not run commands or read files.\n"
            f"A {E.LANG_NAME.get(lang, lang)} text was taken from a PDF or a picture; it has paragraph breaks where a line ended "
            "on the page. For each break below, \"before\" is the end of one paragraph and \"after\" the start of the next. "
            "Decide whether the break is inside a sentence (the sentence goes on after it) or a real paragraph break "
            "(heading, address line, list line, salutation, a new sentence). Reply with only a JSON object "
            "{\"join\": [ids of the breaks inside a sentence]}; no other text.\n" + json.dumps({"breaks": items}, ensure_ascii=False))


def parse(reply, n):
    m = re.search(r"\{.*\}", reply or "", re.S)
    if not m:
        raise ValueError("no JSON")
    ids = json.loads(m.group(0)).get("join")
    if not isinstance(ids, list):
        raise ValueError("no join list")
    return sorted({int(x) - 1 for x in ids if str(x).isdigit() and 1 <= int(x) <= n})


def mock_answer(cands):
    """The test engine: a break before a lower-case letter or "(" is inside a sentence (OKUMA_MOCK_FAULT=badjson: no JSON)"""
    import os
    if os.environ.get("OKUMA_MOCK_FAULT") == "badjson":
        return "no json here"
    return json.dumps({"join": [str(n + 1) for n, (_, _, c) in enumerate(cands) if re.match(r"[a-zçğıöşüäß(]", c)]})


def ask(name, text, cands, claude_host=None):
    if name == "mock":
        return mock_answer(cands)
    if name == "apple":
        raise E.EngineError("Apple has no free prompt", "unsupported")
    if name == "claude":
        e = E.Claude(host=claude_host)
        try:
            return e._ask(text)
        finally:
            e.close()
    if name == "codex":
        e = E.Codex()
        try:
            return e._ask(text)
        finally:
            e.close()
    e = E.make(name)
    try:
        return e.chat([{"role": "user", "content": text}])
    finally:
        e.close()


def check(md, lang, engines, emit=lambda e: None, claude_host=None):
    """-> (md, joined block indexes, report {"engine", "asked", "joined", "failed"}). Never raises for engine problems."""
    cands = candidates(md)
    report = {"engine": None, "asked": len(cands), "joined": 0, "failed": []}
    if not cands:
        return md, [], report
    emit({"event": "progress", "stage": "breaks", "total": len(cands)})
    text = prompt(lang, cands)
    for name in engines:
        try:
            picked = parse(ask(name, text, cands, claude_host), len(cands))
        except (E.EngineError, ValueError, OSError) as e:
            report["failed"].append(f"{name}: {e}"[:200])
            continue
        idx = [cands[k][0] for k in picked]
        new = join(md, idx)
        if re.sub(r"\s+", "", new) != re.sub(r"\s+", "", md):     # only regrouped, never rewritten
            report["failed"].append(f"{name}: the text changed"); continue
        report.update(engine=name, joined=len(idx))
        emit({"event": "progress", "stage": "breaks", "done": len(cands), "total": len(cands), "joined": len(idx), "engine": name})
        return new, idx, report
    emit({"event": "warning", "code": "breaks_check_failed", "detail": "; ".join(report["failed"])[:300]})
    return md, [], report
