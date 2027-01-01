"""page_sentences.py - where the sentences of a text begin and end: the page core's one rule (PageCore.sentences, assets/page-sentences.js) in Python, for a
page builder, a translation or a checker that must count the same sentences as the page. The word lists of both are assets/page-sentences.json, and
tests/fixtures/sentences.json holds both to one result; a change of the rule is made in both files.
  sentences(text, lang="", tex=False, long=None)        -> [(start, end)]   places in the text, without the white space around
  split_sentences(texts, lang="", tex=False, long=None) -> [[sentence]]     per text, white space as one space
  align(a, b)                                           -> [(n of a, n of b)]   which sentences of a translation belong together, by their lengths
tex: a formula written $…$ or $$…$$ is never cut (default: $ is money). long: a sentence over 300 characters of a language that writes few full stops (Arabic)
is cut at its clauses too (default: on for the languages of "long").
Usage: python3 page_sentences.py LANG [--tex] < text   -> one sentence a line"""
import functools, json, pathlib, re, sys, unicodedata

DATA = json.loads((pathlib.Path(__file__).resolve().parents[1] / "assets" / "page-sentences.json").read_text(encoding="utf-8"))
ENDS, WIDE, CLOSE, BRACKET, OPEN, FORMULA = ".!?…؟。！？۔।።", "。！？", ")]}\"'”“’‘»«›‹」』）", ")]}）", "([{（", "\ue100"
LEAD, JOIN = OPEN + CLOSE + "„‚¿¡*_#~-–—", "/>|=+&→"
LONG, PIECE, CLAUSE = 300, 120, "،؛:\u06d6\u06d7\u06d8\u06d9\u06da\u06db\u06dc"
TEX = re.compile(r"\$\$(?:\\.|[^$\\])+\$\$|\$(?:\\.|[^$\\])+\$", re.S)
ROMAN = re.compile(r"[IVXLC]+")
# the white space of JavaScript's \s: the two sides must cut the same
SPACES = frozenset("\t\n\v\f\r \u00a0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200a\u2028\u2029\u202f\u205f\u3000\ufeff")

_cat = functools.lru_cache(None)(unicodedata.category)


def _letter(c): return bool(c) and _cat(c)[0] == "L"
def _small(c): return bool(c) and _cat(c) == "Ll"
def _capital(c): return bool(c) and _cat(c) in ("Lu", "Lt")
def _digit(c): return bool(c) and _cat(c) == "Nd"
def _at(s, i): return s[i:i + 1]


def _skip_space(s, i):
    while i < len(s) and s[i] in SPACES:
        i += 1
    return i


def _word_at(s, i):
    a = i
    while i < len(s) and _letter(s[i]):
        i += 1
    return s[a:i]


def _strip(s):
    return s.strip("".join(SPACES))


def _one_space(s):
    return re.sub("[%s]+" % "".join(SPACES), " ", s)


@functools.lru_cache(None)
def _rules(lang):
    """The word lists of a language ("" or one without lists: the common ones)"""
    l = (lang or "")[:2].lower()
    pick = lambda name: (lambda d: frozenset(d.get(l, d.get("*", "")).split()))(DATA.get(name) or {})
    r = {n: pick(n) for n in ("never", "number", "maybe", "names", "units", "brands", "elided", "months", "starters")}
    r.update({n: l in (DATA.get(n) or "").split() for n in ("ordinals", "long")})
    r["suffix"] = tuple(x[1:] for x in r["number"] if x[0] == "~")
    return r


def _last_word(s):
    """The word a full stop stands behind, without what opens before it -> (word, its place)"""
    z = a = len(s)
    while a > 0 and s[a - 1] not in SPACES:
        a -= 1
    while a < z and s[a] in LEAD:
        a += 1
    return s[a:z], a


def _short(t, most=3):
    """Words of one to three letters with full stops between them ("z.B", "s.a.v")"""
    return all(0 < len(p) <= most and all(_letter(c) for c in p) for p in t.split("."))


def _dotted(s, w, a):
    """"e. V" -> ["e.v", "v"]: the word with the short dotted words before it, the longest first"""
    out, i = [w.lower()], a
    while True:
        j = i
        while j > 0 and s[j - 1] in SPACES:
            j -= 1
        if j == 0 or s[j - 1] != ".":
            return out
        b = j
        while b > 0 and s[b - 1] not in SPACES:
            b -= 1
        t, k = s[b:j - 1], 0
        while k < len(t) and not _letter(t[k]):
            k += 1
        t = t[k:]
        if not t or not _short(t):
            return out
        out.insert(0, (t + ".").lower() + out[0])
        i = b


