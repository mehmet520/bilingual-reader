# page_edits.py - sentence edits made on the reading page (Edit mode: change, delete, merge with the next, split in two)
# applied to the file's Markdown before it is rebuilt. The page sends, per changed paragraph, its sentences as the page
# split them ("old") and the new list ("new": [{"t", "from": [old indexes], "changed"}]). A paragraph is changed only where its text
# is still "old" (the file may have been made again since): at its key, else at the one other place with exactly this text; otherwise
# nothing is written for it and it is reported. In the source only the changed words are replaced (text_patch.py: bold, links and the
# other sentences stay); in each translation an unchanged sentence keeps its translation, a merged one joins its translations, and only
# changed (edited or split) sentences are translated (cache off). When a translation does not have as many sentences as the
# page's source paragraph, the whole paragraph is translated again. A paragraph left without sentences is removed in every
# language. Recorded audio of unchanged text is kept by the rebuild (old_audio: matched by text).
#   apply(folder, edits, src, langs, engines, emit, claude_host) -> {"paragraphs", "translated", "removed", "moved", "skipped"}
#   edits afterwards: only those applied, each with the key it was applied at
import json, os, re

import retranslate as R
import text_patch as P


def word_changes(s):
    """The page's word list changes in the same JSON ({"edits": [...], "words": {…}}), checked by the word meanings module (its word_changes: the
    format and what each part means), or None"""
    from reader_words import W
    d = json.loads(open(s, encoding="utf-8").read() if os.path.isfile(s) else s)
    return W.word_changes(d.get("words")) if isinstance(d, dict) else None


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


def blocks(md):
    """Every block of the text in order: [(key, block of blocks_of, first line, end line)]; the lines are None for a block that stands
    in the file otherwise than it is read (nothing is written there)"""
    from build_reader import parse
    from reader_page import blocks_of
    lines, arts = R._articles(md)
    secs, out = parse(md), []
    for si, ai, lo, hi in arts:
        at = lo
        for p, b in enumerate(blocks_of("\n".join(secs[si][1][ai][1]))):
            r = next(filter(None, (_lines_of(lines, i, hi, b) for i in range(at, hi))), None)
            if r:
                at = r[1]
            out.append(("a%d-%d:%d" % (si, ai, p), b) + (r or (None, None)))
    return out


MARK = {"h": r"#{1,6}\s+", "li": r"(?:-|\d{1,3}[.)])\s+", "q": r">\s*", "p": ""}      # what stands before a block's text


def _lines_of(lines, i, hi, b):
    """(first, end line) when the block begins in line i"""
    from reader_page import li_heading
    if b["t"] == "pre":
        if lines[i].strip() != "```":
            return None
        e = next((k for k in range(i + 1, hi) if lines[k].strip() == "```"), hi)
        return (i, min(e + 1, hi)) if "\n".join(lines[i + 1:e]).strip("\n") == b["s"] else None
    m = re.match(r"\s*" + MARK[b["t"]], lines[i])
    if not m or not lines[i].strip():
        return None
    text = ""
    for k in range(i, hi):
        s = (lines[k][m.end():] if k == i else re.sub(r"^\s*>", "", lines[k]) if b["t"] == "q" else lines[k]).strip()
        if b["t"] == "p" and s.endswith("\\"):
            text += s[:-1].rstrip() + "\n"
        else:
            text += s + " "
        t = text.rstrip(" \n")
        if b["s"] in (t, li_heading(t) if b["t"] == "li" else t):
            return i, k + 1
        if not b["s"].startswith(t) and b["t"] != "li" or not s:
            return None
    return None


def _write(md, key, text):
    """md with the block at key showing `text` (Markdown; "": the block goes), or None when that would touch another block"""
    all_ = blocks(md)
    n = next((i for i, x in enumerate(all_) if x[0] == key), None)
    if n is None or all_[n][2] is None:
        return None
    _, b, i, e = all_[n]
    lines = md.split("\n")
    if text:
        pre = re.match(r"\s*" + MARK.get(b["t"], ""), lines[i]).group(0)
        new = [lines[i]] + text.split("\n") + [lines[e - 1]] if b["t"] == "pre" else \
              (pre + text.replace("\n", "\\\n" if b["t"] == "p" else " ")).split("\n")
    else:
        new = []
        if e < len(lines) and not lines[e].strip() and (i == 0 or not lines[i - 1].strip()):
            e += 1                                    # the blank line after it
        if b.get("ol"):                               # the numbers after it move up: a gap would end the list
            for k, c, a, _ in all_[n + 1:]:
                if c.get("list") != b["list"] or k.split(":")[0] != key.split(":")[0] or a is None:
                    break
                lines[a] = re.sub(r"\d+", str(c["n"] - 1), lines[a], count=1)
    done = "\n".join(lines[:i] + new + lines[e:])
    was = [x[1]["s"] for x in all_]
    now = [x[1]["s"] for x in blocks(done)]
    want = was[:n] + ([now[n]] if text and n < len(now) else []) + was[n + 1:]
    ends = lambda a, c: a == c or a.endswith(c)       # the last line left of a numbered list is a paragraph "1. …"
    return done if len(now) == len(want) and all(map(ends, now, want)) and (not text or P.squeeze(P.shown(now[n])) == P.squeeze(P.shown(text))) else None


