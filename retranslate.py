# retranslate.py - flagged paragraphs of a reading file translated again (the page's ⋯ More > Corrections >
# Apply in Bilingual Reader, or a copy saved with its corrections). A flag names a paragraph as "<article id>:<data-p>"
# (reader_page.py flagKey: article a<section>-<text>, data-p = the block's index in blocks_of). Only those blocks are
# translated again, with the chosen engines and without the translation cache (the cache would give the flagged
# translation back); every other paragraph and its recorded audio stay as they are (rebuild_file.rebuild, old_audio).
#   python3 retranslate.py --paragraphs <page.html> <a0-0:2,a0-1:5>   -> JSON: source language, languages, engines, paragraphs
#   splice(folder, keys, src, langs, engines, emit, claude_host, notes, hand) -> folder's <lang>.md with the new translations; notes: {key: what the
#                                    reader says is wrong}: an engine with a free prompt is told it with the earlier translation
import html, json, os, re, sys

import app_paths

sys.path[:0] = [app_paths.READER, app_paths.CORRECTIONS]
from text_corrections import patch as P  # noqa: E402

KEY = re.compile(r"^a(\d+)-(\d+):(\d+)(?:\.(\d+))?$")   # a sentence flag (".<n>", the page's Check Translations) counts as its paragraph


LANG = r"[a-z]{2,3}"                                 # a language as the page names it (data-v)


def md_file(folder, lang):
    """The Markdown of a language in this folder. The name comes from a page or an address anybody can write: it is a language's, and the file lies in the folder"""
    p = os.path.join(folder, str(lang) + ".md")
    if not re.fullmatch(LANG, str(lang)) or os.path.dirname(os.path.realpath(p)) != os.path.realpath(folder):
        raise ValueError("not a language of the file: %r" % (lang,))
    return p


def keys_of(s):
    return [k for k in dict.fromkeys(x.strip().split(".")[0] for x in (s or "").split(",")) if KEY.match(k)]


def buildinfo(text):
    m = re.search(r'<script type="application/json" id="buildinfo">(.*?)</script>', text, re.S)
    try:
        return json.loads(m.group(1)) if m else {}
    except ValueError:
        return {}


def _plain(h):
    h = re.sub(r'<span class="gl"[^>]*>\(.*?\)</span>', "", h, flags=re.S)       # term equivalents are not the text
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", "", h))).strip()


def paragraphs(page, keys, edits=""):
    """{"source", "langs", "engines", "paragraphs": [{"key", "flag", "texts": {lang: text}}]} for the flags found in the file; edits: what the page sent with them (the
    stamps: a paragraph that moved since is found, one that is gone is left out); flag: its key on the page that sent it"""
    text = open(page, encoding="utf-8").read()
    info = buildinfo(text)
    langs = list(dict.fromkeys(re.findall(r'<div class="v" data-v="([a-z]{2,3})"', text)))
    out = []
    import page_edits, reading_stamps
    flagged = page_edits.flags(edits) if edits else {}
    there = page_edits.placed(keys, flagged, reading_stamps.stamps(page))[0] if flagged else {k: k for k in keys}
    for flag, k in there.items():
        aid, p = k.split(":")
        m = re.search(r'<article[^>]*\bid="%s"[^>]*>(.*?)</article>' % re.escape(aid), text, re.S)
        if not m:
            continue
        texts = {}
        for v in re.finditer(r'<div class="v" data-v="([a-z]{2,3})"[^>]*>(.*?)</div>(?=<div class="v"|</article>|$)', m.group(1), re.S):
            e = re.search(r'<(p|li|h\d|pre)\b[^>]*\bdata-p="%s"[^>]*>(.*?)</\1>' % p, v.group(2), re.S)
            if e:
                texts[v.group(1)] = _plain(e.group(2))
        if texts:
            out.append({"key": k, "flag": flag, "texts": texts})
    return {"source": langs[0] if langs else "", "langs": langs, "engines": info.get("engines", []), "paragraphs": out}


