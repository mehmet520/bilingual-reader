#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""make_reader.py - turns a .docx .md .txt .pdf file chosen in Finder into a reading file (HTML), without an agent.
The Make Reading File service (shortcut Control Option Shift R) and the Bilingual Reader window call it.

  .md / .markdown  text as is; heading levels are fitted to the reading file's structure (table -> list line,
                   numbered list -> separate paragraph, images dropped)
  .txt             paragraphs separated by blank lines; without any blank line every line is a paragraph
  .docx            pandoc to Markdown (headings, lists, tables), then like .md
  .pdf             text layer (pdftotext); a page without text through the `ocr` tool of the icerik-cikarma skill
                   (Apple Vision); lines are joined into paragraphs (a paragraph gap in the layout or a short line after a sentence end
                   ends one, a lone short line = subheading)
  .png .jpg .heic  text read with the same `ocr` tool

The language is detected (macOS NaturalLanguage). The source folder (meta.json + <lang>.md) is prepared in a temporary
directory; build_reader.py of the bilingual-reader skill builds the reading file (called unchanged). With --langs the
text is translated first (translate_doc.py).
Output: <folder of the source file>/<name>/<name>.html + meta.json + <lang>.md; if that folder
is not writable, ~/Downloads/<name>/. An existing folder is never overwritten: <name>-2, <name>-3 ...

Usage:  make_reader.py FILE... [--hedef FOLDER] [--json]
        make_reader.py --metin TEMP_FILE [--hedef FOLDER] [--json]
Selected text: the Make Reading File from Selection service (shortcut Control Option Shift T) writes the selected text
to a temporary file and passes it with --metin; the script reads and deletes it. Name and title come from the first
line; output ~/Downloads/<name>/. PDF: "Save as PDF" on the page.
Messages: in the interface language (--ui-lang de|tr|en; otherwise OKUMA_UI_LANG, then the Bilingual Reader app's own
language setting, then the macOS language); English text in the code, German and Turkish in messages.json.
Environment: OKUMA_SESSIZ=1 (no notification, Finder does not open: the app reports), OKUMA_NO_LOG=1 (no log line; tests), OKUMA_HEDEF=<folder> (like
--hedef), OKUMA_YEDEK=<folder> (tests only: used instead of ~/Downloads when the source folder is not writable),
OKUMA_UI_LANG=de|tr|en (message language when --ui-lang is not given; tests)."""
import datetime, html, json, os, re, shutil, subprocess, sys, tempfile, time, unicodedata, signal
T_IMPORT = time.time()                             # the log's step times start here (and at OKUMA_T0, the app's start)


class Stopped(BaseException):
    """Stop in the window (SIGTERM). Like KeyboardInterrupt no Exception: a step that goes on after an error ("except Exception") does not go on after Stop.
    The temporary files are removed by make_reading_file's cleanup; the user's folder has only finished files (put_in_place)."""


def trash(*paths):
    """Moves its own temporary files to the Trash. In a session of its own: a Stop (SIGTERM to the job's process group) does not end the clean-up.
    The Trash may not answer on a busy Mac: after 10 s the job goes on, and what is left stands in the temporary folder, which macOS clears itself"""
    try:
        subprocess.run(["/usr/bin/trash", *paths], capture_output=True, start_new_session=True, timeout=10)
    except subprocess.TimeoutExpired:
        log("trash_timeout", *[os.path.basename(p) for p in paths])


class MissingComponent(RuntimeError):
    """External components the job needs and does not find (app_paths.path_of). The window gets one "missing" event each and
    asks Download or Skip; without the window a notification points to Bilingual Reader > Components. Nothing is installed here."""
    def __init__(self, components):
        self.components = components
        super().__init__(" ".join(_("%s is missing (%s). Install it in Settings > Components.") % (component_name(c), component_use(c))
                                  for c in components))


def component_name(c):
    return {"pandoc": "pandoc", "poppler": "Poppler", "yt-dlp": "yt-dlp", "edge-tts": "edge-tts", "trafilatura": "trafilatura", "node": "Node.js",
            "browser": _("Chrome or Edge")}[c]


def component_use(c):
    return {"pandoc": _("needed for .docx files"), "poppler": _("needed for PDF files"), "yt-dlp": _("needed for YouTube links"),
            "edge-tts": _("needed for Microsoft voices"), "trafilatura": _("needed for web pages"), "node": _("needed for recorded audio"),
            "browser": _("needed for recorded audio")}[c]


import app_paths

HOME = os.path.expanduser("~")
PY = sys.executable                               # the python that runs this script: the app's own or the development one
READER = app_paths.READER
# Page image as JPEG: a scanned page at 300 dpi took 3.0 s as PNG, 0.31 s as JPEG; the lines read were the same
JPEG = ["-jpeg", "-jpegopt", "quality=92"]
PICTURE_TEXT = True          # --no-picture-text: pictures on PDF pages that have text are not read (photo-heavy magazines)
LANGS = tuple(x["code"] for x in app_paths.languages())
KINDS = {".md": "md", ".markdown": "md", ".txt": "txt", ".text": "txt", ".docx": "docx", ".pdf": "pdf",
         ".png": "image", ".jpg": "image", ".jpeg": "image", ".heic": "image", ".heif": "image", ".tif": "image",
         ".tiff": "image", ".webp": "image"}
OCR = app_paths.OCR                               # shared reader: line reading, Arabic when needed, --json
QUIET = os.environ.get("OKUMA_SESSIZ") == "1"       # the app reports: no notification, no Finder window
NO_LOG = os.environ.get("OKUMA_NO_LOG") == "1"      # tests: no line in the job log
WINDOW = False                                     # --events: the window runs the job and asks for missing components
ENGINES = None                                     # the chosen engines (also when no new language is translated)
APP_ID = app_paths.APP_ID                          # bundle id of the Bilingual Reader app
UI_LANGS = ("en", "de", "tr")
UI_LANG = None                                     # set by --ui-lang or found on first use (ui_lang)


def _defaults_lang(*args):
    """First entry of an AppleLanguages list (`defaults read ... AppleLanguages`), two letters; None if unset."""
    r = subprocess.run(["/usr/bin/defaults", "read"] + list(args) + ["AppleLanguages"], capture_output=True, text=True)
    m = re.search(r"[A-Za-z]{2}", r.stdout) if r.returncode == 0 else None
    return m.group().lower() if m else None


def ui_lang():
    """Message language: --ui-lang, OKUMA_UI_LANG, the app's own setting, the macOS language; English if not de/tr/en."""
    global UI_LANG
    if UI_LANG is None:
        lang = os.environ.get("OKUMA_UI_LANG") or _defaults_lang(APP_ID) or _defaults_lang("-g") or "en"
        UI_LANG = lang[:2].lower() if lang[:2].lower() in UI_LANGS else "en"
    return UI_LANG


_MESSAGES = None


def _(text):
    """The message in the interface language (messages.json: {"English": {"de": ..., "tr": ...}}); English if missing."""
    global _MESSAGES
    lang = ui_lang()
    if lang == "en":
        return text
    if _MESSAGES is None:
        try:
            with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "messages.json"), encoding="utf-8") as f:
                _MESSAGES = json.load(f)
        except (OSError, ValueError):
            _MESSAGES = {}
    return _MESSAGES.get(text, {}).get(lang) or text


def lang_name(code):
    n = next((x["name"] for x in app_paths.languages() if x["code"] == code), {})
    return n.get(ui_lang()) or n.get("en") or code


def tool_path(name):
    """An external program: the app's tools folder, Homebrew, the PATH (app_paths.program); the Quick Action's PATH is narrow."""
    return app_paths.program(name)


PANDOC, PDFTOTEXT, PDFINFO = tool_path("pandoc"), tool_path("pdftotext"), tool_path("pdfinfo")


# ---------------------------------------------------------------------------------------------------------------------
# Helpers: notification, log, running commands

def notify(text, title=None):
    if QUIET:
        return
    title = title or _("Make reading file")
    q = lambda s: s.replace("\\", "\\\\").replace('"', '\\"')
    subprocess.run(["/usr/bin/osascript", "-e", 'display notification "%s" with title "%s"' % (q(text), q(title))],
                   capture_output=True)


def log(*fields):
    if NO_LOG:
        return
    try:
        os.makedirs(os.path.dirname(app_paths.LOG), exist_ok=True)
        with open(app_paths.LOG, "a", encoding="utf-8") as f:
            f.write("\t".join([time.strftime("%Y-%m-%d %H:%M:%S")] + [str(a).replace("\t", " ") for a in fields]) + "\n")
    except OSError:
        pass


def run(cmd, timeout=600, stdin=None):
    r = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout, input=stdin)
    if r.returncode != 0:
        lines = (r.stderr or r.stdout or _("error")).strip().splitlines()
        raise RuntimeError("%s: %s" % (os.path.basename(cmd[0]), (lines[-1] if lines else _("error"))[:200]))
    return r.stdout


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
    sentences = re.split(r"(?<=[.!?…])\s+(?=[\"'„“«(]?[A-ZÄÖÜÇĞİŞÂÎÛÁÉÍÓÚÑ0-9])", re.sub(r"\s+", " ", " ".join(parts)).strip())
    return "\n\n".join(" ".join(sentences[i:i + 4]) for i in range(0, len(sentences), 4)) + "\n"


# ---------------------------------------------------------------------------------------------------------------------
# Text by file type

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


def word_count(s):
    return len(re.findall(r"\w{2,}", s))


PAGE_NO = re.compile(r"(?i)^\s*(\d{1,4}|[-–]\s*\d{1,4}\s*[-–]|(seite|page|sayfa|pagina|página)\s+\d+(\s*(von|of|/|de|van)\s*\d+)?|\d+\s*/\s*\d+)\s*$")


