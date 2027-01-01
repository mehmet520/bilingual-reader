"""two_languages.py - for a Python page builder: the two-languages module inlined into a page's <head> (its CSS, TwoLanguages and its interface
strings). Usage: sys.path.insert(0, "<skills>/iki-dilli-duzen-modulu/scripts"); import two_languages; two_languages.head()"""
import json, pathlib, re, sys

ASSETS = pathlib.Path(__file__).resolve().parents[1] / "assets"
# the page core (sayfa-cekirdegi) beside this skill: its head() comes first (sentences, the place being read, texts, notices, keys)
sys.path.insert(0, str(ASSETS.parents[1] / "sayfa-cekirdegi" / "scripts"))
import page_core  # noqa: E402


def text_rows():
    """The interface strings [[en, tr, de]]"""
    return json.loads((ASSETS / "two-languages-text.json").read_text(encoding="utf-8"))


def version():
    """The module's version (VERSION)"""
    return (ASSETS.parent / "VERSION").read_text(encoding="utf-8").strip()


def head():
    """<style> and <script> for a page's <head>: code comments left out, "</script" escaped"""
    js = "\n".join(l for l in (ASSETS / "two-languages.js").read_text(encoding="utf-8").split("\n") if not l.lstrip().startswith("//"))
    js += "\nTwoLanguages.TEXT.push.apply(TwoLanguages.TEXT," + json.dumps(text_rows(), ensure_ascii=False, separators=(",", ":")) + ");"
    js = re.sub(r"</(script)", r"<\\/\1", js, flags=re.I)
    css = re.sub(r"/\*.*?\*/", "", (ASSETS / "two-languages.css").read_text(encoding="utf-8"), flags=re.S)
    return page_core.head() + "<style>" + css + "</style><script>" + js + "</script>"
