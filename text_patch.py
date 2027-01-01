# text_patch.py - a corrected text written back into its Markdown source: only what changed is replaced. The reader corrects the text as the
# page shows it ("The cat sits on the mat."); the source holds more than that ("The **cat** sits on [the mat](https://…)."). Each character
# the reader sees is tied to its place in the source; the words that differ are replaced there, everything else (bold, links, term marks,
# line breaks, the sentences nobody touched) stays as it is, character by character. A mark that is left without text goes with it.
# It knows nothing of files, languages or pages: who calls it finds the text (same) and puts the result into its file.
#   shown(md)                     -> the text as the page shows it
#   same(md, old)                 -> whether md shows exactly these sentences
#   patch(md, old, new)           -> the new Markdown, or None when md does not show `old`
#   pieces(md, old, new)          -> the new Markdown of each new sentence (to translate it), or None for one that cannot be cut out
#   put(md, old, new, texts)      -> the same change in a translation: md its Markdown, old its sentences as Markdown, texts {index in new:
#                                    the new translation}; the other sentences stay
#   plain(md), lead(md)           -> the Markdown to translate: one line (breaks: a block's line breaks as Markdown's hard ones), without term
#                                    marks and the verse mark at its start; that mark
# old: the sentences as shown; new: [{"t": text, "from": [indexes in old], "changed": bool}] in their order.
import difflib, re

GLOSS = re.compile(r"\{\{(?:en|tr|de):[^{}|]+(?:\|(?:en|tr|de):[^{}|]+)*\}\}")            # {{en:state|de:Zustand}}: the page shows it as a note
VERSE = re.compile(r"^\[\d{1,3}:\d{1,3}[\d:,-]*\](?!\()\s*")                           # [13:28] at the start of a paragraph: not shown
NUMBER = re.compile("[\u2460-\u2473\u24ea-\u24ff\u2776-\u2793]\\s?")                       # ① …: not part of a sentence on the page
# the page's inline marks in the order it reads them (reader_page.inline): (pattern, the groups that are marks)
PAIRS = ((re.compile(r"(`)([^`\1\2]+)(`)"), 1),
         (re.compile(r"(\*\*\s*)(.+?)(\s*\*\*)"), 0),
         (re.compile(r"(<su[bp]>)(.{1,40}?)(</su[bp]>)"), 0),
         (re.compile(r"(\[)([^\]]+)(\]\(\S+?\))"), 0),
         (re.compile(r"(?<![*\w])(\*)(?![\s*])([^*\n\1]+?)(?<![\s*])(\*)(?![*\w])"), 0),
         (re.compile(r"(?<![\w_])(_)(?![\s_])([^_\n\1]+?)(?<![\s_])(_)(?![\w_])"), 0))
WORD = re.compile(r"\s|[^\s\w]|\w+")

# a page read back with pandoc has H₂O and x^(n+1) where the page shows a small 2 and n+1
SMALL = str.maketrans("⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁼⁽⁾ⁿⁱ₀₁₂₃₄₅₆₇₈₉₊₋₌₍₎−", "0123456789+-=()ni0123456789+-=()-")
SCRIPT = re.compile(r"[_^]\(([^()\n]{1,40})\)")


def squeeze(s):
    """A text without spaces and without the characters that can be marks: what two readings of one sentence have in common"""
    return re.sub(r"[\s*_`]+", "", SCRIPT.sub(r"\1", NUMBER.sub("", s))).translate(SMALL)


