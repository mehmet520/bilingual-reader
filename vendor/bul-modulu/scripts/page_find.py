"""page_find.py - for a Python page builder: the find module inlined into a page's <head> (its CSS, PageFind
and its interface strings). Usage: sys.path.insert(0, "<skills>/bul-modulu/scripts"); import page_find; page_find.head()"""
import json, pathlib, re, sys

ASSETS = pathlib.Path(__file__).resolve().parents[1] / "assets"
# the page core (sayfa-cekirdegi) beside this skill: its head() comes first (texts, notices, dialogs, light dismiss, shortcuts)
sys.path.insert(0, str(ASSETS.parents[1] / "sayfa-cekirdegi" / "scripts"))
import page_core  # noqa: E402


def text_rows():
    """The interface strings [[en, tr, de]]"""
    return json.loads((ASSETS / "page-find-text.json").read_text(encoding="utf-8"))


def version():
    """The module's version (VERSION)"""
    return (ASSETS.parent / "VERSION").read_text(encoding="utf-8").strip()


def head():
    """<style> and <script> for a page's <head>: code comments left out, "</script" escaped"""
    js = page_core.tight_js((ASSETS / "page-find.js").read_text(encoding="utf-8"))
    js += "\nPageFind.TEXT.push.apply(PageFind.TEXT," + json.dumps(text_rows(), ensure_ascii=False, separators=(",", ":")) + ");"
    js = re.sub(r"</(script)", r"<\\/\1", js, flags=re.I)
    css = page_core.tight_css((ASSETS / "page-find.css").read_text(encoding="utf-8"))
    return page_core.head() + "<style>" + css + "</style><script>" + js + "</script>"
