"""page_corrections.py - for a Python page builder: the corrections module inlined into a page's <head> (the page core first, then its CSS, scripts
and interface strings).
Usage: sys.path.insert(0, "<skills>/metin-duzeltme-modulu/scripts"); import page_corrections; page_corrections.head()
results(page folder) -> what the maker answered (src/corrections.json, written by text_corrections), for the page's cfg.result"""
import json, pathlib, re, sys

ASSETS = pathlib.Path(__file__).resolve().parents[1] / "assets"
sys.path.insert(0, str(ASSETS.parents[1] / "sayfa-cekirdegi" / "scripts"))
import page_core  # noqa: E402


def text_rows():
    """The interface strings [[en, tr, de]]"""
    return json.loads((ASSETS / "page-corrections-text.json").read_text(encoding="utf-8"))


def version():
    """The module's version (VERSION)"""
    return (ASSETS.parent / "VERSION").read_text(encoding="utf-8").strip()


def _js(name):
    return page_core.tight_js((ASSETS / name).read_text(encoding="utf-8"))


def head():
    """The page core's block, then <style> and <script> for a page's <head>; code comments left out, "</script" escaped"""
    js = _js("corrections-text.js") + "\n" + _js("page-corrections.js")
    js += "\nif(!PageCorrections.TEXT.length)PageCorrections.TEXT.push.apply(PageCorrections.TEXT," + json.dumps(text_rows(), ensure_ascii=False, separators=(",", ":")) + ");"
    js = re.sub(r"</(script)", r"<\\/\1", js, flags=re.I)
    css = page_core.tight_css((ASSETS / "page-corrections.css").read_text(encoding="utf-8"))
    return page_core.head() + "<style>" + css + "</style><script>" + js + "</script>"


def results(folder):
    """{id: {"state": "applied" | "declined", "why", "at"}} of a page's source folder; {} without the file"""
    f = pathlib.Path(folder) / "src" / "corrections.json"
    try:
        d = json.loads(f.read_text(encoding="utf-8"))
    except OSError:
        return {}
    r = d.get("results") if isinstance(d, dict) else None
    return r if isinstance(r, dict) else {}
