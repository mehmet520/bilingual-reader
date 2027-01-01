"""document_text - the text of a document, page by page, and the truth about what could not be read. It only reads: no file is changed, nothing is sent anywhere.

    import document_text as dt
    doc = dt.read("vertrag.pdf", pages="1-3")      # pdf, picture, docx, xlsx, pptx, odt, rtf, doc, epub, html, md, txt ...
    doc.text()                                     # a missing page leaves a mark; missing="omit" when the caller tells the user itself: doc.missing()
    doc.markdown(), doc.blocks, doc.status, doc.title
    dt.inspect(path)                               # kind, pages, title and which pages have text, without recognising any
    dt.recognize(path, boxes="words")              # only the text recognition: the lines, their places and confidence

README.md of the icerik-cikarma skill has the table of capabilities and the contract. Standard library only, Python 3.9 or later; programs: Poppler for PDF, `ocr`
beside this folder for pictures and scans, pandoc for Word's Markdown, textutil (macOS)."""
import os
import zipfile

from . import epub, office, opendocument, paragraphs, pdf_text, plain_text, powerpoint, recognition, rtf
from .errors import Damaged, DocumentError, EmptyFile, MissingTool, NeedsPassword, NotDownloaded, Protected, Unsupported
from .plain_text import read_text
from .record import REASONS, Document, Page, block_markdown, blocks_markdown, page_numbers
from .tools import configure, tool

API = 1                                 # goes up when a caller has to change; a tool that uses the skill's folder asks for the number it was written for
WAIT = recognition.WAIT
__all__ = ["API", "WAIT", "REASONS", "Document", "Page", "read", "inspect", "recognize", "kind_of", "read_text", "configure", "tool", "block_markdown", "blocks_markdown", "page_numbers",
           "DocumentError", "NeedsPassword", "Protected", "Damaged", "EmptyFile", "NotDownloaded", "Unsupported", "MissingTool"]

ONLY_IN_CLOUD = 0x40000000              # stat st_flags SF_DATALESS
BY_NAME = {".doc": "doc", ".rtf": "rtf", ".rtfd": "rtf", ".odt": "odt", ".html": "html", ".htm": "html", ".xhtml": "html", ".webarchive": "html", ".wordml": "doc",
           ".md": "markdown", ".markdown": "markdown"}
IN_ZIP = (("word/", "docx"), ("xl/", "xlsx"), ("ppt/", "pptx"))
PANDOC = {"docx": "docx", "html": "html"}


