"""page.py - for a Python page builder: the AI bridge inlined into a page's <head>: its CSS, AiBridge, the interface strings, the
prompts, the page's question sets, the AI services and the answer file template; with folder_choice=True also the folder choice module it writes through
(klasor-secimi-modulu, found beside this skill as in ~/.agent-skills or a tool's vendor/ folder)."""
import importlib.util
import json
import pathlib
import re

SKILL = pathlib.Path(__file__).resolve().parents[2]
ASSETS = SKILL / "assets"



def version():
    """The module's version (its VERSION file)"""
    return (ASSETS.parent / "VERSION").read_text(encoding="utf-8").strip()


def _blob(obj):
    # JSON inside an inline <script>: "<" written as \u003c, so no "</script" or "<!--" can end or confuse the script element
    return json.dumps(obj, ensure_ascii=False, separators=(",", ":")).replace("<", "\\u003c")


def _load(name, f):
    spec = importlib.util.spec_from_file_location(name, f)
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m


_katex = _load("ai_bridge_katex", pathlib.Path(__file__).resolve().parent / "katex.py")
question_sets = _load("ai_bridge_question_sets", pathlib.Path(__file__).resolve().parent / "question_sets.py")


def folder_choice_head():
    """The folder choice module's head() (klasor-secimi-modulu beside this skill)"""
    f = SKILL.parent / "klasor-secimi-modulu" / "scripts" / "folder_choice.py"
    spec = importlib.util.spec_from_file_location("folder_choice", f)
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m.head()


def head(folder_choice=True, katex=True, question_set=()):
    """The page core first, then <style> and <script> for a page's <head>; code comment lines left out. katex: the answer file the page
    starts carries KaTeX inlined (about 700 KB in the page; formulas without a network); False: the file loads KaTeX from jsDelivr. question_set: the question set the page uses
    (create({questionSet: …})), or several; the general set is always in the page. A name without a file, or a set with a problem, is a ValueError"""
    sets = question_sets.for_page([question_set] if isinstance(question_set, str) else question_set)
    js = "\n".join(l for l in (ASSETS / "ai-bridge.js").read_text(encoding="utf-8").split("\n") if not l.lstrip().startswith("//"))
    js = js.replace("<!--", "<\\!--")
    js = re.sub(r"</(script)", r"<\\/\1", js, flags=re.I)
    js += ("\nAiBridge.TEXT.push.apply(AiBridge.TEXT," + _blob(json.loads((ASSETS / "ai-bridge-text.json").read_text(encoding="utf-8"))) + ");"
           "\nObject.assign(AiBridge.PROMPTS," + _blob(json.loads((ASSETS / "ai-bridge-prompts.json").read_text(encoding="utf-8"))) + ");"
           "\nObject.assign(AiBridge.SETS," + _blob(sets) + ");"
           "\nAiBridge.SERVICES.push.apply(AiBridge.SERVICES," + _blob(json.loads((ASSETS / "ai-services.json").read_text(encoding="utf-8"))) + ");"
           "\nAiBridge.TEMPLATE=" + _blob(_katex.fill((SKILL / "templates" / "ai-answers.html").read_text(encoding="utf-8"), katex)) + ";")
    css = re.sub(r"/\*.*?\*/", "", (ASSETS / "ai-bridge.css").read_text(encoding="utf-8"), flags=re.S)
    core = _load("page_core", SKILL.parent / "sayfa-cekirdegi" / "scripts" / "page_core.py")
    return core.dedupe(core.head() + (folder_choice_head() if folder_choice else "") + "<style>" + css + "</style><script>" + js + "</script>")
