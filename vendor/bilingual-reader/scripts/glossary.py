# Applies the three-language term glossary (glossary.tsv) to a text: at the first occurrence of each term it adds
# the equivalents in the other languages as a mark: "durum {{en:state|de:Zustand}}".
# In HTML the mark becomes "(state – Zustand)"; the text itself does not change, removing the marks gives the old text.
#
#   from glossary import Glossary
#   g = Glossary("glossary.tsv")
#   g.gloss(["text 1", "text 2"], "tr", skip={0})   # each term once across the blocks; skip: heading/code blocks
#   Glossary.strip(text)                              # removes the marks
import csv, re

MARK = re.compile(r"\s?\{\{((?:en|tr|de):[^{}|]+(?:\|(?:en|tr|de):[^{}|]+)*)\}\}")
LANGS = ("en", "tr", "de")
COL = {"en": "English", "tr": "Türkçe", "de": "Deutsch"}
# Suffix allowed after a term up to the end of the word (by the text's language; in Turkish text an English term takes Turkish suffixes too: state'i)
# Turkish: any suffix after an apostrophe; without one only a chain of known inflection suffixes (plural, case, possessive, copula).
# A random letter sequence is not a suffix: otherwise "odak" matched "odaklanmak" and "sağlam" matched "sağlamak" (measured).
_TR_MORPH = r"(?:l[ae]r|[yns]?[ıiuü]|[yn]?[ae]|[dt][ae]n?|n?[ıiuü]n|y?l[ae]|[ıiuü]?m[ıiuü]z|[ıiuü]?n[ıiuü]z|[ıiuü]?m|[dt][ıiuü]r|k[ıiuü])"
SUFFIX = {"tr": r"(?:['’][a-zçğıöşüâî]+|" + _TR_MORPH + r"{0,4})", "de": r"(?:e|en|n|s|es|er|ern|em)?", "en": r"(?:s|es|'s)?"}
# Words formed with a known suffix but with another meaning (ozellik+le = ozellikle)
STOP = {"tr": {"özellikle", "genellikle", "gerçekten", "aslında", "şeklinde", "yüzünden"}, "de": set(), "en": set()}
# Places without marks: inline code, link targets, URLs, existing marks
# code names (camelCase: fetchAPI, className) and file names (Node.js, index.html) are kept too
PROTECT = re.compile(r"`[^`]*`|\]\([^)]*\)|https?://\S+|\{\{[^}]*\}\}|\b\w+\.(?:js|jsx|html|css|json|md)\b|\b[a-z]+[A-Z][A-Za-z]*\b")


def _pattern(s, lang):
    """Abbreviations (API, SPA, IDE) and forms shorter than 3 letters are case-sensitive, an inflection only with an apostrophe or -s:
    otherwise SPA matched "Spalte" and IDE matched "Ideen" in German text (measured)."""
    if s.isupper() or len(s) < 4:
        tail = r"(?:['’][a-zçğıöşü]+|s)?" if lang == "tr" else r"s?"
        return re.compile(r"(?<![\w-])" + re.escape(s) + tail + r"(?![\w-])")
    stem = re.escape(s)
    if lang == "tr" and s[-1:] in "kpçt" and len(s) > 3:
        # Turkish consonant softening: odak -> odağı, özellik -> özelliği, kitap -> kitabı
        soft = {"k": "[ğg]", "p": "b", "ç": "c", "t": "d"}[s[-1]]
        stem = f"(?:{stem}|{re.escape(s[:-1])}{soft}(?=[aeıioöuü]))"
    return re.compile(r"(?<![\w-])" + stem + SUFFIX[lang] + r"(?![\w-])", re.IGNORECASE)


def _forms(row, lang):
    """The forms searched in a text. "!Karte" in <lang>_forms: the word is shown as an equivalent but never searched (an everyday
    word with another meaning: Karte is a map or a ticket, Schleife a bow; measured on the Kita texts)."""
    extra = [f.strip() for f in (row.get(f"{lang}_forms") or "").split(";") if f.strip()]
    off = {f[1:].strip().casefold() for f in extra if f.startswith("!")}
    out = [row.get(COL[lang], "").strip()] + [f for f in extra if not f.startswith("!")]
    return [f for f in out if f and f.casefold() not in off]


class Glossary:
    def __init__(self, path):
        self.entries = []
        with open(path, newline="") as f:
            for row in csv.DictReader(f, delimiter="\t"):
                if row.get("English", "").strip():
                    self.entries.append({k: (v or "").strip() for k, v in row.items() if k})
        # Forms searched in each language: the text's own language + English (Turkish/German text may use the English term)
        self.patterns = {}
        for lang in LANGS:
            pats = []
            for i, e in enumerate(self.entries):
                for src in dict.fromkeys((lang, "en")):
                    for s in _forms(e, src):
                        pats.append((len(s), i, src, _pattern(s, lang)))
            pats.sort(key=lambda p: -p[0])  # longer terms first: "state management" before "state"
            self.patterns[lang] = pats

    @staticmethod
    def strip(text):
        return MARK.sub("", text)

    def marker(self, e, matched, word):
        # The other languages are written even when equal to the word in the text: "commit (değişiklik kaydı – Commit)" shows that
        # German uses the same word
        parts = [(k, e[COL[k]]) for k in LANGS if k != matched and e.get(COL[k])]
        if all(v.casefold() == word.casefold() for _, v in parts):
            return ""
        return "{{" + "|".join(f"{k}:{v}" for k, v in parts) + "}}" if parts else ""

    def gloss(self, texts, lang, skip=()):
        done, out = set(), list(texts)
        for bi, text in enumerate(texts):
            if bi in skip or not text:
                continue
            taken = [m.span() for m in PROTECT.finditer(text)]
            inserts = []
            for _, i, src, rx in self.patterns[lang]:
                if i in done:
                    continue
                for m in rx.finditer(text):
                    a, b = m.span()
                    if any(a < y and x < b for x, y in taken) or m.group(0).casefold() in STOP[lang]:
                        continue
                    mk = self.marker(self.entries[i], src, m.group(0))
                    if mk:
                        inserts.append((b, mk))
                    taken.append((a, b)); done.add(i)
                    break
            for pos, mk in sorted(inserts, reverse=True):
                text = text[:pos] + " " + mk + text[pos:]
            out[bi] = text
        return out
