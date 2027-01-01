"""pdf_text.py - the pages of a PDF: each page's own text (pdftotext) with the paragraph gaps of its layout; a page without usable text goes through the text
recognition, on request also the pictures on a page that has text."""
import html
import json
import os
import re
import subprocess

from . import recognition, text_layer
from .errors import Damaged, MissingTool, NeedsPassword
from .paragraphs import recognised_lines
from .record import Page, page_numbers
from .tools import HERE, Failed, need, run, tool

LINE = re.compile(r'<line xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">(.*?)</line>', re.S)
SIZE = 300 / 72                          # ocr draws a page at 300 dpi: pixels of one point
PICTURE = 20000                          # pixels; a smaller picture on a page is an icon


def poppler(name, *arguments, timeout=600):
    try:
        return run([need(name), *arguments], timeout)
    except Failed as e:
        if "ncorrect password" in e.error:
            raise NeedsPassword("the PDF needs a password")
        raise Damaged(str(e))


def information(path):
    """-> {"pages": n, "title": text or None}. pdfinfo can fail on a PDF that pdftotext reads: 0 pages then"""
    try:
        said = poppler("pdfinfo", path, timeout=60)
    except (Damaged, MissingTool):
        return {"pages": 0, "title": None}
    n = re.search(r"^Pages:\s+(\d+)", said, re.M)
    m = re.search(r"^Title:\s+(.+?)\s*$", said, re.M)
    title = m.group(1) if m else ""
    # Meaningless titles set by the producing program ("Microsoft Word - x.docx", "untitled") are not used
    if not title or re.search(r"(?i)untitled|\.(docx?|pdf|txt|rtf)$|^microsoft|^\s*$", title) or len(title) > 120:
        title = None
    return {"pages": int(n.group(1)) if n else 0, "title": title}


def pdfkit(path):
    """Without Poppler: -> (number of pages, {page number: lines})"""
    try:
        said = run(["/usr/bin/osascript", "-l", "JavaScript", os.path.join(HERE, "pdfkit.js"), path], timeout=300).strip()
    except Failed as e:
        raise Damaged(str(e))
    if said == "locked":
        raise NeedsPassword("the PDF needs a password")
    if not said.startswith("["):
        raise Damaged("the PDF can not be opened")
    pages = json.loads(said)
    return len(pages), {n: re.split("[\n\u2028\u2029]", p.replace("\r", "\n")) for n, p in enumerate(pages, 1)}


def span(numbers):
    return ["-f", str(numbers[0]), "-l", str(numbers[-1])] if numbers else []


def own_text(path, count, numbers=None):
    """-> {page number: lines} of the text layer"""
    first = numbers[0] if numbers else 1
    raw = poppler("pdftotext", "-enc", "UTF-8", *span(numbers), path, "-").split("\f")
    pages = [p.split("\n") for p in raw][: max(len(range(numbers[0], numbers[-1] + 1)) if numbers else count, 1)] if count \
        else [p.split("\n") for p in raw if p.strip()]
    return {first + k: lines for k, lines in enumerate(pages)}


def squeezed(text):
    """letters and digits only: the two outputs of pdftotext write spaces and signs differently"""
    return re.sub(r"[\W_]+", "", text)