def pdf_pages(pdf):
    """Lines of every page. Text layer first (pdftotext). A page without text (scan) is rendered at 300 dpi and read with
    the `ocr` tool (Latin languages and Arabic when needed); only its lines are taken, pdf_md builds the paragraphs with
    the rules tested on text layers (the image source's spacing rule merged heading and paragraphs on a scanned sample). Pictures on pages with text are read by page_picture_lines when PICTURE_TEXT is on.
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
    for k in range(len(pages) if PICTURE_TEXT else 0):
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


def is_arabic(s):
    h = [c for c in s if c.isalpha()]
    return bool(h) and sum(1 for c in h if "؀" <= c <= "ۿ" or "ﭐ" <= c <= "﻿") * 2 > len(h)


# A run set off inside a sentence: **bold**, `code` or quotes ("…", “…”, „…“, «…»). Bold and code keep their marks (the
# page shows them as <strong>, <code>; the span goes around them), quotes stay outside the span.
RUN = re.compile(r'\*\*([^*]+)\*\*|`([^`]+)`|"([^"]+)"|“([^”]+)”|„([^“”]+)[“”]|«([^»]+)»')


def runs_of(sentence):
    """[(text as written in the markdown, words)] for the runs set off inside a sentence"""
    out = []
    for m in RUN.finditer(sentence):
        inner = next(g for g in m.groups() if g is not None).strip()
        out.append((m.group(0) if m.group(0)[0] in "*`" else inner, inner))
    return out


def block_langs(md, lang):
    """meta.json "block_langs": blocks of the source tab in another language than the tab (l) and sentences in another
    language inside a paragraph (s), {"<section>-<text>": {"<block>": {"l": "ar", "s": [["sentence", "de"]]}}}. Blocks are
    counted by the skill's own functions, so the numbers match the page. Arabic is known by its script, the other languages
    by the same certainty rule as the translation (sure_lang). An English run of 4 words or more inside a sentence of another
    language, set off by quotes, bold or inline code (runs_of), is listed in "s" too: the page reads that sentence in parts,
    each with its own voice."""
    sys.path.insert(0, READER)
    from build_reader import parse
    from reader_page import blocks_of
    import translate_doc as td
    blocks = [(f"{si}-{ai}", str(i), b["s"]) for si, sec in enumerate(parse(md)) for ai, art in enumerate(sec[1])
              for i, b in enumerate(blocks_of("\n".join(art[1]))) if b["t"] != "pre"]
    sentences = td.split_sentences([t for _, _, t in blocks], lang) if blocks else []
    items = [{"id": f"b{k}", "t": t} for k, (_, _, t) in enumerate(blocks)]
    items += [{"id": f"b{k}s{j}", "t": c} for k, cs in enumerate(sentences) for j, c in enumerate(cs)]
    runs = {(k, j): runs_of(c) for k, cs in enumerate(sentences) for j, c in enumerate(cs)}
    items += [{"id": f"b{k}s{j}r{n}", "t": w} for (k, j), rs in runs.items() for n, (_, w) in enumerate(rs)]
    found = td.detect_langs(items, list(td.ABBREV))
    result = {}
    for k, (key, i, t) in enumerate(blocks):
        bl = "ar" if is_arabic(t) else td.sure_lang(t, found.get(f"b{k}")) or lang
        e = {"l": bl} if bl != lang else {}
        if bl != "ar":                                  # the skill marks Arabic-script sentences itself
            ss = [[c, l] for j, c in enumerate(sentences[k]) if not is_arabic(c)
                  for l in [td.sure_lang(c, found.get(f"b{k}s{j}"))] if l and l not in (bl, "ar")]
            whole = {c for c, _ in ss} if len(sentences[k]) > 1 else set()
            parts = [[key, "en"] for j, c in enumerate(sentences[k]) if c not in whole and not is_arabic(c)
                     for n, (key, w) in enumerate(runs[(k, j)])
                     if bl != "en" and td.sure_lang(w, found.get(f"b{k}s{j}r{n}")) == "en"]
            if (ss and len(sentences[k]) > 1) or parts:
                e["s"] = (ss if len(sentences[k]) > 1 else []) + parts
        if e:
            result.setdefault(key, {})[i] = e
    return result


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


class Unread(RuntimeError):
    """macOS's text recognition gave no answer for a picture. It happens while macOS prepares its recognition model, for minutes and in every
    program at once (measured 31.12.2026); `ocr` tries again for as long as it is told, then ends with code 3."""


OCR_WAIT = 540                                              # seconds `ocr` tries one picture (measured: up to 400 s until it answered)
UNREAD = "macOS text recognition gave no answer for this file. Try again in a few minutes."
# what the text recognition left out of the file being read (page numbers; 0: an image): pages, incomplete pages, pictures on pages with text
OCR_GAPS = {"pages": [], "partial": [], "pictures": []}
GAP_TEXTS = {"pages": "Missing from the reading file: page %s. macOS text recognition gave no answer; make the file again in a few minutes.",
             "partial": "Some lines may be missing (page %s). Compare the reading file with the original.",
             "pictures": "The text in the pictures of page %s could not be read; the page's own text is complete."}


def tell_gaps(name, emit):
    """what is missing is told: to the app (a warning of the job), on the command line and as a notification"""
    for kind, pages in OCR_GAPS.items():
        if pages:
            emit({"event": "warning", "code": "ocr_" + kind, "pages": [p for p in pages if p]})
            text = name + ": " + (_(GAP_TEXTS[kind]) % ", ".join(str(p or 1) for p in pages))
            print(text, file=sys.stderr)
            if "--events" not in sys.argv:
                notify(text)


OCR_SLOW = float(os.environ.get("OKUMA_OCR_SLOW") or 10)    # seconds one picture may take before the window says why it takes long
OCR_LINE = {"emit": None, "shown": False}                   # the event writer (main) and whether the window shows that line now


def read_picture(path, wait):
    """`ocr --json` on one picture -> (exit code, stdout, stderr). Longer than OCR_SLOW: a "waiting" event, once; the next picture that is read quickly takes the
    line away (a "progress" event), so it stays through slow pages in a row, and every later step does. Stop ends the program."""
    p = subprocess.Popen([OCR, "--json", "--sure", str(wait), path], stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
    emit = OCR_LINE["emit"] or (lambda e: None)
    try:
        try:
            out, err = p.communicate(timeout=OCR_SLOW)
        except subprocess.TimeoutExpired:
            if not OCR_LINE["shown"]:
                OCR_LINE["shown"] = True
                emit({"event": "waiting", "reason": "ocr"})
            out, err = p.communicate(timeout=wait + 60 - OCR_SLOW)
        else:
            if OCR_LINE["shown"]:
                OCR_LINE["shown"] = False
                emit({"event": "progress", "stage": "read"})
    finally:
        if p.poll() is None:                               # Stop, or no answer in time
            p.kill()
            p.wait()
    return p.returncode, out, err


def image_ocr(path, page=0):
    """Lines of an image (icerik-cikarma `ocr --json`): {"t","x","y","w","h","c","arabic"}, boxes in pixels, top left.
    Unread when the text recognition gave no answer; after one such picture the next ones wait a minute at most."""
    if not os.access(OCR, os.X_OK):
        raise RuntimeError(_("image reader not found (%s)") % OCR)
    wait = 60 if (OCR_GAPS["pages"] or OCR_GAPS["pictures"]) and "OCR_TEST" not in os.environ else OCR_WAIT
    try:
        code, out, err = read_picture(path, wait)
    except subprocess.TimeoutExpired:
        raise Unread(_(UNREAD))
    if code == 3:
        log("ocr", os.path.basename(path), err.strip()[-200:])
        raise Unread(_(UNREAD))
    try:
        d = json.loads(out)
    except ValueError:
        raise RuntimeError(_("the image could not be read: %s") % (err or out)[-200:])
    one = (d.get("pages") or [{}])[0]
    if one.get("missing") and page is not None:
        OCR_GAPS["partial"].append(page)
    return one.get("lines", [])


def image_lines(path, page=0):
    """Lines of a scanned page, top to bottom (a low-confidence Latin line is dropped: signature, stamp)."""
    return [s["t"].strip() for s in image_ocr(path, page) if s["arabic"] or s.get("c", 1) >= 0.5]


def image_paragraphs(path):
    """Text in an image (`ocr`: Apple Vision, Latin languages and Arabic in separate passes). Lines top to bottom; a new
    paragraph starts when the gap is larger than 0.9 line heights, when the size changes clearly (heading) or when the
    script (Arabic/Latin) changes. Hyphenation at line end (Ver- / wendung) is joined."""
    lines = image_ocr(path)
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


def image_md(path):
    paras = image_paragraphs(path)
    # # and ``` in plain text are not markup (as in txt_md)
    out = ["​" + q if re.match(r"^(#{1,6}\s|```)", q) else q for q in paras]
    return "\n\n".join(out) + "\n", None


def clipboard_image(temp, target, translation=None, emit=lambda e: None):
    """Image from the clipboard (the window passes a temporary PNG): its text is read, the name comes from the first
    line; the temporary file goes to the Trash."""
    tmp = tempfile.mkdtemp(prefix="okuma-pano-")
    try:
        paras = image_paragraphs(temp) if os.path.isfile(temp) else []
        if not paras:
            raise RuntimeError(_("no text to read in the clipboard image"))
        source = os.path.join(tmp, text_name(paras[0]) + ".txt")
        with open(source, "w", encoding="utf-8") as f:
            f.write("\n\n".join(paras) + "\n")
        return make_reading_file(source, target, footer="Source: clipboard image, %s" % time.strftime("%d.%m.%Y"),
                                 translation=translation, emit=emit)
    finally:
        for y in (tmp, temp):
            if os.path.exists(y):
                trash(y)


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


# ---------------------------------------------------------------------------------------------------------------------
# Language

NL_JS = r"""
ObjC.import('NaturalLanguage');
function run(argv) {
  var d = $.NSFileHandle.fileHandleWithStandardInput.readDataToEndOfFile;
  var s = $.NSString.alloc.initWithDataEncoding(d, $.NSUTF8StringEncoding);
  var r = $.NLLanguageRecognizer.alloc.init;
  r.languageConstraints = $(["tr","de","en","es","nl","ar"]);
  r.processString(s);
  return JSON.stringify(ObjC.deepUnwrap(r.languageHypothesesWithMaximum(5)));
}
"""

COMMON_WORDS = {
    "tr": "ve bir bu da de için ile çok ne gibi daha olarak olan ama var değil ben sen o biz şu kadar sonra",
    "de": "der die das und ist nicht ein eine zu den mit von sich auch auf für es im dem wir ich sie werden",
    "en": "the and is of to in that it for with as are this be was on not you have by from they we",
    "es": "el la los las y es de que en un una por con para no se del al lo como más pero su",
    "nl": "de het een en is van dat niet in op te zijn met voor ook maar er aan dit die wordt bij",
}


def detect_language(text):
    """macOS NaturalLanguage (limited to the six languages); otherwise counting common words. Returns (lang, method)."""
    sample = re.sub(r"```.*?```", " ", text, flags=re.S)[:8000]
    try:
        r = subprocess.run(["/usr/bin/osascript", "-l", "JavaScript", "-e", NL_JS], input=sample, capture_output=True,
                           text=True, timeout=60)
        h = json.loads(r.stdout.strip() or "{}")
        if h:
            lang, p = max(h.items(), key=lambda x: x[1])
            if lang in LANGS and p >= 0.5:
                return lang, "NaturalLanguage %.2f" % p
    except Exception:
        pass
    words = re.findall(r"\w+", sample.lower())
    score = {d: sum(1 for w in words if w in set(v.split())) for d, v in COMMON_WORDS.items()}
    lang = max(score, key=score.get)
    return (lang if score[lang] else "en"), _("word count")


# ---------------------------------------------------------------------------------------------------------------------
# One file

def slug(name):
    sys.path.insert(0, READER)
    from prepare_source import slug as s     # the same name rule as bilingual-reader (ASCII, hyphens)
    return s(name)


# Settings > Output: "file" (the .html alone in the target folder) or "folder" (the .html with its Markdown and settings);
# set by main() for every job, "folder" for callers that import this module
OPTIONS = {"layout": "folder"}


def fixed_target():
    """Fixed output folder (--hedef, OKUMA_HEDEF; tests); otherwise None: every file into its own folder."""
    h = os.environ.get("OKUMA_HEDEF")
    return os.path.expanduser(h) if h else None


def fallback_folder():
    # OKUMA_YEDEK: tests only (to try an unwritable source folder without touching ~/Downloads)
    if os.environ.get("OKUMA_YEDEK"):
        return os.path.expanduser(os.environ["OKUMA_YEDEK"])
    d = os.path.join(HOME, "Downloads")
    return d if os.path.isdir(d) else os.getcwd()


def output_root(source, fixed):
    """The folder the reading file goes into: the chosen one, else the source file's folder; if that is not writable (read-only volume, no permission) ~/Downloads.
    Tried by making a folder in it, which goes at once: nothing else stands there before the reading file is whole (put_in_place)"""
    for root in ([fixed] if fixed else [os.path.dirname(source), fallback_folder()]):
        try:
            os.makedirs(root, exist_ok=True)
            os.rmdir(tempfile.mkdtemp(prefix=".bilingual-reader-", dir=root))
            return root
        except OSError:
            continue
    raise RuntimeError(_("could not create the output folder (%s)") % (fixed or os.path.dirname(source)))


# Stop (SIGTERM, main): seen: it came; done: the current source's file is in its place, a Stop now comes too late for it and only keeps the next sources from starting
STOP = {"seen": False, "done": False}


def put_in_place(made, root, free):
    """A finished file or folder goes into the user's folder whole or not at all: renamed; on another disk copied there under a hidden name first, then renamed.
    free() -> its name there. -> its path"""
    def rename(a):
        dest = os.path.join(root, free())
        STOP["done"] = True                                # before the rename: a Stop during it finds the file whole
        try:
            os.rename(a, dest)
        except BaseException:
            STOP["done"] = False
            raise
        return dest
    try:
        return rename(made)
    except OSError:                                        # another disk (EXDEV), or a cloud folder that takes no rename from outside
        if STOP["seen"]:
            raise Stopped(_("stopped"))
    part = os.path.join(root, ".%s.%d.part" % (os.path.basename(made), os.getpid()))
    try:
        (shutil.copytree if os.path.isdir(made) else shutil.copy2)(made, part)
        return rename(part)
    except BaseException:
        if os.path.exists(part):
            trash(part)
        raise


def free_html(root, name):
    """name, name-2, name-3 … for which root/<name>.html does not exist yet"""
    n, a = 2, name
    while os.path.exists(os.path.join(root, a + ".html")):
        a, n = "%s-%d" % (name, n), n + 1
    return a


def free_name(root, name):
    if not os.path.exists(os.path.join(root, name)):
        return name
    n = 2
    while os.path.exists(os.path.join(root, "%s-%d" % (name, n))):
        n += 1
    return "%s-%d" % (name, n)


def make_reading_file(source, target, footer=None, translation=None, emit=lambda e: None, strict=False, old_audio=None, source_at=None):
    """strict (rebuild of a reading file whose text was not fixed by hand): kept languages that no longer match the source
    are an error, not translated again. old_audio: the reading file being rebuilt; its recorded audio is reused where the
    sentence and the voice are unchanged (only new or changed sentences are recorded)"""
    ext = os.path.splitext(source)[1].lower()
    kind = KINDS.get(ext)
    if not kind:
        raise RuntimeError(_("this file type is not supported (%s); .docx .md .txt .pdf .png .jpg .heic .tiff .webp") % (ext or _("no extension")))
    if not os.path.isfile(os.path.join(READER, "build_reader.py")):
        raise RuntimeError(_("the bilingual-reader skill was not found (%s)") % READER)
    ocr_n = 0
    emit({"event": "progress", "stage": "read"})
    stem = os.path.splitext(os.path.basename(source))[0]
    # A language file of an earlier reading file (en.md next to its meta.json; from_html.py: rebuild, Edit Text…): name and
    # title come from that reading file; otherwise the new file was called "en" (en/en.html, title "en")
    parent = None
    if stem.lower() in LANGS:
        try:
            with open(os.path.join(os.path.dirname(source), "meta.json"), encoding="utf-8") as f:
                parent = json.load(f)
        except (OSError, ValueError):
            pass
    if kind == "md" and parent is not None:
        # already in the reading file's form (# section, ## text): taken as it is, only the line ends; normalize_md would
        # shift the headings and split numbered lists, and the kept translations would no longer match
        md, title = read_text(source).replace("\r\n", "\n").replace("\r", "\n"), None
    elif kind == "md":
        md, title = normalize_md(yt_transcript(read_text(source)))
    elif kind == "txt":
        md, title = txt_md(source)
    elif kind == "docx":
        md, title = docx_md(source)
    elif kind == "image":
        md, title = image_md(source); ocr_n = 1
    else:
        md, title, ocr_n = pdf_md(source)
    gaps = {k: list(v) for k, v in OCR_GAPS.items() if v}
    if word_count(md) == 0:
        raise RuntimeError(_(UNREAD) if gaps.get("pages") else _("no text to read in the file"))
    tell_gaps(os.path.basename(source), emit)
    base = slug(stem)
    if parent is not None:
        title = title or parent.get("title")
        base = parent.get("name") or base                # the reading file's own name stays (not made ASCII again)
    title = (title or stem).strip()
    emit({"event": "progress", "stage": "language"})
    lang, method = detect_language(md)
    if translation and translation.get("source_lang"):
        lang, method = translation["source_lang"], _("chosen by hand")
    targets = [l for l in (translation or {}).get("langs", []) if l != lang]
    # An earlier reading file's languages (<lang>.md next to its meta.json, e.g. one rebuilt from its .html): the chosen ones
    # are taken as they are (not translated again), the others are left out: the settings decide, as for a new file
    existing = {}
    if parent is not None and not (translation or {}).get("fresh_langs"):   # another structure or level: all translated anew
        for l in targets:
            p = os.path.join(os.path.dirname(source), l + ".md")
            if os.path.isfile(p):
                with open(p, encoding="utf-8") as f:
                    existing[l] = f.read()
    if (translation or {}).get("check_breaks"):
        # Paragraph breaks inside a sentence (a PDF's line ends): the engines decide, the text itself does not change. A
        # rebuilt reading file's kept languages get the same joins (their blocks match the source's one to one).
        import boundaries
        new_md, joined, brep = boundaries.check(md, lang, (translation or {}).get("engines") or ENGINES or [], emit,
                                                (translation or {}).get("claude_host"))
        log("breaks", json.dumps(brep, ensure_ascii=False))
        if joined:
            nb = len(boundaries.blocks(md))
            if all(len(boundaries.blocks(t)) == nb for t in existing.values()):
                md, existing = new_md, {l: boundaries.join(t, joined) for l, t in existing.items()}
            else:
                emit({"event": "warning", "code": "breaks_not_applied", "detail": "the kept languages have other paragraphs"})
    # Level (--level, --level-mode simplify): the source is rewritten at the level before it is translated (level_source.py);
    # a rebuilt page whose source was simplified already is not simplified again
    lvl = translation or {}
    if lvl.get("level") and lvl.get("level_mode") == "simplify" and not lvl.get("level_done"):
        import level_source
        md, lrep = level_source.simplify_markdown(md, lang, lvl["level"], lvl.get("engines") or ENGINES or [], emit, lvl.get("claude_host"))
        log("simplify", json.dumps(lrep, ensure_ascii=False))
    fixed = target or (fallback_folder() if footer else None)
    # Built in a temporary folder; only the finished file (layout "folder": the folder with its Markdown and settings) goes into the user's folder, at the end
    target = output_root(source, fixed)
    free = free_html if OPTIONS["layout"] == "file" else free_name
    name = free(target, base)
    work = tempfile.mkdtemp(prefix="okuma-out-")
    od = os.path.join(work, name)
    os.makedirs(od)
    tmp = tempfile.mkdtemp(prefix="okuma-")
    try:
        # Source details (Settings > General, --source-info): none (no line names the source), top (under the title,
        # build_reader.py "source_at") or end. A file: its name; YouTube and web pages: their footer; selected text and
        # the clipboard: nothing. source_at: a rebuilt page keeps its own placement.
        where = source_at or (translation or {}).get("source_info") or "end"
        note = "" if where == "none" or (footer or "").startswith(("Source: selected text", "Source: clipboard")) \
            else (footer if footer is not None else _("Source file: %s") % os.path.basename(source))
        meta = {"title": title, "name": name, "source_lang": lang, "origin": "file", "footer": note}
        if where == "top" and note:
            meta["source_at"] = "top"
        try:
            bd = block_langs(md, lang)
        except Exception as e:                          # marks only; without them the page is built as before
            log("block_langs", repr(e)); bd = {}
        if bd:
            meta["block_langs"] = bd
        with open(os.path.join(tmp, "meta.json"), "w", encoding="utf-8") as f:
            f.write(json.dumps(meta, ensure_ascii=False, indent=1) + "\n")
        with open(os.path.join(tmp, lang + ".md"), "w", encoding="utf-8") as f:
            f.write(md)
        # READER_UI_LANG: the skill's messages (passed on as errors) in the same language as ours
        env = dict(os.environ, PATH=app_paths.env_path(), READER_UI_LANG=ui_lang(),
                   READER_APPLE_TEXT=app_paths.APPLE_TEXT,   # the skill reads voice genders with it
                   READER_BROWSER=app_paths.browser() or "",
                   PYTHONPATH=os.pathsep.join(d for d in (app_paths.module_dir("edge_tts"), os.environ.get("PYTHONPATH")) if d))
        report = None
        if targets:
            # Translation: translate_doc.py writes <lang>.md with the same structure; build_reader
            # --check is required (otherwise a mismatching language silently drops out of the page)
            import translate_doc

            tl = translation or {}
            engines = tl.get("engines") or ENGINES            # a fixed text without new languages still has the chosen engine

            def translate(langs):
                return translate_doc.translate_markdown(md, lang, langs, engines, emit,
                                                        claude={"host": tl.get("claude_host")} if tl.get("claude_host") is not None else {})
            new = [l for l in targets if l not in existing]
            mds, report = translate(new) if new else ({}, None)
            mds.update(existing)
            import translate_engines as E
            if E.structure():                         # "(natural)" that repeats the words before it is noise
                sb = md.split("\n\n")                 # blocks (boundaries.blocks): the translation's match the source's
                for l, m in mds.items():
                    tb = m.split("\n\n")
                    mds[l] = "\n\n".join(E.prune_twins(t, sb[i] if len(tb) == len(sb) else md) for i, t in enumerate(tb))
            for l, m in mds.items():
                with open(os.path.join(tmp, l + ".md"), "w", encoding="utf-8") as f:
                    f.write(m)
            emit({"event": "progress", "stage": "check"})

            def check():
                ck = subprocess.run([PY, os.path.join(READER, "build_reader.py"), tmp, "--check"], capture_output=True,
                                    text=True, timeout=600, env=env)
                return ck.returncode, [s for s in ck.stdout.splitlines() if s.startswith("MISMATCH")]
            rc, mismatch = check()
            # the source text was changed (fixed before rebuilding): a kept language that no longer matches is translated again
            stale = [l for l in existing if any(s.startswith("MISMATCH %s:" % l) for s in mismatch)]
            if rc != 0 and stale and strict:              # the text was not fixed: a mismatch is a fault, nothing is re-translated
                raise RuntimeError(_("the reading file's languages do not match each other (%s); nothing was translated again")
                                   % "; ".join(mismatch[:3]))
            if rc != 0 and stale and engines:
                emit({"event": "warning", "code": "retranslated", "langs": stale,
                      "detail": _("The source text changed; translated again: %s") % ", ".join(stale)})
                again, rep2 = translate(stale)
                for l, m in again.items():
                    with open(os.path.join(tmp, l + ".md"), "w", encoding="utf-8") as f:
                        f.write(m)
                report = report or rep2
                rc, mismatch = check()
            if rc != 0:
                raise RuntimeError(_("the translation's structure does not match the source: %s") % "; ".join(mismatch[:3]))
            # a second engine checks the translations (--check-with; translation_check.py): engine 1 fixes what it reports
            if tl.get("check_with") and engines:
                import translation_check
                try:
                    ci = translation_check.check(tmp, lang, targets, engines, tl["check_with"], tl.get("check_keys"), emit,
                                                 tl.get("claude_host"))
                except (OSError, ValueError, RuntimeError) as e:
                    log("check", repr(e)); ci = None
                    emit({"event": "warning", "code": "check_failed", "detail": str(e)[:300]})
                if ci:
                    log("check", json.dumps({k: v for k, v in ci.items() if k != "items"}, ensure_ascii=False))
                    tl["check_info"] = ci
                    rc, mismatch = check()
                    if rc != 0:
                        raise RuntimeError(_("the translation's structure does not match the source: %s") % "; ".join(mismatch[:3]))
        # Word meanings (--word-meanings): the words, technical terms and abbreviations worth teaching in each text with their
        # meaning (reader_words.py, the shared module word_meanings). A rebuilt page keeps its lists: paragraphs whose text changed
        # are asked again; another range adds to a text (a larger one) or removes its least worth teaching (a smaller one). Every
        # text language chosen under Mark words in (--word-text-langs; default the source) gets its own lists.
        tl_ = translation or {}
        if targets and (tl_.get("word_meanings") or tl_.get("words_prev")):
            import reader_words as WM
            wprev = WM.normalize(dict(tl_.get("words_prev") or {}))
            all_langs = [lang] + targets
            prev_tls = wprev.get("text_langs") or ([lang] if wprev else [])
            text_langs = [l for l in dict.fromkeys(lang if l == "src" else l for l in (tl_.get("word_text_langs") or prev_tls or [lang]))
                          if l in all_langs] or [lang]
            # the explanation language: Explanation language (--word-lang), else the page's own, else the first translation
            # language; a page whose lists are in another language than the one asked gets them all new
            want = tl_.get("word_lang")
            if want and wprev and WM.langs_of(wprev) != want and tl_.get("word_meanings"):
                wprev = {}
            wls = want or (WM.langs_of(wprev) if WM.langs_of(wprev) and WM.langs_of(wprev)[0] in targets else [targets[0]])
            # the kinds asked and shown (--word-kinds; --abbreviations / --no-abbreviations switch one); else the page's own
            kinds = list(tl_["word_kinds"]) if "word_kinds" in tl_ else (WM.kinds_on(wprev) if wprev else ["term", "word"])
            if "abbr" in tl_:
                kinds = [k for k in WM.KINDS if (k in kinds and k != "abbr") or (k == "abbr" and tl_["abbr"])]
            ranges = tl_.get("word_ranges") or wprev.get("range")
            wed = tl_.get("word_edits") or {}
            removed = set(wprev.get("removed") or [])                # lemmas the reader removed: never shown, never asked again
            ttype = tl_.get("text_type") or "auto"
            # what the page's candidates were chosen with decides what a rebuild keeps (the module's rebuild_plan, the same decision
            # as fill's): another word level makes them all new; another text type (except General, which only drops the terms), a
            # kind switched on or more candidates than the page asked for asks every paragraph again
            plan = WM.rebuild_plan(wprev, None, tl_.get("word_level"), ttype, kinds,
                                   WM.cands_of(WM.norm_ranges(ranges), tl_.get("word_cands"))) if tl_.get("word_meanings") else {}
            renew, full = plan.get("renew", False), plan.get("full", False)
            technical = WM.rebuild_plan(wprev, None, None, ttype)["technical"]   # None: the engine decides again
            # a term's explanation in every explanation language too ("d"; ÖNERI-482) when the engine is asked; a rebuild with only
            # the reader's list edits keeps the page's own choice (its terms are not asked again)
            texpl = list(wls) if tl_.get("word_meanings") else list(wprev.get("term_expl_langs") or [])
            keep_all, more_all, segs, report_w = {}, {}, [], {}
            for tlang in text_langs:
                with open(os.path.join(tmp, tlang + ".md"), encoding="utf-8") as f:
                    tmd = f.read()
                segs += WM.segments(tmd, tlang, lang)
                keep, gone = WM.still_valid(tmd, wprev.get("items"), wprev.get("h"), tlang, lang)   # marked, paragraph unchanged
                kmore = WM.still_valid(tmd, wprev.get("more"), wprev.get("h"), tlang, lang)[0]      # the other ranked candidates
                if renew:
                    keep, kmore = {}, {}
                more = kmore
                if tl_.get("word_meanings") or wed:
                    if not tl_.get("word_meanings"):           # only the reader's changes to the lists: no engine
                        keys = []
                    elif wprev and "more" in wprev and tlang in prev_tls and not full:   # only edited paragraphs asked again
                        keys = set(gone)                        # changed and new paragraphs (the page's hashes)
                    else:                                    # a new page or text language, or a page made before the candidates
                        keys = None
                    have = {k: keep.get(k, []) + kmore.get(k, []) for k in set(keep) | set(kmore)}
                    if wed:                                   # the page's edited ranking: the reader's order before the engine's
                        rm = set(wed.get("removed") or [])
                        removed |= {(e.get("l") or e["w"]).lower() for k, v in have.items() for e in v if f"{k}|{e['w']}" in rm}
                        for kind, ids in (wed.get("order") or {}).items():
                            ix = {i: n for n, i in enumerate(ids)}
                            for k, v in have.items():
                                for e in v:
                                    if WM.kind_of(e) == kind and f"{k}|{e['w']}" in ix:
                                        e["r"] = 100 + len(ids) - ix[f"{k}|{e['w']}"]
                    have = {k: [e for e in v if (e.get("l") or e["w"]).lower() not in removed] for k, v in have.items()}
                    invalid = set()                           # paragraphs whose kept entries a rule now rejects (an older rule)
                    # a term without "d" in a page made before is a rule failure now: its paragraph is asked again
                    have, dropped = WM.drop_invalid(have, [s_ for s_ in segs if s_["lang"] == tlang], wls, tlang, WM.sentences, gone=invalid,
                                                    expl_langs=texpl)
                    if isinstance(keys, set) and tl_.get("word_meanings"):
                        keys |= invalid                       # asked again, so that they get complete entries
                    keep, more, wrep = WM.meanings(tmp, tlang, wls, tl_.get("engines") or ENGINES or [], keys, emit, tl_.get("claude_host"),
                                                   tl_.get("word_level") or wprev.get("level"), ttype, ranges, have, technical, removed,
                                                   tl_.get("word_cands"), kinds, src=lang, term_expl=bool(texpl))
                    wrep["text_lang"], wrep["dropped_kept"] = tlang, dropped
                    log("words", json.dumps(wrep))
                    emit({"event": "words_report"} | wrep)      # for a measurement (the window ignores it)
                    if tlang == lang or not report_w:
                        report_w = wrep
                    if technical is None:                     # one text, one decision: the other languages take the source's
                        technical = wrep.get("technical", False)
                keep_all.update(keep); more_all.update(more)
            if report_w:
                translation["words_technical"] = report_w.get("technical", False)
                translation["words_level"] = report_w.get("level")
                translation["words_range"] = report_w.get("ranges")
                translation["words_cands"] = report_w.get("asked_candidates")
            # the reader moved entries between a list and its off-list: exactly the first "count" of the edited order are marked
            for kind, n in ((wed or {}).get("count") or {}).items():
                ix = {i: p for p, i in enumerate(((wed or {}).get("order") or {}).get(kind) or [])}
                rows = sorted(((k, e) for g in (keep_all, more_all) for k, v in g.items() for e in v if WM.kind_of(e) == kind),
                              key=lambda x: (ix.get(f"{x[0]}|{x[1]['w']}", 1e9), -(x[1].get("r") or 0)))
                on = {id(e) for _, e in rows[:max(0, n)]}
                nk, nm = {}, {}
                for g in (keep_all, more_all):
                    for k, v in g.items():
                        for e in v:
                            dst = (keep_all is g) if WM.kind_of(e) != kind else id(e) in on
                            (nk if dst else nm).setdefault(k, []).append(e)
                keep_all, more_all = nk, nm
            # the words the reader asked a meaning for on the page (Add Meaning, sent with the list edits): written by an AI engine
            # and filed by their kind (the module's requested_meanings, the same checks); the file's open requests are asked again
            # unless the reader took them off; one that cannot get a meaning stays on the page's Requested list with the reason
            dropped = set((wed or {}).get("dropped") or [])
            reqs = [r for r in (wprev.get("requested") or []) if isinstance(r, dict) and f"{r.get('k')}|{r.get('w')}" not in dropped]
            reqs += (wed or {}).get("requested") or []
            failed_req = []
            if reqs:
                keep_all, more_all, failed_req, rrep = WM.requested(reqs, segs, wls, tl_.get("engines") or ENGINES or [], keep_all,
                                                                    more_all, removed, kinds, lang, emit, tl_.get("claude_host"), bool(texpl))
                log("words_requested", json.dumps(rrep, ensure_ascii=False))
                emit({"event": "words_requested"} | rrep)      # for a measurement (the window ignores it)
            if keep_all or more_all or failed_req:             # a page whose ranges are 0–0 still keeps its candidates
                info = {"v": 2, "src": lang, "langs": wls, "lang": wls[0], "kinds": kinds, "text_langs": text_langs,
                        "items": keep_all, "more": more_all, "h": {}} | ({"removed": sorted(removed)} if removed else {}) | (
                        {"requested": failed_req} if failed_req else {}) | (
                        {"term_expl_langs": texpl} if texpl else {}) | {
                        "technical": translation.get("words_technical", wprev.get("technical", False))}
                for tlang in text_langs:
                    with open(os.path.join(tmp, tlang + ".md"), encoding="utf-8") as f:
                        info["h"].update(WM.hashes(f.read(), tlang, lang))
                for k, v in (("level", translation.get("words_level") or wprev.get("level")),      # the word level and the range
                             ("range", translation.get("words_range") or wprev.get("range")),      # the lists were chosen with;
                             ("show", tl_.get("word_show") or wprev.get("show")),                  # how the page shows a meaning
                             ("pos", tl_.get("word_pos") or wprev.get("pos")),                     # where its box opens,
                             ("type", ttype if tl_.get("word_meanings") else wprev.get("type")),   # the text type
                             ("cands", translation.get("words_cands") or wprev.get("cands"))):     # the candidates asked for
                    if v:
                        info[k] = v
                # the level lists (the module's filter, after the engine): a word that a list puts below the word level of its
                # text language is dropped and the next candidate takes its place; terms and abbreviations stay. The lists: the
                # module's own (CEFR-J) and the ones fetched in Settings > Components > Level Lists
                if info.get("level"):
                    info, frep = WM.filter_levels(info, info["level"], segs)
                    if frep["langs"] or frep["no_list"]:
                        log("words_filter", json.dumps(frep, ensure_ascii=False))
                        emit({"event": "words_filter"} | frep)      # for a measurement (the window ignores it)
                # the same checks as a page written by hand (the module's validate): a violation here is a fault of this build
                probs = WM.validate(info, segs, WM.sentences)
                if probs:
                    raise RuntimeError(_("the word meanings break the module's rules: %s") % WM.format_problems(probs, 5))
                translation["words_info"] = info
        # build_reader.py writes only the HTML with --out-dir; the sources (meta.json, <lang>.md) are copied beside it here.
        # Term equivalents only on request and when German is present (--terms).
        cmd = [PY, os.path.join(READER, "build_reader.py"), tmp, "--out-dir", od, "--name", name]
        if not ((translation or {}).get("terms") and "de" in [lang] + targets):
            cmd.append("--no-glossary")
        audio = (translation or {}).get("audio", "none")
        if audio in ("mac", "microsoft"):
            need = ["node", "browser"] + (["edge-tts"] if audio == "microsoft" else [])
            missing = [c for c in need if not app_paths.path_of(c)]
            if missing and WINDOW:
                raise MissingComponent(missing)            # the window asks, then runs the job again
            if missing:                                    # no window: the reading file is made anyway, with less audio
                notify(str(MissingComponent(missing)))
                audio = "none" if {"node", "browser"} & set(missing) else "mac"
        if audio in ("mac", "microsoft"):
            cmd += ["--audio"] + (["local"] if audio == "mac" else [])
            for v in (translation or {}).get("voices", []):
                cmd += ["--voice", v]
            if (translation or {}).get("audio_langs"):        # recorded audio only for the chosen languages
                cmd += ["--audio-langs", ",".join(translation["audio_langs"])]
            if old_audio:
                cmd += ["--old-audio", old_audio]
        # the build settings: build_reader.py writes them into the page (buildinfo), the window shows them when it is given again
        tl = translation or {}
        voices = dict(v.split("=", 1) for v in tl.get("voices", []) if "=" in v)
        meta["settings"] = {"langs": [lang] + targets, "engines": tl.get("engines", []), "audio": audio if "--audio" in cmd else "none",
                            "voices": voices, "audio_langs": tl.get("audio_langs") or ([lang] + targets if "--audio" in cmd else []),
                            "terms": "--no-glossary" not in cmd, "report": report}
        if tl.get("words_info"):                       # word meanings for the page's word window (word_meanings.py)
            meta["settings"]["words"] = tl["words_info"]
        # the history (data; the page shows only the main translation and its check), then the main check's details
        hist = history_add(tl, report, new if targets else [], engines if targets else [])
        if hist:
            meta["settings"]["history"] = hist
        if tl.get("check_info"):                       # the second engine's check: on the page only on request (Translation Issues)
            meta["settings"]["check"] = tl["check_info"]
        if tl.get("structure"):                        # Show the original's structure: How This Page Works names it; a rebuild keeps it
            meta["settings"]["structure"] = True
        if tl.get("level"):                            # the language level: How This Page Works names it; a rebuild keeps it
            meta["settings"]["level"] = {"level": tl["level"], "mode": tl.get("level_mode") or "translate"}
        with open(os.path.join(tmp, "meta.json"), "w", encoding="utf-8") as f:
            f.write(json.dumps(meta, ensure_ascii=False, indent=1) + "\n")
        emit({"event": "progress", "stage": "audio" if "--audio" in cmd else "page"})   # build_reader records the audio first
        r = subprocess.run(cmd, capture_output=True, text=True, timeout=3600, env=env)
        html_path = os.path.join(od, name + ".html")
        rep = next((json.loads(l[13:]) for l in (r.stdout or "").splitlines() if l.startswith("AUDIO_REPORT ")), None)
        if rep and rep.get("kept"):
            log("audio_kept", source, ",".join(rep["kept"]))    # recordings taken over unchanged from the rebuilt page
        if rep and rep.get("skipped"):                 # recorded audio asked for but not made for these languages
            emit({"event": "warning", "code": "audio_skipped", "langs": rep["skipped"], "recorded": rep.get("recorded", []),
                  "detail": _("No recorded audio for: %s (the page reads them with the browser's voice).") % ", ".join(rep["skipped"])})
        if r.returncode != 0 or not os.path.isfile(html_path):
            lines = (r.stderr or r.stdout or _("error")).strip().splitlines()
            raise RuntimeError("build_reader.py: " + (lines[-1] if lines else _("error"))[:200])
        if OPTIONS["layout"] == "file":
            html_path, od = put_in_place(html_path, target, lambda: free_html(target, name) + ".html"), target
        else:
            for f in ["meta.json"] + [l + ".md" for l in [lang] + targets]:
                shutil.copy2(os.path.join(tmp, f), os.path.join(od, f))
            od = put_in_place(od, target, lambda: free_name(target, name))
            html_path = os.path.join(od, name + ".html")
    finally:
        trash(tmp, work)
    blocks = len([p for p in re.split(r"\n\s*\n", md) if p.strip()])
    # result keys are the --json output read by tests and callers
    return {"kaynak": source, "html": html_path, "klasor": od, "dil": lang, "dil_yontemi": method, "baslik": title,
            "blok": blocks, "kelime": word_count(md), "ocr_sayfa": ocr_n, "diller": [lang] + targets,
            "ceviri": report, **({"ocr_gaps": gaps} if gaps else {})}


def is_reading_page(path):
    """A page made by build_reader.py (its language blocks): given to the app, it is rebuilt, not read as a web page"""
    sys.path.insert(0, READER)
    import from_html
    return from_html.is_reading_file(path)


def reading_page_in(folder):
    """The reading file of a folder made with the folder layout (meta.json with <name>.html), else None"""
    try:
        with open(os.path.join(folder, "meta.json"), encoding="utf-8") as f:
            name = json.load(f).get("name")
    except (OSError, ValueError):
        return None
    pages = sorted(p for p in os.listdir(folder) if p.lower().endswith(".html"))
    page = name + ".html" if name and name + ".html" in pages else (pages[0] if len(pages) == 1 else None)
    return os.path.join(folder, page) if page and is_reading_page(os.path.join(folder, page)) else None


def _engine_names(es):
    import translation_check
    return {e: translation_check.name_of(e) for e in es if e}


def history_of(settings):
    """The page's history (buildinfo "history"); a page made before it had one: its first engine and its last check"""
    h = settings.get("history")
    if isinstance(h, list):
        return h
    out = []
    ck = settings.get("check") or {}
    first = ck.get("translator") or (settings.get("engines") or [None])[0]
    if first:
        out.append({"a": "translate", "engine": first, "names": _engine_names([first])})
    if ck:
        out.append({"a": "check", "engine": ck.get("checker"), "translator": ck.get("translator"), "date": ck.get("date"),
                    "checked": ck.get("checked", 0), "corrected": ck.get("corrected", 0), "names": ck.get("names") or {},
                    "main": True})
    return out


