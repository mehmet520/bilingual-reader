# page.py - what a Python page builder needs to embed the module's page part: the script (no code comments) with its interface strings
# [[en, tr, de]] (WordCards.TEXT: the buttons in the page's language without the host's help; a host with its own dictionary may still
# give its translator, cfg.t).
import json, pathlib, re

ASSETS = pathlib.Path(__file__).resolve().parents[2] / "assets"



def version():
    """The module's version (its VERSION file)"""
    return (ASSETS.parent / "VERSION").read_text(encoding="utf-8").strip()


def text_rows():
    """The interface strings [[en, tr, de]] (a host with its own dictionary adds them to it)"""
    return json.loads((ASSETS / "word-cards-text.json").read_text(encoding="utf-8"))


def head():
    """<style> and <script> for the page's <head>: the Word Cards list's style and WordCards; code comments left out, "</script" escaped"""
    css = (ASSETS / "word-cards.css").read_text(encoding="utf-8")
    js = "\n".join(l for l in (ASSETS / "word-cards.js").read_text(encoding="utf-8").split("\n") if not l.lstrip().startswith("//"))
    js += "\nWordCards.TEXT.push.apply(WordCards.TEXT," + json.dumps(text_rows(), ensure_ascii=False, separators=(",", ":")) + ");"   # its strings with it (Gemini 33)
    return "<style>" + css + "</style><script>" + re.sub(r"</(script)", r"<\\/\1", js, flags=re.I) + "</script>"
