# entry.py - the word entry: its format (the page data's version, kinds, the fields per explanation language), the limits of
# its fields and the check of one entry (entry_problems). Every producer and every feature module (word meanings, word cards)
# uses this one definition. README.md of the kelime-verisi skill.
import re

from .abbr import abbr_entry_ok
from .text import MARK, clean, norm, stands_in  # noqa: F401

KINDS = ("abbr", "term", "word")                  # abbreviations, technical terms, words: each can be switched off
EXPLAIN_WORDS = 20                                # a term's explanation: longer ones are cut ("…")
EXAMPLE_WORDS = 12                                # an example sentence longer than this (asked: 10) is left out
MEANING_WORDS = 4                                 # a word's meaning: 1–4 words (a part in parentheses not counted)


def meaning_words(m):
    """The words of a word's meaning, a part in parentheses not counted (the natural form after a structure-showing one)"""
    return len(re.sub(r"\([^)]*\)", " ", m or "").split())


WORD_LEVELS = ("A2", "B1", "B2", "C1", "C2")    # the word level: words at this CEFR level or above


def level_of(level, lang):
    """The word level of a text language: level is one level for every language ("B2") or one per language ({"de": "C1",
    "en": "C2"}; "*" for the languages not named). -> the level, or None (not given: the caller's default)"""
    if isinstance(level, dict):
        l = (lang or "").lower()
        level = level.get(l) or level.get(l[:2]) or level.get("*")
    return level if level in WORD_LEVELS else None


def level_ok(level):
    """A word level as data or a command line gives it: a level, or {language: level} with at least one language"""
    if isinstance(level, dict):
        return bool(level) and all(isinstance(k, str) and k and v in WORD_LEVELS for k, v in level.items())
    return level in WORD_LEVELS


def kind_of(e):
    return e.get("k") if e.get("k") in ("term", "abbr") else "word"


def lemma(e):
    """The dictionary form (lower case): "l" when it is a text, else the word; a field of another type never breaks it (Gemini 31)"""
    v = e.get("l")
    if not (isinstance(v, str) and v.strip()):
        v = e.get("w") if isinstance(e.get("w"), str) else ""
    return v.strip().lower()


VERSION = 2


# the fields of an entry that are in an explanation language, per kind; further explanation languages repeat them in "o"
LANG_FIELDS = {"word": ("m", "xt"), "term": ("t", "xt", "d"), "abbr": ("t",)}   # d: a term's explanation in that language


def langs_of(data):
    """The explanation languages: "langs", else the one "lang" of a page made before the list"""
    d = data if isinstance(data, dict) else {}
    v = d.get("langs") if isinstance(d.get("langs"), list) else ([d["lang"]] if isinstance(d.get("lang"), str) and d.get("lang") else [])
    return [x for x in v if isinstance(x, str) and x]


def kinds_on(data):
    """The kinds switched on: "kinds", else words and terms, and abbreviations when "abbr" is true (pages made before the list)"""
    d = data or {}
    if isinstance(d.get("kinds"), list):
        return [k for k in KINDS if k in d["kinds"]]
    return [k for k in KINDS if k != "abbr" or d.get("abbr") is True]


def normalize(data):
    """The data in the current form (a page made before: "lang" becomes "langs"); the same dict, changed in place"""
    if not data:
        return data
    langs = langs_of(data)
    if langs:
        data["langs"], data["lang"] = langs, langs[0]
    data["v"] = VERSION
    return data


def _str(v):
    return isinstance(v, str) and v.strip() != ""