def history_add(tl, report, new_langs, engines):
    """buildinfo "history": what made the page, oldest first: its translation (engine, date, languages), then each later
    step (a second engine's check, retranslated paragraphs, edits) with its engines, date and counts. The page shows it on request."""
    import datetime
    today = datetime.date.today().isoformat()
    h = list(tl.get("history_prev") or [])
    used = engines[0] if engines else None
    if report and new_langs:                       # the engine that translated most sentences
        counts = {}
        for l in new_langs:
            for e, n in ((report.get("langs") or {}).get(l, {}).get("engines") or {}).items():
                if e != "kept":
                    counts[e] = counts.get(e, 0) + n
        used = max(counts, key=counts.get) if counts else used
        h.append({"a": "translate", "engine": used, "date": today, "langs": new_langs, "names": _engine_names([used])})
    if tl.get("done_retranslate"):
        h.append({"a": "retranslate", "engine": used, "date": today, "paragraphs": tl["done_retranslate"]["paragraphs"],
                  "names": _engine_names([used])})
    if tl.get("done_edits"):
        r = tl["done_edits"]
        h.append({"a": "edit", "engine": used if r.get("translated") else None, "date": today, "paragraphs": r.get("paragraphs", 0),
                  "removed": r.get("removed", 0), "translated": r.get("translated", 0), "names": _engine_names([used])})
    ci = tl.get("check_info")
    main = bool(report and new_langs)              # this job translated the page: its check is part of the main translation
    if ci and tl.get("check_with"):                # a check of this job (a carried one is in the history already)
        h.append({"a": "check", "engine": ci.get("checker"), "translator": ci.get("translator"), "date": ci.get("date"),
                  "checked": ci.get("checked", 0), "corrected": ci.get("corrected", 0), "names": ci.get("names") or {},
                  "main": main})
        if not main and tl.get("check_prev"):      # a later, smaller check: the page keeps showing the main one
            tl["check_info"] = tl["check_prev"]
    return h