def _find(edits, md):
    """Each edit's key in this text: [(edit, key)] and the edits whose text is not there, or in several places"""
    all_ = blocks(md)
    ok = [(k, b, P.Shown(b["s"], b["t"] == "pre")) for k, b, i, _ in all_ if i is not None]
    found, lost, taken = [], [], set()
    for e in edits:
        k = e["k"].split(".")[0]
        here = [x for x, _, s in ok if s.spans(e["old"])] if e["old"] else []
        key = k if k in here else here[0] if len(here) == 1 else None
        if key is None or key in taken:
            lost.append(e)
        else:
            taken.add(key); found.append((e, key))
    return found, lost


def _names(edits):
    """The beginnings of the paragraphs, for a message"""
    short = lambda t: t if len(t) <= 80 else t[:80].rsplit(" ", 1)[0] + " …"
    some = ["“%s”" % short(" ".join(e["old"]) or " ".join(n["t"] for n in e["new"])) for e in edits]
    return " · ".join(some[:5]) + (" · +%d" % (len(some) - 5) if len(some) > 5 else "")


def apply(folder, edits, src, langs, engines, emit=lambda e: None, claude_host=None):
    import translate_doc
    from translation_check import _sentences
    from youtube_source import _                      # the message in the interface language (messages.json)
    rd = lambda l: open(os.path.join(folder, l + ".md"), encoding="utf-8").read()
    mds = {l: rd(l) for l in [src] + [l for l in langs if l != src and os.path.isfile(os.path.join(folder, l + ".md"))]}
    targets = [l for l in mds if l != src]
    found, lost = _find(edits, mds[src])
    texts = {l: {k: b for k, b, i, _ in blocks(t) if i is not None} for l, t in mds.items()}
    place = lambda k: tuple(map(int, R.KEY.match(k).groups()[:3]))
    jobs, rep = [], {"paragraphs": 0, "translated": 0, "removed": 0, "moved": 0, "skipped": 0}
    for e, k in found:
        b = texts[src][k]
        e["new"] = [n for n in e["new"] if n["t"].strip()]
        text = "" if not e["new"] else P.patch(b["s"], e["old"], e["new"], b["t"] == "pre")
        # tried on its own first: an edit that would not stay in its paragraph (a new text beginning with "- ") stops before anything is translated
        if text is None or any(k not in texts[l] for l in targets) or _write(mds[src], k, text) is None:
            lost.append(e); continue
        plan = {}                                     # {lang: (its sentences, {index in new: Markdown to translate}) or the whole paragraph's}
        if text and b["t"] != "pre":
            cut = P.pieces(b["s"], e["old"], e["new"])
            tr = {i: cut[i] or n["t"].strip() for i, n in enumerate(e["new"]) if n.get("changed") or not n.get("from")}
            full = re.sub(r" ?" + P.GLOSS.pattern, "", P.VERSE.sub("", text)).replace("\n", " ")
            for l in targets:
                ts = _sentences([texts[l][k]["s"].replace("\n", " ")], l)[0]
                fits = len(ts) == len(e["old"]) and P.same(texts[l][k]["s"], [P.shown(t) for t in ts])
                plan[l] = (ts, tr) if fits else full
        jobs.append((e, k, text, plan))
    if lost and not jobs:
        raise RuntimeError(_("The text to correct was not found in the file, or it stands there more than once. Nothing was changed: %s") % _names(lost))
    if lost:
        emit({"event": "warning", "code": "edits_not_applied", "count": len(lost),
              "detail": _("Not corrected, because the text was not found in the file or stands there more than once: %s") % _names(lost)})
    # every sentence to translate, once, as its own paragraph of a small document
    todo = list(dict.fromkeys(t for _e, _k, _t, plan in jobs for x in plan.values() for t in ([x] if isinstance(x, str) else x[1].values())))
    done = {}
    if todo and targets:
        emit({"event": "progress", "stage": "translate", "edits": len(todo)})
        kw = {"claude": {"host": claude_host}} if claude_host is not None else {}
        res, _report = translate_doc.translate_markdown("\n\n".join(todo), src, targets, engines, emit, cache_path="off", **kw)
        for l in targets:
            got = [x.strip() for x in res.get(l, "").split("\n\n") if x.strip()]
            if len(got) != len(todo):
                raise RuntimeError("the edited sentences came back as %d paragraphs in %s, not %d" % (len(got), l, len(todo)))
            done[l] = dict(zip(todo, got))
    # later blocks first: a removed block does not shift the keys of the ones still to come
    for e, k, text, plan in sorted(jobs, key=lambda j: place(j[1]), reverse=True):
        for l in mds:
            s, x = texts[l][k]["s"], plan.get(l)
            if not text or l == src:
                new = text
            elif x is None:                           # code: the same in every language
                new = text
            elif isinstance(x, str):
                v = P.VERSE.match(s)
                new = (v.group(0) if v else "") + done[l][x]
            else:
                new = P.put(s, x[0], e["new"], {i: done[l][t] for i, t in x[1].items()})
            t = None if new is None else _write(mds[l], k, new)
            if t is None:
                raise RuntimeError("edited paragraph %s could not be placed in %s" % (k, l))
            mds[l] = t
        rep["paragraphs"] += 1
        rep["removed"] += 0 if text else 1
        rep["moved"] += k != e["k"]
        e["k"] = k
    rep["translated"], rep["skipped"] = len(todo), len(lost)
    edits[:] = [e for e in edits if not any(e is x for x in lost)]
    for l, t in mds.items():
        with open(os.path.join(folder, l + ".md"), "w", encoding="utf-8") as f:
            f.write(t)
    return rep
