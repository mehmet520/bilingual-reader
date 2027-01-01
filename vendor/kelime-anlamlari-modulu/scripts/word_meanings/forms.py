# forms.py - the other forms a listed word stands in on the page ("f" of an entry): the page part marks and opens the word at every occurrence and has no
# dictionary, so the forms are looked up when the page is made (simplemma, offline; kelime-verisi).
#   add_forms(data, segments) -> report        every entry's "f": the spellings in the texts of its language that are the same word (Ladung: Ladungen),
#                                              the entry's own "w" left out. A spelling that fits two entries belongs to none ("both" in the report)
import re

from word_entry import kind_of
from word_entry.lang import ARTICLES, lemmatize

from .sentences import FORMULA, split_sentences

TOKEN = re.compile(r"[^\W\d_]+(?:[-‑][^\W\d_]+)*")


def _lemma(t, lang, memo):
    if (t, lang) not in memo:
        head, _, last = t.rpartition("-")
        memo[t, lang] = head + "-" + lemmatize(last, lang) if head else lemmatize(t, lang)
    return memo[t, lang]


# German endings of an adjective or a participle: simplemma knows many words in one of their forms only (ferroelektrisch, but not ferroelektrische)
ENDING = re.compile(r"(?:e[nmrs]?)$")


def _ending_only(a, b, lang):
    """Two small-letter German words that differ in such an ending alone (kumuliert, kumulierten); not a short one (hinter, hinten)"""
    x, y = ENDING.sub("", a), ENDING.sub("", b)
    return lang == "de" and a.islower() and b.islower() and x == y and len(x) > 6


def _base(e, lang):
    """The words of an entry's dictionary form, without an article, "to" or "sich"; an entry without one: of the word as it stands"""
    t = (e.get("l") or "").strip()
    for a in ARTICLES.get(lang[:2], ()):
        if t.lower().startswith(a) and len(t) > len(a):
            t = t[len(a):]
    n = len(TOKEN.findall(e["w"]))
    b = TOKEN.findall(t)
    return b if b and len(b) == n else None                      # "sich verlassen auf" beside "verlässt": no form to compare


def add_forms(data, segments):
    """data (changed in place): "f" of the entries of "items" and "more" -> {"entries", "forms", "both": [[spelling, [words]]]}. German: a noun's form begins with a
    capital, another word's only where a sentence begins (das Laden is not laden); an abbreviation has no forms"""
    lang_of = {s["key"]: (s.get("lang") or data.get("src") or "")[:2] for s in segments}
    by, rep, memo = {}, {"entries": 0, "forms": 0, "both": []}, {}
    for g in ("items", "more"):
        for k, v in (data.get(g) or {}).items():
            for e in v:
                if isinstance(e, dict):
                    e.pop("f", None)
                    lang = (e.get("sl") or lang_of.get(k) or (k.rsplit("@", 1)[1] if "@" in k else data.get("src") or ""))[:2]
                    if e.get("w") and kind_of(e) != "abbr":
                        by.setdefault(lang, []).append(e)
    for lang, entries in by.items():
        runs, inside = [], set()                                  # the words of each text; the capitalised ones inside a sentence
        for s in segments:
            if lang_of[s["key"]] != lang:
                continue
            for x in split_sentences([s.get("read") or s["text"]], lang)[0]:
                x = FORMULA.sub(" \ue100 ", x)
                m = list(TOKEN.finditer(x))
                runs.append([(t.group(0), x[t.end():m[i + 1].start()] if i + 1 < len(m) else "\0") for i, t in enumerate(m)])
                inside.update(t.group(0) for t in m[1:])
        words = {t for r in runs for t, _ in r}
        same = {}                                                 # base word -> the spellings on the page
        def spellings(b, w):
            if (b, w) not in same:
                out = {t for t in words if t.lower() in (b.lower(), w.lower()) or _lemma(t, lang, memo).lower() == b.lower() or (_lemma(t, lang, memo) == t and _ending_only(t, w, lang))}
                if lang == "de":
                    out = {t for t in out if t[0].isupper() == b[0].isupper() or (t[0].isupper() and t not in inside)}
                same[b, w] = out
            return same[b, w]
        got = []                                                  # (entry, its spellings)
        for e in entries:
            w = TOKEN.findall(e["w"])
            if not w:
                continue
            b = _base(e, lang) or ([_lemma(w[0], lang, memo)] if len(w) == 1 else w)
            sets = [spellings(x, y) for x, y in zip(b, w)]
            if len(w) == 1:
                f = set(sets[0])
            else:                                                 # a phrase: its words one after the other, a space between
                f = {" ".join(t for t, _ in r[i:i + len(w)]) for r in runs for i in range(len(r) - len(w) + 1)
                     if all(r[i + j][0] in sets[j] for j in range(len(w))) and all(not r[i + j][1].strip() and r[i + j][1] for j in range(len(w) - 1))}
            got.append((e, f - {e["w"]}))
        own, fits = {}, {}
        for e in entries:
            own.setdefault(e["w"], []).append(e)
        for e, f in got:
            for t in f:
                fits.setdefault(t, []).append(e)
        for e, f in got:
            f = sorted(t for t in f if t not in own and len(fits[t]) == 1)
            if f:
                e["f"] = f
                rep["entries"] += 1; rep["forms"] += len(f)
        rep["both"] += [[t, [e["w"] for e in v]] for t, v in sorted(fits.items()) if len(v) > 1 and t not in own]
    return rep
