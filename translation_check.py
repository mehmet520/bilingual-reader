# translation_check.py - a second engine checks the translation (Settings > Translation > Check translations, or the page's
# Translation Issues > Check in Bilingual Reader). Engine 1 has translated; engine 2 (the checker) gets each sentence with its
# translation and answers per id only {"ok": true} or {"problem", "suggestion"}; it writes no text into the file. Engine 1
# then translates the reported sentences again with the checker's note (an engine without a free prompt, Apple, takes the
# checker's suggestion). A malformed reply, an unknown id or an engine error changes nothing (a warning event). The user is
# never asked to choose: the file keeps one translation; what was changed stays in the file's data (buildinfo "check":
# engines, date, counts and per sentence the note and the earlier translation), shown only on request on the page.
# A sentence is a unit when the source paragraph and its translation have the same number of sentences (translate_doc's
# splitter); otherwise the whole paragraph is one unit. Keys: "a<section>-<text>:<block>" (retranslate.py) + ".<sentence>".
#   check(folder, src, langs, translators, checker, keys=None, emit, claude_host) -> info dict (or None: nothing checked)
import datetime, json, os, re

import translate_engines as E
import retranslate as R
import text_patch as P

BATCH = 30
NOT_PROMPT = {"apple"}                              # no free prompt: can't check, and fixes with the checker's suggestion


def _ask(name, text, claude_host=None):
    if name == "mock":
        return _mock(text)
    if name in NOT_PROMPT:
        raise E.EngineError("%s has no free prompt" % name, "unsupported")
    if name in ("claude", "codex"):
        e = E.Claude(host=claude_host) if name == "claude" else E.Codex()
        try:
            return e._ask(text)
        finally:
            e.close()
    e = E.make(name)
    try:
        return e.chat([{"role": "user", "content": text}])
    finally:
        e.close()


def _mock(text):
    """Test engine. Check: a translation containing WRONG is a problem (OKUMA_MOCK_CHECK=badjson: no JSON, =unknown: an id
    that was not asked). Fix: the source with WRONG made right, as '[tgt] …'."""
    d = json.loads(text.rstrip().splitlines()[-1])      # the items are the prompt's last line
    if "fix" in d:
        return json.dumps({"s": [{"id": x["id"], "t": "[%s] %s" % (d["to"], x["source"].replace("WRONG", "right"))} for x in d["fix"]]})
    fault = os.environ.get("OKUMA_MOCK_CHECK", "")
    if fault == "badjson":
        return "I think they are fine."
    out = [{"id": x["id"], "problem": "WRONG is a mistranslation", "suggestion": x["translation"].replace("WRONG", "right")}
           if "WRONG" in x["translation"] else {"id": x["id"], "ok": True} for x in d["items"]]
    if fault == "unknown":
        out.append({"id": "999", "ok": True})
    return json.dumps({"r": out})


def name_of(e):
    """The engine's name for the page ("api:groq" -> "Groq", the provider's name in api_presets.json)"""
    if e.startswith("api:"):
        try:
            with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "api_presets.json"), encoding="utf-8") as f:
                return next((p["name"] for p in json.load(f) if p.get("id") == e[4:]), e[4:])
        except (OSError, ValueError):
            return e[4:]
    return {"claude": "Claude", "codex": "Codex", "apple": "Apple", "mock": "Mock"}.get(e, e)


def check_prompt(src, tgt, items):
    return ("This is a review task, not a translation task. Do not run commands or read files.\n"
            f"Each item is a {E.LANG_NAME.get(src, src)} source sentence and its {E.LANG_NAME.get(tgt, tgt)} translation from "
            "one document. Check each translation for meaning errors, omissions, additions, wrong names or numbers and clearly "
            "unnatural wording. Small style preferences are not problems. Reply with only a JSON object "
            "{\"r\": [{\"id\": \"...\", \"ok\": true} or {\"id\": \"...\", \"problem\": \"short reason in English\", "
            "\"suggestion\": \"the corrected translation\"}]} with every id exactly once; no other text.\n"
            + json.dumps({"items": items}, ensure_ascii=False))


