# rules.py - the selection and checking rules every producer of word meanings follows (an AI engine through engine.py or an
# agent writing the JSON by hand): numbers per 1000 words, the abbreviation check, the ranking and selection of candidates.
# The content rules in words: references/kelime-anlamlari.md of this skill.
import os, re

KINDS = ("abbr", "term", "word")                  # abbreviations, technical terms, words: each can be switched off
PER_SENTENCE = {"word": 3, "term": 2, "abbr": 2}   # candidates per sentence
RANGES = {"words": (20, 30), "terms": (10, 15)}   # per 1000 words (the user sets them)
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
TEXT_TYPES = ("auto", "technical", "general")
TRIGGERS = ("hover", "alt", "dblclick")           # how a page opens a meaning: hover, hover with ⌥ held, double-click
POSITIONS = ("auto", "below", "above")            # where the word box opens

# The abbreviation check per language of the abbreviation ("al", else the text's language). "compound": one word of the full form
# may give further letters, in order, from the starts of its compound parts (German BRD ↔ Bundesrepublik Deutschland, LKW ↔
# Lastkraftwagen; Dutch the same way); every other language takes strict initials, and one word gives one letter or is shortened
# (Prof ↔ Professor). A language not in the table: "initials". A tool adds a language with one line here.
ABBR_RULE = {"de": "compound", "nl": "compound"}

# Function words per language: a full form's function word may be skipped (DRAM ↔ … of …) or give its letter (GmbH ↔ Gesellschaft
# mit beschränkter Haftung, mph ↔ miles per hour). A language not in the table uses all of them together.
FUNCTION_WORDS = {
    "de": {"und", "für", "der", "die", "das", "des", "dem", "den", "von", "mit", "zur", "zum", "im", "am", "auf", "an", "in", "pro", "bei", "aus", "nach"},
    "en": {"of", "and", "for", "the", "a", "an", "in", "on", "to", "per", "at", "by", "with"},
    "fr": {"de", "la", "le", "les", "du", "des", "et", "pour", "en", "à", "par"},
    "es": {"de", "la", "el", "los", "las", "del", "y", "para", "en", "por", "con"},
    "nl": {"van", "het", "de", "een", "en", "voor", "in", "op", "met", "per"},
    "tr": {"ve", "ile", "için", "bir"},
    "it": {"di", "del", "della", "e", "per", "in", "la", "il"},
}
ALL_FUNCTION_WORDS = set().union(*FUNCTION_WORDS.values())

# Abbreviations whose letters no full form gives (a unit's symbol): accepted with these full forms only, per language
ABBR_KNOWN = {
    "de": {"km/h": ("Kilometer pro Stunde",)},
    "en": {"km/h": ("kilometres per hour", "kilometers per hour")},
}

# Unit symbols: an SI prefix and a unit (nC ↔ nanocoulomb, kV ↔ Kilovolt, µm ↔ micrometre, GHz ↔ gigahertz, mA ↔ Milliampere); their
# letters come from no initials, so the full form is compared with the names, in any of these spellings (en, de, tr, es, fr, nl)
SI_PREFIX = {"Q": ("quetta",), "R": ("ronna",), "Y": ("yotta",), "Z": ("zetta",), "E": ("exa",), "P": ("peta",), "T": ("tera",),
             "G": ("giga",), "M": ("mega",), "k": ("kilo",), "h": ("hecto", "hekto"), "da": ("deca", "deka"), "d": ("deci", "dezi", "desi"),
             "c": ("centi", "zenti", "santi"), "m": ("milli", "mili"), "µ": ("micro", "mikro"), "μ": ("micro", "mikro"), "u": ("micro", "mikro"),
             "n": ("nano",), "p": ("pico", "piko"), "f": ("femto",), "a": ("atto",), "z": ("zepto",), "y": ("yocto",), "r": ("ronto",), "q": ("quecto",)}