def _numeral(t):
    """A Roman numeral or a single capital stands first ("Kap. IV", "Abb. A")"""
    m = ROMAN.match(t)
    return bool((m and not _letter(_at(t, m.end()))) or (_capital(_at(t, 0)) and _cat(t[0]) == "Lu" and not _letter(_at(t, 1))))


def _ends_here(s, mark, shut, t, n, R):
    """Whether a sentence ends between s (from its beginning to the end mark) and the text from n on. mark: the end marks; shut: what closes behind them"""
    i, c, bracket = n, "", False                       # what comes next: its first letter or digit, and whether a bracket opens before it
    if _at(t, n) and t[n] in JOIN:
        return False                                    # "Settings… > Services"
    while i < len(t):
        c = t[i]
        if _letter(c) or _digit(c) or c == FORMULA or t[i:i + 2] == "__":
            break
        bracket = bracket or c in OPEN
        i += 1
    if i >= len(t):
        return False                                    # only marks are left
    word, near = _word_at(t, i), i == n or not bracket
    if _small(c):                                       # it goes on with a small letter; Dutch "'s Morgens"
        if not (word in R["elided"] and i > 0 and t[i - 1] in "'’"):
            return False
        return _capital(_at(t, _skip_space(t, i + len(word))))
    if _digit(c) and bracket:                           # "(3 defa)", "(1990)"
        k = i
        while k < len(t) and not _letter(t[k]):
            k += 1
        if k >= len(t) or not _capital(t[k]) or any(x in ")]}" for x in t[i:k]):
            return False
    if mark == "…" or (len(mark) > 1 and not mark.strip(".")):
        return not (s == "" or s[-1] in SPACES)         # " … " is an omission inside a sentence, "word…" may end one
    if mark == "!" and _last_word(s)[0].lower() in R["brands"]:
        return False                                    # "FRITZ! Box"
    if mark != ".":
        return True
    in_bracket = any(x in BRACKET for x in shut)
    if shut and not in_bracket:
        return True                                     # a closed quotation: "… Ende.“ Dann"
    w, a = _last_word(s)
    if not w:
        return True
    alone = not any(_letter(x) or _digit(x) or x == FORMULA for x in s[:a])
    one, before = len(w) == 1 and _letter(w), _strip(s[:a])
    starter, num, low = near and word.lower() in R["starters"], _digit(c) and near, w.lower()
    if _digit(w[0]) and all(_digit(x) or x == "." for x in w):
        if alone:
            return False                                # "1. Kapitel", "2.1. Titel"
        if len(w) > 2 or num:
            return True
        if before[-1:] == "." and _last_word(before[:-1])[0].lower() in R["number"]:
            return True                                 # "Siehe Abb. 1. Ende"
        return not (word.lower() in R["months"] or (R["ordinals"] and _capital(c) and not starter))   # "3. Oktober", "der 2. Weltkrieg"
    if alone and not in_bracket and (one or ROMAN.fullmatch(w)):
        return False                                    # "I. Kısım", "A. Allgemeines"
    pair = low + "." + word.lower()
    if one and (pair in R["never"] or pair in R["maybe"]):
        return False                                    # "44 v. | Chr."
    if (one or (w == low and w in R["units"])) and before and _digit(before[-1]):
        return True                                     # a unit: "0,6 s. Der"
    forms = _dotted(s, w, a)
    for f in forms:
        if f in R["never"]:
            return False
        if f in R["number"] and (num or (near and not starter and _numeral(t[i:]))):
            return False                                # "Abb. 1", "Kap. IV"
        if f in R["maybe"]:
            return starter
    if num and any(low.endswith(x) for x in R["suffix"]):
        return False                                    # "Hauptstr. 5"
    if (one and len(forms) > 1) or ("." in w and _short(w)):
        return starter and _capital(w[-1])              # another dotted abbreviation: "(s.a.v.)", "U.S."
    if one:
        p = _word_at(t, i)
        if num or (0 < len(p) <= 3 and _at(t, i + len(p)) == "." and (i + len(p) + 1 >= len(t) or t[i + len(p) + 1] in SPACES or t[i + len(p) + 1] in ",;:)]")):
            return False                                # "z. | B.", "v. 3"
        if low in R["names"] and _capital(c) and _name(before):
            return False                                # "Ahmed b. Hanbel"
        if _capital(w):
            return starter                              # an initial
    return True


