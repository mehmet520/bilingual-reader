# rules.py - the selection and checking rules every producer of word meanings follows (an AI engine through engine.py or an
# agent writing the JSON by hand): numbers per 1000 words, the abbreviation check, the ranking and selection of candidates.
# The content rules in words: references/kelime-anlamlari.md of this skill.
import os, re

from word_entry import (ABBR_KNOWN, ABBR_RULE, ALL_FUNCTION_WORDS, EXAMPLE_WORDS, EXPLAIN_WORDS, FUNCTION_WORDS, KINDS,  # noqa: F401
                        MARK, MEANING_WORDS, SI_PREFIX, SI_UNIT, WORD_LEVELS, abbr_entry_ok, abbr_ok, abbr_rule, clean, kind_of, lemma,
                        level_of, level_ok, meaning_words, norm, stands_in, unit_ok)   # the entry (kelime-verisi), used here and re-exported

PER_SENTENCE = {"word": 3, "term": 2, "abbr": 2}   # candidates per sentence
RANGES = {"words": (20, 30), "terms": (10, 15)}   # per 1000 words (the user sets them)


TEXT_TYPES = ("auto", "technical", "general")
TRIGGERS = ("hover", "alt", "dblclick")           # how a page opens a meaning: hover, hover with ⌥ held, double-click
POSITIONS = ("auto", "below", "above")            # where the word box opens


def norm_ranges(ranges):
    out = {}
    for kind, (lo, hi) in RANGES.items():
        v = (ranges or {}).get(kind) or (lo, hi)
        a, b = max(0, int(v[0])), max(0, int(v[1]))
        out[kind] = (min(a, b), max(a, b))
    return out


def limits(ranges, words):
    """(min, max) per kind for a file of this many words: the range is per 1000 words; at least one when the maximum is not 0"""
    out = {}
    for k, (lo, hi) in ranges.items():
        a, b = round(lo * words / 1000), round(hi * words / 1000)
        out[k] = (a, max(a, b, 1 if hi and words else 0))
    return out


def cands_of(ranges, candidates):
    """Candidates per 1000 words and kind: the reader's number, never below the range's maximum (no upper limit: the reader
    decides); WORDS_CANDIDATES (or OKUMA_CANDIDATES, Bilingual Reader's tests) overrides it (tests with tiny texts)"""
    env = os.environ.get("WORDS_CANDIDATES") or os.environ.get("OKUMA_CANDIDATES")
    if env:
        return {k: int(env) for k in ("word", "term")}
    return {k: max(ranges[k + "s"][1], int((candidates or {}).get(k + "s") or 0)) for k in ("word", "term")}


def select(blocks, pool_in, found, ranges, cands=None):
    """Per kind the candidates most worth teaching (r, then document order): marked up to the maximum, the next ones (up to
    the candidates per 1000 words) kept as "more". pool_in: {key: [entry]} the page's candidates (marked and more); found: [(key,
    sentence index, entry)] new ones. -> (marked {key: [entry]}, more {key: [entry]}, counts, the most marked in one sentence)"""
    order, text = {k: i for i, (k, _) in enumerate(blocks)}, dict(blocks)
    words = sum(len(re.findall(r"\w+", t)) for _, t in blocks)
    at = lambda k, e: (order.get(k, 1e9), text.get(k, "").find(e["w"]))       # document order: the paragraph, then the place in it
    pool = {"word": [], "term": [], "abbr": []}
    for k, v in (pool_in or {}).items():
        for j, e in enumerate(v):
            pool[kind_of(e)].append((e.get("r", 5), at(k, e) + (j,), k, None, e))
    for j, (k, si, e) in enumerate(found):
        pool[kind_of(e)].append((e.get("r", 5), at(k, e) + (j,), k, si, e))
    lim, cands = limits(ranges, words), cands or cands_of(ranges, None)
    marked, more, per_sentence, counts, rows = {}, {}, {}, {}, []
    for kind, v in pool.items():
        if kind == "abbr":                                      # abbreviations: all of them, outside the numbers
            rows += [(x[1], x[2], x[3], x[4], True) for x in v]; counts[kind] = (len(v), len(v)); continue
        hi = lim[kind + "s"][1]
        # a word the reader asked for ("q", Add Meaning) first: it stays marked whatever the range
        ranked = sorted(v, key=lambda x: (not x[4].get("q"), -x[0], x[1]))[:max(hi, round(cands[kind] * words / 1000), 1)]
        counts[kind] = (min(hi, len(ranked)), len(ranked))
        top = set(id(x[4]) for x in ranked[:hi])
        rows += [(x[1], x[2], x[3], x[4], id(x[4]) in top) for x in ranked]
    for o, k, si, e, on in sorted(rows, key=lambda x: x[0]):       # all kinds together in document order
        (marked if on else more).setdefault(k, []).append(e)
        if on and si is not None and kind_of(e) != "abbr":
            per_sentence[(k, si)] = per_sentence.get((k, si), 0) + 1
    srt = lambda d: {k: d[k] for k in sorted(d, key=lambda k: order.get(k, 1e9))}
    return srt(marked), srt(more), counts, max(per_sentence.values(), default=0)
