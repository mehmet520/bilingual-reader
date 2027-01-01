"""rtf.py - Rich Text Format: headings, paragraphs, lists, bold words, links, tables and footnotes. Read here because neither program at hand keeps all of it: pandoc takes
every file for Windows-1252 (the Turkish letters of 10 out of 20 files of an archive were wrong), textutil drops headings and footnotes."""
import re

from .errors import Damaged
from .markup import BREAK, Line, external, superscript
from .record import Page

TOKEN = re.compile(rb"\\([a-zA-Z]{1,32})(-?\d{1,10})?[ ]?|\\'([0-9a-fA-F]{2})|\\([^a-zA-Z])|([{}])|([^\\{}\r\n]+)|[\r\n]+", re.S)
CHARSET = {0: "cp1252", 77: "mac_roman", 128: "cp932", 129: "cp949", 134: "gbk", 136: "cp950", 161: "cp1253", 162: "cp1254", 163: "cp1258", 177: "cp1255", 178: "cp1256",
           186: "cp1257", 204: "cp1251", 222: "cp874", 238: "cp1250"}
SKIP = {"colortbl", "pict", "object", "header", "headerl", "headerr", "headerf", "footer", "footerl", "footerr", "footerf", "shprslt", "nonshppict", "xe", "tc", "rxe",
        "listtable", "listoverridetable", "revtbl", "filetbl", "private", "sp", "ftnsep", "ftnsepc", "aftnsep", "aftnsepc", "ftncn", "aftncn"}
KEPT = {"fldinst", "shpinst", "shptxt", "cs", "ud"}          # \*: what an old reader may ignore; these have text
SIGNS = {"emdash": "—", "endash": "–", "lquote": "‘", "rquote": "’", "ldblquote": "“", "rdblquote": "”", "bullet": "•", "tab": " ", "line": BREAK, "emspace": " ",
         "enspace": " ", "qmspace": " "}


class State:
    """What a group hands down to the groups in it"""
    __slots__ = ("out", "font", "bold", "hidden", "uc", "link", "word")

    def __init__(self, other=None):
        self.out, self.font, self.bold, self.hidden, self.uc, self.link, self.word = \
            (other.out, other.font, other.bold, other.hidden, other.uc, other.link, None) if other else ("text", None, False, False, 1, None, None)


