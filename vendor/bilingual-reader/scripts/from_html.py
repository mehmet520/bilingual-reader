# Rebuilds the source folder from a reading file (the source .md and meta.json are not kept, the HTML is the original):
# <folder>/<lang>.md (every language of the page) + meta.json -> input of build_reader.py (add a language, add audio, fix the
# text and rebuild). The Bilingual Reader app does the same when a reading file is given to it (make_reader.py).
# Each language's text goes through pandoc (HTML -> GitHub Markdown); term equivalents added at build time are dropped in
# en/de/tr, terms written in other languages stay as {{..}} marks. Measured on two files: the rebuilt page's language blocks
# equal the original.
# Usage: python3 from_html.py <reading-file.html> <folder>   ->  then: build_reader.py <folder> --out-dir <the html's folder>
import html, json, os, pathlib, re, shutil, subprocess, sys, tempfile

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from reader_messages import msg  # noqa: E402

LANG_BLOCK = re.compile(r'<div class="v" data-v="([a-z]{2,3})"[^>]*>(.*?)</div>', re.S)
PART = re.compile(r'<section class="module"[^>]*>\s*<h[12][^>]*>(.*?)</h[12]>|<article class="item"[^>]*>\s*<h[23]>(.*?)</h[23]>(.*?)</article>', re.S)
TERM = re.compile(r' ?<span class="gl"[^>]*>\((?:[^<]|<span[^>]*>[^<]*</span>)*\)</span>')


def pandoc():
    """pandoc: READER_PANDOC (the app passes its own find), else Homebrew or the PATH"""
    for p in (os.environ.get("READER_PANDOC"), "/opt/homebrew/bin/pandoc", "/usr/local/bin/pandoc", shutil.which("pandoc")):
        if p and os.access(p, os.X_OK):
            return p
    return None


def is_reading_file(path):
    """True for a page made by build_reader.py (its language blocks)"""
    try:
        with open(path, encoding="utf-8", errors="replace") as f:
            return LANG_BLOCK.search(f.read(2_000_000)) is not None
    except OSError:
        return False


def term_mark(m):
    """<span class="gl">(<span lang="en">a</span> – <span lang="tr">b</span>)</span> -> {{en:a|tr:b}}"""
    parts = re.findall(r'<span lang="([a-z]{2})">([^<]*)</span>', m.group(0))
    return (" " if m.group(0).startswith(" ") else "") + "{{" + "|".join("%s:%s" % (d, s) for d, s in parts) + "}}"


def old_levels(s):
    """A page with data-h (headings h4 from ###): back to the older levels this file reads (bold line h4, ### h5, #### h6)"""
    s = re.sub(r'<h([3-6]) class="sub" data-h="b"([^>]*)>(.*?)</h\1>', r'<p\2><strong>\3</strong></p>', s, flags=re.S)
    return re.sub(r'<h([3-6]) class="sub" data-h="(\d)"([^>]*)>(.*?)</h\1>',
                  lambda m: '<h%d class="sub"%s>%s</h%d>' % (min(int(m.group(2)) + 2, 6), m.group(3), m.group(4), min(int(m.group(2)) + 2, 6)), s, flags=re.S)


def languages_md(src, out):
    """Every language of the page -> out/<lang>.md, in the page's order; returns the languages"""
    pd = pandoc()
    if not pd:
        raise RuntimeError(msg("pandoc is missing (needed to read a reading file)"))
    text = re.sub(r"<script\b.*?</script>|<style\b.*?</style>", "", src.read_text(encoding="utf-8"), flags=re.S)
    parts, langs = [], []
    for m in PART.finditer(text):
        if m.group(1) is not None:
            parts.append(("<h1>%s</h1>" % m.group(1), {}))
            continue
        v = {l: old_levels(TERM.sub("" if l in ("en", "de", "tr") else term_mark, inner)) for l, inner in LANG_BLOCK.findall(m.group(3))}
        langs += [x for x in v if x not in langs]
        parts.append(("<h2>%s</h2>" % m.group(2), v))
    if not langs:
        raise RuntimeError(msg("no language found in the reading file"))
    with tempfile.TemporaryDirectory() as td:
        for l in langs:
            h = os.path.join(td, l + ".html")
            with open(h, "w", encoding="utf-8") as f:
                f.write("<html><body>" + "".join(b + v.get(l, "") for b, v in parts) + "</body></html>")
            dest = out / f"{l}.md"
            r = subprocess.run([pd, h, "-f", "html", "-t", "gfm-raw_html", "-o", str(dest), "--wrap", "none"], cwd=td,
                               capture_output=True, text=True, timeout=600)
            if r.returncode:
                raise RuntimeError((r.stderr or "pandoc").strip().splitlines()[-1][:200])
            md = re.sub(r"\\([\\`*_{}\[\]()#+\-.!|<>~\"'$&])", r"\1", dest.read_text(encoding="utf-8"))   # pandoc's escapes
            lines, code = [], False
            for s in md.split("\n"):                         # headings inside a text: as build_reader.py writes them
                if s.startswith("```"):
                    code = not code
                h4 = None if code else re.match(r"(#{4,6}) (.*)", s)
                lines.append(s if not h4 else ("**%s**" % h4.group(2) if len(h4.group(1)) == 4 else "#" * (len(h4.group(1)) - 2) + " " + h4.group(2)))
            dest.write_text("\n".join(lines), encoding="utf-8")
    return langs


