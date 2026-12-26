# text.py - small text helpers of an entry: engine tags (MARK, clean), a whole word in a sentence (stands_in), the normal form
# of a sentence for comparing (norm).
import re

MARK = re.compile(r"\[[a-z]{2,3}(?::[A-Za-z0-9]+)?\]\s*")   # "[tr]", "[tr:B1]": an engine's or the test engine's tags, never shown


def clean(t):
    return MARK.sub("", t or "").strip()


def stands_in(word, sentence):
    """The word as a whole word of the sentence ("haus" is not in "Krankenhaus")"""
    return re.search(r"(?<!\w)" + re.escape(word) + r"(?!\w)", sentence) is not None


def norm(t):
    return " ".join(re.findall(r"\w+", t.lower()))