def fix_prompt(src, tgt, items):
    return (E.instructions(src, tgt) + "\nA reviewer found a problem in an earlier translation of each item; \"note\" says what "
            "is wrong and \"suggestion\" is the reviewer's proposal. Translate \"source\" again, fixing the problem; return "
            "{\"s\":[{\"id\":\"...\",\"t\":\"...\"}]}.\n"
            + json.dumps({"to": tgt, "fix": items}, ensure_ascii=False))


def parse_check(reply, ids):
    """-> {id: None (ok) | (problem, suggestion)}; ValueError for anything but one answer per asked id"""
    t = (reply or "").strip()
    t = re.sub(r"^```(?:json)?\s*|\s*```$", "", t)
    a, b = t.find("{"), t.rfind("}")
    if a < 0 or b <= a:
        raise ValueError("no JSON")
    d = json.loads(t[a:b + 1])
    r = d.get("r") if isinstance(d, dict) else None
    if not isinstance(r, list):
        raise ValueError("no list")
    out = {}
    for x in r:
        if not isinstance(x, dict) or str(x.get("id")) not in ids or str(x.get("id")) in out:
            raise ValueError("unknown or repeated id %r" % (x.get("id") if isinstance(x, dict) else x))
        p = x.get("problem")
        if isinstance(p, str) and p.strip():
            s = x.get("suggestion")
            out[str(x["id"])] = (p.strip()[:300], s.strip() if isinstance(s, str) else "")
        elif x.get("ok") is True:
            out[str(x["id"])] = None
        else:
            raise ValueError("neither ok nor problem for %s" % x.get("id"))
    if set(out) != set(ids):
        raise ValueError("%d of %d ids answered" % (len(out), len(ids)))
    return out


def _blocks(md, breaks=False):
    """[(key, block text)] for every translatable block (heading, paragraph, list line) in document order, on one line (breaks: its hard line breaks stay)"""
    from build_reader import parse
    from reader_page import blocks_of
    out = []
    for si, (_, arts) in enumerate(parse(md)):
        for ai, art in enumerate(arts):
            for p, b in enumerate(blocks_of("\n".join(art[1]))):
                if b.get("t") != "pre" and b.get("s", "").strip():
                    out.append(("a%d-%d:%d" % (si, ai, p), b["s"] if breaks else b["s"].replace("\n", " ")))
    return out


def _sentences(texts, lang):
    import translate_doc
    return translate_doc.split_sentences(texts, lang)


