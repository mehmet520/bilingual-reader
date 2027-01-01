"""sources.py - a text of the page looked up in the files the page is made from, and a correction written there. The page shows "The cat sits", the source holds
"The <b>cat</b>&nbsp;sits", "The **cat** sits" or "The cat sits" in a Python or JSON string: shown.py ties the two together. A place is looked for by its letters
and digits alone; it is the text only when every sign of it is the same too (compare.py), and only there something is written."""
import html, pathlib, re

from whole_file import alone, write_whole

from . import changes
from .compare import key
from .patch import words
from .record import Problem
from .shown import END, Shown

KINDS = {".html": "html", ".htm": "html", ".md": "mdfile", ".txt": "mdfile", ".py": "string", ".json": "string", ".js": "string", ".mjs": "string",
         ".tsv": "plain", ".csv": "plain", ".yaml": "plain", ".yml": "plain"}
SKIP = {"node_modules", "__pycache__", ".git", "assets"}
OWN = "corrections.json"
NEAR = (32, 12, 6)                                    # letters of context on each side, tried in turn
LINE = re.compile(r"[ \t]*(?:#{1,6}[ \t]+|[-*+][ \t]+|\d{1,3}[.)][ \t]+|>[ \t]?)")      # what begins a text of its own in Markdown


def letters(text):
    return [c for c in text if c.isalnum()]


def _markdown(text):
    """[(start, end, literal)] of the texts in a Markdown file: a paragraph, a heading, a list line, a block of code, a cell"""
    out, at, code, pos = [], None, None, 0

    def close(end):
        nonlocal at
        if at is not None and text[at:end].strip():
            out.append((at, end, False))
        at = None
    for line in text.splitlines(keepends=True):
        a, b, pos = pos, pos + len(line), pos + len(line)
        if line.strip().startswith("```"):
            if code is None:
                close(a); code = b
            else:
                out.append((code, a, True)); code = None
        elif code is not None:
            continue
        elif not line.strip():
            close(a)
        elif line.lstrip().startswith("|"):
            close(a)
            for m in re.finditer(r"[^|\n\r]+", line):
                out.append((a + m.start(), a + m.end(), False))
        else:
            m = LINE.match(line)
            if m:
                close(a); at = a + m.end()
            elif at is None:
                at = a
    close(len(text))
    return out


class Source:
    """A file's text and what the page shows of it: parts [(where it starts in the file, Shown, its letters, the place of each letter in the shown text)]"""

    def __init__(self, path):
        self.path = pathlib.Path(path)
        self.kind = KINDS[self.path.suffix.lower()]
        self.text = self.now()
        self.parts = []
        for a, b, literal in _markdown(self.text) if self.kind == "mdfile" else [(0, len(self.text), False)]:
            s = Shown(self.text[a:b], literal, self.kind)
            at = [i for i, c in enumerate(s.text) if c.isalnum()]
            self.parts.append((a, s, "".join(s.text[i] for i in at), at))

    def now(self):
        with open(self.path, encoding="utf-8", newline="") as f:
            return f.read()

    def find(self, needle):
        """[(number of the part, number of the letter)]"""
        out = []
        for p, (_, _, s, _) in enumerate(self.parts):
            i = s.find(needle)
            while needle and i >= 0:
                out.append((p, i)); i = s.find(needle, i + 1)
        return out

    def line(self, hit):
        start, s, _, at = self.parts[hit[0]]
        places = s.at[at[min(hit[1], len(at) - 1)]]
        return self.text.count("\n", 0, start + (places[0] if places else 0)) + 1

    def shows(self, hit, old):
        """(from, to) in the shown text of the part when it is `old` there, sign for sign and not a piece of a longer word; else None"""
        _, s, _, at = self.parts[hit[0]]
        whole, inner = re.sub(r"\s", "", old), letters(old)
        first = next(i for i, c in enumerate(whole) if c.isalnum())
        last = len(whole) - 1 - next(i for i, c in enumerate(reversed(whole)) if c.isalnum())
        a, b = at[hit[1]], at[hit[1] + len(inner) - 1] + 1

        def signs(i, step, n):                        # so many signs before the first letter, or behind the last one
            while n and 0 <= i + step * (step < 0) < len(s.text):
                i += step
                n -= not s.text[i if step < 0 else i - 1].isspace()
            return i
        a, b = signs(a, -1, first), signs(b, 1, len(whole) - 1 - last)
        beside = (a and s.text[a - 1].isalnum() and s.text[a].isalnum()) or (b < len(s.text) and s.text[b - 1].isalnum() and s.text[b].isalnum())
        part = s.text[a:b]
        return None if beside or END in part or (part.rstrip() != old.rstrip() if s.literal else key(part) != key(old)) else (a, b)


def files(folder):
    """The sources of a page: the text files under <folder>/src (or folder itself when it has no src)"""
    root = pathlib.Path(folder)
    root = root / "src" if (root / "src").is_dir() else root
    out = [f for f in sorted(root.rglob("*")) if f.is_file() and f.suffix.lower() in KINDS and f.name != OWN and not SKIP & set(f.relative_to(root).parts)]
    if not out:
        raise Problem("no source files in %s" % root)
    return out


