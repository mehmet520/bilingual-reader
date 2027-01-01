"""compare.py - whether two texts are the same text: the page's and the one a source shows. Every letter and every sign counts, and a space between two words.
What a reading may have otherwise does not: how many spaces there are and whether one stands beside a sign, a small 2 (H₂O) for a 2, a circled number (①),
which earlier pages left out. Program code is compared letter by letter (literal)."""
import re

NUMBER = re.compile("[\u2460-\u2473\u24ea-\u24ff\u2776-\u2793]\\s?")      # ① …: a number before a sentence
# a page read back with pandoc has H₂O and x^(n+1) where the page shows a small 2 and n+1
SMALL = str.maketrans("⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁼⁽⁾ⁿⁱ₀₁₂₃₄₅₆₇₈₉₊₋₌₍₎−", "0123456789+-=()ni0123456789+-=()-")
SCRIPT = re.compile(r"[_^]\(([^()\n]{1,40})\)")


def signs(text):
    """(the letters and signs of a text, their places in it): without white space and the numbers; at(i) of each"""
    out = {i for m in NUMBER.finditer(text) for i in range(*m.span())} | {i for m in SCRIPT.finditer(text) for i in (m.start(), m.start() + 1, m.end() - 1)}
    keep = [i for i, c in enumerate(text) if i not in out and not c.isspace()]
    return "".join(text[i] for i in keep).translate(SMALL), keep


def key(text):
    """What of a text is compared: its letters and signs, and one space where white space parts two words"""
    s, at = signs(text)
    out = []
    for k, c in enumerate(s):
        if k and c.isalnum() and s[k - 1].isalnum() and any(x.isspace() for x in text[at[k - 1] + 1:at[k]]):
            out.append(" ")
        out.append(c)
    return "".join(out)


def same_text(a, b, literal=False):
    return a.rstrip() == b.rstrip() if literal else key(a) == key(b)
