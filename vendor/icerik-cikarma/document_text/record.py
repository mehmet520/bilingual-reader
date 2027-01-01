"""record.py - what a reading gives back: a Document with its Pages. What is missing is part of the record: text() shows a mark where a page is missing, unless
the caller says that it tells the user itself (missing="omit")."""
import re
from dataclasses import dataclass, field
from typing import List, Optional

# why a page is missing or not complete
REASONS = {
    "ocr_no_answer": "the text recognition of macOS gave no answer; try again in a few minutes",
    "ocr_incomplete": "some lines may be missing",
    "picture_unread": "the text in its pictures could not be read",
    "ocr_missing": "it has no text of its own and the text recognition program is not installed",
    "ocr_off": "it has no text of its own and text recognition is off",
    "page_failed": "the page could not be drawn",
    "page_limit": "not asked for",
    "only_pictures": "it has only pictures and no text",
    "part_missing": "the file does not have this part",
    "left_out": "no text of the book: cover, contents, index or the like",
}


@dataclass
class Page:
    number: int
    status: str = "read"                   # read · partial · unread · blank (looked at, nothing written) · skipped (not asked for)
    reason: Optional[str] = None           # a key of REASONS, for partial, unread and skipped
    source: Optional[str] = None           # text_layer · ocr · text_layer+ocr (text in pictures) · file
    layer: Optional[str] = None            # a PDF page's own text: good · none · broken (text_layer.py)
    confidence: Optional[float] = None     # of the text recognition, 0 to 1; None for text that was not recognised
    lines: List[str] = field(default_factory=list)      # the lines in reading order; "" where a paragraph ends, if the layout says so
    boxes: Optional[list] = None           # on request: {"text", "x", "y", "w", "h", "confidence", "arabic", "words"}, parts of the page's size, from the top left
    name: Optional[str] = None             # a sheet of a workbook
    laid: bool = False                     # the blank lines come from the page's layout

    @property
    def text(self):
        return "\n".join(self.lines).strip()

    @property
    def complete(self):
        return self.status in ("read", "blank", "skipped")


@dataclass
class Document:
    path: str
    kind: str                              # pdf · image · docx · xlsx · pptx · odt · rtf · doc · epub · html · markdown · text
    pages: List[Page] = field(default_factory=list)
    title: Optional[str] = None
    page_count: int = 0                    # of the file, also of pages that were not asked for; 0: the kind has no pages
    make_blocks: object = None             # pages -> blocks
    make_markdown: object = None           # () -> Markdown of a program that knows the format better (pandoc), or None
    left_out: List[str] = field(default_factory=list)      # with body=True: cover · title page · copyright page · contents · index · bibliography

    @property
    def status(self):
        """complete · partial (at least one page is missing or not complete) · unread (nothing could be read) · empty (all was read, there is no text)"""
        asked = [p for p in self.pages if p.status != "skipped"]
        if asked and all(p.status == "unread" for p in asked):
            return "unread"
        if any(not p.complete for p in asked):
            return "partial"
        return "complete" if any(p.text for p in asked) else "empty"

    def missing(self):
        """[(page number, reason)] of the pages that are not complete"""
        return [(p.number, p.reason) for p in self.pages if not p.complete]

    @property
    def blocks(self):
        """[{"type": heading · paragraph · list_item · table · code · notes (a speaker's), "text", "md" (the text as Markdown, if it has bold words or links), "level"
        and "contents" (heading; its depth in a book's contents), "number" (list_item), "rows" (table), "page": where it begins}]"""
        return self.make_blocks(self.pages) if self.make_blocks else [{"type": "paragraph", "text": s.strip(), "page": p.number} for p in self.pages for s in p.lines if s.strip()]

    def _mark(self, page):
        if page.status == "unread":
            return "[page %d is missing: %s]" % (page.number, REASONS[page.reason]) if self.page_count > 1 else "[missing: %s]" % REASONS[page.reason]
        return "[page %d is not complete: %s]" % (page.number, REASONS[page.reason]) if self.page_count > 1 else "[not complete: %s]" % REASONS[page.reason]

    def text(self, missing="mark"):
        """The lines of all pages. missing: "mark" puts a line where a page is missing or not complete, "omit" does not"""
        parts = []
        for p in self.pages:
            if p.text:
                parts.append(p.text)
            if missing == "mark" and not p.complete:
                parts.append(self._mark(p))
        return "\n".join(parts)

    def markdown(self, missing="mark"):
        """Headings, paragraphs, lists and tables. The marks of missing pages stand where the next page begins, at the latest at the end"""
        made = self.make_markdown() if self.make_markdown else None
        if made is not None:
            return made
        gaps = [p for p in self.pages if not p.complete] if missing == "mark" else []
        out = []
        for b in self.blocks:
            while gaps and gaps[0].number < b["page"]:
                out.append(self._mark(gaps.pop(0)))
            out.append(block_markdown(b))
        return joined(out + [self._mark(p) for p in gaps])


ITEM = re.compile(r"- |\d{1,3}\. ")


def joined(pieces):
    """Markdown blocks as one text; the items of one list stand together"""
    text = ""
    for i, s in enumerate(pieces):
        text += ("" if not i else "\n" if ITEM.match(s) and ITEM.match(pieces[i - 1]) else "\n\n") + s
    return text + "\n" if text else ""


def blocks_markdown(blocks):
    """Document.markdown() of blocks that a caller has changed"""
    return joined([block_markdown(b) for b in blocks])


def block_markdown(b):
    if b["type"] == "heading":
        return "#" * b.get("level", 2) + " " + b["text"]
    text = b.get("md", b["text"])
    if b["type"] == "list_item":
        return ("%d. " % b["number"] if b.get("number") is not None else "- ") + text
    if b["type"] == "code":
        return "```\n" + b["text"] + "\n```"
    if b["type"] == "notes":
        return "> " + text.replace("\n", "\n> ")
    if b["type"] == "table":
        rows = [[c.replace("|", "\\|").replace("\n", " ") for c in r] for r in b["rows"]]
        width = max(len(r) for r in rows)
        rows = [r + [""] * (width - len(r)) for r in rows]
        return "\n".join("| " + " | ".join(r) + " |" for r in rows[:1] + [["---"] * width] + rows[1:])
    return re.sub(r"(?m)^(#{1,6}\s|```|~~~|[-+*]\s|>)", r"\\\1", text)


def page_numbers(wanted, count):
    """"2,5-7", a number, a list or None (all) -> the numbers that exist, in order"""
    if wanted is None:
        return list(range(1, count + 1))
    if isinstance(wanted, int):
        wanted = [wanted]
    elif isinstance(wanted, str):
        out = []
        for part in wanted.replace(" ", "").split(","):
            m = re.fullmatch(r"(\d+)(?:-(\d*))?", part)
            if not m:
                raise ValueError("pages: %r is not like 2,5-7" % wanted)
            first = int(m.group(1))
            out += range(first, (int(m.group(2)) if m.group(2) else count) + 1 if m.group(2) is not None else first + 1)
        wanted = out
    return sorted({n for n in wanted if 1 <= n <= count})
