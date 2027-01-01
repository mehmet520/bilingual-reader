"""page_print.py - for a Python page builder: the print module inlined into a page's <head> (its CSS, PagePrint
and its interface strings). Usage: sys.path.insert(0, "<skills>/yazdirma-modulu/scripts"); import page_print; page_print.head()"""
import json, pathlib, re, sys

ASSETS = pathlib.Path(__file__).resolve().parents[1] / "assets"
# the page core (sayfa-cekirdegi) beside this skill: its head() comes first (texts, notices, dialogs, light dismiss, shortcuts)
sys.path.insert(0, str(ASSETS.parents[1] / "sayfa-cekirdegi" / "scripts"))
import page_core  # noqa: E402


def text_rows():
    """The interface strings [[en, tr, de]]"""
    return json.loads((ASSETS / "page-print-text.json").read_text(encoding="utf-8"))


def version():
    """The module's version (VERSION)"""
    return (ASSETS.parent / "VERSION").read_text(encoding="utf-8").strip()


def head():
    """<style> and <script> for a page's <head>: code comments left out, "</script" escaped"""
    js = page_core.tight_js((ASSETS / "page-print.js").read_text(encoding="utf-8"))
    js += "\nPagePrint.TEXT.push.apply(PagePrint.TEXT," + json.dumps(text_rows(), ensure_ascii=False, separators=(",", ":")) + ");"
    js = re.sub(r"</(script)", r"<\\/\1", js, flags=re.I)
    css = page_core.tight_css((ASSETS / "page-print.css").read_text(encoding="utf-8"))
    return page_core.head() + "<style>" + css + "</style><script>" + js + "</script>"
