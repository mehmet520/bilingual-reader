"""shown.py - a source and the text the page shows for it. The reader corrects the text as the page shows it ("The cat sits on the mat."); the source holds more than that
("The **cat** sits on [the mat](https://…).", "The <b>cat</b>&nbsp;sits", a Python or JSON string with escapes). Each character the reader sees is tied to its place in the
source, so that a correction changes those places alone. It knows nothing of files, pages or languages."""
import html, re

from .compare import NUMBER, key, signs

END = "\x1e"                                           # between two texts of one source (two paragraphs, two cells): it is never part of a text
GLOSS = re.compile(r"\{\{(?:en|tr|de):[^{}|]+(?:\|(?:en|tr|de):[^{}|]+)*\}\}")            # {{en:state|de:Zustand}}: the page shows it as a note
VERSE = re.compile(r"^\[\d{1,3}:\d{1,3}[\d:,-]*\](?!\()\s*")                           # [13:28] at the start of a paragraph: not shown
# Markdown's inline marks in the order the pages read them: (pattern, its groups 1 and 3 are the marks; 1: code, nothing in it is a mark)
PAIRS = ((re.compile(r"(`)([^`\1\2]+)(`)"), 1),
         (re.compile(r"(\*\*\s*)(.+?)(\s*\*\*)"), 0),
         (re.compile(r"(<su[bp]>)(.{1,40}?)(</su[bp]>)"), 0),
         (re.compile(r"(\[)([^\]]+)(\]\(\S+?\))"), 0),
         (re.compile(r"(?<![*\w])(\*)(?![\s*])([^*\n\1]+?)(?<![\s*])(\*)(?![*\w])"), 0),
         (re.compile(r"(?<![\w_])(_)(?![\s_])([^_\n\1]+?)(?<![\s_])(_)(?![\w_])"), 0))
INLINE = {"a", "abbr", "b", "bdi", "cite", "code", "del", "dfn", "em", "i", "img", "ins", "kbd", "mark", "q", "s", "small", "span", "strong", "sub", "sup", "u", "var", "wbr"}
HOLDER = r"\{l:[^}]*\}"                                # a builder's placeholder in the text
TAG = re.compile(r"<!--.*?-->|<(/?)([a-zA-Z][\w-]*)[^<>]*>|" + HOLDER, re.S)
ENTITY = re.compile(r"&(?:#\d+|#x[0-9a-fA-F]+|\w+);")
ESCAPE = re.compile(r"\\u([0-9a-fA-F]{4})(?:\\u([dD][c-fC-F][0-9a-fA-F]{2}))?|\\([nrt\"'\\/])|\\\n")


