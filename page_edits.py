# page_edits.py - sentences corrected on the reading page (Corrections: change, delete, merge with the next, split in two)
# applied to the file's Markdown before it is rebuilt. The page sends, per changed paragraph, its sentences as the page
# split them ("old") and the new list ("new": [{"t", "from": [old indexes], "changed"}]). A paragraph is changed only where its text
# is still "old" (the file may have been made again since): at its key, else at the one other place with exactly this text; otherwise
# nothing is written for it and it is reported. In the source only the changed words are replaced (the corrections module's patch.py: bold, links and the
# other sentences stay); in each translation an unchanged sentence keeps its translation, a merged one joins its translations, and only
# changed (edited or split) sentences are translated (cache off). When a translation does not have as many sentences as the
# page's source paragraph, or the page cut that paragraph otherwise than it is cut today (a page made by an earlier version: its numbers
# would name other sentences), the whole paragraph is translated again. A paragraph left without sentences is removed in every
# language. Recorded audio of unchanged text is kept by the rebuild (old_audio: matched by text).
# A translation the reader corrected ("translations": [{"k", "lang", "old", "new", "parts"?}]) is written as it is, without an engine, and wins: it stays
# when its paragraph was flagged too, and where its source sentence was changed as well.
#   by_hand(folder, translations, src, langs, emit)   writes them -> {(lang, key): the sentences written by hand, None: all}; langs: the page's languages. apply()
#                                                     keeps it right when it joins or splits sentences
# A flag comes with the stamp of what it was set on ("flags": {key: stamp}): placed() finds the paragraph in the file as it is now, or says that it is gone
#   apply(folder, edits, src, langs, engines, emit, claude_host, hand) -> {"paragraphs", "translated", "removed", "moved", "skipped"}
#   edits afterwards: only those applied, each with the key it was applied at
import json, os, re

import retranslate as R
from retranslate import P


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


def _json(s):
    d = json.loads(open(s, encoding="utf-8").read() if os.path.isfile(s) else s)
    return d if isinstance(d, dict) else {}


def notes(s):
    """What the reader says is wrong with a flagged paragraph, in the same JSON: {"a0-0:2": "Wrong meaning. …"}; a sentence's note counts for its paragraph"""
    out = {}
    for k, v in (_json(s).get("notes") or {}).items():
        if R.KEY.match(str(k)) and isinstance(v, str) and v.strip():
            k = k.split(".")[0]
            out[k] = (out[k] + " " if k in out else "") + v.strip()[:500]
    return out


def translations(s):
    """The translations the reader corrected, in the same JSON (malformed: ValueError) -> [{"k", "lang", "old": [sentences], "new": [...]}]"""
    out = []
    for e in _json(s).get("translations") or []:
        p = e.get("parts") or {"old": [e.get("old")], "new": [{"t": e.get("new"), "from": [0], "changed": True}]}
        if not re.fullmatch(R.LANG, str(e.get("lang"))) or not isinstance(e.get("new"), str) or not e["new"]:
            raise ValueError("translations: bad entry %r" % (e,)[:100])
        out.append(dict(load(json.dumps([{"k": e.get("k"), "old": p["old"], "new": p["new"]}]))[0], lang=e["lang"]))
    return out


def by_hand(folder, items, src, langs, emit=lambda e: None):
    from youtube_source import _
    done, lost = {}, []
    for l in dict.fromkeys(e["lang"] for e in items):
        mine = [e for e in items if e["lang"] == l]
        p = R.md_file(folder, l) if l in langs and l != src else ""
        if not os.path.isfile(p):
            lost += mine; continue
        md = open(p, encoding="utf-8").read()
        found, gone = _find(mine, md)
        lost += gone
        texts = {k: b for k, b, i, _x in R.blocks(md) if i is not None}
        for e, k in found:
            t = P.patch(texts[k]["s"], e["old"], e["new"], texts[k]["t"] == "pre")
            out = R.write(md, {k: t}) if t else None
            if out is None:
                lost.append(e); continue
            md = out
            one = [n["from"] for n in e["new"]] == [[i] for i in range(len(e["old"]))]
            done[(l, k)] = ({i for i, n in enumerate(e["new"]) if n.get("changed")} if one else None)
        with open(p, "w", encoding="utf-8") as f:
            f.write(md)
    if lost and not done:
        raise RuntimeError(_("The text to correct was not found in the file, or it stands there more than once. Nothing was changed: %s") % _names(lost))
    if lost:
        emit({"event": "warning", "code": "edits_not_applied", "count": len(lost),
              "detail": _("Not corrected, because the text was not found in the file or stands there more than once: %s") % _names(lost)})
    return done


def flags(s):
    """What stood at each flagged place when the reader flagged it: {"a0-0:2": stamp of the paragraph in every language (reading_stamps.py)}; {}: a page before 1.3"""
    d = _json(s).get("flags") or {}
    if not isinstance(d, dict) or not all(R.KEY.match(k) and isinstance(v, str) for k, v in d.items()):
        raise ValueError("flags: bad entry")
    return {k.split(".")[0]: v for k, v in d.items()}


def placed(keys, flagged, now):
    """The flagged paragraphs in the file as it is: now {key: stamp}. A paragraph that moved is found by its stamp when only one has it -> ({key: its key now}, those
    that are not there any more). A key without a stamp (a page before 1.3) is taken as it is"""
    out, gone = {}, []
    for k in keys:
        want = flagged.get(k)
        there = [k] if want is None or now.get(k) == want else [x for x, s in now.items() if s == want]
        if len(there) == 1:
            out[k] = there[0]
        else:
            gone.append(k)
    return out, gone


