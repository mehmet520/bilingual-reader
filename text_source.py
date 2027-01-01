"""text_source.py - text files as Markdown in the reading file's structure: .md, .txt (also a copied YouTube transcript) and .docx (pandoc)."""
import re

from worker_base import MissingComponent, run, tool_path

PANDOC = tool_path("pandoc")


def read_text(path):
    """Plain text file: UTF-8 (also with BOM), UTF-16 (with BOM), otherwise Windows-1252."""
    raw = open(path, "rb").read()
    if raw.startswith((b"\xff\xfe", b"\xfe\xff")):
        return raw.decode("utf-16")
    for enc in ("utf-8-sig", "cp1252"):
        try:
            return raw.decode(enc)
        except UnicodeDecodeError:
            continue
    return raw.decode("latin-1")


# ---------------------------------------------------------------------------------------------------------------------
# Fitting Markdown to the reading file's structure. build_reader.py: "# " section, "## " text (shown in the contents),
# "### " and below headings inside a text, paragraphs separated by blank lines, "- " list. No tables, images,
# numbered lists or quotes.

FENCE = re.compile(r"^\s*(```|~~~)")


def front_matter(md):
    """YAML front matter (--- ... ---) is dropped; its title is returned."""
    m = re.match(r"\A---\s*\n(.*?)\n(---|\.\.\.)\s*(\n|\Z)", md, re.S)
    if not m:
        return md, None
    t = re.search(r"^title:\s*(.+?)\s*$", m.group(1), re.M)
    title = t.group(1).strip().strip("'\"") if t else None
    return md[m.end():], title


def clean_line(s):
    """Inside a line: images are dropped, single-star/underscore italics are plain text (the page only knows **bold**),
    pandoc's backslash escapes are resolved, HTML line breaks are dropped."""
    s = re.sub(r"!\[([^\]]*)\]\([^)]*\)(\{[^}]*\})?", "", s)
    s = re.sub(r"<br\s*/?>", " ", s)
    s = re.sub(r"__(\S(?:.*?\S)?)__", r"**\1**", s)
    s = re.sub(r"(?<![*\w\\])\*(?![\s*])([^*\n]+?)(?<![\s\\])\*(?![*\w])", r"\1", s)
    s = re.sub(r"(?<![\w\\])_(?![\s_])([^_\n]+?)(?<!\s)_(?!\w)", r"\1", s)
    s = re.sub(r"\\([\\`*_{}\[\]()#+\-.!|<>~\"'$&^=:;,?@])", r"\1", s)
    return s


def is_table_row(s):
    return s.strip().startswith("|") and s.strip().endswith("|") and s.count("|") >= 2


def normalize_md(md):
    """Markdown -> reading file Markdown. Returns (text, document title or None)."""
    md = md.replace("\r\n", "\n").replace("\r", "\n")
    md, title = front_matter(md)
    lines, out, code, prev_blank = md.split("\n"), [], False, True
    i = 0
    while i < len(lines):
        s = lines[i]
        if FENCE.match(s):
            code = not code
            out.append("```")
            i += 1
            continue
        if code:
            out.append(s)
            i += 1
            continue
        # Indented code block (pandoc writes these): 4 spaces after a blank line, not inside a list
        if prev_blank and s.startswith("    ") and s.strip() and not re.match(r"\s*([-*+]|\d+[.)])\s", s):
            block = []
            while i < len(lines) and (lines[i].startswith("    ") or not lines[i].strip()):
                block.append(lines[i][4:])
                i += 1
            while block and not block[-1].strip():
                block.pop()
            out += ["```"] + block + ["```", ""]
            prev_blank = True
            continue
        if is_table_row(s):
            while i < len(lines) and is_table_row(lines[i]):
                cells = [c.strip() for c in lines[i].strip().strip("|").split("|")]
                if not all(re.fullmatch(r":?-{2,}:?", c) for c in cells if c):
                    out.append("- " + clean_line(" · ".join(c for c in cells if c)))
                i += 1
            out.append("")
            prev_blank = True
            continue
        t = s.strip()
        if re.fullmatch(r"([-*_])\s*(\1\s*){2,}", t):          # horizontal rule
            out.append("")
        elif re.match(r"^<!--.*-->$", t):                       # HTML comment
            pass
        elif m := re.match(r"^(#{1,6})\s+(.*?)\s*#*\s*$", t):
            out += ["", m.group(1) + " " + clean_line(m.group(2)), ""]
        elif m := re.match(r"^(\s*)(?:[-*+•])\s+(.*)", s):
            out.append("- " + clean_line(m.group(2)))
        elif m := re.match(r"^\s*(\d{1,3}[.)])\s+(.*)", s):           # numbered list: every item a separate paragraph
            out += ["", m.group(1) + " " + clean_line(m.group(2)), ""]
        elif t.startswith(">"):
            out.append(clean_line(re.sub(r"^(>\s?)+", "", t)))
        else:
            out.append(clean_line(s) if t else "")
        prev_blank = not t
        i += 1
    if code:
        out.append("```")
    return fit_headings("\n".join(out), title)