def load(folder):
    out = []
    for f in files(folder):
        try:
            out.append(Source(f))
        except UnicodeDecodeError:
            continue
    return out


def locate(item, sources):
    """Where the text of a correction or flag stands: [{"file", "line", "how", "source", "i"}]. how: "text": the whole text as the page shows it; "other": its letters,
    but another sign among them (the source was changed since); "words": the changed or flagged words with what stands around them (the source of a list, a test
    or a translation holds only a part of the text)"""
    whole = "".join(letters(item["old"]))
    hits = [(s, i, "text" if s.shows(i, item["old"]) else "other") for s in sources for i in s.find(whole)]
    hits = [h for h in hits if h[2] == "text"] or hits
    if not hits:
        seen = set()
        parts = [(c.get("prefix", ""), c.get("exact", ""), c.get("suffix", "")) for c in item.get("changes") or []] or [("", item.get("quote") or "", "")]
        for before, words_, after in parts:
            b, w, a = ("".join(letters(x)) for x in (before, words_, after))
            # with the letters on both sides, as many as fit anywhere; and with those on one side (a list holds the end or the beginning of a sentence)
            tries = [[(b[-n:], a[:n])] for n in NEAR] + [[(b[-NEAR[1]:], ""), ("", a[:NEAR[1]])]]
            found = []
            for k, pairs in enumerate(tries):
                if k < len(NEAR) and found:
                    continue
                for x, y in pairs:
                    if w and len(x + y) >= 6 or not parts[0][0] and not after and len(w) >= 4:
                        found += [(s, (p, i + len(x)), "words") for s in sources for p, i in s.find(x + w + y)]
            for h in found:
                if (id(h[0]), h[1]) not in seen:
                    seen.add((id(h[0]), h[1])); hits.append(h)
    return [{"file": str(s.path), "line": s.line(i), "how": how, "source": s, "i": i} for s, i, how in hits]


def _escaped(text, kind):
    """The new words as the file writes them, or None when they need a hand"""
    if kind == "string":
        return None if re.search(r"[\"'\\\n]", text) else text
    return html.escape(text, quote=False) if kind == "html" else text


def _place(item, sources):
    """The one place of its whole text"""
    hits = locate(item, sources)
    at = lambda h: "%s:%d" % (pathlib.Path(h["file"]).name, h["line"])
    if not hits:
        raise Problem("its text was not found in the sources")
    if len(hits) > 1:
        raise Problem("its text stands in %d places: %s" % (len(hits), ", ".join(map(at, hits))))
    if hits[0]["how"] == "words":
        raise Problem("only the words were found, not the whole text: " + at(hits[0]))
    if hits[0]["how"] == "other":
        raise Problem("the text has changed since, its letters are the same and its signs or spaces are not: " + at(hits[0]))
    return hits[0]


def _written(item, h):
    """The file with the correction in this place; Problem when a mark or a tag stands inside the changed words, or the result would not show the new text"""
    s, (start, part, _, _) = h["source"], h["source"].parts[h["i"][0]]
    a, b = s.shows(h["i"], item["old"])
    where, new = "%s:%d" % (s.path.name, h["line"]), item["new"].rstrip() if part.literal else re.sub(r"\s+", " ", item["new"]).strip()
    edits = []
    for x, y, t, whole in words(part, a, b, new):
        places = [i for k in range(x, y) for i in part.at[k]]
        inside = set(range(places[0], places[-1] + 1)) - set(places) if places else ()
        if s.kind != "mdfile" and any(i in part.hidden for i in inside):
            raise Problem("the source reads otherwise there (a tag inside the changed words): " + where)
        t = _escaped(t, s.kind)
        if t is None:
            raise Problem("the new words need escaping: " + where)
        edits.append((x, y, t, whole))
    out = part.change(edits)
    shows = Shown(out, part.literal, s.kind).text
    want = part.text[:a] + new + part.text[b:]
    if (shows != want) if part.literal else key(shows) != key(want):
        raise Problem("written there, the page would not show the new text (a sign of it is a mark in this file): " + where)
    return s.text[:start] + out + s.text[start + len(part.md):]


def apply(item, sources):
    """Writes a correction into its one place, only the changed words. -> the place; Problem when it stands nowhere, in several places, or otherwise than on the page, and
    for what a person or an agent has to do (a tag inside the changed words, a quotation mark in a Python string). The file is read again before it is written: what
    somebody else put into it meanwhile stays, and the text is looked for again. sources: [Source]; the one that was written is read anew in it"""
    if item.get("kind") != "edit" or not item.get("new"):
        raise Problem("only a correction with a new text can be applied; this one is %s" % ("a flag" if item.get("kind") != "edit" else "a deletion"))
    changes.check(item)
    h = _place(item, sources)
    with alone(h["source"].path):
        for _ in range(3):
            s = h["source"]
            if s.now() != s.text:
                sources[sources.index(s)] = Source(s.path)
                h = _place(item, sources)
                if h["source"].path != s.path:
                    raise Problem("the source is being changed by another program")
            text = _written(item, h)
            if h["source"].now() == h["source"].text:
                break
        else:
            raise Problem("the source is being changed by another program")
        write_whole(h["source"].path, text)
    sources[sources.index(h["source"])] = Source(h["source"].path)
    return h
