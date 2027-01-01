"""plain_text.py - text files: which encoding, and Markdown's blocks."""
import re


def decode(raw):
    """UTF-8 (also with BOM), UTF-16 (with BOM), otherwise Windows-1254: it is Windows-1252 but for the six Turkish letters (ğ ı ş Ğ İ Ş in place of the
    Icelandic ð ý þ Ð Ý Þ), so German, English, Spanish and Dutch files read the same and Turkish ones are right (1252 gave "Þoför")"""
    if raw.startswith((b"\xff\xfe", b"\xfe\xff")):
        return raw.decode("utf-16", "replace")
    for encoding in ("utf-8-sig", "cp1254"):
        try:
            return raw.decode(encoding)
        except UnicodeDecodeError:
            continue
    return raw.decode("latin-1")


def read_text(path):
    with open(path, "rb") as f:
        return decode(f.read())


def looks_like_text(head):
    """The first bytes of a file nobody knows: text, or a program's own format?"""
    if head.startswith((b"\xff\xfe", b"\xfe\xff")):
        return True
    return b"\x00" not in head and sum(1 for b in head if b < 32 and b not in (9, 10, 12, 13, 27)) <= len(head) / 100


def markdown_blocks(md, page=1):
    """Headings, paragraphs, list items, tables and code of a Markdown text (the usual forms)"""
    out, para, code = [], [], None

    def close():
        if para:
            out.append({"type": "paragraph", "text": " ".join(x.strip() for x in para), "page": page})
            para.clear()
    for line in md.replace("\r\n", "\n").replace("\r", "\n").split("\n"):
        s = line.strip()
        if s.startswith(("```", "~~~")):
            close()
            if code is None:
                code = []
            else:
                out.append({"type": "code", "text": "\n".join(code), "page": page}); code = None
            continue
        if code is not None:
            code.append(line); continue
        heading, item = re.match(r"(#{1,6})\s+(.*?)\s*#*$", s), re.match(r"(?:[-*+•]|\d{1,3}[.)])\s+(.*)", s)
        if not s:
            close()
        elif heading:
            close(); out.append({"type": "heading", "level": len(heading.group(1)), "text": heading.group(2), "page": page})
        elif s.startswith("|") and s.endswith("|") and s.count("|") > 1:
            close()
            cells = [c.strip() for c in s.strip("|").split("|")]
            if not out or out[-1]["type"] != "table":
                out.append({"type": "table", "rows": [], "text": "", "page": page})
            if not all(re.fullmatch(r":?-+:?", c) for c in cells if c):
                out[-1]["rows"].append(cells); out[-1]["text"] = "\n".join("\t".join(r) for r in out[-1]["rows"])
        elif item and not (para and re.match(r"\d", s)):
            close(); out.append({"type": "list_item", "text": item.group(1), "page": page})
        else:
            para.append(line)
    close()
    if code:
        out.append({"type": "code", "text": "\n".join(code), "page": page})
    return out