KEEP = object()                                       # a translation that stays as the reader wrote it


def _find(edits, md):
    """Each edit's key in this text: [(edit, key)] and the edits whose text is not there, or in several places"""
    all_ = R.blocks(md)
    ok = [(k, b) for k, b, i, _ in all_ if i is not None]
    found, lost, taken = [], [], set()
    for e in edits:
        k = e["k"].split(".")[0]
        here = [x for x, b in ok if P.same(b["s"], e["old"], b["t"] == "pre")] if e["old"] else []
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


def apply(folder, edits, src, langs, engines, emit=lambda e: None, claude_host=None, hand=None):
    hand = hand or {}
    import translate_doc
    from translation_check import _sentences
    from youtube_source import _                      # the message in the interface language (messages.json)
    rd = lambda l: open(R.md_file(folder, l), encoding="utf-8").read()
    mds = {l: rd(l) for l in [src] + [l for l in langs if l != src and os.path.isfile(R.md_file(folder, l))]}
    targets = [l for l in mds if l != src]
    found, lost = _find(edits, mds[src])
    texts = {l: {k: b for k, b, i, _ in R.blocks(t) if i is not None} for l, t in mds.items()}
    jobs, tried, rep = [], [], {"paragraphs": 0, "translated": 0, "removed": 0, "moved": 0, "skipped": 0}
    for e, k in found:
        b = texts[src][k]
        e["new"] = [n for n in e["new"] if n["t"].strip()]
        tried.append((e, k, b, "" if not e["new"] else P.patch(b["s"], e["old"], e["new"], b["t"] == "pre")))
    # tried in the source first: an edit that would not stay in its paragraph (a new text beginning with "- ") stops before anything is translated
    fit = all(t is not None for *_x, t in tried) and R.write(mds[src], {k: t for _e, k, _b, t in tried}) is not None
    for e, k, b, text in tried:
        if text is None or any(k not in texts[l] for l in targets) or not fit and R.write(mds[src], {k: text}) is None:
            lost.append(e); continue
        plan = {}                                     # {lang: (its sentences, {index in new: Markdown to translate}) or the whole paragraph's}
        if text and b["t"] != "pre":
            cut = P.pieces(b["s"], e["old"], e["new"])
            tr = {i: cut[i] or n["t"].strip() for i, n in enumerate(e["new"]) if n.get("changed") or not n.get("from")}
            full = P.plain(text, True)
            now = _sentences([b["s"]], src)[0]
            today = len(now) == len(e["old"]) and all(P.same_text(P.shown(x), y) for x, y in zip(now, e["old"]))
            for l in targets:
                ts = _sentences([texts[l][k]["s"]], l)[0]
                fits = today and len(ts) == len(e["old"]) and P.same(texts[l][k]["s"], [P.shown(t) for t in ts])
                if (l, k) not in hand:
                    plan[l] = (ts, tr) if fits else full
                elif not fits:
                    plan[l] = KEEP
                else:                                 # only the sentences the reader did not translate; a split one is translated in its parts
                    mine, uses = hand[(l, k)], [j for n in e["new"] for j in n.get("from") or []]
                    his = {i for i, n in enumerate(e["new"]) if n.get("from") and all((mine is None or j in mine) and uses.count(j) == 1 for j in n["from"])}
                    plan[l] = (ts, {i: t for i, t in tr.items() if i not in his})
                    hand[(l, k)] = his                # the sentences as they stand now
        jobs.append((e, k, text, plan))
    if lost and not jobs and not hand:
        raise RuntimeError(_("The text to correct was not found in the file, or it stands there more than once. Nothing was changed: %s") % _names(lost))
    if lost:
        emit({"event": "warning", "code": "edits_not_applied", "count": len(lost),
              "detail": _("Not corrected, because the text was not found in the file or stands there more than once: %s") % _names(lost)})
    # every sentence to translate, once, as its own paragraph of a small document
    todo = list(dict.fromkeys(t for _e, _k, _t, plan in jobs for x in plan.values() if x is not KEEP for t in ([x] if isinstance(x, str) else x[1].values())))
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
    for l in mds:
        new = {}
        for e, k, text, plan in jobs:
            s, x = texts[l][k]["s"], plan.get(l)
            if x is KEEP and text:
                continue
            if not text or l == src or x is None:     # taken out, the source, or code: the same in every language
                new[k] = text
            elif isinstance(x, str):
                new[k] = P.lead(s) + done[l][x].replace("\\\n", "\n")
            else:
                new[k] = P.put(s, x[0], e["new"], {i: done[l][t] for i, t in x[1].items()})
        t = R.write(mds[l], new)
        if t is None:
            bad = next((k for k in new if R.write(mds[l], {k: new[k]}) is None), jobs[0][1])
            raise RuntimeError("edited paragraph %s could not be placed in %s" % (bad, l))
        mds[l] = t
    for e, k, text, _plan in jobs:
        rep["paragraphs"] += 1
        rep["removed"] += 0 if text else 1
        rep["moved"] += k != e["k"]
        e["k"] = k
    rep["translated"], rep["skipped"] = len(todo), len(lost)
    edits[:] = [e for e in edits if not any(e is x for x in lost)]
    for l, t in mds.items():
        with open(R.md_file(folder, l), "w", encoding="utf-8") as f:
            f.write(t)
    return rep