def kind_of(path, download=True):
    """pdf · image · docx · xlsx · pptx · odt · rtf · doc · epub · html · markdown · text, by what is in the file, not by its name"""
    info, ext = os.stat(path), os.path.splitext(path)[1].lower()
    if not download and getattr(info, "st_flags", 0) & ONLY_IN_CLOUD:
        raise NotDownloaded("the file is in iCloud and not on this Mac")
    if os.path.isdir(path):
        if ext == ".epub" and os.path.isfile(os.path.join(path, "META-INF", "container.xml")):
            return "epub"
        if ext == ".rtfd" and os.path.isfile(os.path.join(path, "TXT.rtf")):
            return "rtf"
        raise Unsupported("a folder")
    if info.st_size == 0:
        raise EmptyFile("the file is empty (0 bytes)")
    with open(path, "rb") as f:
        head = f.read(4096)
        if head.startswith(b"\xd0\xcf\x11\xe0"):           # an old Office file, or a new one behind a password
            if "EncryptedPackage".encode("utf-16-le") in head + f.read(200000):
                raise NeedsPassword("the document needs a password")
            if ext in (".doc", ".docx"):
                return "doc"
            raise Unsupported("an Excel or PowerPoint file of the old format (%s)" % (ext or "no extension"))
    if b"%PDF-" in head[:1024]:
        return "pdf"
    if (head.startswith((b"\x89PNG", b"\xff\xd8\xff", b"GIF8", b"II*\x00", b"MM\x00*", b"BM")) or head[:4] == b"RIFF" and head[8:12] == b"WEBP"
            or head[4:8] == b"ftyp" and head[8:12] in (b"heic", b"heix", b"mif1", b"msf1", b"heim", b"heis", b"avif", b"hevc")):
        if head.startswith(b"BM") and ext != ".bmp" and plain_text.looks_like_text(head):
            return "text"
        return "image"
    if head.startswith(b"PK\x03\x04"):
        try:
            with zipfile.ZipFile(path) as z:
                names = z.namelist()
                if "mimetype" in names:
                    what = z.read("mimetype")[:80]
                    if b"epub" in what:
                        return "epub"
                    if b"opendocument.text" in what:
                        return "odt"
        except (zipfile.BadZipFile, OSError) as e:
            raise Damaged("the file can not be opened: %s" % e)
        for start, kind in IN_ZIP:
            if "[Content_Types].xml" in names and any(n.startswith(start) for n in names):
                return kind
        raise Unsupported("an archive or a format that is not read (%s)" % (ext or "no extension"))
    if head.startswith(b"{\\rtf"):
        return "rtf"
    if ext == ".webarchive" or head.lstrip(b"\xef\xbb\xbf \t\r\n")[:200].lower().startswith((b"<!doctype html", b"<html")):
        return "html"
    if plain_text.looks_like_text(head):
        if ext in (".docx", ".xlsx", ".pptx", ".epub", ".odt", ".pdf") or ext in (".jpg", ".jpeg", ".png", ".heic", ".tif", ".tiff", ".webp"):
            raise Damaged("the file is not what its name says (%s)" % ext)
        return BY_NAME.get(ext, "text")
    if ext in (".pdf", ".docx", ".xlsx", ".pptx", ".odt", ".epub", ".doc", ".jpg", ".jpeg", ".png", ".heic", ".tif", ".tiff", ".webp", ".gif", ".bmp"):
        raise Damaged("the file is broken: its first bytes are not those of a %s file" % ext)
    raise Unsupported("this kind of file is not read (%s)" % (ext or "no extension"))


def read(path, pages=None, ocr="auto", pictures=False, boxes=None, wait=WAIT, languages=None, progress=None, slow=None, download=True, body=False):
    """The whole document -> Document.
    pages      "1-3", "2,5-7", a list; the others come back as skipped
    ocr        "auto": pages without usable text · "never" · "always": every page
    pictures   also the text in the pictures of PDF pages that have text
    boxes      "lines" or "words": page.boxes with the place and confidence of what was recognised (pictures and PDF; every page is recognised then)
    wait       seconds the text recognition is tried for a page at most
    languages  of the text recognition, as "de-DE"; Arabic is read by itself when it is there
    body       only the text a reader reads: a book without cover, title page, copyright page, contents, index and bibliography (doc.left_out says which it had)
    progress   function(event): {"stage": "recognize", "count": n ...} before, {"stage": "waiting"} after `slow` seconds without a page, {"stage": "reading"} when it goes on
    An exception in progress, Ctrl C or a signal's exception ends the recognition program too."""
    path = os.path.abspath(path)
    kind = kind_of(path, download)
    teller = recognition.Teller(progress, slow)
    if kind == "pdf":
        found, count, title = pdf_text.read(path, pages, ocr, pictures, boxes, wait, languages, teller)
        return Document(path, kind, with_skipped(found, count, pages), title, count, paragraphs.pdf_blocks)
    if kind == "image":
        return picture(path, pages, ocr, boxes, wait, languages, teller)
    if kind in ("text", "markdown"):
        text = read_text(path)
        page = Page(1, source="file", lines=[s.rstrip() for s in text.replace("\r\n", "\n").replace("\r", "\n").replace("\f", "\n").split("\n")])
        if kind == "markdown":
            return Document(path, kind, [page], None, 0, lambda _pages: plain_text.markdown_blocks(text), lambda: text)
        return Document(path, kind, [page])
    left = []
    if kind in ("epub", "odt", "rtf"):
        source = os.path.join(path, "TXT.rtf") if kind == "rtf" and os.path.isdir(path) else path
        found, title, blocks, left = {"epub": epub, "odt": opendocument, "rtf": rtf}[kind].read(source, body)
    else:
        found, title, blocks = {"docx": office.word, "xlsx": office.excel, "pptx": powerpoint.read}.get(kind, office.textutil)(path)
    count = len(found) if kind in ("xlsx", "pptx", "epub") else 0
    if count and pages is not None:
        wanted = page_numbers(pages, count)
        found = [p for p in found if p.number in wanted]
        blocks = [b for b in blocks if b["page"] in wanted]
    return Document(path, kind, with_skipped(found, count, pages), title, count, (lambda _pages: blocks) if blocks is not None else None,
                    (lambda: office.pandoc_markdown(path, PANDOC[kind])) if kind in PANDOC and pages is None else None, left)