def rebuild(page, target, translation, emit):
    """An existing reading file again: its languages come back as Markdown (the skill's from_html.py, pandoc); the new file
    has the chosen languages (those the page has are reused, the others translated, the ones not chosen left out) and the
    chosen audio; a text fixed by hand is rebuilt as it is (Edit Text…). The page's Markdown is taken as it is (strict: a kept
    language that does not match is an error, not re-translated). It goes to the chosen output folder with the page's name
    (the old one stays: <name>-2)."""
    sys.path.insert(0, READER)
    import from_html
    if not PANDOC:
        raise MissingComponent(["pandoc"])
    emit({"event": "progress", "stage": "read"})
    d = tempfile.mkdtemp(prefix="okuma-rebuild-")
    try:
        os.environ["READER_PANDOC"] = PANDOC
        langs, meta = from_html.extract(page, d)
        tr = dict(translation or {})
        tr["source_lang"] = meta["source_lang"]          # the chosen languages decide; the page's ones are reused, not translated
        # the same audio type as the page: a language without a chosen voice keeps the page's voice (its recording is reused)
        st = meta.get("settings") or {}
        if tr.get("audio") in ("mac", "microsoft") and tr.get("audio") == st.get("audio"):
            given = {v.split("=", 1)[0] for v in tr.get("voices", [])}
            tr["voices"] = list(tr.get("voices", [])) + ["%s=%s" % (l, v) for l, v in (st.get("voices") or {}).items() if v and l not in given]
        footer = meta.get("footer") or ""             # the page's own source line (none: the page named no source)
        if tr.get("retranslate"):
            # flagged paragraphs (the page's Translation Issues): translated again into the chosen languages the page has;
            # the rest of the page, and the recorded audio of unchanged sentences, stay
            import retranslate
            keys = retranslate.keys_of(tr["retranslate"])
            emit({"event": "progress", "stage": "translate", "retranslate": len(keys)})
            n = retranslate.splice(d, keys, meta["source_lang"], tr.get("langs", []), tr.get("engines") or ENGINES or [], emit,
                                   tr.get("claude_host"))
            log("retranslate", json.dumps({"keys": keys, "replaced": n}))
            tr["done_retranslate"] = {"paragraphs": len(keys)}
        if tr.get("edits"):
            # the page's Edit mode: changed sentences into the Markdown; only they are translated (page_edits.py)
            import page_edits
            edits = page_edits.load(tr["edits"])
            tr["word_edits"] = page_edits.word_changes(tr["edits"])   # the word lists: removed entries and the order
            rep = None if not edits else page_edits.apply(d, edits, meta["source_lang"], tr.get("langs", []),
                                   tr.get("engines") or ENGINES or [], emit, tr.get("claude_host"))
            log("edits", json.dumps(rep))
            tr["done_edits"] = rep
        # a check asked together with a retranslation or edits: only the paragraphs they changed (keys after removed ones move up)
        if tr.get("check_with") and not tr.get("check_keys") and (tr.get("retranslate") or tr.get("edits")):
            import page_edits, retranslate
            gone = [tuple(map(int, retranslate.KEY.match(e["k"]).groups()[:3])) for e in edits if not e["new"]] if tr.get("edits") else []
            mine = set(retranslate.keys_of(tr.get("retranslate") or "")) | {e["k"] for e in (edits if tr.get("edits") else []) if e["new"]}
            def moved(k):
                a, b, p = map(int, retranslate.KEY.match(k).groups()[:3])
                return "a%d-%d:%d" % (a, b, p - sum(1 for x in gone if x[:2] == (a, b) and x[2] < p))
            tr["check_keys"] = sorted(moved(k) for k in mine)
        # the page's earlier check and history stay with it (a new --check-with replaces the check; the history grows)
        old = meta.get("settings") or {}
        if old.get("check") and not tr.get("check_with"):
            tr["check_info"] = old["check"]
        tr["check_prev"] = old.get("check")
        tr["history_prev"] = history_of(old)
        tr["words_prev"] = old.get("words")             # the page's word meanings (kept where the paragraph is unchanged)
        # the page's level: kept when the window gives none; a simplified source is not simplified again
        ol = old.get("level") or {}
        if ol and not tr.get("level"):
            tr["level"], tr["level_mode"] = ol.get("level"), ol.get("mode") or "translate"
        if ol.get("mode") == "simplify" and tr.get("level_mode") == "simplify":
            tr["level_done"] = True
        if tr.get("level") and tr.get("level_mode") != "simplify":
            os.environ["OKUMA_LEVEL"] = tr["level"]
        if old.get("structure") and "structure" not in tr:   # a rebuild keeps the structure-revealing translation
            tr["structure"] = True
        # the kept languages were translated another way (structure on or off, another level): they are translated again
        if bool(tr.get("structure")) != bool(old.get("structure")) or (
                tr.get("level") and (tr.get("level"), tr.get("level_mode") or "translate") != (ol.get("level"), ol.get("mode") or "translate")):
            tr["fresh_langs"] = True
        if tr.get("structure"):
            os.environ["OKUMA_STRUCTURE"] = "1"
        r = make_reading_file(os.path.join(d, meta["source_lang"] + ".md"), target or os.path.dirname(page),
                              footer=footer, translation=tr, emit=emit, strict=True, old_audio=page,
                              source_at=meta.get("source_at") or ("end" if footer else "none"))
        r["kaynak"] = page
        return r
    finally:
        trash(d)


