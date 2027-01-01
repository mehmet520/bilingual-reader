"""document_source.py - a PDF, picture or Word file as the Markdown of a reading file. The document itself is read by document_text (the icerik-cikarma skill, in
vendor/); here are this app's side of it: where its programs are, the reading file's Markdown, the messages, and what could not be read (OCR_GAPS, told at the
end of the reading step)."""
import os, re, sys

import app_paths
import document_text as dt
from document_text.text_layer import arabic as is_arabic                        # noqa: F401  (source_language.py)
from text_source import fit_headings, normalize_md
from worker_base import OPTIONS, MissingComponent, _, log, notify

dt.configure(find=lambda name: app_paths.OCR if name == "ocr" else app_paths.program(name))

UNREAD = "macOS text recognition gave no answer for this file. Try again in a few minutes."
# what the text recognition left out of the file being read (page numbers; 0: an image): pages, incomplete pages, pictures on pages with text
OCR_GAPS = {"pages": [], "partial": [], "pictures": []}
GAP_TEXTS = {"pages": "Missing from the reading file: page %s. macOS text recognition gave no answer; make the file again in a few minutes.",
             "partial": "Some lines may be missing (page %s). Compare the reading file with the original.",
             "pictures": "The text in the pictures of page %s could not be read; the page's own text is complete."}
OCR_SLOW = float(os.environ.get("OKUMA_OCR_SLOW") or 10)    # seconds one page may take before the window says why it takes long
OCR_LINE = {"emit": None}                                   # the event writer (make_reader.py)


class Unread(RuntimeError):
    """macOS's text recognition gave no answer for any page. It happens while macOS prepares its recognition model, for minutes and in every program at once"""


def tell_gaps(name, emit):
    """what is missing is told: to the app (a warning of the job), on the command line and as a notification"""
    for kind, pages in OCR_GAPS.items():
        if pages:
            emit({"event": "warning", "code": "ocr_" + kind, "pages": [p for p in pages if p]})
            text = name + ": " + (_(GAP_TEXTS[kind]) % ", ".join(str(p or 1) for p in pages))
            print(text, file=sys.stderr)
            if "--events" not in sys.argv:
                notify(text)


def read(path, pictures=False):
    """-> document_text's Document. What is missing goes into OCR_GAPS; Unread when nothing could be read"""
    name = os.path.basename(path)

    def progress(event):
        emit = OCR_LINE["emit"] or (lambda e: None)
        if event["stage"] == "waiting":                    # a page takes long: one line in the window, until a page comes quickly again or the next step
            emit({"event": "waiting", "reason": "ocr"})
        elif event["stage"] == "reading":
            emit({"event": "progress", "stage": "read"})
        elif event.get("pages", 0) >= 3:
            notify(_("%s: reading %d pages with OCR") % (name, event["pages"]))
    try:
        if dt.kind_of(path) == "pdf" and not dt.tool("pdftotext"):
            raise MissingComponent(["poppler"])
        doc = dt.read(path, pictures=pictures, progress=progress, slow=OCR_SLOW)
    except dt.NeedsPassword:
        raise RuntimeError(_("the file needs a password. Save a copy without the password and choose the copy."))
    except dt.EmptyFile:
        raise RuntimeError(_("the file is empty"))
    except dt.DocumentError as e:
        raise RuntimeError(_("the file can't be read; it may be damaged or not complete (%s)") % e)
    if any(reason == "ocr_missing" for _n, reason in doc.missing()) and not any(p.text for p in doc.pages):
        raise RuntimeError(_("image reader not found (%s)") % app_paths.OCR)
    for p in doc.pages:
        if not p.complete:
            kind = "pictures" if p.reason == "picture_unread" else "partial" if p.status == "partial" else "pages"
            OCR_GAPS[kind].append(p.number if doc.kind == "pdf" or doc.page_count > 1 else 0)
            log("ocr", name, "page %d" % p.number, p.reason)
    if doc.status == "unread":
        raise Unread(_(UNREAD))
    return doc


def reading_md(blocks):
    """Blocks as the reading file's Markdown: # and ``` at the start of plain text are not markup"""
    out = []
    for b in blocks:
        if b["type"] == "heading":
            out.append("### " + b["text"])
        elif b["type"] == "list_item":
            out.append("- " + b["text"])
        else:
            out.append("\u200b" + b["text"] if re.match(r"^(#{1,6}\s|```)", b["text"]) else b["text"])
    return "\n\n".join(out) + "\n"


def pdf_md(path):
    """A PDF (or a picture that is called .pdf) -> (Markdown, its title or None, pages read by text recognition)"""
    doc = read(path, pictures=OPTIONS["picture_text"])
    md = reading_md(doc.blocks)
    if doc.kind == "pdf":                                   # subheadings go into the contents: the top level becomes "##"
        md, _unused = fit_headings(md, None)
    return md, doc.title, sum(1 for p in doc.pages if p.source in ("ocr", "text_layer+ocr"))


def image_paragraphs(path):
    return [b["text"] for b in read(path).blocks]


def image_md(path):
    return reading_md(read(path).blocks), None


def docx_md(path):
    if not dt.tool("pandoc"):
        raise MissingComponent(["pandoc"])
    return normalize_md(read(path).markdown())
