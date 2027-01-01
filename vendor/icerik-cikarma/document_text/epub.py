"""epub.py - an EPUB book: its chapter files in the order of the book, with the headings of its table of contents. Most books mark no headings in the text itself (12 of 18
books looked at had none), so the contents decide where a chapter begins and what it is called. Notes come to the end of the part they belong to."""
import os
import posixpath
import re
import unicodedata
from urllib.parse import unquote, urldefrag

from .errors import Damaged, Protected
from .markup import Node, bold_classes, decode, html_blocks, superscript, tree
from .office import Parts, local
from .record import Page

FONTS = ("http://www.idpf.org/2008/embedding", "http://ns.adobe.com/pdf/enc#RC")      # only the fonts are scrambled: the text can be read

# What is no text of the book: by the mark a book gives it (epub:type, guide), else by its name in the contents and what it looks like
MARKED = {"cover": "cover", "titlepage": "title page", "title-page": "title page", "halftitlepage": "title page", "copyright-page": "copyright page", "toc": "contents",
          "landmarks": "contents", "page-list": "contents", "loi": "contents", "lot": "contents", "index": "index", "bibliography": "bibliography",
          "doc-cover": "cover", "doc-toc": "contents", "doc-index": "index", "doc-bibliography": "bibliography"}
NAMED = {
    "cover": "cover|cover page|front cover|back cover|umschlag|titelbild|kapak|ön kapak|arka kapak|portada|cubierta|omslag",
    "title page": "title page|half title|titelseite|titelblatt|schmutztitel|başlık sayfası|portadilla|titelpagina",
    "copyright page": "copyright|copyright page|impressum|künye|colophon|colofon|créditos|aviso legal|yasal bilgiler",
    "contents": "contents|table of contents|inhalt|inhaltsverzeichnis|içindekiler|fihrist|índice|sumario|tabla de contenido|tabla de contenidos|inhoud|inhoudsopgave|"
                "list of figures|list of tables|list of illustrations|abbildungsverzeichnis|tabellenverzeichnis|şekiller listesi|tablolar listesi",
    "index": "index|subject index|name index|register|stichwortverzeichnis|sachregister|sachverzeichnis|personenregister|namensregister|dizin|indeks|índice alfabético|"
             "índice analítico|trefwoordenregister",
    "bibliography": "bibliography|references|works cited|literatur|literaturverzeichnis|quellenverzeichnis|kaynakça|kaynaklar|bibliyografya|bibliografía|referencias|"
                    "bibliografie|literatuurlijst"}


def same(text):
    """letters and digits only: two writings of one title"""
    return re.sub(r"[\W_]+", "", unicodedata.normalize("NFKC", text).casefold())


NAMES = {same(n): kind for kind, names in NAMED.items() for n in names.split("|")}


