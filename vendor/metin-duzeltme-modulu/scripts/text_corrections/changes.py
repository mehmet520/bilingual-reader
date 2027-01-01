"""changes.py - the changes as the page writes them: [{"at", "exact", "replace", …}] in the old text. The page counts in UTF-16, as JavaScript does (an emoji is two), Python in
characters. They name the words for a reader and help to find a part of the text; what is written is worked out from the old and the new text (patch.words)."""
import re

from .record import Problem


def index(text, at):
    """The place in `text` that JavaScript calls `at`; None when there is none (outside, or inside a character)"""
    n = 0
    for i, c in enumerate(text):
        if n >= at:
            return i if n == at else None
        n += 2 if ord(c) > 0xffff else 1
    return len(text) if n == at else None


def check(item):
    """Problem when the changes of a record do not make its new text of its old one: the record was cut short or written by hand, and what the reader wanted is not known"""
    old, done, last = item["old"], "", 0
    for c in item["changes"]:
        ok = isinstance(c, dict) and isinstance(c.get("at"), int) and isinstance(c.get("exact"), str) and isinstance(c.get("replace"), str)
        a = index(old, c["at"]) if ok else None
        if a is None or a < last or old[a:a + len(c["exact"])] != c["exact"]:
            raise Problem("the record contradicts itself: a change does not fit its own text")
        done += old[last:a] + c["replace"]; last = a + len(c["exact"])
    line = lambda s: re.sub(r"\s+", " ", s).strip()
    if line(done + old[last:]) != line(item["new"]):
        raise Problem("the record contradicts itself: its changes do not give its new text")
