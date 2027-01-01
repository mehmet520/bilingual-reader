"""folder_choice.py - for a Python page builder: the folder choice module inlined into a page's <head> (its CSS, FolderChoice and
its interface strings). Usage: sys.path.insert(0, "<skills>/klasor-secimi-modulu/scripts"); import folder_choice; folder_choice.head()"""
import json, pathlib, re, sys

ASSETS = pathlib.Path(__file__).resolve().parents[1] / "assets"
# the page core (sayfa-cekirdegi) beside this skill: its head() comes first (texts, notices, dialogs, light dismiss, shortcuts)
sys.path.insert(0, str(ASSETS.parents[1] / "sayfa-cekirdegi" / "scripts"))
import page_core  # noqa: E402



def version():
    """The module's version (its VERSION file)"""
    return (ASSETS.parent / "VERSION").read_text(encoding="utf-8").strip()


def text_rows():
    """The interface strings [[en, tr, de]]"""
    return json.loads((ASSETS / "folder-choice-text.json").read_text(encoding="utf-8"))


def head():
    """<style> and <script> for a page's <head>: code comments left out, "</script" escaped"""
    js = "\n".join(l for f in ("folder-choice.js", "chosen-folder.js") for l in (ASSETS / f).read_text(encoding="utf-8").split("\n") if not l.lstrip().startswith("//"))
    js += "\nFolderChoice.TEXT.push.apply(FolderChoice.TEXT," + json.dumps(text_rows(), ensure_ascii=False, separators=(",", ":")) + ");"
    js = re.sub(r"</(script)", r"<\\/\1", js, flags=re.I)
    css = re.sub(r"/\*.*?\*/", "", (ASSETS / "folder-choice.css").read_text(encoding="utf-8"), flags=re.S)
    return page_core.head() + "<style>" + css + "</style><script>" + js + "</script>"