def _articles(md):
    """[(section index, text index, first line, end line)] with build_reader.parse's rules"""
    out, si, ai, code, lines = [], -1, -1, False, md.split("\n")
    cur = None
    for i, line in enumerate(lines):
        if line.strip().startswith("```"):
            code = not code
        if not code and line.startswith("# "):
            si += 1; ai = -1; cur = None
            continue
        if not code and line.startswith("## "):
            if si < 0:
                si = 0
            ai += 1; cur = [si, ai, i + 1, i + 1]; out.append(cur)
            continue
        if cur is None:
            if not line.strip():
                continue
            if si < 0:
                si = 0
            ai += 1; cur = [si, ai, i, i]; out.append(cur)
        cur[3] = i + 1
    return lines, out


def blocks(md):
    """Every block of the text in order: [(key, block of blocks_of, first line, end line)]; the lines are None for a block that stands
    in the file otherwise than it is read (nothing is written there)"""
    from build_reader import parse
    from reader_page import blocks_of
    lines, arts = _articles(md)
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


def write(md, texts):
    """md with the block at each key of texts showing its text (Markdown; "": the block goes), or None when that would touch another block"""
    all_ = blocks(md)
    if set(texts) - {k for k, _, i, _ in all_ if i is not None}:
        return None
    lines, lists = md.split("\n"), {}
    for k, b, i, _ in all_:                           # a line taken out of a numbered list: the numbers after it move up, a gap would end the list
        if b.get("ol") and i is not None:
            lists.setdefault((k.split(":")[0], b["list"]), []).append((k, b["n"], i))
    for items in lists.values():
        if any(texts.get(k) == "" for k, _, _ in items):
            for n, (_, _, i) in enumerate((x for x in items if texts.get(x[0]) != ""), items[0][1]):
                lines[i] = re.sub(r"\d+", str(n), lines[i], count=1)
    for k, b, i, e in reversed(all_):                 # from the end: the lines of the ones still to come stay where they are
        t = texts.get(k)
        if t is None:
            continue
        if t:
            pre = re.match(r"\s*" + MARK.get(b["t"], ""), lines[i]).group(0)
            new = [lines[i]] + t.split("\n") + [lines[e - 1]] if b["t"] == "pre" else \
                  (pre + t.replace("\n", "\\\n" if b["t"] == "p" else " ")).split("\n")
        else:
            new = []
            if e < len(lines) and not lines[e].strip() and (i == 0 or not lines[i - 1].strip()):
                e += 1                                # the blank line after it
        lines[i:e] = new
    done = "\n".join(lines)
    want = [(texts.get(k), b["s"]) for k, b, _, _ in all_ if texts.get(k) != ""]
    now = [b["s"] for _, b, _, _ in blocks(done)]
    # an untouched block is as it was (the last line left of a numbered list is a paragraph "1. …"), a written one shows its text
    fits = lambda s, t, old: P.same_text(P.shown(s), P.shown(t)) if t else s == old or s.endswith(old)
    return done if len(now) == len(want) and all(fits(s, *w) for s, w in zip(now, want)) else None


def _noted(units, notes, src, l, engine, claude_host):
    """The units with a note, translated by the first engine that is told what was wrong -> {unit: text}; {} when it cannot or does not answer
    as asked: then they are translated as the others. units: {(key, sentence or None): (source, {language: the translation so far})}"""
    import translate_engines as E
    import translation_check as C
    mine = [u for u in units if u[0] in notes and l in units[u][1]]
    items = [{"id": str(i + 1), "source": units[u][0], "earlier": P.plain(units[u][1][l], True), "note": notes[u[0]]} for i, u in enumerate(mine)]
    if not items or not engine or engine == "apple":             # it takes no instructions
        return {}
    try:
        got = E.parse_reply(C._ask(engine, C.fix_prompt(src, l, items), claude_host), [x["id"] for x in items])
    except (E.EngineError, ValueError, OSError, KeyError, TypeError):
        return {}
    return {mine[int(i) - 1]: t.strip() for i, t in got.items() if t.strip()}


