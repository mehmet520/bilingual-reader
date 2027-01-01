"""opendocument.py - an OpenDocument text (LibreOffice, Google Docs): headings, paragraphs, lists, tables, notes, text boxes. Generated lists (the table of contents, the
index) are left out of the blocks when only the body is asked for."""
from .errors import Damaged, NeedsPassword
from .markup import BREAK, Line, external, superscript
from .office import Parts, local
from .record import Page

T, S, F = ("{urn:oasis:names:tc:opendocument:xmlns:%s:1.0}" % n for n in ("text", "style", "xsl-fo-compatible"))
GENERATED = {"table-of-content": "contents", "illustration-index": "contents", "table-index": "contents", "object-index": "contents", "user-index": "contents",
             "alphabetical-index": "index", "bibliography": "bibliography"}


class Text:
    def __init__(self, parts, body):
        self.body, self.out, self.left, self.waiting, self.count = body, [], [], [], {}
        self.styles, self.lists = {}, {}
        for part in ("styles.xml", "content.xml"):
            root = parts.xml(part)
            for e in root.iter() if root is not None else ():
                if e.tag == S + "style":
                    pr = next((c for c in e if c.tag == S + "text-properties"), None)
                    weight = pr.get(F + "font-weight") if pr is not None else None
                    self.styles[e.get(S + "name")] = (e.get(S + "parent-style-name"), None if weight is None else weight in ("bold", "600", "700", "800", "900"))
                elif e.tag == T + "list-style":
                    self.lists[e.get(S + "name")] = {c.get(T + "level"): local(c) == "list-level-style-number" for c in e}

    def bold(self, name):
        for _ in range(10):
            parent, bold = self.styles.get(name, (None, None))
            if bold is not None or parent is None:
                return bold
            name = parent
        return None

    def heading(self, name):
        """A title style, by its name or that of a style it stands on"""
        for _ in range(10):
            if name in ("Title", "Heading"):
                return 1
            name = self.styles.get(name, (None, None))[0]
        return None

    def inline(self, e, line, bold, link=None):
        line.add(e.text or "", bold, link)
        for c in e:
            name = local(c)
            if name == "s":
                line.add(" " * min(int(c.get(T + "c") or 1), 50), bold, link)
            elif name == "tab":
                line.add(" ", bold, link)
            elif name == "line-break":
                line.add(BREAK, bold, link)
            elif name == "note":
                mark = superscript("".join(next((x for x in c if local(x) == "note-citation"), c).itertext()).strip() or "*")
                line.add(mark)
                note = Text.__new__(Text)
                note.__dict__.update(self.__dict__, out=[], waiting=[])
                for b in (x for x in c if local(x) == "note-body"):
                    note.read(b)
                if note.out:
                    b = {"type": "paragraph", "text": mark + " " + " ".join(x["text"] for x in note.out), "page": 1}
                    md = mark + " " + " ".join(x.get("md", x["text"]) for x in note.out)
                    self.waiting.append(dict(b, md=md) if md != b["text"] else b)
            elif name in ("annotation", "annotation-end", "bookmark", "bookmark-start", "bookmark-end", "bibliography-mark") and name != "bibliography-mark":
                pass
            elif name in ("frame", "custom-shape", "g", "rect"):
                self.boxes.append(c)                       # a text box stands after the paragraph it is anchored in
            else:
                href = c.get("{http://www.w3.org/1999/xlink}href") if name == "a" else None
                own = self.bold(c.get(T + "style-name")) if name == "span" else None
                self.inline(c, line, bold if own is None else own, external(href) or link)
            line.add(c.tail or "", bold, link)

    def paragraph(self, e, item=None):
        style, line, outer = e.get(T + "style-name"), Line(), getattr(self, "boxes", [])
        self.boxes = []
        level = int(e.get(T + "outline-level") or 1) if e.tag == T + "h" else self.heading(style)
        self.inline(e, line, bool(self.bold(style)) and level is None)
        made, level = bool(line), level if line.is_title() else None
        if made:
            self.out.append(line.block("heading", 1, level=min(level, 6)) if level else line.block("list_item", 1, **item) if item is not None else line.block("paragraph", 1))
        boxes, self.boxes = self.boxes, outer
        for b in boxes:
            self.read(b)
        return made

    def list(self, e, style=None, depth=1):
        style = e.get(T + "style-name") or style
        numbered = self.lists.get(style, {}).get(str(depth), False)
        n = self.count.get((style, depth), 0) if e.get(T + "continue-numbering") == "true" else 0
        for c in (x for x in e if local(x) in ("list-item", "list-header")):
            n += local(c) == "list-item"
            item = {"number": int(c.get(T + "start-value") or n)} if numbered and local(c) == "list-item" else {}
            first = True
            for x in c:
                if x.tag in (T + "p", T + "h"):
                    if self.paragraph(x, item if first else None):
                        first = False
                elif local(x) == "list":
                    self.list(x, style, depth + 1)
                else:
                    self.read((x,))
        self.count[(style, depth)] = n

    def read(self, parts):
        for e in parts:
            name = local(e)
            if e.tag in (T + "p", T + "h"):
                self.paragraph(e)
            elif name == "list":
                self.list(e)
            elif name == "table":
                rows = []
                for row in (x for x in e.iter() if local(x) == "table-row"):
                    cells = []
                    for c in (x for x in row if local(x) == "table-cell"):
                        inner = Text.__new__(Text)
                        inner.__dict__.update(self.__dict__, out=[])
                        inner.read(c)
                        cells.append(" ".join(b["text"].replace("\n", " ") for b in inner.out))
                    if any(cells):
                        rows.append(cells)
                if rows:
                    self.out.append({"type": "table", "rows": rows, "text": "\n".join("\t".join(r) for r in rows), "page": 1})
            elif name in GENERATED and self.body:
                self.left.append(GENERATED[name])
            elif name not in ("tracked-changes", "annotation", "sequence-decls", "forms", "index-title-template", "table-of-content-source", "alphabetical-index-source"):
                self.read(e)


def read(path, body=False):
    """-> ([Page], title, blocks, [what was left out])"""
    with Parts(path) as parts:
        manifest = parts.xml("META-INF/manifest.xml")
        if manifest is not None and any(local(e) == "encryption-data" for e in manifest.iter()):
            raise NeedsPassword("the document needs a password")
        root = parts.xml("content.xml")
        office = next((c for e in root if local(e) == "body" for c in e if local(c) == "text"), None) if root is not None else None
        if office is None:
            raise Damaged("the file has no OpenDocument text in it")
        text = Text(parts, body)
        text.boxes = []
        text.read(office)
        meta = parts.xml("meta.xml")
        title = next((" ".join(e.text.split()) for e in meta.iter() if local(e) == "title" and e.text), "") if meta is not None else ""
    blocks = text.out + text.waiting
    return [Page(1, source="file", lines=[s for b in blocks for s in b["text"].split("\n")])], title if 3 <= len(title) <= 120 else None, blocks, list(dict.fromkeys(text.left))
