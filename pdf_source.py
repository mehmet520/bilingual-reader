"""pdf_source.py - a PDF as Markdown: its text layer (pdftotext) with the paragraphs of its layout, pages without text and pictures on a page
through the text recognition (image_source.py)."""
import html, os, re, tempfile

from image_source import OCR, OCR_GAPS, UNREAD, Unread, image_lines, image_ocr, is_arabic
from text_source import fit_headings, word_count
from worker_base import OPTIONS, MissingComponent, _, log, notify, run, tool_path, trash

PDFTOTEXT, PDFINFO = tool_path("pdftotext"), tool_path("pdfinfo")
# Page image as JPEG: a scanned page at 300 dpi took 3.0 s as PNG, 0.31 s as JPEG; the lines read were the same
JPEG = ["-jpeg", "-jpegopt", "quality=92"]


def page_count(pdf):
    try:
        return int(re.search(r"Pages:\s+(\d+)", run([PDFINFO, pdf], timeout=60)).group(1))
    except Exception:
        return 0


def pdf_title(pdf):
    try:
        m = re.search(r"^Title:\s+(.+?)\s*$", run([PDFINFO, pdf], timeout=60), re.M)
    except Exception:
        return None
    t = m.group(1) if m else ""
    # Meaningless titles set by the producing program ("Microsoft Word - x.docx", "untitled") are not used
    if not t or re.search(r"(?i)untitled|\.(docx?|pdf|txt|rtf)$|^microsoft|^\s*$", t) or len(t) > 120:
        return None
    return t


PAGE_NO = re.compile(r"(?i)^\s*(\d{1,4}|[-–]\s*\d{1,4}\s*[-–]|(seite|page|sayfa|pagina|página)\s+\d+(\s*(von|of|/|de|van)\s*\d+)?|\d+\s*/\s*\d+)\s*$")


def pdf_pages(pdf):
    """Lines of every page. Text layer first (pdftotext). A page without text (scan) is rendered at 300 dpi and read with
    the `ocr` tool (Latin languages and Arabic when needed); only its lines are taken, pdf_md builds the paragraphs with
    the rules tested on text layers (the image source's spacing rule merged heading and paragraphs on a scanned sample). Pictures on pages with text are read by page_picture_lines when OPTIONS["picture_text"] is on.
    Returns (pages, number of pages read by OCR, the pages whose lines come from layout_lines)."""
    if not PDFTOTEXT:
        raise MissingComponent(["poppler"])
    n = page_count(pdf)
    raw = run([PDFTOTEXT, "-enc", "UTF-8", pdf, "-"], timeout=600).split("\f")
    pages = [p.split("\n") for p in raw][: max(n, 1)] if n else [p.split("\n") for p in raw if p.strip()]
    laid = set()                                           # pages whose lines come from the layout (pdf_md: their own rule)
    for k, lines in enumerate((layout_lines(pdf) if LAYOUT_GAPS else [])[: len(pages)]):
        if lines and re.sub(r"[\W_]+", "", "".join(lines)) == re.sub(r"[\W_]+", "", "".join(pages[k])):
            pages[k] = lines; laid.add(k)                  # the same text, with a blank line where a paragraph gap is
    missing = [k for k, p in enumerate(pages) if word_count("\n".join(p)) < 5]
    if missing:
        pdftoppm = tool_path("pdftoppm")
        if not (pdftoppm and os.access(OCR, os.X_OK)):
            if len(missing) == len(pages):
                raise RuntimeError(_("the PDF has no text layer and the image reader was not found (%s)") % OCR)
            return pages, 0, laid
        if len(missing) >= 3:
            notify(_("%s: reading %d pages with OCR") % (os.path.basename(pdf), len(missing)))
        tmp = tempfile.mkdtemp(prefix="okuma-tarama-")
        def scan(k):
            """one scanned page into pages; False when the text recognition gave no answer (never taken for an empty page)"""
            no = str(k + 1)
            run([pdftoppm, "-r", "300", "-f", no, "-l", no] + JPEG + [pdf, os.path.join(tmp, "s%s" % no)], timeout=300)
            png = next((os.path.join(tmp, f) for f in os.listdir(tmp) if f.startswith("s%s-" % no)), None)
            try:
                if not png:
                    raise Unread("no picture of the page")
                pages[k] = image_lines(png, k + 1); laid.discard(k)
                return True
            except Unread as e:
                log("ocr", os.path.basename(pdf), "page %s" % no, repr(e))
                OCR_GAPS["pages"] = sorted({*OCR_GAPS["pages"], k + 1})
                return False
        try:
            # three pages in a row without an answer: the rest is not tried (each would wait a minute)
            silent, answered = 0, False
            for k in missing:
                if silent >= 3:
                    OCR_GAPS["pages"].append(k + 1)
                elif scan(k):
                    silent, answered = 0, True
                else:
                    silent += 1
            if answered:                                   # it answers (again): the pages it did not read, once more
                for k in [p - 1 for p in OCR_GAPS["pages"]]:
                    if scan(k):
                        OCR_GAPS["pages"].remove(k + 1)
            if len(OCR_GAPS["pages"]) == len(pages):
                raise Unread(_(UNREAD))
        finally:
            trash(tmp)
    with_pictures = 0
    for k in range(len(pages) if OPTIONS["picture_text"] else 0):
        if k not in missing:
            try:
                new = page_picture_lines(pdf, k, pages[k])
            except Exception as e:                         # if the picture cannot be read the page keeps its text layer
                new = None
                if isinstance(e, Unread):
                    OCR_GAPS["pictures"].append(k + 1)
            if new:
                pages[k] = new; with_pictures += 1; laid.discard(k)
    return pages, len(missing) - len(OCR_GAPS["pages"]) + with_pictures, laid


