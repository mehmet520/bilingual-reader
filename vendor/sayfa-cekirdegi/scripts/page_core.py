"""page_core.py - the page core (sayfa-cekirdegi) for a Python page builder: its CSS, Floating UI (MIT, the popover's placement),
PageCore and its strings inlined into a page's <head>. Every shared page module's head() puts head() of the core first, so a host calls only the modules it wants; the core block
carries one marker, and dedupe(html) keeps the first block of a page whose builder joined several heads (a second copy that stays is
harmless: the script keeps the first PageCore).
Usage: sys.path.insert(0, "<skills>/sayfa-cekirdegi/scripts"); import page_core; page_core.head()"""
import json, pathlib, re

ASSETS = pathlib.Path(__file__).resolve().parents[1] / "assets"
MARK = "page-core"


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
        js += "\n".join(l for l in f.read_text(encoding="utf-8").split("\n") if not l.lstrip().startswith("//")) + "\n"
    js += "\nif(!PageCore.TEXT.length)PageCore.TEXT.push.apply(PageCore.TEXT," + json.dumps(text_rows(), ensure_ascii=False, separators=(",", ":")) + ");"
    js = re.sub(r"</(script)", r"<\\/\1", js, flags=re.I)
    css = "".join(f.read_text(encoding="utf-8") for f in [ASSETS / "page-core.css"] + sorted(f for f in ASSETS.glob("page-*.css") if f.name != "page-core.css"))
    css = re.sub(r"/\*.*?\*/", "", css, flags=re.S)
    return "<!--%s v%s--><style data-page-core>%s</style><script data-page-core>%s</script><!--/%s-->" % (MARK, version(), css, js, MARK)


def dedupe(html):
    """A page with several core blocks (each module's head() brings one): the first stays, the others go"""
    pat = re.compile(r"<!--%s v[^>]*-->.*?<!--/%s-->" % (MARK, MARK), re.S)
    seen = [False]

    def keep(m):
        if seen[0]:
            return ""
        seen[0] = True
        return m.group(0)
    return pat.sub(keep, html)


def module_head(own):
    """For a module's head(): the core first, then the module's own <style><script>"""
    return head() + own
