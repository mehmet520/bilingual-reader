# page.py - what a Python page builder needs to embed the module's page part: the script (no code comments) and the interface
# strings [[en, tr, de]] for the host's dictionary (the script uses the host's translator, cfg.t).
import json, pathlib, re

ASSETS = pathlib.Path(__file__).resolve().parents[2] / "assets"


def text_rows():
    """The interface strings [[en, tr, de]] (a host with its own dictionary adds them to it)"""
    return json.loads((ASSETS / "word-cards-text.json").read_text(encoding="utf-8"))


def head():
    """<script> for the page's <head>: WordCards; code comments left out, "</script" escaped"""
    js = "\n".join(l for l in (ASSETS / "word-cards.js").read_text(encoding="utf-8").split("\n") if not l.lstrip().startswith("//"))
    return "<script>" + re.sub(r"</(script)", r"<\\/\1", js, flags=re.I) + "</script>"