class Book:
    def __init__(self, parts):
        self.parts = parts
        box = parts.xml("META-INF/container.xml")
        main = next((e.get("full-path") for e in box.iter() if local(e) == "rootfile"), None) if box is not None else None
        package = parts.xml(main) if main else None
        if package is None:
            raise Damaged("the file has no book in it")
        self.folder = posixpath.dirname(main)
        self.names = {self.key(n): n for n in parts.names}
        items = {e.get("id"): e for e in package.iter() if local(e) == "item"}
        self.spine = [self.file(items[r.get("idref")].get("href")) for r in package.iter() if local(r) == "itemref" and r.get("idref") in items]
        self.title = next((" ".join(e.text.split()) for e in package.iter() if local(e) == "title" and e.text and e.text.strip()), None)
        self.protected(self.spine)
        css = "\n".join(decode(parts.data(n)) for n in parts.names if n.lower().endswith(".css"))
        self.bold = bold_classes(css)
        self.trees = {n: tree(decode(parts.data(n))) for n in dict.fromkeys(self.spine) if n}
        nav = next((self.file(e.get("href")) for e in items.values() if "nav" in (e.get("properties") or "").split()), None)
        ncx = next((self.file(e.get("href")) for e in items.values() if e.get("media-type") == "application/x-dtbncx+xml"), None)
        self.marked = {}
        for e in package.iter():
            if local(e) == "reference":
                self.mark(e.get("type"), e.get("href"), self.folder)
        self.contents = self.from_nav(nav) or self.from_ncx(ncx)

    def key(self, name):
        return unicodedata.normalize("NFC", name).lower()

    def file(self, href, folder=None):
        """The name in the file of a link, or None"""
        name = unquote(urldefrag(href or "")[0])
        return self.names.get(self.key(posixpath.normpath(posixpath.join(self.folder if folder is None else folder, name)))) if name else None

    def mark(self, kind, href, folder):
        name = self.file(href, folder)
        if name and MARKED.get((kind or "").lower()) and not urldefrag(href)[1]:
            self.marked[name] = MARKED[kind.lower()]

    def protected(self, texts):
        """Copy protection: the chapters themselves are encrypted"""
        root = self.parts.xml("META-INF/encryption.xml")
        for data in (e for e in root.iter() if local(e) == "EncryptedData") if root is not None else ():
            how = next((e.get("Algorithm") for e in data.iter() if local(e) == "EncryptionMethod"), "")
            what = next((e.get("URI") for e in data.iter() if local(e) == "CipherReference"), "")
            if how not in FONTS and self.file(what, "") in texts:
                raise Protected("the book is copy-protected (DRM)")

    def from_nav(self, name):
        """[(depth, title, file, id)] of an EPUB 3 contents page"""
        if not name:
            return []
        folder, out = posixpath.dirname(name), []
        root = self.trees.get(name) or tree(decode(self.parts.data(name)))

        def entries(ol, depth):
            for li in (c for c in ol.children if isinstance(c, Node) and c.tag == "li"):
                label = next((c for c in li.children if isinstance(c, Node) and c.tag in ("a", "span")), None)
                inner = [c for c in li.children if isinstance(c, Node) and c.tag == "ol"]
                if label is not None:
                    first = label if label.attrs.get("href") else next((x for o in inner for x in o.walk() if x.attrs.get("href")), label)
                    href = first.attrs.get("href", "")
                    out.append((depth, " ".join(label.text().split()), self.file(href, folder) or (name if href.startswith("#") else None), unquote(urldefrag(href)[1])))
                for o in inner:
                    entries(o, depth + 1)
        for nav in (n for n in root.walk() if n.tag == "nav"):
            if "toc" in nav.kinds() and not out:
                for ol in (c for c in nav.walk() if c.tag == "ol"):
                    entries(ol, 1)
                    break
            elif "landmarks" in nav.kinds():
                for a in (x for x in nav.walk() if x.tag == "a"):
                    for kind in a.kinds():
                        self.mark(kind, a.attrs.get("href"), folder)
        return [e for e in out if e[1] and e[2]]

    def from_ncx(self, name):
        root = self.parts.xml(name) if name else None
        out, folder = [], posixpath.dirname(name or "")

        def entries(e, depth):
            for p in (c for c in e if local(c) == "navPoint"):
                label = next((" ".join("".join(x.itertext()).split()) for x in p if local(x) == "navLabel"), "")
                src = next((x.get("src") or "" for x in p if local(x) == "content"), "")
                if label and self.file(src, folder):
                    out.append((depth, label, self.file(src, folder), unquote(urldefrag(src)[1])))
                entries(p, depth + 1)
        for m in (e for e in root.iter() if local(e) == "navMap") if root is not None else ():
            entries(m, 1)
        return out

    # notes -------------------------------------------------------------------------------------------------------------

    def find_notes(self):
        """-> ({id(link): note}, {id(element of a note)}). A note: {"label", "text" (its element), "file"}"""
        where = {(f, n.attrs[k]): n for f, t in self.trees.items() for n in t.walk() for k in ("id", "name") if n.attrs.get(k)}
        links, moved = {}, {}
        for f, t in self.trees.items():
            for a in (n for n in t.walk() if n.tag == "a" and "#" in n.attrs.get("href", "")):
                label = re.sub(r"[\s\[\]()]", "", a.text())
                sure = a.kinds() & {"noteref", "doc-noteref"}
                if not re.fullmatch(r"\d{1,4}|[*†‡§]{1,3}|[a-z]" if sure else r"\d{1,4}|[*†‡§]{1,3}", label):
                    continue
                target = where.get((self.file(a.attrs["href"], posixpath.dirname(f)) or f, unquote(urldefrag(a.attrs["href"])[1])))
                if target is None or not (sure or self.inside_text(a)):
                    continue
                note = target
                while note.parent and note.tag not in ("aside", "li", "p", "div", "dd", "section", "td"):
                    note = note.parent
                named = {"footnote", "endnote", "rearnote", "note", "doc-footnote", "doc-endnote"} & (note.kinds() | target.kinds())
                if note.tag == "#root" or not (named or sure or re.sub(r"[\s\[\]().:]", "", note.text()[:40]).startswith(label) or note.tag == "li"):
                    continue                               # a number that leads somewhere else, as in an index
                moved.setdefault(id(note), {"label": label, "node": note})
                links[id(a)] = moved[id(note)]
        return links, moved

    @staticmethod
    def inside_text(a):
        """A mark stands after words of its paragraph; the link back to them begins the note"""
        n = a
        while n.parent and n.parent.tag not in ("p", "li", "div", "td", "dd", "blockquote", "h1", "h2", "h3", "h4", "h5", "h6", "#root"):
            n = n.parent
        if not n.parent:
            return False
        before = ""
        for c in n.parent.children:
            if c is n:
                break
            before += c if isinstance(c, str) else c.text()
        return bool(re.search(r"\w", before))