LINE = re.compile(r'<line xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">(.*?)</line>', re.S)
LAYOUT_GAPS = os.environ.get("OKUMA_PDF_GAPS") != "off"   # off: the plain text only (to compare)


def layout_lines(pdf):
    """Lines of every page from the text layer's positions (pdftotext -bbox-layout), with a blank line where the vertical
    gap to the previous line is a paragraph gap: larger than the document's usual line gap by 0.3 line heights (and 1.6
    times it). The plain output has no blank lines: a PDF stores positioned lines, the paragraph is only the larger gap
    (measured: Hacet PDF, line gap 1.1 pt, paragraph gap 21-31 pt at 35 pt line height). A clearly different text size
    also starts a paragraph (heading). A line that ends although the next line's first word would have fitted on it is a
    break made by the author (address, list, verse): a blank line too. A line above the previous one (next column) adds
    nothing. [] if it can't be read."""
    try:
        bbox = run([PDFTOTEXT, "-enc", "UTF-8", "-bbox-layout", pdf, "-"], timeout=600)
    except Exception:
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


def page_picture_lines(pdf, k, lines):
    """Text in the pictures of a page that has text. If the page has a picture larger than 20,000 pixels, the page is
    rendered at 300 dpi and read (`ocr`); lines that do not overlap the text layer's lines come from a picture and are
    placed between the text lines by their position. The text layer stays as it is (its position comes from the
    -bbox-layout lines, matched by text without spaces: letter-spaced headings come letter by letter there). At 150 dpi
    small Arabic lines inside a picture were never seen, at 200 and 300 dpi they were read.
    None if there is no picture or no text in it."""
    pdfimages, pdftoppm = tool_path("pdfimages"), tool_path("pdftoppm")
    if not (pdfimages and pdftoppm and PDFTOTEXT and os.access(OCR, os.X_OK)):
        return None
    no = str(k + 1)
    listing = run([pdfimages, "-list", "-f", no, "-l", no, pdf], timeout=120).splitlines()[2:]
    if not any(len(c) > 4 and c[2] == "image" and int(c[3]) * int(c[4]) >= 20000 for c in (x.split() for x in listing)):
        return None
    bbox = run([PDFTOTEXT, "-f", no, "-l", no, "-bbox-layout", pdf, "-"], timeout=120)
    boxes = []                                             # text layer lines: (x0, y0, x1, y1, text without spaces)
    for m in re.finditer(r'<line xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">(.*?)</line>', bbox, re.S):
        words = re.findall(r">([^<]*)</word>", m.group(5))
        boxes.append((float(m.group(1)), float(m.group(2)), float(m.group(3)), float(m.group(4)),
                      re.sub(r"[\W_]+", "", html.unescape("".join(words)))))
    tmp = tempfile.mkdtemp(prefix="okuma-sayfa-")
    try:
        run([pdftoppm, "-r", "300", "-f", no, "-l", no] + JPEG + [pdf, os.path.join(tmp, "s")], timeout=300)
        png = next((os.path.join(tmp, f) for f in os.listdir(tmp) if f.endswith(".jpg")), None)
        if not png:
            return None
        read = image_ocr(png, None)                        # None: incomplete lines are not told, a picture may hold anything
    finally:
        trash(tmp)
    o = 72 / 300                                           # pixel -> point

    def overlap(a, b):
        ix = max(0, min(a[2], b[2]) - max(a[0], b[0])); iy = max(0, min(a[3], b[3]) - max(a[1], b[1]))
        return ix * iy > 0.3 * min((a[2] - a[0]) * (a[3] - a[1]), (b[2] - b[0]) * (b[3] - b[1]))
    from_picture = []
    for s in read:
        r_ = (s["x"] * o, s["y"] * o, (s["x"] + s["w"]) * o, (s["y"] + s["h"]) * o)
        # a low-confidence Latin line is usually a signature or a stamp ("petunapts", 0.30)
        if not any(overlap(r_, q[:4]) for q in boxes) and (s["arabic"] or s.get("c", 1) >= 0.5):
            from_picture.append((r_[1], r_[0], s["t"].strip(), True))
    if not from_picture:
        return None
    # position of the text layer lines: in order, the box with the same text without spaces; if none, just below the previous
    ordered, i, y = [], 0, 0.0
    for s in lines:
        key = re.sub(r"[\W_]+", "", s)                      # letters and digits only: the bbox output writes ' as &apos;
        if key:
            for j in range(i, len(boxes)):
                if boxes[j][4] == key:
                    y, i = boxes[j][1], j + 1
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


