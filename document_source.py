"""document_source.py - a PDF, picture, Word file, book (EPUB), presentation (PowerPoint), OpenDocument or RTF text as the Markdown of a reading file. The document itself is read by document_text (the icerik-cikarma skill, in
vendor/); here are this app's side of it: where its programs are, the reading file's Markdown, the messages, and what could not be read (OCR_GAPS, told at the
end of the reading step).
  document_source.py --preview FILE [--ui-lang de|tr|en]   for the window: {"text": its beginning, "words": n} or {"error": why it can't be read}"""
import json, os, re, sys

import app_paths
import document_text as dt
from document_text.epub import same
from document_text.text_layer import arabic as is_arabic                        # noqa: F401  (source_language.py)
from text_source import fit_headings, normalize_md
from worker_base import OPTIONS, MissingComponent, _, log, notify, set_ui_lang

dt.configure(find=lambda name: app_paths.OCR if name == "ocr" else app_paths.program(name))

UNREAD = "macOS text recognition gave no answer for this file. Try again in a few minutes."
# what is missing of the file being read. The text recognition's (page numbers; 0: an image): pages, incomplete pages, pictures on pages with text; slides that show
# only pictures; parts that a book names and does not have
OCR_GAPS = {"pages": [], "partial": [], "pictures": [], "slides": [], "parts": []}
ONLY_PICTURES = "the file has only pictures and no text. Save it as PDF and choose the PDF: the text in the pictures is read then."
GAP_TEXTS = {"pages": "Missing from the reading file: page %s. macOS text recognition gave no answer; make the file again in a few minutes.",
             "partial": "Some lines may be missing (page %s). Compare the reading file with the original.",
             "pictures": "The text in the pictures of page %s could not be read; the page's own text is complete.",
             "slides": "Not in the reading file: slide %s, because it shows only pictures. To have the text in the pictures read, save the presentation as PDF and choose the PDF.",
             "parts": "The book file is damaged: %s of its parts are missing, in the reading file too."}
OCR_SLOW = float(os.environ.get("OKUMA_OCR_SLOW") or 10)    # seconds one page may take before the window says why it takes long
OCR_LINE = {"emit": None}                                   # the event writer (make_reader.py)


class Unread(RuntimeError):
    """macOS's text recognition gave no answer for any page. It happens while macOS prepares its recognition model, for minutes and in every program at once"""


def tell_gaps(name, emit):
    """what is missing is told: to the app (a warning of the job), on the command line and as a notification"""
    for kind, pages in OCR_GAPS.items():
        if pages:
            emit({"event": "warning", "code": ("missing_" if kind in ("slides", "parts") else "ocr_") + kind, "pages": [p for p in pages if p]})
            text = name + ": " + (_(GAP_TEXTS[kind]) % (len(pages) if kind == "parts" else ", ".join(str(p or 1) for p in pages)))
            print(text, file=sys.stderr)
            if "--events" not in sys.argv:
                notify(text)


def read(path, pictures=False, body=False):
    """-> document_text's Document (body: a book without its cover, contents, index …). What is missing goes into OCR_GAPS; Unread when nothing could be read"""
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
        doc = dt.read(path, pictures=pictures, progress=progress, slow=OCR_SLOW, body=body)
    except dt.NeedsPassword:
        raise RuntimeError(_("the file needs a password. Save a copy without the password and choose the copy."))
    except dt.Protected:
        raise RuntimeError(_("the book is copy-protected (DRM). Only the seller's own reading app can open it; choose a book without copy protection."))
    except dt.EmptyFile:
        raise RuntimeError(_("the file is empty"))
    except dt.DocumentError as e:
        raise RuntimeError(_("the file can't be read; it may be damaged or not complete (%s)") % e)
    if any(reason == "ocr_missing" for _n, reason in doc.missing()) and not any(p.text for p in doc.pages):
        raise RuntimeError(_("image reader not found (%s)") % app_paths.OCR)
    for p in doc.pages:
        if not p.complete:
            kind = {"picture_unread": "pictures", "only_pictures": "slides", "part_missing": "parts"}.get(p.reason) or ("partial" if p.status == "partial" else "pages")
            OCR_GAPS[kind].append(p.number if doc.kind == "pdf" or doc.page_count > 1 else 0)
            log("ocr", name, "page %d" % p.number, p.reason)
    if OCR_GAPS["slides"] and not any(p.text for p in doc.pages):
        raise RuntimeError(_(ONLY_PICTURES))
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


# A book, a presentation, an OpenDocument or RTF text ------------------------------------------------------------------------------------------------------------