def layout_lines(path, numbers=None):
    """Lines of every page from the text layer's positions (pdftotext -bbox-layout), with a blank line where the vertical
    gap to the previous line is a paragraph gap: larger than the document's usual line gap by 0.3 line heights (and 1.6
    times it). The plain output has no blank lines: a PDF stores positioned lines, the paragraph is only the larger gap
    (measured: Hacet PDF, line gap 1.1 pt, paragraph gap 21-31 pt at 35 pt line height). A clearly different text size
    also starts a paragraph (heading). A line that ends although the next line's first word would have fitted on it is a
    break made by the author (address, list, verse): a blank line too. A line above the previous one (next column) adds
    nothing. [] if it can't be read."""
    try:
        bbox = poppler("pdftotext", "-enc", "UTF-8", "-bbox-layout", *span(numbers), path, "-")
    except (Damaged, NeedsPassword):
        return []
    pages = []
    for pg in re.findall(r"<page[^>]*>(.*?)</page>", bbox, re.S):
        rows = []
        for m in LINE.finditer(pg):
            t = " ".join(html.unescape(w) for w in re.findall(r">([^<]*)</word>", m.group(5))).strip()
            if t:
                rows.append((float(m.group(2)), float(m.group(4)), t, float(m.group(1)), float(m.group(3))))
        pages.append(rows)
    gaps = sorted(b[0] - a[1] for p in pages for a, b in zip(p, p[1:]) if 0 <= b[0] - a[1] < 3 * (a[1] - a[0]))
    usual = gaps[len(gaps) // 2] if gaps else 0.0
    out = []
    for p in pages:
        def right(x0):
            """the right edge of the text column a line starting at x0 is in (lines starting within 20 pt; two columns)"""
            col = sorted(r[4] for r in p if abs(r[3] - x0) <= 20)
            col = col if len(col) >= 3 else sorted(r[4] for r in p)
            return col[int(len(col) * 0.9)]
        lines, prev = [], None
        for y0, y1, t, x0, x1 in p:
            if prev is not None:
                py0, py1, pt, px0, px1 = prev
                h, gap = py1 - py0, y0 - py1
                width = (px1 - px0) / max(len(pt), 1) * (len(t.split()[0]) + 1)   # the first word, by the line's letter width
                if gap >= 0 and (gap > max(1.6 * usual, usual + 0.3 * h) or (y1 - y0) > 1.2 * h or h > 1.2 * (y1 - y0)
                                 or (not pt.endswith("-") and 1.15 * width < right(px0) - px1)):
                    lines.append("")
            lines.append(t); prev = (y0, y1, t, x0, x1)
        out.append(lines)
    return out


def pages_with_pictures(path):
    """The numbers of the pages that have a picture large enough to hold text"""
    try:
        listing = run([need("pdfimages"), "-list", path], timeout=120).splitlines()[2:]
    except (Failed, MissingTool):
        return set()
    rows = [x.split() for x in listing]
    return {int(c[0]) for c in rows if len(c) > 4 and c[2] == "image" and int(c[3]) * int(c[4]) >= PICTURE}


def with_picture_text(path, n, lines, record):
    """The lines of a page that has text, with the text of its pictures between them. record: the whole page as the text recognition read it; lines that do not
    overlap the text layer's lines come from a picture and are placed by their position. The text layer stays as it is (its position comes from the -bbox-layout
    lines, matched by text without spaces: letter-spaced headings come letter by letter there). At 150 dpi small Arabic lines inside a picture were never seen,
    at 200 and 300 dpi they were read. None if there is no text in a picture."""
    bbox = run([need("pdftotext"), "-f", str(n), "-l", str(n), "-bbox-layout", path, "-"], timeout=120)
    found = []                                             # text layer lines: (x0, y0, x1, y1, text without spaces)
    for m in LINE.finditer(bbox):
        words = re.findall(r">([^<]*)</word>", m.group(5))
        found.append((float(m.group(1)), float(m.group(2)), float(m.group(3)), float(m.group(4)), squeezed(html.unescape("".join(words)))))

    def overlap(a, b):
        ix = max(0, min(a[2], b[2]) - max(a[0], b[0])); iy = max(0, min(a[3], b[3]) - max(a[1], b[1]))
        return ix * iy > 0.3 * min((a[2] - a[0]) * (a[3] - a[1]), (b[2] - b[0]) * (b[3] - b[1]))
    from_picture = []
    for s in record.get("lines", []):
        box = (s["x"] / SIZE, s["y"] / SIZE, (s["x"] + s["w"]) / SIZE, (s["y"] + s["h"]) / SIZE)
        if not any(overlap(box, q[:4]) for q in found) and recognition.sure(s):
            from_picture.append((box[1], box[0], s["t"].strip(), True))
    if not from_picture:
        return None
    # position of the text layer lines: in order, the box with the same text without spaces; if none, just below the previous
    ordered, i, y = [], 0, 0.0
    for s in lines:
        key = squeezed(s)
        if key:
            for j in range(i, len(found)):
                if found[j][4] == key:
                    y, i = found[j][1], j + 1
                    break
        y += 0.001
        ordered.append((y, 0.0, s, False))
    merged = sorted(ordered + from_picture, key=lambda x: (round(x[0], 1), x[1]))
    out, prev = [], None
    for _y, _x, s, pic in merged:
        if prev is not None and pic != prev and out and out[-1] != "":
            out.append("")                                # a block from a picture is a separate paragraph
        out.append(s); prev = pic
    return out


def layer_pages(path, wanted=None):
    """The pages as their own text gives them, each judged (text_layer.judge). -> ([Page], number of pages of the file, title)"""
    if not tool("pdftotext"):
        count, texts = pdfkit(path)
        pages = [Page(n, source="text_layer", lines=texts[n], layer=text_layer.judge("\n".join(texts[n]))) for n in page_numbers(wanted, count) if n in texts]
        return pages, count, None
    info = information(path)
    count = info["pages"]
    numbers = page_numbers(wanted, count) if count and wanted is not None else None
    if numbers == []:
        return [], count, info["title"]
    texts = own_text(path, count, numbers)
    count = count or len(texts)
    if wanted is not None and not numbers:                 # pdfinfo did not say how many pages there are
        numbers = page_numbers(wanted, count)
    laid = layout_lines(path, numbers)
    pages = []
    for k, n in enumerate(texts):
        if numbers and n not in numbers:
            continue
        p = Page(n, source="text_layer", lines=texts[n])
        if k < len(laid) and laid[k] and squeezed("".join(laid[k])) == squeezed("".join(texts[n])):
            p.lines, p.laid = laid[k], True                # the same text, with a blank line where a paragraph gap is
        p.layer = text_layer.judge("\n".join(p.lines))
        pages.append(p)
    return pages, count, info["title"]


def no_answer(record):
    return "page_failed" if "cizilemedi" in record["error"] else "ocr_no_answer"


def take_recognised(page, record, keep_boxes):
    """A page whose own text was none or broken, after the text recognition"""
    if keep_boxes:
        page.boxes = recognition.boxes(record)
    own = page.text
    if record.get("error"):
        # none: its own few characters stay, they are no reading of the page; broken: only suspected, so its text stays and the page is called incomplete
        page.status, page.reason = "partial" if page.layer == "broken" else "unread", no_answer(record)
        page.source = page.source if own else None
        return
    lines = recognised_lines(record)
    if not lines and not own:
        page.status, page.source, page.lines = "blank", None, []
    elif text_layer.recognised_is_better(own, page.layer, "\n".join(lines)):
        page.lines, page.laid, page.source = lines, False, "ocr"
        page.confidence = recognition.confidence([s for s in record["lines"] if recognition.sure(s)])
    elif page.layer == "broken":
        page.layer = "good"
    if record.get("missing") and page.source != "text_layer":
        page.status, page.reason = "partial", "ocr_incomplete"


def read(path, wanted=None, ocr="auto", pictures=False, boxes=None, wait=recognition.WAIT, languages=None, teller=None):
    """-> ([Page], number of pages of the file, title)"""
    teller = teller or recognition.Teller()
    pages, count, title = layer_pages(path, wanted)
    scanned = [p for p in pages if ocr == "always" or p.layer != "good" or boxes]
    if ocr == "never" or not tool("ocr"):
        for p in scanned:
            if p.layer != "good":
                p.status, p.reason = "partial" if p.text else "unread", "ocr_off" if ocr == "never" else "ocr_missing"
                p.source = p.source if p.text else None
        return pages, count, title
    drawn = pages_with_pictures(path) if pictures else ()
    mixed = [p for p in pages if p.number in drawn and p not in scanned]
    numbers = sorted(p.number for p in scanned + mixed)
    if not numbers:
        return pages, count, title
    teller.say(stage="recognize", done=0, count=len(scanned) or len(mixed), pages=len(scanned), pictures=len(mixed))
    records = recognition.recognise_all(path, numbers, teller=teller, wait=wait, words=boxes == "words", languages=languages, pdf=True)
    for p in scanned:
        record = records[p.number]
        if p.layer == "good":                              # the caller wants every page recognised, or only the places
            if ocr != "always":
                p.boxes = recognition.boxes(record)
                if record.get("error"):
                    p.status, p.reason = "partial", no_answer(record)
                continue
            lines = recognised_lines(record)
            if boxes:
                p.boxes = recognition.boxes(record)
            if record.get("error"):
                p.status, p.reason = "unread", no_answer(record)
            elif lines:
                p.lines, p.laid, p.source, p.confidence = lines, False, "ocr", recognition.confidence([s for s in record["lines"] if recognition.sure(s)])
                if record.get("missing"):
                    p.status, p.reason = "partial", "ocr_incomplete"
        else:
            take_recognised(p, record, boxes)
    for p in mixed:
        record = records[p.number]
        if record.get("error"):
            p.status, p.reason = "partial", "picture_unread"
            continue
        try:
            new = with_picture_text(path, p.number, p.lines, record)
        except (Failed, subprocess.SubprocessError):       # the page keeps its own text
            new = None
        if new:
            p.lines, p.laid, p.source = new, False, "text_layer+ocr"
    return pages, count, title
