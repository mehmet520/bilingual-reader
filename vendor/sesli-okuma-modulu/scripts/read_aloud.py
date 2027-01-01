"""read_aloud.py - for a Python page builder: the read-aloud module inlined into a page's <head> (the page core first, then its CSS, the words for formulas,
ReadAloud, its interface strings and the list of voices). Usage: sys.path.insert(0, "<skills>/sesli-okuma-modulu/scripts"); import read_aloud; read_aloud.head()"""
import json, pathlib, re, sys

ASSETS = pathlib.Path(__file__).resolve().parents[1] / "assets"
# the page core (sayfa-cekirdegi) beside this skill: its head() comes first (sentences, records, notices, named keys, the room at the bottom)
sys.path.insert(0, str(ASSETS.parents[1] / "sayfa-cekirdegi" / "scripts"))
import page_core  # noqa: E402

_read = lambda name: (ASSETS / name).read_text(encoding="utf-8")
_json = lambda name: json.dumps(json.loads(_read(name)), ensure_ascii=False, separators=(",", ":"))


def text_rows():
    """The interface strings [[en, tr, de]]"""
    return json.loads(_read("read-aloud-text.json"))


def version():
    """The module's version (VERSION)"""
    return (ASSETS.parent / "VERSION").read_text(encoding="utf-8").strip()


def head(math=True, frame=False):
    """The page core's block, then <style> and <script> of the module for a page's <head>; code comments left out, "</script" escaped.
    math=False: without the words for formulas (a page that has none); frame=True: with the framed shape for mark: 'frame'"""
    js = page_core.tight_js("\n".join(page_core.joined(ASSETS / f) for f in (["read-aloud-math.js"] if math else []) + (["read-aloud-frame.js"] if frame else []) + ["read-aloud.js"]))
    if math:
        js += "\nObject.assign(ReadAloudMath.WORDS," + _json("read-aloud-math.json") + ");"
    js += "\nif(!ReadAloud.TEXT.length)ReadAloud.TEXT.push.apply(ReadAloud.TEXT," + _json("read-aloud-text.json") + ");Object.assign(ReadAloud.VOICES," + _json("read-aloud-voices.json") + ");"
    js = re.sub(r"</(script)", r"<\\/\1", js, flags=re.I)
    css = page_core.tight_css(page_core.joined(ASSETS / "read-aloud.css"))
    return page_core.head() + "<style data-read-aloud>" + css + "</style><script data-read-aloud>" + js + "</script>"
