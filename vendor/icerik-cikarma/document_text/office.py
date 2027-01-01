"""office.py - Word, Excel, PowerPoint and EPUB files: ZIP folders with XML, read with the standard library. What macOS reads better goes through textutil (.doc, .rtf,
.odt, .html); Word's Markdown comes from pandoc when it is installed."""
import datetime
import posixpath
import re
import zipfile
from html.parser import HTMLParser
from urllib.parse import unquote
from xml.etree import ElementTree

from .errors import Damaged
from .record import Page
from .tools import Failed, run, tool

W = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"
A = "{http://schemas.openxmlformats.org/drawingml/2006/main}"
R = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}"


def local(element):
    return element.tag.rsplit("}", 1)[-1] if isinstance(element.tag, str) else ""


class Parts:
    """The files of an Office document"""
    def __init__(self, path):
        try:
            self.zip = zipfile.ZipFile(path)
        except (zipfile.BadZipFile, OSError) as e:
            raise Damaged("the file can not be opened: %s" % e)
        self.names = set(self.zip.namelist())

    def __enter__(self):
        return self

    def __exit__(self, *_):
        self.zip.close()

    def data(self, name):
        try:
            return self.zip.read(name)
        except (zipfile.BadZipFile, RuntimeError, OSError, EOFError) as e:
            raise Damaged("%s can not be read: %s" % (name, e))

    def xml(self, name):
        """The part's root element, or None when the document has no such part"""
        if name not in self.names:
            return None
        try:
            return ElementTree.fromstring(self.data(name))
        except ElementTree.ParseError as e:
            raise Damaged("%s can not be read: %s" % (name, e))

    def related(self, name):
        """{id: part} of a part's relationships"""
        folder, base = posixpath.split(name)
        root = self.xml("%s/_rels/%s.rels" % (folder, base))
        out = {}
        for r in root if root is not None else ():
            target = r.get("Target") or ""
            out[r.get("Id")] = target[1:] if target.startswith("/") else posixpath.normpath(posixpath.join(folder, target))
        return out

    def title(self):
        root = self.xml("docProps/core.xml")
        t = next((e.text for e in root.iter() if local(e) == "title" and e.text), "").strip() if root is not None else ""
        return t if 3 <= len(t) <= 120 else None


# Word --------------------------------------------------------------------------------------------------------------------

def word_lines(element, styles):
    """The paragraphs and table rows under an element: [(type, level, text, cells)]. A text box stands after the paragraph it is anchored in; the second copy of
    it that Word writes for old programs (mc:Fallback) is left out, and so is deleted text"""
    out = []
    for child in element:
        name = local(child)
        if name == "p":
            text, boxes = [], []

            def walk(e):
                for x in e:
                    n = local(x)
                    if n == "txbxContent":
                        boxes.extend(word_lines(x, styles))
                    elif n in ("Fallback", "delText", "instrText", "pPr", "del", "moveFrom"):
                        continue
                    elif n == "t":
                        text.append(x.text or "")
                    elif n == "tab":
                        text.append("\t")
                    elif n in ("br", "cr"):
                        text.append("\n")
                    elif n == "noBreakHyphen":
                        text.append("-")
                    else:
                        walk(x)
            walk(child)
            pr = child.find(W + "pPr")
            style = pr.find(W + "pStyle") if pr is not None else None
            kind, level = styles.get(style.get(W + "val"), ("paragraph", None)) if style is not None else ("paragraph", None)
            if kind == "paragraph" and pr is not None and pr.find(W + "numPr") is not None:
                kind = "list_item"
            for s in "".join(text).split("\n"):
                out.append((kind, level, s.strip(), None))
            out += boxes
        elif name == "tbl":
            for row in child.iter(W + "tr"):
                cells = [" ".join(t for _k, _l, t, _c in word_lines(c, styles) if t) for c in row.findall(W + "tc")]
                if any(cells):
                    out.append(("table", None, "\t".join(cells).strip(), cells))
        elif name not in ("sectPr", "Fallback"):
            out += word_lines(child, styles)
    return out


