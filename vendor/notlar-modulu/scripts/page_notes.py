"""page_notes.py - for a Python page builder: the notes module inlined into a page's <head> (the page core first, then its CSS, the
notes file NotesDoc, the place notes PageNotes and/or the scratch pad PageScratch, and its interface strings).
Usage: sys.path.insert(0, "<skills>/notlar-modulu/scripts"); import page_notes; page_notes.head()   # or head(parts=("scratch",))"""
import json, pathlib, re, sys

ASSETS = pathlib.Path(__file__).resolve().parents[1] / "assets"
# the page core (sayfa-cekirdegi) beside this skill: its head() comes first (texts, notices, dialogs, light dismiss, shortcuts)
sys.path.insert(0, str(ASSETS.parents[1] / "sayfa-cekirdegi" / "scripts"))
import page_core  # noqa: E402


def text_rows():
    """The interface strings [[en, tr, de]]"""
    return json.loads((ASSETS / "page-notes-text.json").read_text(encoding="utf-8"))


def version():
    """The module's version (VERSION)"""
    return (ASSETS.parent / "VERSION").read_text(encoding="utf-8").strip()


def _js(name):
    return "\n".join(l for l in (ASSETS / name).read_text(encoding="utf-8").split("\n") if not l.lstrip().startswith("//"))


def head(parts=("notes", "scratch")):
    """The page core's block, then <style> and <script> for a page's <head>: the notes file (NotesDoc) and the parts asked for:
    "notes" (the place notes, PageNotes) and "scratch" (the scratch pad, PageScratch); code comments left out, "</script" escaped"""
    js = _js("notes-doc.js")
    js += "\nif(!NotesDoc.TEXT.length)NotesDoc.TEXT.push.apply(NotesDoc.TEXT," + json.dumps(text_rows(), ensure_ascii=False, separators=(",", ":")) + ");"
    if "notes" in parts:
        js += "\n" + _js("page-notes.js")
    if "scratch" in parts:
        js += "\n" + _js("page-scratch.js")
    js = re.sub(r"</(script)", r"<\\/\1", js, flags=re.I)
    css = re.sub(r"/\*.*?\*/", "", (ASSETS / "page-notes.css").read_text(encoding="utf-8"), flags=re.S)
    return page_core.head() + "<style>" + css + "</style><script>" + js + "</script>"