def entry_problems(e, text, text_lang, langs, sentences=(), expl_langs=()):
    """What is wrong with one entry of a segment ([] when nothing): text is the segment's text, text_lang its language,
    langs the explanation languages, sentences the text's sentences (normalised: an example must be none of them).
    A word is complete: "r", an example "x" and, in every explanation language other than the text's, the example's translation
    "xt" and its meaning "m" (1–4 words). A term: "r" and, in every explanation language other than the text's, its equivalent
    "t"; an example is optional (with one, its translations too); expl_langs (the data's "term_expl_langs", the host asks): its
    explanation "d" in these explanation languages too. An abbreviation: its full form "t" in every explanation language other
    than the text's. The first explanation language's fields flat in the entry, the others'
    in "o", which is required for them"""
    if not isinstance(e, dict):
        return ["not an object"]
    out = []
    if not (_str(e.get("w")) and _str(e.get("m"))):
        return ['"w" and "m" are required']
    k = e.get("k")
    if k not in (None, "word", "term", "abbr"):
        out.append('"k" is "word", "term" or "abbr"')
    kind = kind_of(e)
    for f in ("l", "t", "x", "xt", "e", "al", "d", "s", "sl"):   # s, sl: the entry's own sentence and its language (a place that is no segment)
        if e.get(f) is not None and not isinstance(e[f], str):
            out.append('"%s" is a string' % f)
    if out:
        return out
    if any(MARK.search(e.get(f) or "") for f in ("w", "l", "m", "t", "x", "xt", "e", "d")):
        out.append("an engine tag ([tr], [tr:B1]) in a field")
    if not stands_in(e["w"], text):
        out.append('"%s" does not stand in its segment as a whole word' % e["w"])
    tgt = langs[0] if langs else ""
    if kind == "term":
        if tgt and tgt != text_lang and not _str(e.get("t")):
            out.append('a term needs "t", its equivalent in %s' % tgt)
        if len(e["m"].split()) > EXPLAIN_WORDS:
            out.append("a term's explanation has more than %d words" % EXPLAIN_WORDS)
        if tgt in expl_langs and tgt != text_lang and not _str(e.get("d")):
            out.append('a term needs "d", its explanation in %s (the page asks for it: "term_expl_langs")' % tgt)
        if _str(e.get("d")) and len(e["d"].split()) > EXPLAIN_WORDS:
            out.append("a term's explanation has more than %d words" % EXPLAIN_WORDS)
    if kind == "abbr":
        if not abbr_entry_ok(e, text_lang):
            out.append('the full form does not give the abbreviation "%s" (%s)' % (e["w"], e.get("e") or e["m"]))
        if any(e.get(f) for f in ("x", "xt", "r")):
            out.append('an abbreviation has no "r", "x" or "xt"')
        if tgt and tgt != text_lang and not _str(e.get("t")):
            out.append('an abbreviation needs "t", its full form in %s' % tgt)
        o_ = e.get("o") if isinstance(e.get("o"), dict) else {}
        for l in langs[1:]:                    # every further explanation language: its full form there
            if l == text_lang:
                continue
            v = o_.get(l) if isinstance(o_.get(l), dict) else None
            if v is None or not _str(v.get("t")):
                out.append('"o"."%s" needs "t", the abbreviation\'s full form in %s' % (l, l))
    else:
        r = e.get("r")
        # 1–10 from the producer; 100 and more: the reader's own order (a rebuild after All Words / All Terms was edited)
        if not (isinstance(r, int) and not isinstance(r, bool) and (1 <= r <= 10 or r >= 100)):
            out.append('"r" is a whole number 1–10' + ("" if r is not None else ' (missing)'))
        if not _str(e.get("x")):
            if kind == "word":                 # a term is explained, not taught: its example is optional
                out.append('a word needs "x", an example sentence of its own in the text\'s language')
        elif tgt and tgt != text_lang and not _str(e.get("xt")):
            out.append('a %s needs "xt", the example\'s translation in %s' % (kind, tgt))
        if kind == "word" and meaning_words(e["m"]) > MEANING_WORDS:
            out.append("a word's meaning has more than %d words" % MEANING_WORDS)
        o_ = e.get("o") if isinstance(e.get("o"), dict) else {}
        for l in langs[1:]:                    # every further explanation language, also when "o" is missing; the entry's own
            if l == text_lang:                 # text language needs none (the word, its explanation and example are in it)
                continue
            v = o_.get(l) if isinstance(o_.get(l), dict) else None
            if v is None:
                out.append('"o"."%s" is missing: the %s fields in %s' % (l, "word's" if kind == "word" else "term's", l))
                continue
            if e.get("x") and not _str(v.get("xt")):
                out.append('"o"."%s" needs "xt", the example\'s translation in %s' % (l, l))
            if kind == "word" and _str(v.get("m")) and meaning_words(v["m"]) > MEANING_WORDS:
                out.append("\"o\".\"%s\": a word's meaning has more than %d words" % (l, MEANING_WORDS))
            if kind == "term" and _str(v.get("d")) and len(v["d"].split()) > EXPLAIN_WORDS:   # the same limit in every language (Gemini 31)
                out.append("\"o\".\"%s\": a term's explanation has more than %d words" % (l, EXPLAIN_WORDS))
            if kind == "term" and l in expl_langs and not _str(v.get("d")):
                out.append('a term needs "o"."%s"."d", its explanation in %s (the page asks for it: "term_expl_langs")' % (l, l))
    if e.get("x"):
        if len(e["x"].split()) > EXAMPLE_WORDS:
            out.append("the example has more than %d words" % EXAMPLE_WORDS)
        if norm(e["x"]) in sentences:
            out.append("the example is a sentence of the text")
    if e.get("xt") and not e.get("x"):
        out.append('"xt" without "x"')
    o = e.get("o")
    if o is not None:
        if not isinstance(o, dict):
            out.append('"o" is an object {language: fields}')
        else:
            for l, v in o.items():
                if l not in langs[1:]:
                    out.append('"o" has %s, not one of the further explanation languages %s' % (l, langs[1:]))
                elif not isinstance(v, dict) or not all(isinstance(v.get(f), str) for f in v):
                    out.append('"o"."%s" is an object of strings' % l)
                else:                              # the same rules as the first explanation language
                    if any(MARK.search(v.get(f) or "") for f in v):
                        out.append('an engine tag ([tr], [tr:B1]) in "o"."%s"' % l)
                    if any(f in v and not _str(v[f]) for f in v):
                        out.append('an empty field in "o"."%s"' % l)
                    if kind == "word" and l != text_lang and not _str(v.get("m")):
                        out.append('"o"."%s" needs "m"' % l)
                    if kind == "term" and l != text_lang and not _str(v.get("t")):
                        out.append('a term needs "o"."%s"."t", its equivalent in %s' % (l, l))
                    if v.get("xt") and not e.get("x"):
                        out.append('"o"."%s"."xt" without "x"' % l)
    return out