def E_PRESET_NAME(engine):
    """ "api:gemini" -> "Gemini" (the provider's name in api_presets.json)"""
    import translate_engines
    return translate_engines.PRESETS.get(engine[4:], {}).get("name", engine) if engine.startswith("api:") else engine


def text_name(text):
    """Name of a selected text: the first non-empty line, at most 60 characters, not cut inside a word; characters that
    cannot be in a file name are dropped."""
    first = next((s.strip() for s in text.splitlines() if s.strip()), "")
    first = re.sub(r"[/\\:*?\"<>|\x00-\x1f]+", " ", first).strip(" .-#")
    if len(first) > 60:
        first = first[:60].rsplit(" ", 1)[0] if " " in first[:60] else first[:60]
    return re.sub(r"\s+", " ", first).strip() or _("Selected text")


def selected_text(temp, target, translation=None, emit=lambda e: None, punctuation=True):
    """Turns the selected text in the Quick Action's temporary file into a reading file as <first line>.txt; the temporary
    file is always deleted (to the Trash)."""
    tmp = tempfile.mkdtemp(prefix="okuma-metin-")
    try:
        text = read_text(temp) if os.path.isfile(temp) else ""
        if not text.strip():
            raise RuntimeError(_("the selected text is empty"))
        import youtube_source
        if youtube_source.is_youtube(text):                 # a selected or copied YouTube link
            return from_youtube(text.strip(), target, translation, emit, punctuation)
        import web_source
        if web_source.is_web(text):                         # a selected or copied link to a web page
            return from_web(web_source.is_web(text), target, translation, emit)
        source = os.path.join(tmp, text_name(text) + ".txt")
        with open(source, "w", encoding="utf-8") as f:
            f.write(text)
        return make_reading_file(source, target, footer="Source: selected text, %s" % time.strftime("%d.%m.%Y"),
                                 translation=translation, emit=emit)
    finally:
        for y in (tmp, temp):
            if os.path.exists(y):
                trash(y)


