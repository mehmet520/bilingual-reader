"""paragraphs.py - headings, paragraphs and lists out of lines. The rules come from Bilingual Reader (pdf_source.py, image_source.py), where they were fitted to
documents one by one; a change is measured on the documents of tests/ and on an archive, never made because it reads better."""
import re

from .recognition import sure
from .text_layer import arabic as is_arabic

PAGE_NO = re.compile(r"(?i)^\s*(\d{1,4}|[-–]\s*\d{1,4}\s*[-–]|(seite|page|sayfa|pagina|página)\s+\d+(\s*(von|of|/|de|van)\s*\d+)?|\d+\s*/\s*\d+)\s*$")
ENDS = re.compile(r"[.!?:…\"”»]$")


def pdf_blocks(pages):
    """The blocks of a PDF's pages (record.Page): header, footer and page numbers dropped, lines joined, hyphenation at a line end undone. A paragraph may go on
    over a page break; "page" is where it begins. page.laid: its blank lines come from the layout (pdf_text.layout_lines)."""
    # Header/footer repeated on every page (in a document of 3+ pages, the same line on half of the pages) and page numbers are dropped
    repeated = set()
    if len(pages) >= 3:
        count = {}
        for p in pages:
            for s in {x.strip() for x in p.lines if x.strip()}:
                count[s] = count.get(s, 0) + 1
        repeated = {s for s, c in count.items() if c >= max(3, len(pages) / 2) and len(s) < 120}
    lines, from_layout, page_of = [], [], []               # (text, or None at a page break); its page's lines from the layout?; its page
    for p in pages:
        kept = [s.rstrip() for s in p.lines]
        kept = [s for s in kept if not PAGE_NO.match(s) and s.strip() not in repeated]
        # a blank line left at the top or bottom of a page by a dropped page number or header says nothing (the page break decides)
        while kept and not kept[-1].strip():
            kept.pop()
        while kept and not kept[0].strip():
            kept.pop(0)
        for s in kept:
            lines.append(s.strip()); from_layout.append(p.laid); page_of.append(p.number)
        lines.append(None); from_layout.append(False); page_of.append(p.number)      # page break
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

    paras, cur, at, prev_ended = [], [], None, True        # paras: (heading?, text, page)

    def close():
        nonlocal cur, prev_ended
        paras.append((False, " ".join(cur), at)); cur = []; prev_ended = True
    for j, s in enumerate(lines):
        if s is None or s == "":
            # Blank line: paragraph end. Page break: the paragraph ends if the last line ends a sentence, else it goes on.
            if cur and (s == "" or ENDS.search(cur[-1])):
                close()
            continue
        if cur and is_arabic(s) != is_arabic(cur[-1]):         # script changed (Arabic / Latin): new paragraph
            close()
        short = short_at[is_arabic(s)]
        nx = next_line(j)
        sentence_ended = bool(cur) and ENDS.search(cur[-1]) is not None
        heading_like = ((prev_ended and not cur) or sentence_ended) and (len(s) <= 80 and len(s) < short and len(s.split()) <= 10
                        and not re.search(r"[.,;:!?…\"”»)\-]$", s) and re.match(r"[\w(\"„“«]", s)
                        and nx is not None and len(nx) >= short and re.match(r"[A-ZÄÖÜÇĞİŞÁÉÍÓÚÑ0-9„“\"«(]", nx))
        if heading_like:
            if cur:
                close()
            paras.append((True, s, page_of[j])); prev_ended = True
            continue
        if cur and re.match(r"([•·▪◦‣]|\d{1,3}[.)])\s", s):     # a list item starts a paragraph
            paras.append((False, " ".join(cur), at)); cur = []
        if cur and cur[-1].endswith("-") and re.match(r"[a-zäöüßçğıöşáéíóúñ]", s) and re.search(r"\w-$", cur[-1]):
            cur[-1] = cur[-1][:-1] + s                     # hyphenation at line end: the word is joined
        else:
            if not cur:
                at = page_of[j]
            cur.append(s)
        # A short line ends the paragraph; on a page read with its layout only after a sentence end (the layout already
        # gave the paragraph gaps and the author's line breaks: a short line there is a wrapped line of a narrow column).
        # A table of contents line (dot leader and page number) is a paragraph of its own.
        if (len(s) < short and (not from_layout[j] or ENDS.search(s))) or re.search(r"(?:\.\s?){4,}\s*\d+$", s):
            close()
        else:
            prev_ended = False
    if cur:
        paras.append((False, " ".join(cur), at))
    out = []
    for heading, p, page in paras:
        p = re.sub(r"\s{2,}", " ", p).strip()
        if not p:
            continue
        if heading:
            out.append({"type": "heading", "level": 2, "text": p, "page": page})
        elif re.match(r"^[•·▪◦‣]\s*", p):
            out.append({"type": "list_item", "text": re.sub(r"^[•·▪◦‣]\s*", "", p), "page": page})
        else:
            out.append({"type": "paragraph", "text": p, "page": page})
    return out


def picture_paragraphs(lines):
    """The paragraphs of a picture from ocr's lines (top to bottom). A new paragraph starts when the gap is larger than 0.9 line heights, when the size changes
    clearly (heading) or when the script (Arabic/Latin) changes. Hyphenation at line end (Ver- / wendung) is joined."""
    if not lines:
        return []
    height = sorted(s["h"] for s in lines)[len(lines) // 2]
    paras, cur, prev = [], "", None
    for s in lines:
        m = s["t"].strip()
        new = (prev is None or s["arabic"] != prev["arabic"] or s["y"] - (prev["y"] + prev["h"]) > 0.9 * height
               or s["y"] < prev["y"] - 0.5 * height                                # jumped up: new column or block
               or (s["h"] > 1.35 * height) != (prev["h"] > 1.35 * height))         # a heading (larger than median) starts or ends
        if new:
            if cur:
                paras.append(cur)
            cur = m
        elif re.search(r"\w-$", cur) and m[:1].islower():
            cur = cur[:-1] + m
        else:
            cur += " " + m
        prev = s
    if cur:
        paras.append(cur)
    return paras


def recognised_lines(record):
    """The lines of a scanned page, top to bottom, without signatures and stamps"""
    return [s["t"].strip() for s in record.get("lines", []) if sure(s)]