def note_block(note, page, bold, swap):
    """A note as one paragraph: its mark, then its text without the link back"""
    back = {id(a) for a in note["node"].walk() if a.tag == "a" and "#" in a.attrs.get("href", "")
            and (a.kinds() & {"backlink", "doc-backlink"} or not re.search(r"[^\W\d]{2}", a.text()))}
    blocks = html_blocks(note["node"], page, bold, lambda n: "" if id(n) in back else None)
    text = " ".join(b.get("md", b["text"]) for b in blocks if b["type"] != "code")
    plain = " ".join(b["text"] for b in blocks)
    cut = re.compile(r"^\s*(?:\\?\[?%s\\?\]?(?!\w))?\s*(?:[.):](?=\s))?\s*" % re.escape(note["label"]))
    mark = superscript(note["label"]) + " "
    plain, text = mark + cut.sub("", plain), mark + cut.sub("", text)
    return dict({"type": "paragraph", "text": plain, "page": page, "ids": []}, **({"md": text} if text != plain else {})) if len(plain) > len(mark) else None


def place_headings(blocks, entries):
    """The contents' titles into the blocks of one file: a title that the text has too is not written twice. entries: [(depth, title, id)]"""
    at, first = [], {}
    for i, b in enumerate(blocks):
        for name in b["ids"]:
            first.setdefault(name, i)
    for depth, title, anchor in entries:
        i = first.get(anchor, 0)
        at.append((max(i, at[-1][0]) if at else i, depth, title))
    out, used, depth_now, base = [], 0, 0, None
    for k, (i, depth, title) in enumerate(at + [(len(blocks), 0, None)]):
        for b in blocks[used:max(i, used)]:
            if b["type"] == "heading":                     # the file's own headings stand under the title they follow
                base = b["own"] if base is None else base
                b = dict(b, level=min(6, max(depth_now + 2, depth_now + 1 + b["own"] - base + 1)) if depth_now else b["own"])
            out.append(b)
        used = max(i, used)
        if title is None:
            break
        limit = min(used + 4, at[k + 1][0] if k + 1 < len(at) and at[k + 1][0] > used else len(blocks))
        text, want, base = "", same(title), None
        for j in range(used, limit):
            b = blocks[j]
            if b["type"] not in ("paragraph", "heading", "list_item") or len(b["text"].split()) > 25:
                break
            text += " " + b["text"]
            have = same(text)
            if have == want or len(have) > 2 and want.endswith(have) or b["type"] == "heading" and len(want) > 2 and have.startswith(want):
                title = " ".join(text.split()) if len(have) > len(want) else title
                base, used = b.get("own"), j + 1
                break
            if len(want) > 2 and have.endswith(want):      # "Chapter 1" above the title itself
                title = " ".join(text[:-len(b["text"])].split()) + ": " + b["text"].replace("\n", " ") if b["text"] and same(b["text"]) == want else " ".join(text.split())
                base, used = b.get("own"), j + 1
                break
        out.append({"type": "heading", "level": depth + 1, "text": title, "page": blocks[min(i, len(blocks) - 1)]["page"] if blocks else 0, "ids": [], "contents": depth})
        depth_now = depth
    return out


def looks_like(kind, blocks):
    """Does a part that is called so look like it? A chapter about literature is called Literatur too"""
    words = [len(b["text"].split()) for b in blocks if b["type"] != "heading"]
    n, each = sum(words), sum(words) / max(1, len(words))
    return {"cover": n < 400, "title page": n < 400, "copyright page": n < 1200, "contents": each < 15, "index": each < 15,
            "bibliography": len(words) >= 3 and each < 45}[kind]