def _name(before):
    """Whether a name stands at the end: a word with a capital"""
    b = len(before)
    while b > 0 and (_letter(before[b - 1]) or before[b - 1] in "’'"):
        b -= 1
    return b < len(before) and _cat(before[b]) == "Lu"


def _unspaced(t, i, n):
    """A missing space: "think of!Heuristics are" (not after a full stop: "z.B", ".NET")"""
    if t[i] not in "!?" or not _capital(_at(t, n)) or len(_word_at(t, n)) < 2:
        return False
    a = i
    while a > 0 and i - a < 40 and _letter(t[a - 1]):
        a -= 1
    return i - a >= 2 and (a == 0 or i - a == 40 or t[a - 1] in SPACES)


def _clauses(t, a, z):
    out, last = [], a
    if z - a <= LONG:
        return out
    for i in range(a, z):
        if t[i] in CLAUSE:
            k = _skip_space(t, i + 1)
            if k - last >= PIECE and len(_strip(t[k:z])) >= PIECE / 2:
                out.append(k)
                last = k
    return out


def sentences(text, lang="", tex=False, long=None):
    """-> [(start, end)]: the places of the sentences in the text, without the white space around"""
    R, t, cuts = _rules(lang), text or "", []
    if tex:
        t = TEX.sub(lambda m: FORMULA * len(m.group(0)), t)
    start = i = first = _skip_space(t, 0)
    while i < len(t):
        if t[i] not in ENDS:
            i += 1
            continue
        j = i
        while j < len(t) and t[j] in ENDS:
            j += 1
        k = j
        while k < len(t) and (t[k] in CLOSE or t[k] in ENDS):
            k += 1
        n = _skip_space(t, k)
        if n >= len(t):
            break
        if (n > k or t[j - 1] in WIDE or _unspaced(t, i, n)) and _ends_here(t[start:i], t[i:j], t[j:k], t, n, R):
            cuts.append(n)
            start = i = n
        else:
            i = k
    out, a = [], first
    for z in cuts + [len(t)]:
        for m in (_clauses(t, a, z) if (R["long"] if long is None else long) else []) + [z]:
            e = m
            while e > a and t[e - 1] in SPACES:
                e -= 1
            if e > a:
                out.append((a, e))
            a = m
    return out


def split_sentences(texts, lang="", tex=False, long=None):
    """The sentences of each text -> [[sentence]], white space as one space"""
    return [[_one_space(t[a:z]) for a, z in sentences(t, lang, tex, long)] for t in ((x or "") for x in texts)]


def align(a, b):
    """Sentence groups of two languages by their lengths (after Gale and Church, simplified): 1-1, 1-2, 2-1, 1-3, 3-1, 2-2, the path with the smallest
    difference. a, b: the sentences or their lengths -> [(n of a, n of b)]"""
    a, b = [[x if isinstance(x, (int, float)) else len(x) for x in v] for v in (a, b)]
    n, m, inf = len(a), len(b), float("inf")
    ra = sum(b) / max(1, sum(a))
    D, P = [[inf] * (m + 1) for _ in range(n + 1)], [[None] * (m + 1) for _ in range(n + 1)]
    D[0][0] = 0
    for i in range(n + 1):
        for j in range(m + 1):
            if D[i][j] == inf:
                continue
            for di, dj in ((1, 1), (1, 2), (2, 1), (1, 3), (3, 1), (2, 2)):
                I, J = i + di, j + dj
                if I > n or J > m:
                    continue
                la, lb = sum(a[i:I]) * ra, sum(b[j:J])
                c = D[i][j] + abs(la - lb) / (la + lb + 1) + (0 if di == dj == 1 else 0.15)
                if c < D[I][J]:
                    D[I][J], P[I][J] = c, (i, j)
    if D[n][m] == inf:
        return [(n, m)]
    g, i, j = [], n, m
    while i or j:
        p = P[i][j]
        g.insert(0, (i - p[0], j - p[1]))
        i, j = p
    return g


if __name__ == "__main__":
    a = [x for x in sys.argv[1:] if not x.startswith("--")]
    print("\n".join(split_sentences([sys.stdin.read()], a[0] if a else "", tex="--tex" in sys.argv)[0]))
