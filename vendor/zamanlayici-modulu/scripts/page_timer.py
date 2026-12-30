"""page_timer.py - for a Python page builder: the timer module inlined into a page's <head> (the page core first, then its CSS, PageTimer
and its interface strings). Usage: sys.path.insert(0, "<skills>/zamanlayici-modulu/scripts"); import page_timer; page_timer.head()"""
import json, pathlib, re, sys

ASSETS = pathlib.Path(__file__).resolve().parents[1] / "assets"
# the page core (sayfa-cekirdegi) beside this skill: its head() comes first (texts, notices, light dismiss, panels, named keys)
sys.path.insert(0, str(ASSETS.parents[1] / "sayfa-cekirdegi" / "scripts"))
import page_core  # noqa: E402


def text_rows():
    """The interface strings [[en, tr, de]]"""
    return json.loads((ASSETS / "page-timer-text.json").read_text(encoding="utf-8"))


def version():
    """The module's version (VERSION)"""
    return (ASSETS.parent / "VERSION").read_text(encoding="utf-8").strip()


def head():
    """The page core's block, then <style> and <script> of the timer for a page's <head>; code comments left out, "</script" escaped"""
    js = "\n".join(l for l in (ASSETS / "page-timer.js").read_text(encoding="utf-8").split("\n") if not l.lstrip().startswith("//"))
    js += "\nif(!PageTimer.TEXT.length)PageTimer.TEXT.push.apply(PageTimer.TEXT," + json.dumps(text_rows(), ensure_ascii=False, separators=(",", ":")) + ");"
    js = re.sub(r"</(script)", r"<\\/\1", js, flags=re.I)
    css = re.sub(r"/\*.*?\*/", "", (ASSETS / "page-timer.css").read_text(encoding="utf-8"), flags=re.S)
    return page_core.head() + "<style data-page-timer>" + css + "</style><script data-page-timer>" + js + "</script>"