def word_styles(parts):
    """style id -> ("heading", level) for Title and Heading 1 to 6, in whatever language Word shows them"""
    root, out = parts.xml("word/styles.xml"), {}
    for s in root.iter(W + "style") if root is not None else ():
        name = s.find(W + "name")
        name = (name.get(W + "val") or "").lower() if name is not None else ""
        m = re.fullmatch(r"heading ([1-6])", name)
        if m or name == "title":
            out[s.get(W + "styleId")] = ("heading", int(m.group(1)) if m else 1)
    return out


def word(path):
    """-> ([Page], title, blocks). The text, then what stands in headers and footers, then the notes"""
    with Parts(path) as parts:
        main = next((n for n in sorted(parts.names) if re.fullmatch(r"word/document\d*\.xml", n)), None)
        if main is None:
            raise Damaged("the file has no Word document in it")
        styles, rows = word_styles(parts), word_lines(parts.xml(main), word_styles(parts))
        for part in sorted((n for n in parts.names if re.fullmatch(r"word/(header|footer|footnotes|endnotes)\d*\.xml", n)),
                           key=lambda n: (["header", "footer", "footnotes", "endnotes"].index(re.search(r"[a-z]+(?=\d*\.xml)", n).group()), n)):
            root = parts.xml(part)
            # a note with a type is the line that separates the notes from the text
            for e in (x for x in root if x.get(W + "type") is None) if "notes" in part else (root,):
                rows += word_lines(e, styles)
        title = parts.title()
    blocks = []
    for kind, level, text, cells in rows:
        if kind == "table" and blocks and blocks[-1]["type"] == "table":
            blocks[-1]["rows"].append(cells); blocks[-1]["text"] += "\n" + text
        elif text:
            blocks.append({"type": kind, "text": text, "page": 1})
            if kind == "heading":
                blocks[-1]["level"] = level
            elif kind == "table":
                blocks[-1]["rows"] = [cells]
    return [Page(1, source="file", lines=[t for _k, _l, t, _c in rows])], title, blocks


def pandoc_markdown(path, kind):
    """A Word, OpenDocument, RTF or EPUB file as GitHub Markdown (headings, lists, tables, footnotes, code), or None without pandoc"""
    pandoc = tool("pandoc")
    if not pandoc:
        return None
    try:
        return run([pandoc, path, "-f", kind, "-t", "gfm-raw_html", "-s", "--wrap=none"], timeout=300)
    except Failed as e:
        raise Damaged(str(e))


# Excel -------------------------------------------------------------------------------------------------------------------

def date_styles(parts):
    """cell style number -> "date", "time" or "both", for cells that show a date"""
    root, out = parts.xml("xl/styles.xml"), {}
    if root is None:
        return out
    own = {int(f.get("numFmtId")): re.sub(r'"[^"]*"|\[[^\]]*\]|\\.', "", f.get("formatCode") or "").lower() for f in root.iter() if local(f) == "numFmt"}
    for i, xf in enumerate(next((e for e in root if local(e) == "cellXfs"), ())):
        n = int(xf.get("numFmtId") or 0)
        code = own.get(n, "")
        day, hour = n in (14, 15, 16, 17, 22) or bool(re.search(r"[dy]|mmm", code)), n in (18, 19, 20, 21, 22, 45, 46, 47) or bool(re.search(r"[hs]", code))
        if day or hour:
            out[i] = "both" if day and hour else "date" if day else "time"
    return out


def as_date(number, how, from_1904):
    try:
        t = datetime.datetime(*((1904, 1, 1) if from_1904 else (1899, 12, 30))) + datetime.timedelta(days=number, microseconds=500000)
    except (OverflowError, ValueError):
        return None
    return t.strftime({"date": "%Y-%m-%d", "time": "%H:%M", "both": "%Y-%m-%d %H:%M"}[how])


