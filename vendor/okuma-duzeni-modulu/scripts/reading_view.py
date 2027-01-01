"""reading_view.py - for a Python page builder: the reading view module inlined into a page's <head> (its CSS, ReadingView and its
interface strings), the page core before it.
Usage: sys.path.insert(0, "<skills>/okuma-duzeni-modulu/scripts"); import reading_view; reading_view.head()"""
import json, pathlib, re, sys

ASSETS = pathlib.Path(__file__).resolve().parents[1] / "assets"
sys.path.insert(0, str(ASSETS.parents[1] / "sayfa-cekirdegi" / "scripts"))
import page_core  # noqa: E402


def text_rows():
    """The interface strings [[en, tr, de]]"""
    return json.loads((ASSETS / "reading-view-text.json").read_text(encoding="utf-8"))


def version():
    """The module's version (VERSION)"""
    return (ASSETS.parent / "VERSION").read_text(encoding="utf-8").strip()


def head():
    """<style> and <script> for a page's <head>: comment lines left out, "</script" escaped"""
    js = page_core.tight_js((ASSETS / "reading-view.js").read_text(encoding="utf-8"))
    js += "\nif(!ReadingView.TEXT.length)ReadingView.TEXT.push.apply(ReadingView.TEXT," + json.dumps(text_rows(), ensure_ascii=False, separators=(",", ":")) + ");"
    js = re.sub(r"</(script)", r"<\\/\1", js, flags=re.I)
    css = page_core.tight_css((ASSETS / "reading-view.css").read_text(encoding="utf-8"))
    return page_core.head() + "<style>" + css + "</style><script>" + js + "</script>"