class Shown:
    """Markdown and the text it shows. text: that text, white space as one space; at: for each of its characters the places in md it
    stands for; pairs: the marks around a text ((start, end) of the opening one, of the closing one); notes: marks that belong to the
    word before them; lead: where the text begins (after a verse mark)"""

    def __init__(self, md, literal=False):
        self.md, self.pairs, self.notes = md, [], []
        see, hidden = list(md), set()                 # see: the line the next pattern reads; a mark already read is a \1, code a \2
        m = None if literal else VERSE.match(md)
        self.lead = m.end() if m else 0

        def hide(a, b):
            hidden.update(range(a, b)); see[a:b] = "\1" * (b - a)
        hide(0, self.lead)
        if not literal:
            for m in GLOSS.finditer(md):
                self.notes.append(m.span()); hide(*m.span())
            for rx, code in PAIRS:
                for m in list(rx.finditer("".join(see))):
                    self.pairs.append((m.span(1), m.span(3))); hide(*m.span(1)); hide(*m.span(3))
                    if code:
                        see[m.start(2):m.end(2)] = "\2" * (m.end(2) - m.start(2))
        hidden.update(i for m in NUMBER.finditer(md) for i in range(*m.span()))
        text, self.at = [], []
        for i, c in enumerate(md):
            if i in hidden:
                continue
            c = " " if c.isspace() else c
            if c == " " and (not text or text[-1] == " "):
                if text:
                    self.at[-1].append(i)
                continue
            text.append(c); self.at.append([i])
        if text and text[-1] == " ":
            text.pop(); self.at.pop()
        self.text, self.hidden = "".join(text), hidden
        script = {i for m in SCRIPT.finditer(self.text) for i in (m.start(), m.start() + 1, m.end() - 1)}
        self.keep = [i for i, c in enumerate(text) if i not in script and squeeze(c)]
        self.bare = "".join(text[i] for i in self.keep).translate(SMALL)

    def spans(self, sentences):
        """(start, end) in text of each sentence, or None when they are not exactly this text"""
        keep, want = self.keep, [squeeze(s) for s in sentences]
        if not want or not all(want) or self.bare != "".join(want):
            return None
        out, n = [], 0
        for w in want:
            out.append((keep[n], keep[n + len(w) - 1] + 1)); n += len(w)
        # marks the squeezed text leaves out (a lone *) belong to the sentence they stand in, white space to none
        ends = [b for _, b in out]
        for k, (a, b) in enumerate(out):
            lo, hi = ends[k - 1] if k else 0, out[k + 1][0] if k + 1 < len(out) else len(self.text)
            while a > lo and k == 0 and not self.text[a - 1].isspace():
                a -= 1
            while b < hi and not self.text[b].isspace():
                b += 1
            out[k] = (a, b); ends[k] = b
        return out

    def source(self, a, b):
        """(start, end) in md of text[a:b] with the marks around it that belong to it alone; None when a mark begins in it and ends outside"""
        lo, hi = self.at[a][0], self.at[b - 1][-1] + 1
        for _ in self.pairs:                          # **[text](url)**: one pair more in each round
            for o, c in self.pairs:
                if o[1] <= hi and c[0] >= lo and (o[0] >= lo or not self._seen(o[1], lo)) and (c[1] <= hi or not self._seen(hi, c[0])):
                    lo, hi = min(lo, o[0]), max(hi, c[1])
        return None if any((lo <= o[0] < hi) != (lo <= c[0] < hi) for o, c in self.pairs) else (lo, hi)

    def _seen(self, a, b):
        return self._next(range(a, b)) is not None

    def change(self, edits):
        """md with text[a:b] replaced by t for each (a, b, t, whole); whole: t is Markdown and takes the place of the marks in text[a:b] too.
        A mark without text left in it goes, and so does a note whose word is gone"""
        gone, add = set(), {}                         # add: place in md -> text put before it
        for a, b, t, whole in edits:
            r = self.source(a, b) if whole else None
            places = list(range(*r)) if r else [i for k in range(a, b) for i in self.at[k]]
            gone.update(places)
            if t:
                i = places[0] if places else self._after(a)
                add[i] = add.get(i, "") + (shown(t) if whole and not r else t)
        for a, b in self.notes:
            word = self._next(range(a - 1, -1, -1))
            if word in gone:
                gone.update(range(a, b))
                if a and self.md[a - 1].isspace() and a - 1 not in gone and (b == len(self.md) or self.md[b].isspace()):
                    gone.add(a - 1)
        for m in NUMBER.finditer(self.md):            # the number of a sentence that was taken out
            word = self._next(range(m.end(), len(self.md)))
            if word in gone and word not in add:
                gone.update(range(*m.span()))
        for o, c in self.pairs:
            if not any(i not in gone and i not in self.hidden for i in range(o[1], c[0])) and not any(o[1] <= i <= c[0] and i in add for i in add):
                gone.update(range(*o)); gone.update(range(*c))
        return "".join(add.get(i, "") + ("" if i in gone or i == len(self.md) else self.md[i]) for i in range(len(self.md) + 1))

    def _next(self, places):
        """The first of these places with a character the reader sees"""
        return next((i for i in places if i not in self.hidden and not self.md[i].isspace()), None)

    def _after(self, k):
        """Where a text goes that stands before text[k]: behind the character before it and behind the marks that end there"""
        if k == 0:
            return self.lead
        i = self.at[k - 1][-1] + 1
        ends = {c[0]: c[1] for _, c in self.pairs}
        for a, b in self.notes:
            ends[a] = b
            if a and self.md[a - 1].isspace():        # "state {{de:Zustand}}": behind the note, not between the word and its note
                ends[a - 1] = b
        while i in ends:
            i = ends[i]
        return i