def from_youtube(url, target, translation=None, emit=lambda e: None, punctuation=True):
    """YouTube link: captions come from youtube_source.py; for automatic captions with punctuation on, punctuate.py
    first fixes the punctuation (words do not change), then the reading file is built as usual. Output
    ~/Downloads/<title>/ (or --hedef)."""
    import youtube_source as Y
    import punctuate as P
    emit({"event": "progress", "stage": "captions"})
    if not app_paths.path_of("yt-dlp"):
        raise MissingComponent(["yt-dlp"])
    app_paths.use_ytdlp()
    try:
        v = Y.fetch(url, (translation or {}).get("source_lang"))
    except Stopped:
        raise
    except BaseException as e:                              # fetch_youtube/yt-dlp can also leave with sys.exit
        raise RuntimeError("YouTube: %s" % (str(e).strip()[-300:] or type(e).__name__))
    if v["lang"] not in LANGS:
        raise RuntimeError(_("the video's language is %s; reading files work with %s") % (v["lang"], " ".join(LANGS)))
    paras, punct = v["paras"], None
    if v["auto"]:                                           # marks in automatic captions: [müzik], [Musik], [Applause]
        paras = [q for q in (re.sub(r"\s*\[[^\]\n]{1,30}\]\s*", " ", x).strip() for x in paras) if q]
    if v["auto"] and punctuation:
        paras, punct = P.punctuate(paras, v["lang"], (translation or {}).get("engine", "apple"), emit,
                                   claude_host=(translation or {}).get("claude_host"))
        if not punct["engine"] and punct["failed"]:
            emit({"event": "warning", "code": "punctuation_skipped", "detail": "; ".join(punct["failed"])})
    tmp = tempfile.mkdtemp(prefix="okuma-yt-")
    try:
        source = os.path.join(tmp, text_name(v["title"]) + ".md")
        with open(source, "w", encoding="utf-8") as f:
            f.write("# %s\n\n%s\n" % (v["title"].replace("#", "").strip(), "\n\n".join(paras)))
        kind = "automatic subtitles" if v["auto"] else "subtitles by the uploader"
        if punct and punct["engine"]:
            n = punct["engine"]
            kind += ", punctuation: %s" % ({"apple": "Apple Intelligence", "claude": "Claude", "groq": "Groq", "openai": "API"}.get(n)
                                           or E_PRESET_NAME(n))
        footer = "YouTube: %s · %s" % (", ".join(x for x in (v["channel"], v["date"], v["url"]) if x), kind)
        cv = dict(translation) if translation else None
        if cv is not None and not cv.get("source_lang"):
            cv["source_lang"] = v["lang"]
        r = make_reading_file(source, target, footer=footer, translation=cv, emit=emit)
        r["noktalama"] = punct
        return r
    finally:
        trash(tmp)


def web_tab(W, url):
    """--tabs: the link's page from an open tab of a running browser (browser_page.find: every window and tab of Safari,
    Edge and Chrome; no browser is started, no tab is switched): the user's session, the page as JavaScript built it.
    None when no tab shows the page or its text is too short (the reason goes to the log): the caller downloads it."""
    import browser_page
    tmp = tempfile.mkdtemp(prefix="okuma-tab-")
    try:
        f = browser_page.find(url, os.path.join(tmp, "page.html"))
        if not f.get("file"):
            log("web tab", "not found", url, "; ".join(f.get("reasons", [])))
            return None
        with open(f["file"], "rb") as h:
            v = W.extract(h.read(), url)
        log("web tab", f["browser"], url)
        return v
    except W.TooShort as e:
        log("web tab", "too short (%d words)" % e.args[0], url)
        return None
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