class Shown:
    """text: what the page shows, white space as one space; at: for each of its characters the places in the source it stands for; pairs: the marks around a
    text ((start, end) of the opening one, of the closing one); notes: marks that belong to the word before them; lead: where the text begins (after a verse mark).
    kind: "md" one Markdown block, "mdfile" one with HTML in it, "html", "string" (the source of a program or JSON), "plain"; literal: a block of
    code, as it is; "line": its white space as one space, as pages before 1.3 sent it"""

    def __init__(self, source, literal=False, kind="md"):
        self.md, self.pairs, self.notes, self.kind, self.literal, self.lead = source, [], [], kind, literal, 0
        self.hidden, instead = set(), {}               # instead: place -> (the character shown, the places it stands for)
        if literal == "line":
            self._read({})
        elif literal:
            self.text, self.at = source, [[i] for i in range(len(source))]
        else:
            for read in {"md": [self._markdown], "mdfile": [self._markdown, self._tags, self._entities], "html": [self._tags, self._entities],
                         "string": [self._tags, self._entities, self._escapes], "plain": [self._tags, self._tabs]}[kind]:
                read(instead)
            self._read(instead)
        self.real = {i for c, places in zip(self.text, self.at) if not c.isspace() for i in places}    # the places with a character the reader sees
        self.signs, self.keep = (source, list(range(len(source)))) if literal else signs(self.text)

    def _hide(self, a, b):
        self.hidden.update(range(a, b))

    def _markdown(self, instead):
        md, see = self.md, list(self.md)               # see: the line the next pattern reads; a mark already read is a \1, code a \2

        def hide(a, b):
            self._hide(a, b); see[a:b] = "\1" * (b - a)
        m = VERSE.match(md)
        self.lead = m.end() if m else 0
        hide(0, self.lead)
        for m in GLOSS.finditer(md):
            self.notes.append(m.span()); hide(*m.span())
        for m in re.finditer(r"\\(?=\n)|" + HOLDER, md):   # a hard line break
            hide(*m.span())
        for rx, code in PAIRS:
            for m in list(rx.finditer("".join(see))):
                self.pairs.append((m.span(1), m.span(3))); hide(*m.span(1)); hide(*m.span(3))
                if code:
                    see[m.start(2):m.end(2)] = "\2" * (m.end(2) - m.start(2))
        for m in NUMBER.finditer(md):
            self._hide(*m.span())

    def _tags(self, instead):
        open_ = []
        for m in TAG.finditer(self.md):
            if m.start() in self.hidden:
                continue
            self._hide(*m.span())
            name = (m.group(2) or "").lower()
            if name == "br":
                instead[m.start()] = (" ", range(m.start(), m.start()))
            elif name and name not in INLINE:
                instead[m.start()] = (END, range(m.start(), m.start()))
            elif name and not m.group(1):
                open_.append((name, m.span()))
            elif name:
                k = next((k for k in range(len(open_) - 1, -1, -1) if open_[k][0] == name), None)
                if k is not None:
                    self.pairs.append((open_[k][1], m.span())); del open_[k:]

    def _entities(self, instead):
        for m in ENTITY.finditer(self.md):
            c = html.unescape(m.group(0))
            if c != m.group(0) and m.start() not in self.hidden:
                self._hide(*m.span()); instead[m.start()] = (c, range(*m.span()))

    def _escapes(self, instead):
        for m in ESCAPE.finditer(self.md):
            if m.start() in self.hidden:
                continue
            if m.group(1):
                c = chr(int(m.group(1), 16)) if not m.group(2) else bytes.fromhex(m.group(1) + m.group(2)).decode("utf-16-be", "replace")
            else:
                c = {"n": " ", "r": " ", "t": " "}.get(m.group(3), m.group(3)) if m.group(3) else ""
            self._hide(*m.span())
            if c:
                instead[m.start()] = (c, range(*m.span()))

    def _tabs(self, instead):
        for m in re.finditer("\t", self.md):
            self._hide(*m.span()); instead[m.start()] = (END, range(*m.span()))

    def _read(self, instead):
        text, self.at = [], []
        for i, c in enumerate(self.md):
            if i in instead:
                shown, places = instead[i]
            elif i in self.hidden:
                continue
            else:
                shown, places = c, range(i, i + 1)
            for c in shown:
                c = " " if c.isspace() and c != END else c
                if c == " " and (not text or text[-1] in " " + END):
                    if text and text[-1] == " ":
                        self.at[-1].extend(places)
                    continue
                text.append(c); self.at.append(list(places))
        if text and text[-1] == " ":
            text.pop(); self.at.pop()
        self.text = "".join(text)

    def spans(self, sentences):
        """(start, end) in text of each sentence, or None when they are not exactly this text"""
        if self.literal:
            return [(0, len(self.text))] if len(sentences) == 1 and sentences[0].rstrip() == self.text.rstrip() and sentences[0].strip() else None
        want = [signs(s)[0] for s in sentences]
        if not want or not all(want) or key(self.text) != key(" ".join(sentences)):
            return None
        keep, out, n = self.keep, [], 0
        for w in want:
            out.append((keep[n], keep[n + len(w) - 1] + 1)); n += len(w)
        # what is not compared (a number, a small x^(…)) belongs to the sentence it stands in, white space to none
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
                add[i] = add.get(i, "") + (Shown(t).text if whole and not r else t)
        for a, b in self.notes:
            word = self._next(range(a - 1, -1, -1))
            if word in gone:
                gone.update(range(a, b))
                if a and self.md[a - 1].isspace() and a - 1 not in gone and (b == len(self.md) or self.md[b].isspace()):
                    gone.add(a - 1)
        for m in NUMBER.finditer(self.md) if self.kind == "md" and not self.literal else ():   # the number of a sentence that was taken out
            word = self._next(range(m.end(), len(self.md)))
            if word in gone and word not in add:
                gone.update(range(*m.span()))
        for o, c in self.pairs:
            if not any(i not in gone and i in self.real for i in range(o[1], c[0])) and not any(o[1] <= i <= c[0] and i in add for i in add):
                gone.update(range(*o)); gone.update(range(*c))
        return "".join(add.get(i, "") + ("" if i in gone or i == len(self.md) else self.md[i]) for i in range(len(self.md) + 1))

    def _next(self, places):
        """The first of these places with a character the reader sees"""
        return next((i for i in places if i in self.real), None)

    def _after(self, k):
        """Where a text goes that stands before text[k]: behind the character before it and behind the marks that end there"""
        if self.kind != "md" and (not k or self.text[k - 1] == END):   # before the first word of a text, outside a mark that begins there
            i, begins = next((p[0] for p in self.at[k:] if p), len(self.md)), {o[1]: o[0] for o, _ in self.pairs}
            while i in begins:
                i = begins[i]
            return i
        while k and not self.at[k - 1]:               # a line break of HTML stands for no character
            k -= 1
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