def _groups(new, n):
    """The new sentences by the old ones they come from: [(first, last old index, [indexes in new])], in order; None when they do not
    follow the order of the old ones"""
    out = []
    for k, x in enumerate(new):
        f = x.get("from") or []
        if not f:                                     # a sentence of its own: with the one before it
            if out:
                out[-1][2].append(k)
            else:
                out.append([0, -1, [k]])
        elif out and out[-1][1] >= 0 and min(f) <= out[-1][1]:
            out[-1][0], out[-1][1] = min(out[-1][0], min(f)), max(out[-1][1], max(f)); out[-1][2].append(k)
        elif out and out[-1][1] < 0:
            out[-1][0], out[-1][1] = min(f), max(f); out[-1][2].append(k)
        else:
            out.append([min(f), max(f), [k]])
    if len(out) == 1 and out[0][1] < 0:
        out[0][:2] = [0, n - 1]
    return None if any(b[0] <= a[1] for a, b in zip(out, out[1:])) else out


def _edits(s, spans, new, whole):
    """The replacements in s.text; whole(group) -> the group's text as one replacement (a translation), or None: word by word"""
    g, out, at = _groups(new, len(spans)), [], 0
    if g is None:
        g = [[0, len(spans) - 1, list(range(len(new)))]]
    for first, last, ks in g:
        a, b = spans[first][0], spans[last][1]
        if first > at:                                # old sentences left out before this group, with the space behind them
            out.append((spans[at][0], a, "", False))
        at = last + 1
        t = whole(ks)
        if t is not None:
            out.append((a, b, t, True)); continue
        t = " ".join(re.sub(r"\s+", " ", new[k]["t"]).strip() for k in ks)
        if not any(new[k].get("from") for k in ks):   # a new text in place of all: the old words' marks are not its own
            out.append((a, b, t, True)); continue
        if len(ks) == 1 and not new[ks[0]].get("changed") and len(new[ks[0]].get("from") or []) == last - first + 1:
            continue                                  # as it was (or sentences merged as they were): nothing to write
        x, y = WORD.findall(s.text[a:b]), WORD.findall(t)
        pos = [a]
        for w in x:
            pos.append(pos[-1] + len(w))
        for op, i1, i2, j1, j2 in difflib.SequenceMatcher(None, [w.translate(SMALL) for w in x], [w.translate(SMALL) for w in y], autojunk=False).get_opcodes():
            if op != "equal":
                out.append((pos[i1], pos[i2], "".join(y[j1:j2]), False))
    if at < len(spans):
        out.append((spans[at - 1][1] if at else 0, len(s.text), "", False))
    return out


def shown(md, literal=False):
    return Shown(md, literal).text


def same(md, old, literal=False):
    return Shown(md, literal).spans(old) is not None


def lead(md):
    m = VERSE.match(md)
    return m.group(0) if m else ""


def plain(md, breaks=False):
    return re.sub(r" ?" + GLOSS.pattern, "", md[len(lead(md)):]).strip().replace("\n", "\\\n" if breaks else " ")


def patch(md, old, new, literal=False):
    s = Shown(md, literal)
    spans = s.spans(old)
    return None if spans is None else s.change(_edits(s, spans, new, lambda ks: None))


def pieces(md, old, new):
    done = patch(md, old, new)
    if done is None:
        return [None] * len(new)
    s = Shown(done)
    spans, out = s.spans([x["t"] for x in new]), []
    for a, b in spans or []:
        r = s.source(a, b)
        out.append(plain(done[slice(*r)]) if r else None)
    return out or [None] * len(new)


def put(md, old, new, texts):
    s = Shown(md)
    spans = s.spans([shown(x) for x in old])
    if spans is None:
        return None

    def whole(ks):
        if not any(k in texts for k in ks):
            return None
        return " ".join(texts[k] if k in texts else _kept(s, spans, new[k]["from"]) for k in ks)
    return s.change(_edits(s, spans, [dict(x, changed=False, **({} if k in texts else {"t": " ".join(s.text[slice(*spans[i])] for i in x["from"])}))
                                      for k, x in enumerate(new)], whole))


def _kept(s, spans, ix):
    out = []
    for i in ix:
        r = s.source(*spans[i])
        out.append(s.md[slice(*r)] if r else s.text[slice(*spans[i])])
    return " ".join(out)
