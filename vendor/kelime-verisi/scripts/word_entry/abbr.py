# abbr.py - the abbreviation rule of an entry (k "abbr"): its letters come from its full form, by the rule of the language it
# comes from (ABBR_RULE), with function words (FUNCTION_WORDS), unit symbols (ABBR_KNOWN) and SI prefixes (SI_PREFIX, SI_UNIT).
import re

from .text import norm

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