def _units(picked, src_md, mds, src, hand):
    """What is to be translated: a flagged paragraph whole, or, where the reader corrected some sentences of its translation, the others of it one by one -> (units,
    {language: [key]} that stay as the reader wrote them because their sentences do not stand beside the source's)"""
    from translation_check import _sentences
    units, kept = {}, {}
    for k, s in picked:
        for l, old in mds.items():
            by = hand.get((l, k), ())
            if by is None:                            # the whole translation is the reader's
                continue
            if not by:
                units.setdefault((k, None), (s, {}))[1][l] = old.get(k, ""); continue
            ss, ts = _sentences([src_md[k]], src)[0], _sentences([old[k]], l)[0]
            if len(ss) != len(ts) or not P.same(old[k], [P.shown(t) for t in ts]):
                kept.setdefault(l, []).append(k); continue
            for i, x in enumerate(ss):
                if i not in by:
                    units.setdefault((k, i), (P.plain(x), {}))[1][l] = ts[i]
    return units, kept


def splice(folder, keys, src, langs, engines, emit=lambda e: None, claude_host=None, notes=None, hand=None):
    """The flagged blocks of <src>.md translated again into each language of langs whose <lang>.md is in folder; each goes into the block with
    its key, also when another block reads the same. hand {(lang, key): the sentences the reader wrote, None: all}: they stay. -> number of paragraphs replaced. Raises
    RuntimeError if a paragraph can't be found or placed."""
    import translate_doc
    from translation_check import _sentences
    from youtube_source import _
    hand, notes = hand or {}, notes or {}
    rd = lambda l: open(md_file(folder, l), encoding="utf-8").read()
    all_ = {k: b for k, b, _x, _y in blocks(rd(src))}
    picked = []
    for k in keys:
        if k not in all_:
            raise RuntimeError("flagged paragraph %s is not in the file" % k)
        if all_[k]["t"] != "pre":                     # code is the same in every language
            picked.append((k, P.plain(all_[k]["s"], True)))
    langs = [l for l in langs if l != src and os.path.isfile(md_file(folder, l))]
    if not picked or not langs:
        return 0
    kw = {"claude": {"host": claude_host}} if claude_host is not None else {}
    olds = {l: {k: b["s"] for k, b, _x, _y in blocks(rd(l))} for l in langs}
    units, kept = _units(picked, {k: b["s"] for k, b in all_.items()}, olds, src, hand)
    told = {l: _noted(units, notes, src, l, (engines or [None])[0], claude_host) for l in langs}
    rest = [u for u, (_s, by) in units.items() if any(u not in told[l] for l in by)]
    result = translate_doc.translate_markdown("\n\n".join(units[u][0] for u in rest), src, langs, engines, emit, cache_path="off", **kw)[0] if rest else {}
    done = 0
    for l in langs:
        new = [x.strip() for x in result.get(l, "").split("\n\n") if x.strip()]
        if len(new) != len(rest):
            raise RuntimeError("the new translation into %s has %d paragraphs, not %d" % (l, len(new), len(rest)))
        t, old = rd(l), olds[l]
        got = {u: n for u, n in [*zip(rest, new), *told[l].items()] if l in units[u][1]}
        texts = {k: P.lead(old.get(k, "")) + n.replace("\\\n", "\n") for (k, i), n in got.items() if i is None}
        for k in dict.fromkeys(k for k, i in got if i is not None):
            ts = _sentences([old[k]], l)[0]
            texts[k] = P.put(old[k], ts, [{"t": "", "from": [n]} for n in range(len(ts))], {i: n for (x, i), n in got.items() if x == k})
        out = write(t, texts) if texts else t
        if out is None:
            bad = next((k for k in texts if write(t, {k: texts[k]}) is None), picked[0][0])
            raise RuntimeError("flagged paragraph %s could not be placed in %s" % (bad, l))
        done += len(texts)
        with open(md_file(folder, l), "w", encoding="utf-8") as f:
            f.write(out)
    if kept:
        emit({"event": "warning", "code": "flags_kept", "count": sum(map(len, kept.values())),
              "detail": _("Flagged, but not translated again, because you corrected the translation and its sentences do not stand beside those of the original: %s")
              % " · ".join("“%s”" % P.shown(olds[l][k])[:80] for l, ks in kept.items() for k in ks[:5])})
    return done


if __name__ == "__main__":
    if len(sys.argv) in (4, 5) and sys.argv[1] == "--paragraphs":
        print(json.dumps(paragraphs(sys.argv[2], keys_of(sys.argv[3]), *sys.argv[4:]), ensure_ascii=False))
    else:
        sys.exit("usage: retranslate.py --paragraphs <page.html> <keys> [the page's edits: JSON or its file]")