NOTES = {"en": "Notes", "de": "Notizen", "tr": "Notlar", "es": "Notas", "nl": "Notities", "ar": "ملاحظات"}      # as PowerPoint calls them, in the language of the slides
# titles that a program writes into a file, not its author
NO_TITLE = re.compile(r"(?i)untitled|unbenannt|adsız|\.(docx?|odt|rtf|pptx?)$|^microsoft|^power\s?point|^(präsentation|presentation|sunu|slayt|slide|folie|dokument|document|belge)\s*\d*$")
LONG, SHORT = 3000, 300                                     # words of a text of the page, on average: a deeper level of the contents is taken above, not below


def book_parts(blocks, title):
    """A book's contents as the texts of the page (##). They may be parts, chapters or sections: the deepest level is taken whose texts are not too short on average.
    A part without text of its own ("Part One") goes before the title of its first chapter; what lies deeper is a heading inside the text"""
    groups, now = [], None                                 # [heading or None, its blocks]
    for b in blocks:
        if b.get("contents"):
            now = [b, []]; groups.append(now)
        elif now is None:
            now = [None, [b]]; groups.append(now)
        else:
            now[1].append(b)
    depths = sorted({g[0]["contents"] for g in groups if g[0]})
    if not depths:
        return blocks
    words, level = [sum(len(b["text"].split()) for b in g[1]) for g in groups], depths[0]

    def average(d):
        texts = [0]
        for g, n in zip(groups, words):
            if g[0] and g[0]["contents"] <= d:
                texts.append(0)
            texts[-1] += n
        real = [n for n in texts if n >= 20]
        return sum(real) / max(1, len(real))
    parts = [g for g, h in zip(groups, groups[1:]) if g[0] and g[0]["contents"] == level < h[0]["contents"]]      # entries with others under them
    for d in depths[1:]:
        only_names = level == depths[0] and parts and not any(own for _h, own in parts)      # "Part One", "Part Two": the chapters are the texts
        if average(d) >= SHORT or average(level) > LONG or only_names:
            level = d
    out, before = [], []                                   # before: titles without text, waiting for the chapter they belong to
    for k, (h, own) in enumerate(groups):
        if h is None:
            out += own
            continue
        d = h["contents"]
        inner = k + 1 < len(groups) and groups[k + 1][0]["contents"] > d
        before = [x for x in before if x[0] < d]
        if d <= level and not own and inner and groups[k + 1][0]["contents"] <= level:
            if same(h["text"]) != same(title or ""):
                before.append((d, h["text"]))
            continue
        if not own and not inner:                          # a page of pictures
            continue
        text = ": ".join([t for _d, t in before] + [h["text"]]) if d <= level else h["text"]
        flat = 2 if d <= level else 2 + d - level
        out.append(dict(h, level=min(flat, 6), text=text if len(text) <= 150 else h["text"]))
        before = [] if d <= level else before
        out += [dict(b, level=min(6, max(flat + 1, flat + b["level"] - d - 1))) if b["type"] == "heading" else b for b in own]
    return out


def notes_named(blocks):
    """Speaker notes stand after their slide and begin with a bold "Notes:", so that they are not taken for text of the slide"""
    if not any(b["type"] == "notes" for b in blocks):
        return blocks
    from source_language import detect_language
    name, out, page = NOTES.get(detect_language("\n".join(b["text"] for b in blocks))[0], NOTES["en"]), [], None
    for b in blocks:
        if b["type"] == "notes":
            b = dict(b, type="paragraph", md=("" if b["page"] == page else "**%s:** " % name) + b.get("md", b["text"]))
            page = b["page"]
        out.append(b)
    return out


def document_md(path):
    """-> (Markdown, title or None, what was left out of a book)"""
    doc = read(path, body=True)
    title = doc.title if doc.title and not NO_TITLE.search(doc.title) else None
    blocks = notes_named(book_parts(doc.blocks, title) if doc.kind == "epub" else doc.blocks)
    md, own = normalize_md(dt.blocks_markdown(blocks))
    if doc.kind == "pptx":                                  # the title slide says it better than what PowerPoint keeps
        own = next((b["text"] for b in blocks if b["type"] == "heading" and b["page"] == blocks[0]["page"] and len(b["text"]) <= 120), None)
    return md, (title or own) if doc.kind == "epub" else (own or title), doc.left_out


def left_out_note(kinds):
    """For the line with the source: "; left out: cover, contents". In English: the page shows it in its reader's language (build_reader.py LEFT_OUT)"""
    return "; left out: " + ", ".join(k for k in ("cover", "title page", "copyright page", "contents", "index", "bibliography") if k in kinds) if kinds else ""


def preview(path):
    """What the window shows of a file before the job, read as the job reads it"""
    try:
        doc = read(path, body=True)
        text = doc.text(missing="omit")
        return {"text": text[:8000], "words": len(text.split())}
    except RuntimeError as e:
        return {"error": str(e)}


if __name__ == "__main__":
    if "--ui-lang" in sys.argv:
        set_ui_lang(sys.argv[sys.argv.index("--ui-lang") + 1])
    print(json.dumps(preview(sys.argv[sys.argv.index("--preview") + 1]), ensure_ascii=False))
