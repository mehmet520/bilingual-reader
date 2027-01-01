"""folder_document.py - for a Python page builder: the folder document module inlined into a page's <head> (the folder choice module with the page core first,
then its CSS, the files of FILES in this order and its interface strings).
Usage: sys.path.insert(0, "<skills>/klasordeki-belge-modulu/scripts"); import folder_document; folder_document.head()"""
import json, pathlib, re, sys

ASSETS = pathlib.Path(__file__).resolve().parents[1] / "assets"
# the folder choice module beside this skill: its head() comes first and brings the page core (texts, notices, dialogs, records)
sys.path.insert(0, str(ASSETS.parents[1] / "klasor-secimi-modulu" / "scripts"))
import folder_choice  # noqa: E402
import page_core  # noqa: E402

FILES = ("document-merge.js", "document-text.js", "document-marks.js", "document-formats.js", "folder-search.js", "folder-document.js", "page-backup.js",
         "saved-files.js")


def text_rows():
    """The interface strings [[en, tr, de]]"""
    return json.loads((ASSETS / "folder-document-text.json").read_text(encoding="utf-8"))


def version():
    """The module's version (VERSION)"""
    return (ASSETS.parent / "VERSION").read_text(encoding="utf-8").strip()


def head(folder=True):
    """<style> and <script> for a page's <head>: code comments left out, "</script" escaped. folder=False: the page brings the folder choice module itself
    (another module's head() did); the page core comes with it. Several heads in one page: page_core.dedupe() keeps the first of each module"""
    js = page_core.tight_js("\n".join((ASSETS / f).read_text(encoding="utf-8") for f in FILES))
    js += "\nFolderDocument.VERSION = FolderDocument.version = " + json.dumps(version()) + ";"
    js += "\nFolderDocument.TEXT.push.apply(FolderDocument.TEXT," + json.dumps(text_rows(), ensure_ascii=False, separators=(",", ":")) + ");"
    js = re.sub(r"</(script)", r"<\\/\1", js, flags=re.I)
    css = page_core.tight_css((ASSETS / "folder-document.css").read_text(encoding="utf-8"))
    return (folder_choice.head() if folder else "") + page_core.marked("folder-document", version(), "<style>" + css + "</style><script>" + js + "</script>")