def web_clean(W, v, url, translation, emit):
    """What the cleaning removed goes to the log and to the window (progress "read" with "removed": crumbs, "containers":
    banner and dialog containers, "ai_removed": paragraphs a language model removed). --clean-web: the engines are asked
    which paragraphs are not the article (web_source.ai_clean); a failure changes nothing (warning web_clean_failed)."""
    crumbs, boxes, ai = v.get("dropped") or [], v.get("containers") or [], []
    if boxes:
        log("web cleaned", url, "containers: " + " | ".join(boxes)[:2000])
    if crumbs:
        log("web cleaned", url, "crumbs: " + " | ".join(x.replace("\n", " / ")[:80] for x in crumbs)[:2000])
    if OPTIONS.get("clean_web"):
        v["markdown"], ai, rep = W.ai_clean(v["markdown"], v["title"], (translation or {}).get("engines") or ENGINES or [], emit,
                                            (translation or {}).get("claude_host") or OPTIONS.get("claude_host"))
        log("web cleaned (AI)", url, rep["engine"] or "none", "%d paragraphs" % len(ai),
            " | ".join(x.replace("\n", " / ")[:80] for x in ai)[:2000], "; ".join(rep["failed"])[:500])
        v["words"] = W.count(v["markdown"])
    if crumbs or boxes or ai:
        emit({"event": "progress", "stage": "read", "removed": len(crumbs), "containers": len(boxes), "ai_removed": len(ai)})


def from_web(url, target, translation=None, emit=lambda e: None, html_file=None):
    """A web page: its main text (web_source.py, trafilatura) with title and headings; author, date, site and URL are its
    source details (make_reading_file: none, at the top or at the end).
    Output ~/Downloads/<title>.html (or --hedef). html_file: the page as the browser shows it (browser_page.py, the
    user's session; --page-html), else the app downloads it without a session. Too little text: an error that says what
    to do (a downloaded page: open it in the browser and press the shortcut there; the browser's page: select the text)."""
    import web_source as W
    emit({"event": "progress", "stage": "read"})
    d = app_paths.module_dir("trafilatura")
    if d is None:
        raise MissingComponent(["trafilatura"])
    if d and d not in sys.path:
        sys.path.insert(0, d)
    try:
        v = None
        try:
            v = W.msn(url)                                     # MSN: the browser's page has no text either (JavaScript)
        except (OSError, ValueError) as e:
            log("msn", repr(e))
        if v is None and html_file:
            with open(html_file, "rb") as f:
                v = W.extract(f.read(), url)
        elif v is None:
            v = web_tab(W, url) if OPTIONS.get("tabs") else None
            if v is None:
                v = W.fetch(url)
    except W.TooShort as e:
        if html_file:
            raise RuntimeError(_("the page in the browser has only %d words of main text. Select the text you want in the browser and press ⌃ ⌥ ⇧ T.") % e.args[0])
        raise RuntimeError(_("the web page gave only %d words: the site shows apps and readers without a subscription only a teaser, or builds its text with JavaScript. Open the page in Safari, Edge or Chrome, where your tab has your login and the whole text, and press ⌃ ⌥ ⇧ T there with nothing selected.") % e.args[0])
    except W.Refused as e:
        if e.args[0] == 429:                               # a rate limit: the site answers again later
            raise RuntimeError(_("the site is not answering for now because it got too many requests in a short time (HTTP 429). Try again in a few minutes, or open the page in the browser and press ⌃ ⌥ ⇧ T."))
        raise RuntimeError(_("the website refuses apps and lets only browsers in (HTTP %d). Open the page in Safari, Edge or Chrome, where your tab is let in and has your login, and press ⌃ ⌥ ⇧ T there with nothing selected.") % e.args[0])
    except (OSError, ValueError) as e:
        raise RuntimeError(_("the web page could not be read: %s") % str(e)[-200:])
    web_clean(W, v, url, translation, emit)
    title = v["title"] or urllib_host(url)
    body = v["markdown"]
    first = re.match(r"#+\s+(.*)\n", body)
    if first and first.group(1).strip() == title:              # the page's own heading repeats the title
        body = body[first.end():].lstrip()
    tmp = tempfile.mkdtemp(prefix="okuma-web-")
    try:
        source = os.path.join(tmp, text_name(title) + ".md")
        with open(source, "w", encoding="utf-8") as f:
            f.write("# %s\n\n%s\n" % (title.replace("#", "").strip(), body))
        footer = "Web: %s" % ", ".join(x for x in (v["author"], v["date"], v["site"] if v["site"] != v["author"] else "", url) if x)
        return make_reading_file(source, target, footer=footer, translation=translation, emit=emit)
    finally:
        for y in (tmp, html_file):
            if y and os.path.exists(y):
                trash(y)


def urllib_host(url):
    import urllib.parse
    return urllib.parse.urlparse(url).netloc or url


