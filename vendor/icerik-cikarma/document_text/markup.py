"""markup.py - a line of text with its bold parts and links, and the blocks of a web page's or a book chapter's HTML. The readers of EPUB, PowerPoint, OpenDocument
and RTF give their blocks with it: "text" is the plain text, "md" the same line as Markdown (left out when it says nothing more)."""
import re
from html.parser import HTMLParser

BREAK = "\u2028"                         # a line break inside a paragraph, while the line is collected
TITLE = 200                              # characters of a heading at most
NOTHING = re.compile("[\u00ad\u200b\u2060\ufeff]")      # soft hyphens and the like: they would cut a word for a search or a dictionary
SUPERSCRIPT = str.maketrans("0123456789", "⁰¹²³⁴⁵⁶⁷⁸⁹")


def superscript(label):
    """The mark of a note: 12 -> ¹²; a sign (*, †) stays"""
    return str(label).translate(SUPERSCRIPT)


def escaped(text):
    """Plain text as Markdown"""
    return re.sub(r"([\\`*_\[\]<])", r"\\\1", text)


class Line:
    """Collects the runs of one paragraph"""
    def __init__(self):
        self.runs = []

    def add(self, text, bold=False, link=None):
        text = NOTHING.sub("", text)
        if text:
            if self.runs and self.runs[-1][1:] == (bold, link):
                self.runs[-1] = (self.runs[-1][0] + text, bold, link)
            else:
                self.runs.append((text, bold, link))

    def __bool__(self):
        return any(t.strip() for t, _b, _l in self.runs)

    def is_title(self):
        """A whole paragraph in a heading style is a style used wrongly, not a heading"""
        return len(self.plain()) <= TITLE

    def parts(self):
        """The runs with white space as one space and none around a line break"""
        out, before = [], " "
        for text, bold, link in self.runs:
            text = re.sub(r"[ \t\r\n\f\v]*%s\s*" % BREAK, BREAK, re.sub(r"[ \t\r\n\f\v]+", " ", text))
            if before[-1] in (" ", BREAK):
                text = text.lstrip(" ")
            if text:
                out.append([text, bold, link]); before = text
        while out and not out[-1][0].strip():
            out.pop()
        if out:
            out[-1][0] = out[-1][0].rstrip()
        while out and not out[0][0].strip():
            out.pop(0)
        if out:
            out[0][0] = out[0][0].lstrip()
        return out

    def plain(self):
        return re.sub(" *%s *" % BREAK, "\n", "".join(t for t, _b, _l in self.parts()))

    def markdown(self):
        runs, out = self.parts(), ""
        for i, (text, bold, link) in enumerate(runs):
            after = runs[i + 1][0][:1] if i + 1 < len(runs) else ""
            if bold and len(text.strip()) <= 2 and after.isalpha():
                bold = False                               # a large first letter, not a bold word
            for piece in re.split("(%s)" % BREAK, text):
                core = piece.strip()
                if piece == BREAK:
                    out = out.rstrip(" ") + "\\\n"
                elif core and (bold or link):
                    s = escaped(core.replace("[", "(").replace("]", ")") if link else core)      # Markdown ends a link's words at the first ]
                    if link:
                        s = "[%s](%s)" % (s, re.sub(r"[\s()<>]", lambda m: "%%%02X" % ord(m.group()), link))
                    start, end = piece[:len(piece) - len(piece.lstrip())], piece[len(piece.rstrip()):]
                    out += start + ("**%s**" % s if bold else s) + end
                else:
                    out += escaped(piece)
        return re.sub(r"\*\*(\s*)\*\*", r"\1", out).strip()

    def block(self, kind, page, **more):
        """-> the block of this line"""
        b = dict({"type": kind, "text": self.plain(), "page": page}, **more)
        if kind == "heading":
            b["text"] = " ".join(b["text"].split())
        elif self.markdown() != b["text"]:
            b["md"] = self.markdown()
        return b


def external(link):
    """A link that leads out of the document, or None"""
    return link.strip() if link and re.match(r"(?i)\s*(https?://|mailto:)", link) else None


# HTML --------------------------------------------------------------------------------------------------------------------

