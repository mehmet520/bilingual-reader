# page.py - what a page builder (Python) needs to embed the module's page part: the inlined CSS and JS with the interface
# strings, the list names, and which lists a page's data gives (for Contents headings written at build time).
import json, pathlib, re, sys

from .data import kinds_on
from .rules import kind_of

ASSETS = pathlib.Path(__file__).resolve().parents[2] / "assets"
# the page core (sayfa-cekirdegi) beside this module (in ~/.agent-skills and in a tool's vendor/ copy): the word popover is its popover
_CORE = ASSETS.parents[1] / "sayfa-cekirdegi" / "scripts"
if str(_CORE) not in sys.path:
    sys.path.insert(0, str(_CORE))
LISTS = (("abbr", "Abbreviations"), ("term", "Terms"), ("word", "Words"))
ALL_LISTS = (("word", "Off-list words"), ("term", "Off-list terms"))   # the candidates not shown



def version():
    """The module's version (its VERSION file)"""
    return (ASSETS.parent / "VERSION").read_text(encoding="utf-8").strip()


def files():
    """{"css", "js", "text"}: word-meanings.css, word-meanings.js, word-meanings-text.json"""
    return {k: (ASSETS / n).read_text(encoding="utf-8") for k, n in
            (("css", "word-meanings.css"), ("js", "word-meanings.js"), ("text", "word-meanings-text.json"))}


def text_rows():
    """The interface strings [[en, tr, de]] (a host with its own dictionary adds them to it)"""
    return json.loads(files()["text"])


def head():
    """<style> and <script> to put in the page's <head>: the page core first (sayfa-cekirdegi: the popover), then the module's CSS and
    the global WordMeanings with its strings. Code comments are left out; "</script" in the code is escaped."""
    import page_core  # the core beside this module; a missing core is an error (the word popover needs it)
    f = files()
    js = "\n".join(l for l in f["js"].split("\n") if not l.lstrip().startswith("//"))
    js += "\nWordMeanings.TEXT=" + json.dumps(text_rows(), ensure_ascii=False, separators=(",", ":")) + ";"
    js = re.sub(r"</(script)", r"<\\/\1", js, flags=re.I)
    css = re.sub(r"/\*.*?\*/", "", f["css"], flags=re.S)
    return page_core.head() + "<style>" + css + "</style><script>" + js + "</script>"


def lists_of(data, text_langs_of=None):
    """The lists the page shows by default (before the reader switches a kind off): [(id, name)] — Abbreviations, Terms, Words
    with marked entries of a kind switched on, then Off-list words and Off-list terms with candidates not shown, then Requested
    (the reader's requests a rebuild could not fill; shown by a page with the option requests). The page's JS (wm.lists()) gives
    the same; a builder writes Contents headings from this. text_langs_of(key) -> the segment's language (optional: entries of
    a text language not in "text_langs" are left out)"""
    d = data or {}
    on = kinds_on(d)
    tl = d.get("text_langs") if isinstance(d.get("text_langs"), list) and d.get("text_langs") else None
    keep = lambda k: not (tl and text_langs_of) or text_langs_of(k) in tl
    marked = {k: 0 for k in on}
    cands = {k: 0 for k in on}
    for g in ("items", "more"):
        for key, v in (d.get(g) or {}).items():
            if not keep(key):
                continue
            for e in v or []:
                if isinstance(e, dict) and e.get("w") and kind_of(e) in on:
                    if g == "more":
                        cands[kind_of(e)] += 1
                    if g == "items" and e.get("m"):
                        marked[kind_of(e)] += 1
    req = [r for r in d.get("requested") or [] if isinstance(r, dict) and r.get("w")]
    return ([("wl-" + k, n) for k, n in LISTS if marked.get(k)] +
            [("wall-" + k, n) for k, n in ALL_LISTS if cands.get(k)] + ([("wl-req", "Requested")] if req else []))