def leave_out(blocks):
    """-> (blocks, [kinds left out]): the parts that only the name in the contents tells"""
    out, gone, skip = [], [], None
    for i, b in enumerate(blocks):
        if b.get("contents"):
            if skip is not None and b["contents"] <= skip:
                skip = None
            kind = NAMES.get(same(b["text"])) if skip is None else None
            if kind:
                end = next((j for j in range(i + 1, len(blocks)) if (blocks[j].get("contents") or 99) <= b["contents"]), len(blocks))
                if looks_like(kind, blocks[i:end]):
                    skip = b["contents"]; gone.append(kind)
        if skip is None:
            out.append(b)
    return out, gone


def links_only(root):
    """A contents page or an index that nobody marked: nearly all of its text are links into the book"""
    links = [a.text().strip() for a in root.walk() if a.tag == "a" and a.attrs.get("href") and ":" not in a.attrs["href"]]
    if len(links) < 5 or sum(len(t.split()) for t in links) <= 0.7 * len(root.text().split()):
        return None
    return "index" if sum(t.isdigit() for t in links) > len(links) / 2 else "contents"


def read(path, body=False):
    """-> ([Page] one per chapter file, title, blocks, [what was left out]). body: without cover, title page, copyright page, contents, index and bibliography"""
    with Parts(path) as parts:
        book = Book(parts)
        links, moved = book.find_notes()
        pages, blocks, gone, drawn = [], [], [], []

        def swap(n):
            if id(n) in links:
                return superscript(links[id(n)]["label"])
            return "" if id(n) in moved else None
        for number, name in enumerate(book.spine, 1):
            page = Page(number, source="file")
            pages.append(page)
            if not name:                                   # the book names a file that it does not have
                page.status, page.reason, page.source = "unread", "part_missing", None
                continue
            root = book.trees[name]
            marks = {MARKED[k] for n in root.walk() if n.tag in ("body", "nav") or n.tag in ("section", "div") and n.parent.tag == "body" and
                     sum(1 for c in n.parent.children if isinstance(c, Node)) == 1 for k in n.kinds() if k in MARKED}
            kind = book.marked.get(name) or next(iter(marks), None) or links_only(root)
            if body and kind:
                gone.append(kind)
                page.status, page.reason, page.source = "skipped", "left_out", None
                continue
            own = html_blocks(root, number, book.bold, swap)
            marked = {}                                    # the notes stand after the paragraph list of the part whose text has their marks
            for a in (n for n in root.walk() if id(n) in links):
                note = links[id(a)]
                marked.setdefault(id(note), note)
            notes = [b for b in (note_block(n, number, book.bold, swap) for n in marked.values() if not n.get("used")) if b]
            for n in marked.values():
                n["used"] = True
            made = place_headings(own, [(d, t, i) for d, t, f, i in book.contents if f == name])
            if all(b["type"] == "heading" for b in made) and any(id(n) in moved for n in root.walk()):
                own = made = []                            # its notes stand with their chapters now
            made = with_notes(made, notes)
            page.lines = [s for b in made for s in b["text"].split("\n")]
            if not own and not notes:                      # a title of the contents is no text of the page
                page.status, page.source, page.lines = "blank", None, []
            if any(n.tag in ("img", "image") for n in root.walk()):
                drawn.append(page)
            blocks += made
        if not any(p.status == "read" for p in pages):
            for p in drawn:
                p.status, p.reason = "unread", "only_pictures"
        if body:
            blocks, more = leave_out(blocks)
            gone += more
        for b in blocks:
            b.pop("ids", None); b.pop("own", None)
        return pages, book.title, blocks, list(dict.fromkeys(gone))


def with_notes(blocks, notes):
    """Each note at the end of the part that has its mark"""
    if not notes:
        return blocks
    out, waiting = [], list(notes)
    parts = [i for i, b in enumerate(blocks) if b.get("contents")] + [len(blocks)]
    start = 0
    for end in parts:
        piece = blocks[start:end]
        out += piece
        marks = set(re.findall("[⁰¹²³⁴⁵⁶⁷⁸⁹]+|[*†‡§]+|(?<=[a-zäöüß.,])[a-z]\\b", " ".join(b["text"] for b in piece))) if waiting else ()
        here = [n for n in waiting if n["text"].split(" ", 1)[0] in marks]
        out += here
        waiting = [n for n in waiting if n not in here]
        start = end
    return out + waiting