VOID = {"area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"}
BLOCKS = {"address", "article", "aside", "blockquote", "body", "center", "dd", "details", "div", "dl", "dt", "fieldset", "figcaption", "figure", "footer", "form",
          "h1", "h2", "h3", "h4", "h5", "h6", "header", "hr", "html", "li", "main", "nav", "ol", "p", "pre", "section", "summary", "table", "tbody", "td", "tfoot", "th",
          "thead", "tr", "ul"}
SILENT = {"script", "style", "head", "template", "title", "rp", "rt", "svg", "audio", "video", "object", "iframe", "noscript"}
DEEP = 150                               # a file that never closes its tags does not become a tree without end


class Node:
    __slots__ = ("tag", "attrs", "children", "parent", "depth")

    def __init__(self, tag, attrs=None, parent=None):
        self.tag, self.attrs, self.children, self.parent, self.depth = tag, attrs or {}, [], parent, parent.depth + 1 if parent else 0

    def kinds(self):
        """epub:type and role as words: {"footnote"}, {"doc-noteref"}"""
        return set((self.attrs.get("epub:type", "") + " " + self.attrs.get("role", "")).lower().split())

    def walk(self):
        yield self
        for c in self.children:
            if isinstance(c, Node):
                yield from c.walk()

    def text(self):
        return "".join(c if isinstance(c, str) else c.text() for c in self.children if isinstance(c, str) or c.tag not in SILENT)