SI_UNIT = {"m": ("metre", "meter", "metro", "mètre"), "g": ("gram", "gramm", "gramo", "gramme"), "s": ("second", "sekunde", "saniye", "segundo", "seconde"),
           "A": ("ampere", "amper", "amperio", "ampère"), "K": ("kelvin",), "mol": ("mol", "mole"), "cd": ("candela", "kandela"), "Hz": ("hertz",),
           "N": ("newton",), "Pa": ("pascal", "paskal"), "J": ("joule", "jul", "julio"), "W": ("watt", "vat", "vatio"), "Wh": ("wattstunde", "watthour", "vatsaat"),
           "C": ("coulomb", "kulon", "culombio"), "V": ("volt", "voltio"), "F": ("farad", "faradio"), "Ω": ("ohm", "ohmio"), "S": ("siemens",),
           "Wb": ("weber",), "T": ("tesla",), "H": ("henry", "henri", "henrio"), "L": ("litre", "liter", "litro"), "l": ("litre", "liter", "litro"),
           "eV": ("electronvolt", "elektronenvolt", "elektronvolt", "electronvoltio"), "Bq": ("becquerel", "bekerel"), "Gy": ("gray",), "Sv": ("sievert",),
           "lm": ("lumen", "lümen"), "lx": ("lux", "lüks"), "bar": ("bar",)}


def unit_ok(a, full):
    """An abbreviation that is a unit symbol with or without an SI prefix (nC, kV, µm, mA, GHz) and a full form that names it
    (nanocoulomb, Kilovolt, micrometres, milli-ampere): spaces, hyphens, case and a plural s do not matter"""
    a, f = (a or "").strip(), re.sub(r"[\s\-‐]+", "", (full or "").lower())
    names = set()
    for u, un in SI_UNIT.items():
        if a == u:
            names |= set(un)
        elif a.endswith(u) and a[:-len(u)] in SI_PREFIX:
            names |= {p + n for p in SI_PREFIX[a[:-len(u)]] for n in un}
    return bool(names) and (f in names or f.rstrip("s") in names or f.endswith("es") and f[:-2] in names)


MARK = re.compile(r"\[[a-z]{2,3}(?::[A-Za-z0-9]+)?\]\s*")   # "[tr]", "[tr:B1]": an engine's or the test engine's tags, never shown


def clean(t):
    return MARK.sub("", t or "").strip()


def stands_in(word, sentence):
    """The word as a whole word of the sentence ("haus" is not in "Krankenhaus")"""
    return re.search(r"(?<!\w)" + re.escape(word) + r"(?!\w)", sentence) is not None


def norm(t):
    return " ".join(re.findall(r"\w+", t.lower()))


def kind_of(e):
    return e.get("k") if e.get("k") in ("term", "abbr") else "word"


def lemma(e):
    return (e.get("l") or e["w"]).strip().lower()


def abbr_rule(lang):
    return ABBR_RULE.get((lang or "").lower()[:2], "initials")


