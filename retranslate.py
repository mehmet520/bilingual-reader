# retranslate.py - flagged paragraphs of a reading file translated again (the page's ⋯ More > Translation Issues >
# Retranslate in Bilingual Reader, or a copy saved with its flags). A flag names a paragraph as "<article id>:<data-p>"
# (reader_page.py flagKey: article a<section>-<text>, data-p = the block's index in blocks_of). Only those blocks are
# translated again, with the chosen engines and without the translation cache (the cache would give the flagged
# translation back); every other paragraph and its recorded audio stay as they are (rebuild_file.rebuild, old_audio).
#   python3 retranslate.py --paragraphs <page.html> <a0-0:2,a0-1:5>   -> JSON: source language, languages, engines, paragraphs
#   splice(folder, keys, src, langs, engines, emit, claude_host)        -> folder's <lang>.md with the new translations
import html, json, os, re, sys

import app_paths

sys.path.insert(0, app_paths.READER)

KEY = re.compile(r"^a(\d+)-(\d+):(\d+)(?:\.(\d+))?$")   # a sentence flag (".<n>", the page's Check Translations) counts as its paragraph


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


def paragraphs(page, keys):
    """{"source", "langs", "engines", "paragraphs": [{"key", "texts": {lang: text}}]} for the flags found on the page"""
    text = open(page, encoding="utf-8").read()
    info = buildinfo(text)
    langs = list(dict.fromkeys(re.findall(r'<div class="v" data-v="([a-z]{2,3})"', text)))
    out = []
    for k in keys:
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
            out.append({"key": k, "texts": texts})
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


def _block(md, si, ai, p):
    from build_reader import parse
    from reader_page import blocks_of
    secs = parse(md)
    b = blocks_of("\n".join(secs[si][1][ai][1]))
    return b[p]


def _replace(md, si, ai, old, new):
    """The block's line in text si/ai: its text after the Markdown prefix (### , - , 1. , > ) is replaced"""
    lines, arts = _articles(md)
    art = next((a for a in arts if a[0] == si and a[1] == ai), None)
    if not art:
        return None
    for i in range(art[2], art[3]):
        m = re.match(r"^(\s*(?:#{1,6}\s+|[-*+]\s+|\d{1,3}[.)]\s+|>\s*)?)(.*?)(\\?)\s*$", lines[i])
        if m and m.group(2).strip() == old.strip():
            lines[i] = m.group(1) + new + m.group(3)
            return "\n".join(lines)
    return None


def splice(folder, keys, src, langs, engines, emit=lambda e: None, claude_host=None):
    """The flagged blocks of <src>.md translated again into each language of langs whose <lang>.md is in folder.
    -> number of paragraphs replaced. Raises RuntimeError if a paragraph can't be found or placed."""
    import translate_doc
    with open(os.path.join(folder, src + ".md"), encoding="utf-8") as f:
        md = f.read()
    picked = []
    for k in keys:
        a, b, p = map(int, KEY.match(k).groups()[:3])
        try:
            blk = _block(md, a, b, p)
        except (IndexError, KeyError):
            raise RuntimeError("flagged paragraph %s is not in the file" % k)
        picked.append((a, b, p, blk))
    langs = [l for l in langs if l != src and os.path.isfile(os.path.join(folder, l + ".md"))]
    if not picked or not langs:
        return 0
    mini = "\n\n".join(b["s"].replace("\n", " ") for _, _, _, b in picked)
    kw = {"claude": {"host": claude_host}} if claude_host is not None else {}
    result, _report = translate_doc.translate_markdown(mini, src, langs, engines, emit, cache_path="off", **kw)
    done = 0
    for l in langs:
        new = [x.strip() for x in result.get(l, "").split("\n\n") if x.strip()]
        if len(new) != len(picked):
            raise RuntimeError("the new translation into %s has %d paragraphs, not %d" % (l, len(new), len(picked)))
        p_md = os.path.join(folder, l + ".md")
        with open(p_md, encoding="utf-8") as f:
            t = f.read()
        for (a, b, p, _), n in zip(picked, new):
            old = _block(t, a, b, p)["s"]
            t2 = _replace(t, a, b, old, n)
            if t2 is None:
                raise RuntimeError("flagged paragraph a%d-%d:%d could not be placed in %s" % (a, b, p, l))
            t = t2; done += 1
        with open(p_md, "w", encoding="utf-8") as f:
            f.write(t)
    return done


if __name__ == "__main__":
    if len(sys.argv) == 4 and sys.argv[1] == "--paragraphs":
        print(json.dumps(paragraphs(sys.argv[2], keys_of(sys.argv[3])), ensure_ascii=False))
    else:
        sys.exit("usage: retranslate.py --paragraphs <page.html> <keys>")