class _Tree(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.root = self.at = Node("#root")

    def handle_starttag(self, tag, attrs, closed=False):
        tag = tag.rsplit(":", 1)[-1]
        if tag in BLOCKS:                                  # a paragraph that was not closed ends here
            n = self.at
            while n.parent and n.tag != "p" and n.tag not in BLOCKS:
                n = n.parent
            if n.tag == "p":
                self.at = n.parent
        n = Node(tag, {k: v or "" for k, v in attrs}, self.at)
        self.at.children.append(n)
        if not closed and tag not in VOID and n.depth < DEEP:
            self.at = n

    def handle_startendtag(self, tag, attrs):
        self.handle_starttag(tag, attrs, closed=True)

    def handle_endtag(self, tag):
        tag, n = tag.rsplit(":", 1)[-1], self.at
        while n.parent and n.tag != tag:
            n = n.parent
        if n.parent:
            self.at = n.parent

    def handle_data(self, data):
        self.at.children.append(data)


def tree(html):
    t = _Tree()
    t.feed(html)
    t.close()
    return t.root


def decode(raw):
    """The bytes of an HTML file, by its own declaration"""
    if raw.startswith((b"\xff\xfe", b"\xfe\xff")):
        return raw.decode("utf-16", "replace")
    m = re.search(rb"(?:encoding|charset)\s*=\s*[\"']?([\w-]+)", raw[:1024])
    try:
        return raw.decode(m.group(1).decode() if m else "utf-8", "replace").lstrip("\ufeff")
    except LookupError:
        return raw.decode("utf-8", "replace").lstrip("\ufeff")


def bold_classes(css):
    """The classes that a style sheet makes bold"""
    out = set()
    for selectors, rules in re.findall(r"([^{}]+)\{([^{}]*)\}", re.sub(r"/\*.*?\*/", "", css, flags=re.S)):
        if re.search(r"(?i)font-weight\s*:\s*(bold|bolder|[6-9]00)", rules):
            out.update(m.group(1) for s in selectors.split(",") for m in [re.fullmatch(r"\s*[\w-]*\.([\w-]+)\s*", s)] if m)
    return out


class Blocks:
    """The blocks of a tree. Each has "ids": the ids of the elements that begin in it or just before it. swap(node) -> None (read it as it is), "" (leave it out) or the
    text that stands in its place (a note's mark)"""
    def __init__(self, page, bold=(), swap=lambda node: None):
        self.page, self.bold, self.swap, self.out = page, set(bold), swap, []
        self.line, self.ids, self.item = Line(), [], None

    def flush(self, kind="paragraph", **more):
        if not self.line:
            self.line = Line()
            return
        if kind == "paragraph" and self.item is not None:
            kind, more = "list_item", self.item            # only the first paragraph of a list item has the mark
            self.item = None
        b = self.line.block(kind, self.page, **more)
        b["ids"], self.ids, self.line = self.ids, [], Line()
        self.out.append(b)

    def is_bold(self, n):
        weight = re.search(r"(?i)font-weight\s*:\s*(\w+)", n.attrs.get("style", ""))
        if weight:
            return weight.group(1).lower() in ("bold", "bolder", "600", "700", "800", "900")
        return n.tag in ("b", "strong") or bool(self.bold & set(n.attrs.get("class", "").split()))

    def read(self, n, bold=False, link=None, heading=None):
        for key in ("id", "name"):
            if n.attrs.get(key) and (key == "id" or n.tag == "a"):
                self.ids.append(n.attrs[key])
        if n.tag in SILENT or "hidden" in n.attrs or re.search(r"(?i)display\s*:\s*none", n.attrs.get("style", "")) or n.kinds() & {"pagebreak", "doc-pagebreak"}:
            return
        instead = self.swap(n)
        if instead is not None:
            self.line.add(instead)
            return
        if n.tag == "br":
            if self.line.runs and self.line.runs[-1][0].endswith(BREAK) and heading is None:
                self.flush()                               # two breaks: a new paragraph
            else:
                self.line.add(BREAK, bold, link)
            return
        if n.tag == "img":
            alt = n.attrs.get("alt", "").strip()
            if len(alt) == 1 and alt.isalpha():            # a drawn first letter
                self.line.add(alt)
            return
        if n.tag == "math":
            self.line.add(n.attrs.get("alttext") or " ".join(n.text().split()))
            return
        if n.tag == "a":
            link = external(n.attrs.get("href")) or link
        bold = (bold or self.is_bold(n)) and heading is None
        if n.tag == "table" and self.table(n):
            return
        if n.tag == "pre":
            self.flush()
            text = n.text().strip("\n")
            if text.strip():
                self.out.append({"type": "code", "text": text, "page": self.page, "ids": self.ids}); self.ids = []
            return
        m = re.fullmatch("h([1-6])", n.tag)
        if m:
            heading = int(m.group(1))
        block = n.tag in BLOCKS
        if block:
            self.flush()
        count = None
        if n.tag == "ol":
            count = int(n.attrs["start"]) if re.fullmatch(r"\d{1,3}", n.attrs.get("start", "")) else 1
        for c in n.children:
            if isinstance(c, str):
                self.line.add(c, bold, link)
                continue
            if c.tag == "li" and n.tag in ("ul", "ol"):
                self.flush()
                self.item = {} if count is None else {"number": count}
                count = None if count is None else count + 1
                self.read(c, bold, link)
                self.flush(); self.item = None
            else:
                self.read(c, bold, link, heading)
        if block:
            if m:
                self.flush("heading", level=heading, own=heading)
            elif heading is None:
                self.flush()
            else:
                self.line.add(" ")

    def table(self, n):
        """A table of data as one block; False for a table that only arranges the page (one column, or whole paragraphs in a cell)"""
        rows = []
        for tr in (x for x in n.walk() if x.tag == "tr"):
            cells = [c for c in tr.children if isinstance(c, Node) and c.tag in ("td", "th")]
            lines = []
            for c in cells:
                inner = Blocks(self.page, self.bold, self.swap)
                inner.read(c); inner.flush()
                lines.append(" ".join(b["text"].replace("\n", " ") for b in inner.out))
                self.ids += [i for b in inner.out for i in b["ids"]] + inner.ids
            if any(lines):
                rows.append(lines)
        if not rows or max(map(len, rows)) < 2 or any(len(c.split()) > 60 for r in rows for c in r):
            return False
        self.flush()
        self.out.append({"type": "table", "rows": rows, "text": "\n".join("\t".join(r) for r in rows), "page": self.page, "ids": self.ids}); self.ids = []
        return True


def html_blocks(root, page=1, bold=(), swap=lambda node: None):
    b = Blocks(page, bold, swap)
    b.read(root)
    b.flush()
    if b.ids and b.out:
        b.out[-1]["ids"] += b.ids
    return b.out
