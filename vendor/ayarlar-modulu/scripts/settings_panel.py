"""settings_panel.py - for a Python page builder: the settings module (settings window and notices) inlined into a page's <head>
(its CSS, SettingsPanel and its interface strings). Usage: sys.path.insert(0, "<skills>/ayarlar-modulu/scripts");
import settings_panel; settings_panel.head()"""
import json, pathlib, re, sys

ASSETS = pathlib.Path(__file__).resolve().parents[1] / "assets"
# the page core (sayfa-cekirdegi) beside this skill: its head() comes first (notices, dialogs, shortcuts, language)
sys.path.insert(0, str(ASSETS.parents[1] / "sayfa-cekirdegi" / "scripts"))
import page_core  # noqa: E402


def text_rows():
    """The interface strings [[en, tr, de]]"""
    return json.loads((ASSETS / "settings-panel-text.json").read_text(encoding="utf-8"))


def version():
    """The module's version (VERSION)"""
    return (ASSETS.parent / "VERSION").read_text(encoding="utf-8").strip()


def head():
    """The page core's block, then <style> and <script> for a page's <head>: code comments left out, "</script" escaped"""
    js = "\n".join(l for l in (ASSETS / "settings-panel.js").read_text(encoding="utf-8").split("\n") if not l.lstrip().startswith("//"))
    js += "\nSettingsPanel.TEXT.push.apply(SettingsPanel.TEXT," + json.dumps(text_rows(), ensure_ascii=False, separators=(",", ":")) + ");"
    js = re.sub(r"</(script)", r"<\\/\1", js, flags=re.I)
    css = re.sub(r"/\*.*?\*/", "", (ASSETS / "settings-panel.css").read_text(encoding="utf-8"), flags=re.S)
    return page_core.head() + "<style>" + css + "</style><script>" + js + "</script>"
