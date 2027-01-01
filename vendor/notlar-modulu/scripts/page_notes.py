"""page_notes.py - for a Python page builder: the notes module inlined into a page's <head> (the Saving and Backup module with the Where to Save module and
the page core first, then its CSS, the notes file NotesFile, the place notes PageNotes and/or the scratch pad PageScratch, and its interface strings).
Usage: sys.path.insert(0, "<skills>/notlar-modulu/scripts"); import page_notes; page_notes.head()   # or head(parts=("scratch",))"""
import json, pathlib, re, sys

ASSETS = pathlib.Path(__file__).resolve().parents[1] / "assets"
# the page core (sayfa-cekirdegi) beside this skill: its head() comes first (texts, notices, dialogs, light dismiss, shortcuts)
sys.path.insert(0, str(ASSETS.parents[1] / "sayfa-cekirdegi" / "scripts"))
# the Saving and Backup module beside this skill keeps the notes file; its head() brings the Where to Save module
sys.path.insert(0, str(ASSETS.parents[1] / "klasordeki-belge-modulu" / "scripts"))
import page_core, folder_document  # noqa: E401,E402


def text_rows():
    """The interface strings [[en, tr, de]]"""
    return json.loads((ASSETS / "page-notes-text.json").read_text(encoding="utf-8"))


def version():
    """The module's version (VERSION)"""
    return (ASSETS.parent / "VERSION").read_text(encoding="utf-8").strip()


def _js(name):
    return page_core.tight_js((ASSETS / name).read_text(encoding="utf-8"))


def head(parts=("notes", "scratch")):
    """The modules it is built on, then <style> and <script> for a page's <head>: the notes file (NotesFile) and the parts asked for:
    "notes" (the place notes, PageNotes) and "scratch" (the scratch pad, PageScratch); code comments left out, "</script" escaped"""
    js = _js("notes-file.js")
    # NotesDoc: two functions the study page's engine still asks for under this name (answers.js, shared.js), until it uses DocumentMerge
    js += "\nvar NotesDoc={hash:DocumentMerge.hash,version:DocumentMerge.version};"
    js += "\nif(!NotesFile.TEXT.length)NotesFile.TEXT.push.apply(NotesFile.TEXT," + json.dumps(text_rows(), ensure_ascii=False, separators=(",", ":")) + ");"
    if "notes" in parts:
        js += "\n" + _js("page-notes.js")
    if "scratch" in parts:
        js += "\n" + _js("page-scratch.js")
    js = re.sub(r"</(script)", r"<\\/\1", js, flags=re.I)
    css = page_core.tight_css((ASSETS / "page-notes.css").read_text(encoding="utf-8"))
    return page_core.dedupe(folder_document.head()) + "<style>" + css + "</style><script>" + js + "</script>"