def meta_of(text, stem):
    title = html.unescape(re.search(r"<title>(.*?)</title>", text, re.S).group(1))
    sl = re.search(r'<div class="v" data-v="([a-z]{2,3})"', text).group(1)
    meta = {"title": title, "source_lang": sl, "name": stem}
    foot = re.findall(r'<p class="muted"(?: id="src-top")?>(.*?)</p>', text, re.S)
    if '<p class="muted" id="src-top">' in text:
        meta["source_at"] = "top"                         # the source line under the title (build_reader.py)
    foot = next((f for f in reversed(foot) if "Translations:" in f or "Source" in f or f.startswith(("Web:", "YouTube:"))), "")
    note = []
    for part in foot.split(" · "):
        m = re.match(r'Source: <a href="([^"]+)"', part)
        if m:
            meta["source_url"] = html.unescape(m.group(1))
        elif part.strip() and not re.sub(r"<[^>]+>", "", part).strip().startswith("Translations:"):
            note.append(html.unescape(re.sub(r"<[^>]+>", "", part)).strip())
    if note:
        meta["footer"] = " · ".join(note)
    # how the page was made (build_reader.py's buildinfo); an older page: its languages and the recorded audio (audmap)
    m = re.search(r'<script type="application/json" id="buildinfo">(.*?)</script>', text, re.S)
    try:
        meta["settings"] = json.loads(m.group(1)) if m else None
        if meta["settings"]:
            meta["settings"].pop("flags", None)          # a copy's flags (Save Copy with Flags…) are not part of the rebuilt page
            meta["settings"].pop("edits", None)          # and its sentence edits (Save Copy with Changes…): applied, not kept
    except ValueError:
        meta["settings"] = None
    if not meta["settings"]:
        langs = list(dict.fromkeys(re.findall(r'<div class="v" data-v="([a-z]{2,3})"', text)))
        m = re.search(r'<script type="application/json" id="audmap">(.*?)</script>', text, re.S)
        try:
            amap = json.loads(m.group(1)) if m else {}
        except ValueError:
            amap = {}
        voices = {l: v.get("voice", "") for l, v in amap.items() if isinstance(v, dict) and l in langs}
        meta["settings"] = {"langs": langs, "audio": ("microsoft" if any(v.endswith("Neural") for v in voices.values()) else "mac")
                            if voices else "none", "audio_langs": list(voices), "voices": voices,
                            "terms": '<span class="gl"' in text}   # term equivalents in the text: built with terms
    return meta


def ayah_back(text, lang, md):
    """Writes the verse mark hidden in the page (<p data-ayah="13:28">) back to the start of the .md paragraph: [13:28] ..."""
    m = re.search(rf'<div class="v" data-v="{lang}"[^>]*>(.*?)</div>', text, re.S)
    marks = re.findall(r'<p data-p="\d+" data-ayah="([\w:,-]+)">(.*?)</p>', m.group(1), re.S) if m else []
    if not marks:
        return
    lines = md.read_text().splitlines()
    for spec, inner in marks:
        # The whole text first, else the first 20 letters; a line already marked is skipped (two paragraphs may start alike)
        full = re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", "", inner))).strip()
        free = [i for i, ln in enumerate(lines) if ln.strip() and not ln.lstrip().startswith("[")]
        hit = next((i for i in free if lines[i].strip() == full), None)
        if hit is None:
            hit = next((i for i in free if full and lines[i].strip().startswith(full[:20])), None)
        if hit is not None:
            lines[hit] = f"[{spec}] " + lines[hit].strip()
    md.write_text("\n".join(lines) + "\n")


def extract(src, out):
    """reading file -> out/<lang>.md for every language + out/meta.json; returns (languages, meta)"""
    src, out = pathlib.Path(src).expanduser().resolve(), pathlib.Path(out).expanduser().resolve()
    text = src.read_text(encoding="utf-8")
    out.mkdir(parents=True, exist_ok=True)
    langs = languages_md(src, out)
    for l in langs:
        ayah_back(text, l, out / f"{l}.md")
    meta = meta_of(text, src.stem)
    (out / "meta.json").write_text(json.dumps(meta, ensure_ascii=False, indent=1))
    return langs, meta


def main():
    if len(sys.argv) != 3:
        sys.exit(msg("usage: from_html.py <reading-file.html> <folder>"))
    try:
        langs, _ = extract(sys.argv[1], sys.argv[2])
    except (RuntimeError, OSError, AttributeError) as e:
        sys.exit(msg("could not extract: %s") % e)
    print(f"{pathlib.Path(sys.argv[2]).expanduser().resolve()}: meta.json, {', '.join(l + '.md' for l in langs)}")


if __name__ == "__main__":
    main()