def with_skipped(found, count, wanted):
    if wanted is None:
        return found
    have = {p.number: p for p in found}
    return [have.get(n) or Page(n, status="skipped", reason="page_limit") for n in range(1, count + 1)]


def picture(path, wanted, ocr, boxes, wait, languages, teller):
    """A picture; each picture of a TIFF is a page"""
    if ocr == "never" or not tool("ocr"):
        page = Page(1, status="unread", reason="ocr_off" if ocr == "never" else "ocr_missing")
        return Document(path, "image", [page], None, 1)
    numbers = page_numbers(wanted, 999999) if wanted is not None else None
    records = recognition.recognise_all(path, numbers, teller=teller, wait=wait, words=boxes == "words", languages=languages)
    found = []
    for n, record in sorted(records.items()):
        p = Page(n, source="ocr", lines=[s["t"].strip() for s in record.get("lines", [])], confidence=recognition.confidence(record.get("lines", [])))
        if record.get("error"):
            p.status, p.reason, p.source = "unread", pdf_text.no_answer(record), None
        elif record.get("missing"):
            p.status, p.reason = "partial", "ocr_incomplete"
        elif not p.lines:
            p.status, p.source = "blank", None
        if boxes:
            p.boxes = recognition.boxes(record)
        found.append(p)
    blocks = [{"type": "paragraph", "text": s, "page": n} for n, record in sorted(records.items()) for s in paragraphs.picture_paragraphs(record.get("lines", []))]
    return Document(path, "image", found, None, len(found), lambda _pages: blocks)


def inspect(path, pages=None, download=True):
    """What is known without recognising anything: {"kind", "pages", "title", "layers": {page: "good" · "none" · "broken"}} (layers: PDF only)"""
    kind = kind_of(path, download)
    if kind != "pdf":
        return {"kind": kind, "pages": 1 if kind == "image" else 0, "title": None, "layers": {}}
    found, count, title = pdf_text.layer_pages(path, pages)
    return {"kind": kind, "pages": count, "title": title, "layers": {p.number: p.layer for p in found}}


def recognize(path, pages=None, boxes="lines", wait=WAIT, languages=None, progress=None, slow=None):
    """Only the text recognition of a picture or of a PDF's pages -> [Page] with boxes; a PDF's own text is not looked at"""
    kind = kind_of(path)
    if kind not in ("pdf", "image"):
        raise Unsupported("only a picture or a PDF can be recognised")
    teller = recognition.Teller(progress, slow)
    if kind == "image":
        return picture(path, pages, "auto", boxes, wait, languages, teller).pages
    count = pdf_text.information(path)["pages"]
    numbers = page_numbers(pages, count or 999999) if count or pages is not None else None
    out = []
    for n, record in sorted(recognition.recognise_all(path, numbers, teller=teller, wait=wait, words=boxes == "words", languages=languages, pdf=True).items()):
        p = Page(n, layer="none")
        pdf_text.take_recognised(p, record, True)
        out.append(p)
    return out