def excel(path):
    """-> ([Page] one per sheet, title, blocks). A cell shows its stored value; dates as 2026-12-31, formulas with their last result"""
    with Parts(path) as parts:
        book = parts.xml("xl/workbook.xml")
        if book is None:
            raise Damaged("the file has no Excel workbook in it")
        shared = parts.xml("xl/sharedStrings.xml")

        def words(e):                                      # without the reading of Japanese characters (rPh)
            return "".join(x.text or "" for x in e if local(x) == "t") + "".join(t.text or "" for r in e if local(r) == "r" for t in r if local(t) == "t")
        strings = [words(si) for si in shared] if shared is not None else []
        dates, related = date_styles(parts), parts.related("xl/workbook.xml")
        from_1904 = any(local(e) == "workbookPr" and e.get("date1904") in ("1", "true") for e in book)

        def value(c):
            v, kind = next((x.text or "" for x in c if local(x) == "v"), ""), c.get("t")
            if kind == "s":
                return strings[int(v)] if v.isdigit() and int(v) < len(strings) else ""
            if kind == "inlineStr":
                return "".join(words(x) for x in c if local(x) == "is")
            if kind == "b":
                return "TRUE" if v == "1" else "FALSE"
            if kind in (None, "n") and v:
                try:
                    number, how = float(v), dates.get(int(c.get("s") or 0))
                    return (as_date(number, how, from_1904) if how else None) or "%.12g" % number if abs(number) < 1e12 else v
                except ValueError:
                    pass
            return v
        pages, blocks = [], []
        for n, sheet in enumerate((e for e in book.iter() if local(e) == "sheet"), 1):
            root = parts.xml(related.get(sheet.get(R + "id"), "xl/worksheets/sheet%d.xml" % n))
            rows = []
            for row in (e for e in root.iter() if local(e) == "row") if root is not None else ():
                cells = []
                for c in row:
                    column = 0
                    for letter in re.match(r"[A-Z]*", c.get("r") or "").group():
                        column = column * 26 + ord(letter) - 64
                    while len(cells) < min(column - 1, 1000):
                        cells.append("")                   # an empty cell keeps its column
                    cells.append(" ".join(value(c).split()))
                if any(cells):
                    rows.append(cells)
            name = sheet.get("name") or str(n)
            pages.append(Page(n, source="file", name=name, lines=["\t".join(r).strip() for r in rows]))
            if rows:
                blocks += [{"type": "heading", "level": 2, "text": name, "page": n}, {"type": "table", "rows": rows, "text": pages[-1].text, "page": n}]
        return pages, parts.title(), blocks


# PowerPoint --------------------------------------------------------------------------------------------------------------

def powerpoint(path):
    """-> ([Page] one per slide, in the order of the show, title, blocks). Speaker notes are not read"""
    with Parts(path) as parts:
        show = parts.xml("ppt/presentation.xml")
        if show is None:
            raise Damaged("the file has no presentation in it")
        related = parts.related("ppt/presentation.xml")
        pages, blocks = [], []
        for n, slide in enumerate((e for e in show.iter() if local(e) == "sldId"), 1):
            root, lines = parts.xml(related.get(slide.get(R + "id"), "")), []
            for shape in root.iter() if root is not None else ():
                if shape.tag == A + "tbl":
                    rows = [[" ".join("".join(t.text or "" for t in p.iter(A + "t")) for p in c.iter(A + "p")).strip() for c in row.findall(A + "tc")]
                            for row in shape.iter(A + "tr")]
                    lines += ["\t".join(r).strip() for r in rows]
                    blocks.append({"type": "table", "rows": rows, "text": "\n".join("\t".join(r) for r in rows), "page": n})
                elif local(shape) == "sp":                 # a table stands in a graphicFrame, not in a shape
                    place = next((e.get("type") for e in shape.iter() if local(e) == "ph"), None)
                    if place in ("sldNum", "dt", "ftr"):
                        continue
                    for p in shape.iter(A + "p"):
                        text = "".join("\n" if local(t) == "br" else t.text or "" for t in p.iter() if local(t) in ("t", "br"))
                        for s in filter(None, (x.strip() for x in text.split("\n"))):
                            lines.append(s)
                            blocks.append({"type": "heading", "level": 2, "text": s, "page": n} if place in ("title", "ctrTitle") else {"type": "paragraph", "text": s, "page": n})
            pages.append(Page(n, source="file", lines=lines))
        return pages, parts.title(), blocks