def fit_headings(md, title):
    """A single '#' that is the document title (first heading, no other '#') becomes the title. The remaining top level
    becomes '##' (text, in the contents), lower levels '###' and below, so the contents show the document's sections."""
    lines, code, levels = md.split("\n"), False, []
    for j, s in enumerate(lines):
        if s.startswith("```"):
            code = not code
        elif not code and (m := re.match(r"^(#{1,6}) ", s)):
            levels.append((j, len(m.group(1))))
    if levels and levels[0][1] == 1 and sum(1 for _, l in levels if l == 1) == 1:
        j0 = levels[0][0]
        before = "\n".join(lines[:j0]).strip()
        if not before:                                       # the title starts the text
            title = title or lines[j0][2:].strip()
            lines[j0] = ""
            levels = levels[1:]
    if levels:
        top = min(l for _, l in levels)
        for j, l in levels:
            new = min(l - top + 2, 6)
            lines[j] = "#" * new + lines[j][l:]
    text = re.sub(r"\n{3,}", "\n\n", "\n".join(lines)).strip() + "\n"
    return text, title


# ---------------------------------------------------------------------------------------------------------------------
# Text copied from YouTube's "Show transcript" panel: every line starts with a time (0:09) and its screen-reader
# reading (9 Sekunden / 1 minute, 5 seconds / 1 dakika 5 saniye); lines break in the middle of sentences.
# If most lines start with a time, time and reading are dropped, lines are joined and paragraphs of ~4 sentences built.

YT_UNIT = ("Stunden|Stunde|Minuten|Minute|Sekunden|Sekunde|hours|hour|minutes|minute|seconds|second|saat|dakika|"
           "saniye|horas|hora|minutos|minuto|segundos|segundo|uur|minuten|minuut|seconden|seconde")
YT_TIME = re.compile(r"^\s*(?:\d{1,2}:)?\d{1,2}:\d{2}\s*(?:\d+\s*(?:%s)\s*,?\s*(?:(?:und|and|ve|y|en)\s+)?)*" % YT_UNIT)
YT_CLOCK = re.compile(r"^\s*(?:\d{1,2}:)?\d{1,2}:\d{2}")
YT_LABEL = re.compile(r"\s*\d+\s*(?:%s)" % YT_UNIT)
YT_SPOKEN = re.compile(r"^\s*(?:\d+\s*(?:%s)\s*,?\s*(?:(?:und|and|ve|y|en)\s+)?)+\s*$" % YT_UNIT)


def yt_transcript(text):
    """Turns a copied YouTube transcript into plain text; any other text is returned unchanged."""
    lines = [s for s in text.replace("\r\n", "\n").replace("\r", "\n").split("\n") if s.strip()]
    # Detection: at least 3 lines whose time is followed (on the same or the next line) by its reading, and half of the
    # timed lines are like this; a copy without readings needs at least 3 time-only lines and a quarter of all lines.
    # Lines like "9:30 Meeting" in a programme or agenda carry no reading, so such text stays unchanged.
    timed = [i for i, s in enumerate(lines) if YT_CLOCK.match(s)]

    def has_reading(i):
        rest = YT_CLOCK.sub("", lines[i], count=1)
        return bool(YT_LABEL.match(rest)) or (not rest.strip() and i + 1 < len(lines)
                                              and bool(YT_SPOKEN.match(lines[i + 1])))
    n_read = sum(1 for i in timed if has_reading(i))
    n_bare = sum(1 for i in timed if not YT_CLOCK.sub("", lines[i], count=1).strip())
    if not ((n_read >= 3 and n_read * 2 >= len(timed)) or (n_bare >= 3 and n_bare * 4 >= len(lines))):
        return text
    parts = []
    for s in lines:
        s = YT_TIME.sub("", s, count=1).strip()
        if s and not YT_SPOKEN.match(s):
            parts.append(s)
    from translate_doc import split_sentences
    sentences = split_sentences([re.sub(r"\s+", " ", " ".join(parts)).strip()], "")[0]
    return "\n\n".join(" ".join(sentences[i:i + 4]) for i in range(0, len(sentences), 4)) + "\n"


def txt_md(path):
    t = yt_transcript(read_text(path)).replace("\r\n", "\n").replace("\r", "\n").replace("\f", "\n\n")
    t = "\n".join(s.rstrip() for s in t.split("\n")).strip()
    if "\n\n" not in t:                                   # no blank line: every line is a paragraph
        t = "\n\n".join(s for s in t.split("\n") if s.strip())
    out = []
    for s in t.split("\n"):
        k = s.strip()
        if re.match(r"^[•·▪◦‣–]\s+", k):
            out.append("- " + re.sub(r"^[•·▪◦‣–]\s+", "", k))
        elif k.startswith("- "):
            out.append(k)
        elif re.match(r"^#{1,6}\s", k) or k == "```":      # # and ``` in plain text are not markup
            out.append("​" + k)
        else:
            out.append(k)
    return "\n".join(out).strip() + "\n", None


def docx_md(path):
    if not PANDOC:
        raise MissingComponent(["pandoc"])
    md = run([PANDOC, path, "-f", "docx", "-t", "gfm-raw_html", "-s", "--wrap=none"], timeout=300)
    return normalize_md(md)


def word_count(s):
    return len(re.findall(r"\w{2,}", s))