def pdf_md(path):
    pages, ocr_n, laid = pdf_pages(path)
    # Header/footer repeated on every page (in a document of 3+ pages, the same line on half of the pages) and page
    # numbers are dropped
    repeated = set()
    if len(pages) >= 3:
        count = {}
        for p in pages:
            for s in {x.strip() for x in p if x.strip()}:
                count[s] = count.get(s, 0) + 1
        repeated = {s for s, c in count.items() if c >= max(3, len(pages) / 2) and len(s) < 120}
    lines, from_layout = [], []                            # (text, or None at a page break); its page's lines from the layout?
    for k, p in enumerate(pages):
        kept = [s.rstrip() for s in p]
        kept = [s for s in kept if not PAGE_NO.match(s) and s.strip() not in repeated]
        # a blank line left at the top or bottom of a page by a dropped page number or header says nothing (the page break decides)
        while kept and not kept[-1].strip():
            kept.pop()
        while kept and not kept[0].strip():
            kept.pop(0)
        for s in kept:
            lines.append(s.strip()); from_layout.append(k in laid)
        lines.append(None); from_layout.append(False)      # page break
    # length of a full line (90th percentile), separately for Arabic and Latin lines: Arabic lines made Latin lines look short
    short_at = {}
    for ar in (False, True):
        full = sorted(len(s) for s in lines if s and len(s) > 20 and is_arabic(s) == ar)
        short_at[ar] = 0.75 * (full[int(len(full) * 0.9)] if full else 80)

    def next_line(j):
        for k in range(j + 1, len(lines)):
            if lines[k]:
                return lines[k]
        return None

    paras, cur, prev_ended = [], [], True
    for j, s in enumerate(lines):
        if s is None or s == "":
            # Blank line: paragraph end. Page break: the paragraph ends if the last line ends a sentence, else it goes on.
            if cur and (s == "" or re.search(r"[.!?:…\"”»]$", cur[-1])):
                paras.append(" ".join(cur)); cur = []; prev_ended = True
            continue
        if cur and is_arabic(s) != is_arabic(cur[-1]):         # script changed (Arabic / Latin): new paragraph
            paras.append(" ".join(cur)); cur = []; prev_ended = True
        short = short_at[is_arabic(s)]
        nx = next_line(j)
        sentence_ended = bool(cur) and re.search(r"[.!?:…\"”»]$", cur[-1]) is not None
        heading_like = ((prev_ended and not cur) or sentence_ended) and (len(s) <= 80 and len(s) < short and len(s.split()) <= 10
                        and not re.search(r"[.,;:!?…\"”»)\-]$", s) and re.match(r"[\w(\"„“«]", s)
                        and nx is not None and len(nx) >= short and re.match(r"[A-ZÄÖÜÇĞİŞÁÉÍÓÚÑ0-9„“\"«(]", nx))
        if heading_like:
            if cur:
                paras.append(" ".join(cur)); cur = []
            paras.append("### " + s); prev_ended = True
            continue
        if cur and re.match(r"([•·▪◦‣]|\d{1,3}[.)])\s", s):     # a list item starts a paragraph
            paras.append(" ".join(cur)); cur = []
        if cur and cur[-1].endswith("-") and re.match(r"[a-zäöüßçğıöşáéíóúñ]", s) and re.search(r"\w-$", cur[-1]):
            cur[-1] = cur[-1][:-1] + s                     # hyphenation at line end: the word is joined
        else:
            cur.append(s)
        # A short line ends the paragraph; on a page read with its layout only after a sentence end (the layout already
        # gave the paragraph gaps and the author's line breaks: a short line there is a wrapped line of a narrow column).
        # A table of contents line (dot leader and page number) is a paragraph of its own.
        if (len(s) < short and (not from_layout[j] or re.search(r"[.!?:…\"”»]$", s))) or re.search(r"(?:\.\s?){4,}\s*\d+$", s):
            paras.append(" ".join(cur)); cur = []; prev_ended = True
        else:
            prev_ended = False
    if cur:
        paras.append(" ".join(cur))
    out = []
    for p in paras:
        p = re.sub(r"\s{2,}", " ", p).strip()
        if not p:
            continue
        if re.match(r"^[•·▪◦‣]\s*", p):
            p = "- " + re.sub(r"^[•·▪◦‣]\s*", "", p)
        elif re.match(r"^(#{1,6}\s|```)", p) and not p.startswith("### "):
            p = "​" + p
        out.append(p)
    # Subheadings go into the contents: the top level becomes "##" (fit_headings)
    md, _unused = fit_headings("\n\n".join(out) + "\n", None)
    return md, pdf_title(path), ocr_n