# EPUB and what textutil reads ------------------------------------------------------------------------------------------

class _Text(HTMLParser):
    """The text of a chapter: rows [heading level, "item" or None, text]"""
    BREAKS = {"p", "div", "li", "br", "tr", "h1", "h2", "h3", "h4", "h5", "h6", "blockquote", "section", "article", "table", "ul", "ol", "dt", "dd", "hr", "figcaption"}

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.rows, self.silent = [[None, ""]], 0

    def handle_starttag(self, tag, _attributes):
        if tag in ("script", "style", "head"):
            self.silent += 1
        elif tag in self.BREAKS:
            self.rows.append([int(tag[1]) if re.fullmatch("h[1-6]", tag) else "item" if tag == "li" else self.rows[-1][0] if tag in ("br", "p") and not self.rows[-1][1].strip() else None, ""])
        elif tag in ("td", "th"):
            self.rows[-1][1] += "\t"

    def handle_startendtag(self, tag, attributes):         # <script src="..."/> has no end tag
        if tag in self.BREAKS:
            self.handle_starttag(tag, attributes)

    def handle_endtag(self, tag):
        if tag in ("script", "style", "head"):
            self.silent = max(0, self.silent - 1)
        elif tag in self.BREAKS:
            self.rows.append([None, ""])

    def handle_data(self, data):
        if not self.silent:
            self.rows[-1][1] += re.sub(r"\s+", " ", data)


def epub(path):
    """-> ([Page] one per chapter file, title, blocks)"""
    with Parts(path) as parts:
        box = parts.xml("META-INF/container.xml")
        main = next((e.get("full-path") for e in box.iter() if local(e) == "rootfile"), None) if box is not None else None
        package = parts.xml(main) if main else None
        if package is None:
            raise Damaged("the file has no book in it")
        files = {e.get("id"): unquote(posixpath.normpath(posixpath.join(posixpath.dirname(main), e.get("href") or ""))) for e in package.iter() if local(e) == "item"}
        title = next((e.text.strip() for e in package.iter() if local(e) == "title" and e.text), None)
        pages, blocks = [], []
        for n, ref in enumerate((e for e in package.iter() if local(e) == "itemref"), 1):
            name, reader = files.get(ref.get("idref"), ""), _Text()
            if name in parts.names:
                reader.feed(parts.data(name).decode("utf-8", "replace"))
            rows = [(k, t.strip()) for k, t in reader.rows if t.strip()]
            pages.append(Page(n, source="file", lines=[t for _k, t in rows]))
            for k, t in rows:
                blocks.append({"type": "heading", "level": k, "text": t, "page": n} if isinstance(k, int)
                              else {"type": "list_item" if k == "item" else "paragraph", "text": t, "page": n})
        return pages, title, blocks


def textutil(path):
    """-> ([Page], None, None): what macOS makes of .doc, .rtf, .odt, .html, .webarchive"""
    try:
        said = run(["/usr/bin/textutil", "-convert", "txt", "-stdout", path], timeout=60)
    except Failed as e:
        raise Damaged(str(e))
    return [Page(1, source="file", lines=[s.strip() for s in re.split("[\n\u2028\u2029\f]", said.replace("\r", "\n"))])], None, None