class Reader:
    def __init__(self, raw, body):
        self.raw, self.body = raw, body
        m = re.search(rb"\\ansicpg(\d+)", raw[:4000])
        self.page = "cp%s" % m.group(1).decode() if m and m.group(1) != b"0" else "mac_roman" if re.search(rb"\\mac\b", raw[:200]) else "cp1252"
        try:
            b"".decode(self.page)
        except LookupError:
            self.page = "cp1252"
        self.fonts, self.styles, self.title, self.left = {}, {}, "", []
        self.blocks, self.notes, self.line = [], [], Line()
        self.style = self.level = None
        self.mark = None
        self.rows, self.cells, self.cell, self.in_table = [], [], [], False
        self.field, self.saved, self.boxes = [], [], []
        self.name = ""
        self.counted = 0

    # text ---------------------------------------------------------------------------------------------------------------

    def text(self, s, state):
        if state.hidden:
            return
        if state.out == "text":
            self.line.add(s, state.bold, state.link)
        elif state.out == "mark":
            self.mark = (self.mark or "") + s
        elif state.out == "field" and self.field:
            self.field[-1] += s
        elif state.out in ("title", "name"):
            self.name += s

    def letters(self, raw, state):
        """Bytes in the font's own code page"""
        if state.out == "skip" or not raw:
            return
        if self.fonts.get(state.font) == 2:                # the Symbol font: of its signs only the bullet is text
            self.text("".join("•" if b == 0xB7 else chr(b) if b < 128 else "" for b in raw), state)
            return
        self.text(raw.decode(CHARSET.get(self.fonts.get(state.font), self.page), "replace"), state)

    # paragraphs ---------------------------------------------------------------------------------------------------------

    def end_paragraph(self):
        line, self.line = self.line, Line()
        mark, self.mark = self.mark, None
        boxes, self.boxes = ([], self.boxes) if self.saved else (self.boxes, [])
        if line:
            self.paragraph(line, mark)
        self.blocks += boxes                               # a text box stands after the paragraph it is anchored in

    def paragraph(self, line, mark):
        level = self.level if self.level is not None else self.styles.get(self.style)
        if self.in_table and not self.saved:
            self.cell.append(line.plain().replace("\n", " "))
        elif level is not None and line.is_title():
            self.add(line.block("heading", 1, level=min(level + 1, 6)))
        elif mark is not None:
            m = re.search(r"(\d{1,3})[.)]\s*$", mark.strip())
            self.add(line.block("list_item", 1, **({"number": int(m.group(1))} if m else {})))
        else:
            self.add(line.block("paragraph", 1))

    def add(self, block):
        if not self.in_table:
            self.end_table()
        self.blocks.append(block)

    def end_cell(self):
        self.end_paragraph()
        self.cells.append(" ".join(self.cell)); self.cell = []

    def end_row(self):
        if any(self.cells):
            self.rows.append(self.cells)
        self.cells = []

    def end_table(self):
        if self.rows:
            rows, self.rows = self.rows, []
            self.blocks.append({"type": "table", "rows": rows, "text": "\n".join("\t".join(r) for r in rows), "page": 1})

    # the file -----------------------------------------------------------------------------------------------------------

    def open_note(self, state):
        self.counted += 1
        mark = superscript(self.counted)
        self.line.add(mark)
        self.saved.append((self.line, self.blocks, self.level, self.style, self.mark, mark))
        self.line, self.blocks, self.level, self.style, self.mark = Line(), [], None, None, None

    def close_note(self):
        self.end_paragraph()
        made = self.blocks
        self.line, self.blocks, self.level, self.style, self.mark, mark = self.saved.pop()
        if made:
            text, md = (mark + " " + " ".join(b.get(k, b["text"]) for b in made) for k in ("text", "md"))
            self.notes.append(dict({"type": "paragraph", "text": text, "page": 1}, **({"md": md} if md != text else {})))

    def open_box(self):
        self.saved.append((self.line, self.blocks, self.level, self.style, self.mark, None))
        self.line, self.blocks, self.level, self.style, self.mark = Line(), [], None, None, None

    def close_box(self):
        self.end_paragraph()
        self.boxes += self.blocks
        self.line, self.blocks, self.level, self.style, self.mark, _none = self.saved.pop()

    def close(self, state):
        if state.word == "footnote":
            self.close_note()
        elif state.word == "box":
            self.close_box()
        elif state.word == "style" and state.out == "name":
            number, self.pending = self.pending, None
            m = re.match(r"(?i)\s*(?:heading|überschrift|başlık) ([1-9])\b", self.name)
            if number is not None and (m or re.match(r"(?i)\s*title\b", self.name)):
                self.styles[number] = int(m.group(1)) - 1 if m else 0
            self.name = ""
        elif state.word == "title":
            self.title, self.name = " ".join(self.name.split()), ""
        elif state.word == "field" and self.field:
            self.field.pop()

    def read(self):
        raw, at, state, stack, star, pending_bytes, skip, high = self.raw, 0, State(), [], False, b"", 0, None
        self.pending = None
        while True:
            m = TOKEN.match(raw, at)
            if not m:
                break
            at = m.end()
            word, number, byte, sign, brace, chunk = m.groups()
            if byte is not None:
                if skip:
                    skip -= 1
                else:
                    pending_bytes += bytes.fromhex(byte.decode())
                continue
            if chunk is not None:
                if skip:
                    chunk, skip = chunk[skip:], max(0, skip - len(chunk))
                pending_bytes += chunk
                continue
            if pending_bytes:
                self.letters(pending_bytes, state); pending_bytes = b""
            if brace == b"{":
                stack.append(state); state = State(state); star = False; skip = 0
                continue
            if brace == b"}":
                self.close(state)
                if not stack:
                    break
                state = stack.pop(); skip = 0
                continue
            if sign is not None:
                if sign == b"*":
                    star = True
                elif sign == b"~":
                    self.text("\u00a0", state)
                elif sign == b"_":
                    self.text("-", state)
                elif sign in (b"\\", b"{", b"}"):
                    if skip:
                        skip -= 1
                    else:
                        pending_bytes += sign
                elif sign in (b"\n", b"\r") and state.out == "text":
                    self.end_paragraph()
                continue
            if word is None:
                continue
            w, n = word.decode(), int(number) if number is not None else None
            if star:
                star = False
                if w not in KEPT:
                    state.out = "skip"
            if w == "bin":
                at += max(0, n or 0)
            elif w == "u" and n is not None:
                code = n + 65536 if n < 0 else n
                if 0xD800 <= code < 0xDC00:
                    high = code
                else:
                    if 0xDC00 <= code < 0xE000:
                        code = 0x10000 + ((high or 0xD800) - 0xD800 << 10) + code - 0xDC00
                    high = None
                    if code < 0x110000 and state.out != "skip":
                        self.text("•" if code == 0xF0B7 else chr(code), state)
                skip = state.uc
            elif w == "uc":
                state.uc = n or 0
            elif state.out == "skip":
                continue
            elif w in SKIP:
                state.out = "skip"
            elif w == "fonttbl":
                state.out = "fonts"
            elif w == "stylesheet":
                state.out = "styles"
            elif state.out == "fonts":
                if w == "f":
                    self.pending = n
                elif w == "fcharset" and n != 1:
                    self.fonts[self.pending] = n
            elif state.out in ("styles", "name"):
                if w in ("s", "cs", "ds", "ts"):
                    self.pending, state.word, state.out = n if w == "s" else None, "style", "name"
                elif w == "outlinelevel" and n is not None and n < 9 and self.pending is not None:
                    self.styles[self.pending] = n
            elif w == "info":
                state.out = "info"
            elif state.out == "info":
                if w == "title":
                    state.out, state.word = "title", "title"
                elif w not in ("title",):
                    state.out = "skip" if stack and stack[-1].out == "info" else "info"
            elif w == "field":
                state.word = "field"; self.field.append("")
            elif w == "fldinst":
                state.out = "field"
            elif w == "fldrslt":
                said = self.field[-1].strip() if self.field else ""
                link = re.match(r'(?i)HYPERLINK\s+"([^"]+)"', said)
                state.link = external(link.group(1)) if link else state.link
                kind = re.match(r"(?i)(TOC|INDEX|BIBLIOGRAPHY)\b", said)
                if kind and self.body:
                    state.out = "skip"
                    self.left.append({"TOC": "contents", "INDEX": "index"}.get(kind.group(1).upper(), "bibliography"))
            elif w in ("listtext", "pntext"):
                state.out = "mark"; self.mark = self.mark or ""
            elif w == "shptxt":
                self.open_box(); state.word = "box"
            elif w == "footnote":
                self.open_note(state); state.word = "footnote"; state.bold = False
            elif w in ("par", "sect", "page") and state.out == "text":
                self.end_paragraph()
            elif w == "pard":
                self.level = self.style = None; self.in_table = False
            elif w == "s":
                self.style = n
            elif w == "outlinelevel":
                self.level = n if n is not None and n < 9 else None
            elif w == "intbl":
                self.in_table = True
            elif w in ("cell", "nestcell"):
                self.in_table = True
                self.end_cell() if w == "cell" else self.end_paragraph()
            elif w == "row":
                self.end_row()
            elif w == "f":
                state.font = n
            elif w == "deff":
                state.font = n
            elif w == "b":
                state.bold = n != 0
            elif w == "plain":
                state.bold = state.hidden = False
            elif w in ("v", "deleted"):
                state.hidden = n != 0
            elif w in SIGNS:
                self.text(SIGNS[w], state)
        if pending_bytes:
            self.letters(pending_bytes, state)
        while self.saved:                                  # a file that ends in the middle
            self.close_note() if self.saved[-1][5] else self.close_box()
        self.in_table = bool(self.cell or self.cells)
        self.end_paragraph()
        if self.cell:
            self.end_cell()
        self.end_row(); self.end_table()
        return self.blocks + self.notes


def read(path, body=False):
    """-> ([Page], title, blocks, [what was left out])"""
    with open(path, "rb") as f:
        raw = f.read()
    if not raw.startswith(b"{\\rtf"):
        raise Damaged("the file is no RTF document")
    r = Reader(raw, body)
    blocks = r.read()
    title = r.title if 3 <= len(r.title) <= 120 else None
    return [Page(1, source="file", lines=[s for b in blocks for s in b["text"].split("\n")])], title, blocks, list(dict.fromkeys(r.left))