def main(argv):
    target, as_json, text_mode = fixed_target(), False, False
    page_html = None
    files, i = [], 0
    # Translation options: --langs tr,en --engine groq --fallback apple|none --audio none|mac|microsoft
    # --audio-langs tr,de (recorded audio only for these languages)
    # --voice de=Anna (repeatable) --terms --source-lang de --claude-host HOST --events (NDJSON events, stdout)
    # --check-breaks: the engines are asked about paragraph breaks inside a sentence (boundaries.py)
    # --tabs: a web link's page is first looked for in the open tabs of Safari, Edge and Chrome (browser_page.find), else downloaded
    # --clean-web: the engines are asked which paragraphs of a web page are not the article (web_source.ai_clean)
    # --retranslate a0-0:2,a0-1:5 (a reading file): only these flagged paragraphs are translated again (retranslate.py)
    # --engine api:<provider> (several in --fallback too) with --api-config '{"groq": {"url": .., "model": ..}}';
    # --colors '{"light": [12 colours], "dark": [...], "fill", "frame", "width", "style"}' (the reading page's colours: the selected palette)
    # --palettes '[{"id", "name", "light", ...}]' (the app's palettes, embedded: a browser without palettes takes them once)
    # --engine openai: --api-preset groq|openai|... --api-url URL --api-model M; --engine codex: --codex-host HOST
    # (passed to the engines as OKUMA_API_PRESET, OKUMA_API_URL, OKUMA_API_MODEL, OKUMA_CODEX_HOST)
    cv = {"langs": [], "engine": "groq", "fallback": "apple", "audio": "none", "voices": [], "terms": False, "audio_langs": [],
          "claude_host": os.environ.get("OKUMA_CLAUDE_HOST"), "source_lang": None}
    layout = os.environ.get("OKUMA_LAYOUT") or "file"   # file: only the .html; folder: the .html with its Markdown and settings
    events, punctuation = False, True
    while i < len(argv):
        a = argv[i]
        if a == "--hedef" and i + 1 < len(argv):
            target = os.path.expanduser(argv[i + 1]); i += 2; continue
        value = argv[i + 1] if i + 1 < len(argv) else None
        if a == "--ui-lang" and value is not None:
            global UI_LANG
            UI_LANG = value[:2].lower() if value[:2].lower() in UI_LANGS else "en"; i += 2; continue
        if a in ("--langs", "--engine", "--fallback", "--audio", "--voice", "--source-lang", "--claude-host", "--audio-langs") and value is not None:
            k = {"--langs": "langs", "--engine": "engine", "--fallback": "fallback", "--audio": "audio", "--audio-langs": "audio_langs",
                 "--voice": "voices", "--source-lang": "source_lang", "--claude-host": "claude_host"}[a]
            if k in ("langs", "audio_langs"):
                cv[k] = [x.strip() for x in value.split(",") if x.strip()]
            elif k == "voices":
                cv[k].append(value)
            else:
                cv[k] = value
            i += 2; continue
        if a == "--api-config" and value is not None:     # {"groq": {"url", "model"}, "gemini": {...}}: the providers in the chain
            os.environ["OKUMA_API_CONFIG"] = value; i += 2; continue
        if a == "--colors" and value is not None:         # Settings > Reading Page: the page builder reads READER_COLORS (reader_page.colors_css)
            os.environ["READER_COLORS"] = value; i += 2; continue
        if a == "--palettes" and value is not None:       # the app's other palettes, embedded for the page's palette list (reader_page.palettes_json)
            os.environ["READER_PALETTES"] = value; i += 2; continue
        if a in ("--api-preset", "--api-url", "--api-model", "--codex-host") and value is not None:
            os.environ["OKUMA_" + a[2:].upper().replace("-", "_")] = value; i += 2; continue
        if a == "--layout" and value in ("file", "folder"):
            layout = value; i += 2; continue
        if a == "--punctuate" and value in ("on", "off"):
            punctuation = value == "on"; i += 2; continue
        if a == "--terms":
            cv["terms"] = True
        elif a == "--check-breaks":
            cv["check_breaks"] = True
        elif a == "--tabs":                                  # a link: an open browser tab with its page first (web_tab)
            OPTIONS["tabs"] = True
        elif a == "--clean-web":                             # a web page: a language model removes what is not the article
            OPTIONS["clean_web"] = True
        elif a == "--source-info" and value in ("none", "top", "end"):   # Source details (Settings > General); default end
            cv["source_info"] = value; i += 2; continue
        elif a == "--page-html" and value is not None:       # the browser's front tab (browser_page.py) for the link given
            page_html = value; i += 2; continue
        elif a == "--retranslate" and value is not None:
            cv["retranslate"] = value; i += 2; continue
        elif a == "--level" and value is not None:          # A1 … C2 or conv (translate_engines.LEVELS); "" none
            cv["level"] = value if value in ("A1", "A2", "B1", "B2", "C1", "C2", "conv") else None; i += 2; continue
        elif a == "--level-mode" and value in ("translate", "simplify"):   # the translation at the level, or the source simplified
            cv["level_mode"] = value; i += 2; continue
        elif a == "--word-meanings":                        # the meanings of the important words, for the page's word window
            cv["word_meanings"] = True
        elif a in ("--abbreviations", "--no-abbreviations"):   # abbreviations with their full form (Settings > Words)
            cv["abbr"] = a == "--abbreviations"
        elif a == "--word-kinds" and value is not None:     # the kinds marked: abbr, term, word (Settings > Words); "" none
            cv["word_kinds"] = [k for k in ("abbr", "term", "word") if k in value.split(",")]; i += 2; continue
        elif a == "--word-text-langs" and value is not None:   # Mark words in: the text languages marked ("src" the source); "" the source
            cv["word_text_langs"] = [l for l in value.split(",") if re.fullmatch(r"[a-z]{2,3}", l)]; i += 2; continue
        elif a == "--word-lang" and value is not None:      # Explanation language(s): "tr" or "de,en"; "" the first translation language
            v_ = [l for l in value.split(",") if re.fullmatch(r"[a-z]{2,3}", l)]
            cv["word_lang"] = v_ or None; i += 2; continue
        elif a == "--text-type" and value in ("auto", "technical", "general"):   # Text Type: the engine decides, or the user
            cv["text_type"] = value; i += 2; continue
        elif a in ("--word-candidates", "--term-candidates") and value is not None and value.isdigit():   # ranked candidates per 1000 words
            cv.setdefault("word_cands", {})["words" if a == "--word-candidates" else "terms"] = int(value); i += 2; continue
        elif a in ("--word-range", "--term-range") and value is not None:   # per text: "10-15" (Settings > Words, the window)
            m_ = re.fullmatch(r"(\d{1,4})-(\d{1,4})", value)
            if m_:
                cv.setdefault("word_ranges", {})["words" if a == "--word-range" else "terms"] = [int(m_.group(1)), int(m_.group(2))]
            i += 2; continue
        elif a in ("--structure", "--no-structure"):        # Show the original's structure in the translation and the meanings
            cv["structure"] = a == "--structure"
        elif a == "--word-pos" and value in ("auto", "below", "above", "right"):   # Word box position: where the word's box opens on the page
            cv["word_pos"] = value; i += 2; continue
        elif a == "--word-show" and value in ("hover", "alt", "dblclick"):   # Show Meaning: how the page opens a word's meaning
            cv["word_show"] = value; i += 2; continue
        elif a == "--word-level" and value is not None:     # the word meanings' CEFR level: words at it or above (default B1)
            cv["word_level"] = value if value in ("A2", "B1", "B2", "C1", "C2") else None; i += 2; continue
        elif a == "--check-with" and value is not None:     # a second engine checks the translations (translation_check.py)
            cv["check_with"] = value; i += 2; continue
        elif a == "--check-keys" and value is not None:     # only these paragraphs (a reading file's flags)
            cv["check_keys"] = [k for k in value.split(",") if k]; i += 2; continue
        elif a == "--edits" and value is not None:          # the page's Edit mode (page_edits.py): a JSON file
            cv["edits"] = value; i += 2; continue
        elif a == "--events":
            events = True
            global WINDOW
            WINDOW = True
        elif a == "--json":
            as_json = True
        elif a == "--metin":
            text_mode = True
        elif a == "--no-picture-text":
            global PICTURE_TEXT
            PICTURE_TEXT = False
        elif a == "--pano-resim":
            text_mode = "image"
        elif a in ("-h", "--help"):
            print(__doc__); return 0
        else:
            files.append(a)
        i += 1
    if not files:
        print(__doc__)
        return 2
    if target:
        os.makedirs(target, exist_ok=True)
    unknown = [l for l in cv["langs"] if l not in LANGS]
    if unknown:
        print(_("ERROR unknown language: %s (%s)") % (",".join(unknown), " ".join(LANGS))); return 2
    cv["engines"] = [cv["engine"]] + [e for e in cv["fallback"].split(",") if e and e != "none" and e != cv["engine"]]
    if cv.get("level"):
        # a level needs an AI engine: Apple translates without one, so it leaves the chain (and with it alone, no level)
        ai = [e for e in cv["engines"] if e != "apple"]
        if ai:
            cv["engines"] = ai
        else:
            cv["level"] = None
            print(json.dumps({"event": "warning", "code": "level_needs_ai", "detail": "the level needs an AI engine; translated without it"}), flush=True) if "--events" in argv else None
        cv.setdefault("level_mode", "translate")
        if cv.get("level") and cv["level_mode"] == "translate":
            os.environ["OKUMA_LEVEL"] = cv["level"]
    if cv.get("structure"):                                 # Show the original's structure (translate_engines.structure_note)
        os.environ["OKUMA_STRUCTURE"] = "1"
    global ENGINES
    ENGINES = cv["engines"]
    # a chosen source language counts also without translation (the window always sends it)
    translation = cv if cv["langs"] or cv["audio"] != "none" or cv["terms"] or cv.get("source_lang") or cv.get("source_info") or cv.get("level") else None
    os.environ["PATH"] = app_paths.env_path() + ":" + os.environ.get("PATH", "")   # the skill finds yt-dlp, node too
    os.environ["READER_UI_LANG"] = ui_lang()
    if app_paths.arabic_font():                   # the reading page embeds it instead of Amiri (reader_page.arabic_fonts)
        os.environ["READER_ARABIC_FONT"] = app_paths.arabic_font()

    marks = []                                    # (stage, time): the log line says where a job's time went
    STOP.update(seen=False, done=False)

    def emit(e):
        # A Stop that came while Python ran a __del__ (a subprocess.Popen's, during language detection) is printed as
        # "Exception ignored" and lost; the job then made its file anyway (measured). The next step stops it.
        if STOP["seen"] and not STOP["done"] and e.get("event") == "progress":
            raise Stopped(_("stopped"))
        if e.get("event") == "progress" and (not marks or marks[-1][0] != e.get("stage")):
            marks.append((e.get("stage"), time.time()))
        if events:
            print(json.dumps(e, ensure_ascii=False), flush=True)
    import translate_engines as _engines
    _engines.NOTIFY = emit                        # a provider's limit (429): the window shows the wait
    OCR_LINE["emit"] = emit                       # text recognition that takes long: the same line

    def steps(end):
        """'start 0.3 · read 0.1 · page 1.2': the app's start of the worker to Python ready, then each stage"""
        t0 = float(os.environ.get("OKUMA_T0") or T_IMPORT)
        out = ["start %.1f" % (T_IMPORT - t0)] if os.environ.get("OKUMA_T0") else []
        points = [("python", T_IMPORT)] + marks + [("end", end)]
        out += ["%s %.1f" % (a[0], b[1] - a[1]) for a, b in zip(points, points[1:]) if a[0] != "python" or b[1] - a[1] >= 0.05]
        return "steps: " + " · ".join(out)
    if events:
        # The window stops the process group (kill -TERM -pgid): child processes (claude, ssh, build_reader) stop too
        os.setpgrp()

        def stop(*args):                        # not *_: _ is the message function
            if STOP["seen"]:                    # the second SIGTERM (the group, then the process) must not break the cleanup
                return
            STOP["seen"] = True
            if not STOP["done"]:
                raise Stopped(_("stopped"))
        signal.signal(signal.SIGTERM, stop)
    done, failed = [], []
    OPTIONS["layout"] = layout
    OPTIONS["claude_host"] = cv["claude_host"]
    import youtube_source
    import web_source
    for k in files:
        link = youtube_source.is_youtube(k)
        web = None if link or os.path.exists(k) else web_source.is_web(k)
        k = k.strip() if link or web else os.path.abspath(k)
        t0 = time.time()
        for left_out in OCR_GAPS.values():
            left_out.clear()
        OCR_LINE["shown"] = False
        try:
            STOP["done"] = False
            if STOP["seen"]:                        # it came when the source before was done
                raise Stopped(_("stopped"))
            if link:
                r = from_youtube(k, target, translation, emit, punctuation)
            elif web:
                r = from_web(web, target, translation, emit, html_file=page_html)
            elif text_mode == "image":
                r = clipboard_image(k, target, translation, emit); k = _("clipboard image")
            elif text_mode:
                r = selected_text(k, target, translation, emit, punctuation); k = _("selected text")
            elif os.path.isdir(k) and reading_page_in(k):   # a reading file's folder (folder layout): that reading file
                k = reading_page_in(k)
                r = rebuild(k, target, translation, emit)
            elif os.path.isdir(k):
                raise RuntimeError(_("%s is a folder; choose a file in it, or a reading file (.html)") % os.path.basename(k))
            elif not os.path.isfile(k):
                raise RuntimeError(_("file not found: it was moved or deleted; choose it again"))
            elif k.lower().endswith((".html", ".htm")) and is_reading_page(k):
                r = rebuild(k, target, translation, emit)
            else:
                r = make_reading_file(k, target, translation=translation, emit=emit)
            r["sure"] = round(time.time() - t0, 1)
            r["source"] = k
            done.append(r)
            log("done", k, r["html"], r["dil"], "%s blocks" % r["blok"], "%s OCR pages" % r["ocr_sayfa"], "%.1f s" % r["sure"],
                steps(time.time()))
            if events:
                emit({"event": "file_done", "source": k, "html": r["html"], "folder": r["klasor"], "langs": r["diller"],
                      "punctuation": r.get("noktalama"),
                      "seconds": r["sure"], "report": r["ceviri"]})
            else:
                print(json.dumps(r, ensure_ascii=False) if as_json else _("%s  lang=%s (%s) blocks=%d ocr_pages=%d langs=%s") % (
                    r["html"], r["dil"], r["dil_yontemi"], r["blok"], r["ocr_sayfa"], ",".join(r["diller"])))
        except Stopped:
            # the cleanup is done; a second SIGTERM that comes while Python ends would find no handler and change the exit code to -15
            signal.signal(signal.SIGTERM, signal.SIG_IGN)
            log("stopped", k)
            emit({"event": "stopped", "source": k})
            return 143
        except Exception as e:
            failed.append((k, str(e)))
            log("error", k, str(e), steps(time.time()))
            for c in getattr(e, "components", []):
                emit({"event": "missing", "component": c})
            if events:
                emit({"event": "file_error", "source": k, "detail": str(e)})
            else:
                print(json.dumps({"kaynak": k, "hata": str(e)}, ensure_ascii=False) if as_json else _("ERROR %s: %s") % (k, e))
    STOP["done"] = True                             # every source has ended: a Stop has nothing left to stop
    if events:
        signal.signal(signal.SIGTERM, signal.SIG_IGN)   # nor does it change the exit code while Python ends
    # the job's one end: the app takes its final state from this (or from the exit code), not from a file's event
    emit({"event": "finished", "ok": len(done), "failed": len(failed)})
    if (done or failed) and not QUIET and not hand_to_app(done, failed):
        # no app to hand it to (an agent's Mac with the skill only): a notification; nothing opens by itself
        if failed:
            notify("; ".join("%s: %s" % (os.path.basename(k), e) for k, e in failed)[:200], _("%s: failed") % _("Make reading file"))
        if done:
            notify(_("%d reading files ready%s.") % (len(done), _(", %d errors") % len(failed) if failed else "")
                   if len(done) > 1 else _("%s is ready (%s).") % (os.path.basename(done[0]["html"]), lang_name(done[0]["dil"])))
    return 1 if failed else 0


def hand_to_app(done, failed):
    """A job run from the command line (~/.local/bin, agents) ends like a job of the app: the result goes to the app's job
    list (Ready with Open and Show in Finder, or Failed with Open Log; Close), the user chooses; nothing opens by itself.
    open -g bilingual-reader://finished?d=… starts or reaches the app in the background without taking the focus.
    False if no app takes the URL (not installed): the caller notifies instead."""
    import base64
    d = {"results": [{"source": r["source"], "html": r["html"], "folder": r["klasor"], "langs": ",".join(r["diller"])} for r in done],
         "errors": [{"source": k, "detail": str(e)[:500]} for k, e in failed]}
    url = "bilingual-reader://finished?d=" + base64.urlsafe_b64encode(json.dumps(d, ensure_ascii=False).encode()).decode()
    if os.environ.get("OKUMA_HANDOFF_FILE"):          # tests: the URL is written, no app is reached
        with open(os.environ["OKUMA_HANDOFF_FILE"], "w") as f:
            f.write(url)
        return True
    return subprocess.run(["/usr/bin/open", "-g", url], capture_output=True).returncode == 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
