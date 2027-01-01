"""page_core.py - the page core (sayfa-cekirdegi) for a Python page builder: its CSS, Floating UI (MIT, the popover's placement),
PageCore and its strings inlined into a page's <head>. Every shared page module's head() puts head() of the core first, so a host calls only the modules it wants; the core block
carries one marker, and dedupe(html) keeps the first block of a page whose builder joined several heads (a second copy that stays is
harmless: the script keeps the first PageCore).
Usage: sys.path.insert(0, "<skills>/sayfa-cekirdegi/scripts"); import page_core; page_core.head()
Command line, for a script or a style that stands in parts (script()):
  page_core.py join <entry file>             the whole text, as it goes into a page (for a page built without Python)
  page_core.py parts <entry file>            the same line by line: [[file, number of the line, text], …] as JSON (check_script.mjs)
  page_core.py where <page.html> <line>      the file and the line a line of a built page comes from: the browser's console names the line of the page"""
import json, pathlib, re, sys

ASSETS = pathlib.Path(__file__).resolve().parents[1] / "assets"
MARK = "page-core"


PART = re.compile(r"^\s*(?://|/\*) @part (\S+)")


def parts(entry):
    """The lines of a script or a style whose topics stand in files of their own: [(file, number of the line, text)]. The entry file names each part where it belongs, a comment line
    "// @part page-quiz/score.js  what it is" (in a style "/* @part … */"); the lines of the part come in its place, so all parts share the scope they are put in. The parts stand in the
    folder with the entry's name; one that is named twice, is missing, or stands there without being named is an error"""
    entry = pathlib.Path(entry)
    out, used = [], []
    for n, line in enumerate(entry.read_text(encoding="utf-8").split("\n"), 1):
        m = PART.match(line)
        if not m:
            out.append((entry, n, line))
            continue
        f = entry.parent / m.group(1)
        if f in used or not f.is_file():
            raise ValueError("%s:%d: the part %s %s" % (entry, n, m.group(1), "is named twice" if f in used else "is missing"))
        used.append(f)
        out += [(f, i, x) for i, x in enumerate(f.read_text(encoding="utf-8").rstrip("\n").split("\n"), 1)]
    left = sorted(set((entry.parent / entry.stem).rglob("*" + entry.suffix)) - set(used))
    if left:
        raise ValueError("%s names no part %s" % (entry, ", ".join(str(f.relative_to(entry.parent)) for f in left)))
    return out


def joined(entry):
    """The whole text of a script or a style, its parts in their places"""
    return "\n".join(x for _, _, x in parts(entry))


def tight_js(js):
    """JavaScript for a page: without comment lines and the formatter's spaces at the start of a line (a text over several lines would lose them: write it with \\n)"""
    return "\n".join(s for s in map(str.strip, js.split("\n")) if s and not s.startswith("//"))


def tight_css(css):
    """CSS for a page: without comments, empty lines and the formatter's spaces at the start of a line"""
    return "\n".join(s for s in map(str.strip, re.sub(r"/\*.*?\*/", "", css, flags=re.S).split("\n")) if s)


def text_rows():
    """The core's interface strings [[en, tr, de]]"""
    return json.loads((ASSETS / "page-core-text.json").read_text(encoding="utf-8"))


def version():
    """The core's version (VERSION)"""
    return (ASSETS.parent / "VERSION").read_text(encoding="utf-8").strip()