def check(folder, src, langs, translators, checker, keys=None, emit=lambda e: None, claude_host=None):
    """Checks <folder>/<lang>.md against <src>.md for every lang in langs; fixes what the checker reports; returns the info for
    buildinfo "check" or None when nothing could be checked. keys: only these blocks (sentence keys count as their block)."""
    want = {k.split(".")[0] for k in keys} if keys else None
    with open(os.path.join(folder, src + ".md"), encoding="utf-8") as f:
        smd = f.read()
    sblocks = [(k, t) for k, t in _blocks(smd, True) if want is None or k in want]
    langs = [l for l in langs if l != src and os.path.isfile(os.path.join(folder, l + ".md"))]
    fixer = next((e for e in translators if e not in NOT_PROMPT), None)
    info = {"translator": translators[0] if translators else "", "checker": checker, "date": datetime.date.today().isoformat(),
            "langs": langs, "checked": 0, "corrected": 0, "open": 0, "failed": [], "items": []}
    info["names"] = {e: name_of(e) for e in (info["translator"], checker) if e}
    if not sblocks or not langs:
        return None
    ssent = _sentences([t for _, t in sblocks], src)
    for l in langs:
        p_md = os.path.join(folder, l + ".md")
        with open(p_md, encoding="utf-8") as f:
            tmd = f.read()
        tmap = dict(_blocks(tmd, True))
        pairs = [(k, t, tmap.get(k)) for k, t in sblocks]
        tsent = _sentences([x or "" for _, _, x in pairs], l)
        units = []                                   # (key, source, translation, block key, sentence index or None)
        for (k, s, t), ss, ts in zip(pairs, ssent, tsent):
            if t is None:
                continue
            if len(ss) == len(ts) and len(ss) > 1:
                units += [("%s.%d" % (k, i), a, b, k, i) for i, (a, b) in enumerate(zip(ss, ts))]
            else:
                units.append((k, s.replace("\n", " "), t.replace("\n", " "), k, None))
        emit({"event": "progress", "stage": "check", "done": 0, "total": len(units), "lang": l})
        found = {}                                   # unit index -> (problem, suggestion)
        for b0 in range(0, len(units), BATCH):
            part = units[b0:b0 + BATCH]
            items = [{"id": str(b0 + i + 1), "source": u[1], "translation": u[2]} for i, u in enumerate(part)]
            try:
                res = parse_check(_ask(checker, check_prompt(src, l, items), claude_host), {x["id"] for x in items})
            except (E.EngineError, ValueError, OSError, KeyError, TypeError) as e:
                info["failed"].append(("%s %s: %s" % (checker, l, e))[:200])
                emit({"event": "warning", "code": "check_failed", "detail": ("%s: %s" % (checker, e))[:300]})
                continue
            info["checked"] += len(part)
            for i, x in res.items():
                if x:
                    found[int(i) - 1] = x
            emit({"event": "progress", "stage": "check", "done": min(b0 + BATCH, len(units)), "total": len(units), "lang": l})
        if not found:
            continue
        # engine 1 translates the reported units again with the checker's note; without a free prompt: the suggestion
        new = {}
        if fixer:
            items = [{"id": str(i + 1), "source": units[i][1], "earlier": units[i][2], "note": p, "suggestion": s}
                     for i, (p, s) in found.items()]
            try:
                got = E.parse_reply(_ask(fixer, fix_prompt(src, l, items), claude_host), [x["id"] for x in items])
                new = {int(i) - 1: t.strip() for i, t in got.items() if t.strip() and int(i) - 1 in found}
            except (E.EngineError, ValueError, OSError, KeyError, TypeError) as e:
                info["failed"].append(("%s %s: %s" % (fixer, l, e))[:200])
        for i, (p, s) in found.items():
            if i not in new and s:
                new[i] = s                           # the fixer did not answer (or can't): the checker's suggestion
        # into the blocks: sentence units replace their sentence, the others the whole block
        byblock = {}
        for i in found:
            byblock.setdefault(units[i][3], []).append(i)
        old, sents, texts = {k: b["s"] for k, b, _, _ in R.blocks(tmd)}, {k: ts for (k, _, _), ts in zip(pairs, tsent)}, {}
        for bk, idx in byblock.items():
            got = {units[i][4]: P.plain(new[i]) for i in idx if i in new}
            if None in got:
                texts[bk] = P.lead(old[bk]) + got[None]
            elif got:                                # the other sentences, line breaks and marks stay
                ts = sents[bk]
                texts[bk] = P.put(old[bk], ts, [{"t": "", "from": [n]} for n in range(len(ts))], got) \
                    or P.lead(old[bk]) + " ".join(got.get(n, x.strip()) for n, x in enumerate(ts))
        # each into the block with its key, also when another one reads the same
        out = R.write(tmd, texts)
        if out is None:                              # one of them does not fit: it is reported as open, the others are written
            lost = [bk for bk in texts if R.write(tmd, {bk: texts[bk]}) is None]
            info["failed"] += ["%s: block %s could not be placed" % (l, bk) for bk in lost]
            new = {i: t for i, t in new.items() if units[i][3] not in lost}
            out = R.write(tmd, {k: t for k, t in texts.items() if k not in lost}) or tmd
        tmd = out
        for idx in byblock.values():
            for i in idx:
                info["items"].append({"k": units[i][0], "lang": l, "problem": found[i][0], "before": units[i][2],
                                      "after": new.get(i, "")})
                info["corrected" if i in new else "open"] += 1
        with open(p_md, "w", encoding="utf-8") as f:
            f.write(tmd)
    if not info["checked"]:
        return None
    return info


if __name__ == "__main__":
    import sys
    a = sys.argv[1:]
    print(json.dumps(check(a[0], a[1], a[2].split(","), a[3].split(","), a[4], a[5].split(",") if len(a) > 5 else None),
                     ensure_ascii=False, indent=1))