def abbr_ok(a, full, compound=False, lang=None):
    """Each part of the abbreviation is the start of the next word or hyphenated part of the full form, in order, and every word
    is used; a function word of the language (FUNCTION_WORDS) may be skipped or give its letter. A part is an upper-case letter with
    the lower-case letters after it (FeNAND: Fe·N·A·N·D) or, when that does not fit, each letter (GmbH: G·m·b·H); a word written in
    capitals may stand for several letters (Ferroelectric NAND). A full form of one word: the abbreviation shortens it (Prof ↔
    Professor) or, with compound, takes its letters in order from its parts (Kfz ↔ Kraftfahrzeug). A dotted form: one dotted part
    (Nr., Abb.) starts the first word; several (z. B., d. h.) start the next words in order. compound (ABBR_RULE "compound": German,
    Dutch): a word may also give further letters, in order, from the starts of its compound parts (BRD ↔ Bundesrepublik Deutschland).
    ABBR_KNOWN: unit symbols with their full forms. DRAM ↔ Dynamic Random-Access Memory passes, ↔ Dynamischer Speicher mit
    wahlfreiem Zugriff does not; CAT ↔ concatenate does not"""
    lg = (lang or "").lower()[:2]
    known = ABBR_KNOWN.get(lg, {}).get(a.strip())
    if known and norm(full or "") in {norm(x) for x in known} or unit_ok(a, full):
        return True
    letters = "".join(c for c in a if c.isalpha())
    words = re.findall(r"[^\W\d_]+", full or "")
    if not letters or not words:
        return False
    fw = FUNCTION_WORDS.get(lg, ALL_FUNCTION_WORDS)
    low = letters.lower()
    if "." in a:
        parts = ["".join(c for c in p if c.isalpha()) for p in re.split(r"[.\s]+", a)]
        parts = [p for p in parts if p]
        if len(parts) == 1:                        # Nr., Abb., usw.: a shortened word, its first letter
            return words[0][0].lower() == parts[0][0].lower()
        groupings = [parts]                        # z. B., d. h.: each dotted part starts the next word
    else:
        content = [w for w in words if w.lower() not in fw] or words
        if len(content) == 1 and (len(words) == 1 or not any(w.isupper() and len(w) > 1 for w in words)):
            t = content[0].lower()
            if t.startswith(low) or len(low) == 1 and t[0] == low:
                if len(words) == 1:
                    return True                    # one word shortened (Prof ↔ Professor) or its initial
            if len(words) == 1:
                if not compound or t[0] != low[0]:
                    return False
                pos = 1                            # a compound (Kfz, Lkw): its letters in order from its parts
                for c in low[1:]:
                    pos = t.find(c, pos)
                    if pos < 0:
                        return False
                    pos += 1
                return True
        groupings = ([re.findall(r"[A-Z][a-z]*|[a-z]", letters)] if not letters.islower() and not letters.isupper() else []) + [list(letters)]
    toks = words
    skip = [w.lower() in fw for w in toks]

    def fits(groups):
        bounds = [0]
        for g in groups:
            bounds.append(bounds[-1] + len(g))
        lg_ = "".join(groups).lower()

        def go(p, j):
            if p == len(lg_):
                return all(skip[j:])
            if j == len(toks):
                return False
            t = toks[j]
            if skip[j] and go(p, j + 1):           # a function word may be left out
                return True
            if len(t) > 1 and t.isupper() and lg_.startswith(t.lower(), p) and p + len(t) in bounds and go(p + len(t), j + 1):
                return True                        # a word in capitals stands for its letters
            q = bounds[bounds.index(p) + 1] if p in bounds else p + 1
            if t.lower().startswith(lg_[p:q]) and go(q, j + 1):
                return True
            if compound and t[0].lower() == lg_[p]:  # further letters from inside the word (its compound parts), in order
                pos, r = 1, p + 1
                while r < len(lg_):
                    pos = t.lower().find(lg_[r], pos)
                    if pos < 0:
                        break
                    pos += 1; r += 1
                    if go(r, j + 1):
                        return True
            return False
        return go(0, 0)
    return any(fits(g) for g in groupings if g)


def abbr_entry_ok(e, text_lang):
    """An abbreviation entry against its full form: the language it comes from ("al", else the text's language) picks the rule"""
    lang = e.get("al") or text_lang
    return abbr_ok(e["w"], e.get("e") or e.get("m"), compound=abbr_rule(lang) == "compound", lang=lang)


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
        ranked = sorted(v, key=lambda x: (-x[0], x[1]))[:max(hi, round(cands[kind] * words / 1000), 1)]
        counts[kind] = (min(hi, len(ranked)), len(ranked))
        top = set(id(x[4]) for x in ranked[:hi])
        rows += [(x[1], x[2], x[3], x[4], id(x[4]) in top) for x in ranked]
    for o, k, si, e, on in sorted(rows, key=lambda x: x[0]):       # all kinds together in document order
        (marked if on else more).setdefault(k, []).append(e)
        if on and si is not None and kind_of(e) != "abbr":
            per_sentence[(k, si)] = per_sentence.get((k, si), 0) + 1
    srt = lambda d: {k: d[k] for k in sorted(d, key=lambda k: order.get(k, 1e9))}
    return srt(marked), srt(more), counts, max(per_sentence.values(), default=0)
