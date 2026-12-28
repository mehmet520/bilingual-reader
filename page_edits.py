# page_edits.py - sentence edits made on the reading page (Edit mode: change, delete, merge with the next, split in two)
# applied to the file's Markdown before it is rebuilt. The page sends, per changed paragraph, its sentences as the page
# split them ("old") and the new list ("new": [{"t", "from": [old indexes], "changed"}]). The source paragraph becomes the new
# sentences; in each translation an unchanged sentence keeps its translation, a merged one joins its translations, and only
# changed (edited or split) sentences are translated (cache off). When a translation does not have as many sentences as the
# page's source paragraph, the whole paragraph is translated again. A paragraph left without sentences is removed in every
# language. Recorded audio of unchanged text is kept by the rebuild (old_audio: matched by text).
#   apply(folder, edits, src, langs, engines, emit, claude_host) -> {"paragraphs", "translated", "removed"}
import json, os, re

import retranslate as R


def word_changes(s):
    """The page's word list changes in the same JSON ({"edits": [...], "words": {"order": {"word": [ids], "term": [ids]}, "removed":
    [ids], "count": {"word": n, "term": n}, "requested": [{"k", "w", "lang", "s"}], "dropped": [ids]}}, an id "<paragraph key>|<word>";
    count: how many of the ordered ones the lists show after moves between a list and its off-list; requested: the words the reader
    asked a meaning for (Add Meaning), dropped: the file's open requests the reader took off): the dict, or None"""
    t = open(s, encoding="utf-8").read() if os.path.isfile(s) else s
    d = json.loads(t)
    w = d.get("words") if isinstance(d, dict) else None
    if not isinstance(w, dict):
        return None
    order = {k: [str(i) for i in v] for k, v in (w.get("order") or {}).items() if k in ("word", "term") and isinstance(v, list)}
    removed = [str(i) for i in (w.get("removed") or []) if isinstance(i, str)]
    count = {k: v for k, v in (w.get("count") or {}).items() if k in ("word", "term") and isinstance(v, int) and not isinstance(v, bool) and v >= 0}
    requested = [{f: str(r[f])[:500] for f in ("k", "w", "lang", "s") if isinstance(r.get(f), str)} for r in (w.get("requested") or [])
                 if isinstance(r, dict) and isinstance(r.get("k"), str) and isinstance(r.get("w"), str) and r["w"].strip()]
    dropped = [str(i) for i in (w.get("dropped") or []) if isinstance(i, str)]
    out = {"order": order, "removed": removed, "count": count}
    out |= ({"requested": requested} if requested else {}) | ({"dropped": dropped} if dropped else {})
    return out if order or removed or count or requested or dropped else None


def load(s):
    """--edits: a JSON file or the JSON itself -> list of edits (malformed: ValueError)"""
    t = open(s, encoding="utf-8").read() if os.path.isfile(s) else s
    d = json.loads(t)
    d = d.get("edits", d) if isinstance(d, dict) else d
    if not isinstance(d, list):
        raise ValueError("edits: not a list")
    out = []
    for e in d:
        k = str(e.get("k", "")).split(".")[0]
        if not R.KEY.match(k) or not isinstance(e.get("old"), list) or not isinstance(e.get("new"), list):
            raise ValueError("edits: bad entry %r" % (e,)[:100])
        for n in e["new"]:
            if not isinstance(n.get("t"), str) or not all(isinstance(i, int) and 0 <= i < len(e["old"]) for i in n.get("from", [])):
                raise ValueError("edits: bad sentence in %s" % k)
        out.append({"k": k, "old": [str(x) for x in e["old"]], "new": e["new"]})
    return out


def _drop_block(md, a, b, old):
    """The block's line removed (and the blank line after it)"""
    t = R._replace(md, a, b, old, "\u0000DEL")
    if t is None:
        return None
    return re.sub(r"[^\n]*\u0000DEL[^\n]*\n?(\n(?=\n))?", "", t)


def apply(folder, edits, src, langs, engines, emit=lambda e: None, claude_host=None):
    import translate_doc
    from translation_check import _sentences
    rd = lambda l: open(os.path.join(folder, l + ".md"), encoding="utf-8").read()
    mds = {l: rd(l) for l in [src] + [l for l in langs if l != src and os.path.isfile(os.path.join(folder, l + ".md"))]}
    targets = [l for l in mds if l != src]
    # later blocks first: a removed block does not shift the keys of the ones still to come
    order = sorted(edits, key=lambda e: tuple(map(int, R.KEY.match(e["k"]).groups()[:3])), reverse=True)
    jobs = []                                         # (edit, {lang: [pieces]}), pieces: str (kept) or ("tr", text)
    for e in order:
        a, b, p = map(int, R.KEY.match(e["k"]).groups()[:3])
        try:
            sold = R._block(mds[src], a, b, p)["s"]
        except (IndexError, KeyError):
            raise RuntimeError("edited paragraph %s is not in the file" % e["k"])
        plan = {}
        for l in targets:
            tb = R._block(mds[l], a, b, p)["s"].replace("\n", " ")
            ts = _sentences([tb], l)[0]
            if len(ts) != len(e["old"]):
                plan[l] = [("tr", " ".join(n["t"].strip() for n in e["new"]))] if e["new"] else []
                continue
            pieces = []
            for n in e["new"]:
                pieces.append(("tr", n["t"].strip()) if n.get("changed") or not n.get("from")
                              else " ".join(ts[i].strip() for i in n["from"]))
            plan[l] = pieces
        jobs.append((e, a, b, p, sold, plan))
    # every sentence to translate, once, as its own paragraph of a small document
    todo = list(dict.fromkeys(x[1] for _, _, _, _, _, plan in jobs for ps in plan.values() for x in ps if isinstance(x, tuple)))
    done = {}
    if todo and targets:
        emit({"event": "progress", "stage": "translate", "edits": len(todo)})
        kw = {"claude": {"host": claude_host}} if claude_host is not None else {}
        res, _ = translate_doc.translate_markdown("\n\n".join(todo), src, targets, engines, emit, cache_path="off", **kw)
        for l in targets:
            got = [x.strip() for x in res.get(l, "").split("\n\n") if x.strip()]
            if len(got) != len(todo):
                raise RuntimeError("the edited sentences came back as %d paragraphs in %s, not %d" % (len(got), l, len(todo)))
            done[l] = dict(zip(todo, got))
    rep = {"paragraphs": 0, "translated": len(todo), "removed": 0}
    for e, a, b, p, sold, plan in jobs:
        new_src = " ".join(n["t"].strip() for n in e["new"] if n["t"].strip())
        for l in mds:
            old = sold if l == src else R._block(mds[l], a, b, p)["s"]
            if not new_src:
                t = _drop_block(mds[l], a, b, old)
            else:
                text = new_src if l == src else " ".join(done[l][x[1]] if isinstance(x, tuple) else x for x in plan[l])
                t = R._replace(mds[l], a, b, old, text)
            if t is None:
                raise RuntimeError("edited paragraph %s could not be placed in %s" % (e["k"], l))
            mds[l] = t
        rep["paragraphs"] += 1
        rep["removed"] += 0 if new_src else 1
    for l, t in mds.items():
        with open(os.path.join(folder, l + ".md"), "w", encoding="utf-8") as f:
            f.write(t)
    return rep