def head():
    """<style> and <script> of the core, between the markers <!--page-core v…--> and <!--/page-core-->"""
    # Floating UI (MIT, the popover's placement) first, with its licence line; then the core without its comment lines
    js = (ASSETS / "floating-ui.min.js").read_text(encoding="utf-8").strip() + "\n"
    # then its further parts, each in a file of its own (assets/page-<name>.js), which add to PageCore; the data a part needs stands in page-<name>.json
    # and comes before it as PageCore.DATA["page-<name>"]
    for f in [ASSETS / "page-core.js"] + sorted(f for f in ASSETS.glob("page-*.js") if f.name != "page-core.js"):
        if f.with_suffix(".json").exists():
            js += "(PageCore.DATA=PageCore.DATA||{})[%s]=%s;\n" % (json.dumps(f.stem), json.dumps(json.loads(f.with_suffix(".json").read_text(encoding="utf-8")), ensure_ascii=False, separators=(",", ":")))
        js += tight_js(joined(f)) + "\n"
    js += "\nif(!PageCore.TEXT.length)PageCore.TEXT.push.apply(PageCore.TEXT," + json.dumps(text_rows(), ensure_ascii=False, separators=(",", ":")) + ");"
    js = re.sub(r"</(script)", r"<\\/\1", js, flags=re.I)
    css = "".join(joined(f) + "\n" for f in [ASSETS / "page-core.css"] + sorted(f for f in ASSETS.glob("page-*.css") if f.name != "page-core.css"))
    css = tight_css(css)
    return "<!--%s v%s--><style data-page-core>%s</style><script data-page-core>%s</script><!--/%s-->" % (MARK, version(), css, js, MARK)


def dedupe(html):
    """A page with several blocks of one shared module (each module's head() brings the core, and the modules it is built on, once more): the first of
    each stays, the others go. A block stands between <!--name v…--> and <!--/name--> (marked())"""
    pat = re.compile(r"<!--([a-z][a-z-]*) v[^>]*-->.*?<!--/\1-->", re.S)
    seen = set()

    def keep(m):
        if m.group(1) in seen:
            return ""
        seen.add(m.group(1))
        return m.group(0)
    return pat.sub(keep, html)


def marked(name, version, own):
    """A module's own block with the marks dedupe() looks for: for a module that other modules bring into the page"""
    return "<!--%s v%s-->%s<!--/%s-->" % (name, version, own, name)


def where(page, line, root=None):
    """Where a line of a built page comes from: [(file, line)], the best first. The page has the scripts without comments and indentation, so the lines around it are looked for in every
    script and style of the modules, the reading page and the study page (root: the folder with them, default this one's)"""
    root = pathlib.Path(root or ASSETS.parents[1])
    text = [x.strip() for x in pathlib.Path(page).read_text(encoding="utf-8").split("\n")]
    i = line - 1
    # the first line of a <script> has the tag before it
    near = {k: re.sub(r"^.*<(?:script|style)\b[^>]*>", "", text[i + k]) for k in range(-4, 5) if 0 <= i + k < len(text) and text[i + k]}
    found = []
    for f in sorted({*root.glob("*/assets/**/*.js"), *root.glob("*/assets/**/*.css"), *root.glob("calisma-sayfasi/scripts/*.js"), *root.glob("calisma-sayfasi/scripts/*.css")}):
        lines = [(n, x.strip()) for n, x in enumerate(f.read_text(encoding="utf-8").split("\n"), 1) if x.strip() and not x.strip().startswith("//")]
        for k, (n, x) in enumerate(lines):
            if x == near.get(0):
                same = sum(1 for d, t in near.items() if 0 <= k + d < len(lines) and lines[k + d][1] == t)
                found.append((same, f, n))
    best = max((x[0] for x in found), default=0)
    return [(f, n) for same, f, n in found if same == best]


def module_head(own):
    """For a module's head(): the core first, then the module's own <style><script>"""
    return head() + own


if __name__ == "__main__":
    a = sys.argv[1:]
    if len(a) == 2 and a[0] == "join":
        print(joined(a[1]))
    elif len(a) == 2 and a[0] == "parts":
        print(json.dumps([[str(f), n, x] for f, n, x in parts(a[1])], ensure_ascii=False))
    elif len(a) == 3 and a[0] == "where" and a[2].isdigit():
        got = where(a[1], int(a[2]))
        print("\n".join("%s:%d" % x for x in got) or "no script has this line")
        sys.exit(0 if got else 1)
    else:
        raise SystemExit(__doc__)
