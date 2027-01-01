# HTML reading file: the page's frame, its style and JavaScript joined from assets/page/, and Markdown block parsing.
# Used by build_reader.py (any text) and by the collection builder; both share the same interface.
# Interface decisions: the skill's README.
import base64, html, json, os, pathlib, re, secrets

HERE = pathlib.Path(__file__).resolve().parent

# languages.json: every language a reading file can have (code, locale, Microsoft voices, names, script); the app's
# language list and this page read the same table
LANG_TABLE = json.loads((HERE / "languages.json").read_text(encoding="utf-8"))
LANG_NAME = {x["code"]: x["native"] for x in LANG_TABLE}
LANG_NAMES = {x["code"]: x.get("name", {}) for x in LANG_TABLE}
RTL = [x["code"] for x in LANG_TABLE if x["script"] == "Arab"]      # right to left, Arabic script (Arabic, Persian, Urdu, Pashto)
RTL_SEL = ":is(" + ",".join(f'[lang="{c}"]' for c in RTL) + ")"
# The page's languages come from the translations that exist (any of languages.json).
# Term equivalents only in en/de/tr (glossary.tsv); the other languages get translations only.
DEFAULT_LANGS = ("en", "de", "tr")
# Language keys: T, D, E; Spanish I, Dutch L, Arabic B; the digits follow the menu order in every language (the other
# languages have their digit only)
KEY_OF = {"tr": "T", "de": "D", "en": "E", "es": "I", "nl": "L", "ar": "B"}


def key_of(l, i):
    """The keys of the page's i-th language: "T or 1", or only "1" """
    return KEY_OF.get(l, str(i + 1))
# Novelty voices (macOS/iOS): used neither in recordings (reader_audio.py) nor in the page's voice list
NOVELTY = {"Albert", "Bad News", "Bahh", "Bells", "Boing", "Bubbles", "Cellos", "Wobble", "Fred", "Good News", "Jester",
           "Junior", "Kathy", "Organ", "Superstar", "Ralph", "Trinoids", "Whisper", "Zarvox"}
GL = re.compile(r"\{\{((?:en|tr|de):[^{}|]+(?:\|(?:en|tr|de):[^{}|]+)*)\}\}")


def glosses(s):
    """{{en:state|de:Zustand}} -> (state – Zustand); each language in its own colour, italic (the text is already HTML-escaped)."""
    def one(m):
        parts = [x.split(":", 1) for x in m.group(1).split("|")]
        title = " – ".join(LANG_NAME[k] for k, _ in parts)
        inner = " – ".join(f'<span lang="{k}">{v}</span>' for k, v in parts)
        return f'<span class="gl" title="{title}">({inner})</span>'
    return GL.sub(one, s)


# Italic: *x* and _x_; outside tags and code (an _ in a link target must not break)
ITALIC = (re.compile(r"(?<![*\w])\*(?![\s*])([^*\n]+?)(?<![\s*])\*(?![*\w])"), re.compile(r"(?<![\w_])_(?![\s_])([^_\n]+?)(?<![\s_])_(?![\w_])"))


# Quran verse: [surah:verse] or [surah:first-last] at the start of a paragraph is not shown;
# it becomes <p data-ayah>; that paragraph is not split into sentences and its audio uses the reciter's verse recordings (reader_audio.quran_fetch).
_AY = r"\d{1,3}:\d{1,3}(?:-\d{1,3}|:\d{1,3}-\d{0,3})?"
AYAH = re.compile(rf"^\[({_AY}(?:,{_AY})*)\](?!\()\s*")


def _italic(s):
    parts = re.split(r"(<code>.*?</code>|<[^>]+>)", s)
    return "".join(x if i % 2 else ITALIC[1].sub(r"<em>\1</em>", ITALIC[0].sub(r"<em>\1</em>", x)) for i, x in enumerate(parts))


def _href(url):
    """A link target for an href attribute, or None: http, https, mailto, #anchor and relative paths only (a
    javascript: link would run in the reading page); quotes are escaped, so the URL can't end the attribute
    ([l](https://x.invalid/"onpointerenter="alert(1)) put an event handler into the page)."""
    u = re.sub(r"[\x00-\x1f\x7f]+", "", html.unescape(url)).strip()   # a browser drops these characters too: "java\nscript:" would run
    scheme = re.match(r"^([a-zA-Z][a-zA-Z0-9+.-]*):", u)
    if scheme and scheme.group(1).lower() not in ("http", "https", "mailto"):
        return None
    return html.escape(u, quote=True)


def _link(label, url, image=False):
    h = _href(url)
    if h is None:                                    # not a safe target: plain text
        return label if not image else url
    return f'<a href="{h}" target="_blank" rel="noopener">{label}</a>'


def inline(s):
    s = glosses(html.escape(s, quote=False))
    s = re.sub(r"`([^`]+)`", r"<code>\1</code>", s)
    s = re.sub(r"\*\*\s*(.+?)\s*\*\*", r"<strong>\1</strong>", s)
    # inline HTML stays text; only attribute-less <sub>…</sub> and <sup>…</sup> pairs are shown as such (HfO₂ from HfO<sub>2</sub>)
    s = re.sub(r"&lt;(su[bp])&gt;(.{1,40}?)&lt;/\1&gt;", r"<\1>\2</\1>", s)
    s = re.sub(r"\[görsel: (\S+)\]", lambda m: _link("[image]", m.group(1), image=True), s)
    s = re.sub(r"\[([^\]]+)\]\((\S+?)\)", lambda m: _link(m.group(1), m.group(2)), s)
    # Line break (blocks_of: a line ending with "\"); a space stays so the browser's sentence splitter sees separate lines
    s = re.sub("[\u2460-\u2473]", lambda m: f'<span class="cn" data-n="{ord(m.group()) - 0x245F}">{m.group()}</span>', s)
    return _italic(s).replace("\n", " <br>")


_inline = inline


def li_heading(s):
    """A list line that starts with heading marks ("- ### Lettland Lettland ist ein Land …": a web page's glossary item whose
    heading and text were joined) shows the heading as the item's bold lead-in, without the marks: the words that the text
    repeats right after them (an article may stand between: "Iran Der Iran ist …"); no repetition: only the marks go"""
    m = re.match(r"^((?:\[[a-z]{2,3}(?::[A-Za-z0-9]+)?\]\s*)?)#{1,6}\s+(.*)", s)
    if not m:
        return s
    tag, rest = m.group(1), m.group(2)
    w = rest.split()
    for k in range(1, min(6, len(w) // 2) + 1):
        head = w[:k]
        if w[k:2 * k] == head or (len(w) > 2 * k and len(w[k]) <= 4 and w[k + 1:2 * k + 1] == head):
            return tag + "**" + " ".join(head) + "** " + " ".join(w[k:])
    return tag + rest


def blocks_of(text):
    """Splits the reading text into blocks: heading, paragraph, list line, code. Translations use the same blocks."""
    # in dump.py output links are broken over lines: "[\nName\n](url)" -> "[Name](url)"
    text = re.sub(r"\[\s*\n(.*?)\n\s*\]\(", lambda m: "[" + m.group(1).strip() + "](", text, flags=re.S)
    out, para, code, list_no = [], [], None, 0

    def flush():
        nonlocal para
        if para:
            out.append({"t": "p", "s": "".join(x if x.endswith("\n") else x + " " for x in para).rstrip(" \n")})
            para = []

    # Numbered list: at least two consecutive lines "1. ", "2. " ... (no blank line, each number one higher);
    # a lone line "1. Weltkrieg ..." stays a paragraph
    lines = text.splitlines()
    num = [re.match(r"^(\d{1,3})[.)]\s+(.*)", ln.strip()) for ln in lines]
    oli = set()
    for i in range(len(lines) - 1):
        if num[i] and num[i + 1] and int(num[i + 1].group(1)) == int(num[i].group(1)) + 1:
            oli.update((i, i + 1))
    in_list = False
    for li_i, line in enumerate(lines):
        if code is not None:
            if line.strip() == "```":
                out.append({"t": "pre", "s": "\n".join(code).strip("\n")})
                code = None
            else:
                code.append(line)
            continue
        s = line.strip()
        if s == "```":
            flush(); in_list = False; code = []
        elif m := re.match(r"^(#{1,6})\s+(.*)", s):
            flush(); in_list = False
            out.append({"t": "h", "lvl": min(len(m.group(1)) + 1, 6), "md": len(m.group(1)), "s": m.group(2)})
        elif li_i in oli:
            flush()
            if not in_list or not (out and out[-1].get("ol")):
                list_no += 1; in_list = True
            out.append({"t": "li", "list": list_no, "ol": True, "n": int(num[li_i].group(1)), "s": num[li_i].group(2)})
        elif s.startswith("- "):
            flush()
            if not in_list or (out and out[-1].get("ol")):
                list_no += 1; in_list = True
            out.append({"t": "li", "list": list_no, "s": li_heading(s[2:])})
        elif s.startswith(">"):
            # Quote: consecutive "> " lines form one box; <blockquote> on the page, a plain paragraph when read aloud
            flush(); in_list = False
            q = s[1:].strip()
            if out and out[-1]["t"] == "q" and li_i and lines[li_i - 1].strip().startswith(">"):
                out[-1]["s"] += " " + q
            else:
                out.append({"t": "q", "s": q})
        elif s in ("-", ""):
            flush()
            if s == "":
                in_list = False
        else:
            if in_list and out and out[-1]["t"] == "li":
                out[-1]["s"] += " " + s
            else:
                # Line break: a line ending with "\" continues on the next line (Markdown's hard line break)
                para.append(s[:-1].rstrip() + "\n" if s.endswith("\\") else s)
    flush()
    return [b for b in out if b["s"].strip()]


AR_LETTERS = "\u0600-\u06FF\u0750-\u077F\u0870-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF"
AR_RUN = re.compile(f"[{AR_LETTERS}]+(?:[ \u00A0]+[{AR_LETTERS}]+)*")


def _ar_runs(h):
    """In a non-Arabic block an Arabic-script run is in its own language: <span lang="ar" dir="rtl">. Runs of 4 words or more
    get their own line (class arl): an eye reading left to right should not jump to the end of an Arabic sentence mid-line."""
    def wrap(m):
        ln = ' class="arl"' if len(m.group().split()) >= 4 else ""
        return f'<span lang="ar" dir="rtl"{ln}>{m.group()}</span>'
    parts = re.split(r"(<[^>]+>)", h)
    return "".join(x if i % 2 else AR_RUN.sub(wrap, x) for i, x in enumerate(parts))


def _own_sents(h, sents):
    """A sentence in another language inside a paragraph (meta.json block_langs "s"): <span lang="de" class="ol">, italic. An
    entry may also be a run inside a sentence (with its ** or ` marks): the span goes around it and the page reads that
    sentence in parts (partsOf)."""
    for s, l in sents or []:
        k = inline(s)
        if k and k in h:
            h = h.replace(k, f'<span lang="{l}" class="ol">{k}</span>', 1)
    return h


def render_blocks(blocks, texts, skip=None, langs=None, lang=None, top=False):
    """texts[i] is the text shown for blocks[i] (the original or its translation). Every block is numbered with data-p.
    lang: the tab's language; if given, Arabic-script runs in non-Arabic blocks are marked.
    langs: in the source tab meta.json block_langs["<section>-<text>"]: {"<block>": {"l": block language, "s": [[sentence, lang]]}}."""
    out, open_list = [], None
    for i, (b, t) in enumerate(zip(blocks, texts)):
        if skip and skip.match(b["s"]):
            continue
        own = (langs or {}).get(str(i), {})
        la = f' lang="{own["l"]}"' if own.get("l") else ""

        def inline(t, own=own):           # this block's inline marks (sentence language, Arabic runs)
            h = _own_sents(_inline(t), own.get("s"))
            return _ar_runs(h) if lang and (own.get("l") or lang) not in RTL else h
        if b["t"] == "li":
            if open_list != b["list"]:
                if open_list is not None:
                    out.append(f"</{tag}>")
                tag = "ol" if b.get("ol") else "ul"
                out.append(f'<ol start="{b["n"]}">' if tag == "ol" and b["n"] != 1 else f"<{tag}>"); open_list = b["list"]
            val = f' value="{b["n"]}"' if b.get("ol") else ""
            out.append(f'<li data-p="{i}"{val}{la}>{inline(t)}</li>')
            continue
        if open_list is not None:
            out.append(f"</{tag}>"); open_list = None
        if b["t"] == "pre":
            out.append(f'<pre data-p="{i}"><code>{html.escape(b["s"])}</code></pre>')
        elif b["t"] == "q":
            out.append(f'<blockquote><p data-p="{i}"{la}>{inline(t)}</p></blockquote>')
        elif b["t"] == "h" or re.fullmatch(r"\*\*[^*]{1,80}\*\*", b["s"].strip()):
            # Headings inside a text are h4-h6 (module h2, article title h3: no level skipped; without a module h2 title, h3-h5); a paragraph that is only one bold
            # line counts as a heading. data-h: the Markdown level (### = 3) or b (bold line), for from_html.py
            # top: a text without a module heading has an h2 title (J-24), its headings are one level up; data-s keeps the look of the level
            lvl = max(b.get("lvl", 4), 4) if b["t"] == "h" else 4
            dh = b.get("md", 3) if b["t"] == "h" else "b"
            tag, ds = (lvl - 1, f' data-s="{lvl}"') if top else (lvl, "")
            out.append(f'<h{tag} class="sub" data-h="{dh}"{ds} data-p="{i}"{la}>{inline(t).replace("<strong>", "").replace("</strong>", "")}</h{tag}>')
        else:
            m = AYAH.match(t)
            ay = f' data-ayah="{m.group(1)}"' if m else ""
            out.append(f'<p data-p="{i}"{ay}{la}>{inline(t[m.end():] if m else t)}</p>')
    if open_list is not None:
        out.append(f"</{tag}>")
    return "\n".join(out)


# The word meanings module (kelime-anlamlari-modulu skill, beside this skill in ~/.agent-skills, vendor/ and the app; it finds its
# core kelime-verisi beside itself): its page part (marks, word box, lists, Words settings tab, print options) is inlined by page();
# lists_of() gives the Contents headings
import sys as _sys  # noqa: E402
_sys.path.insert(0, str(HERE.parent.parent / "kelime-anlamlari-modulu" / "scripts"))
from word_meanings import page as WMP  # noqa: E402
# The word cards module (kelime-karti-modulu skill, beside this skill): its page part keeps the picked words and adds Add to Word
# Cards to the word box; without it the page has no word cards (only Look Up Words)
_CARDS = HERE.parent.parent / "kelime-karti-modulu" / "scripts"
WCP = None
if (_CARDS / "word_cards").is_dir():
    _sys.path.insert(0, str(_CARDS))
    from word_cards import page as WCP  # noqa: E402
# The shared page modules (beside this skill in ~/.agent-skills, vendor/ and the app; each brings the page core sayfa-cekirdegi):
# settings and notices (ayarlar-modulu), Contents (icindekiler-modulu), Find (bul-modulu), Print… (yazdirma-modulu), sticky notes and
# the Scratchpad (notlar-modulu), Ask AI (yapay-zeka-koprusu-modulu with klasor-secimi-modulu), the timer (zamanlayici-modulu)
import importlib.util as _ilu  # noqa: E402


def _module(skill, name):
    spec = _ilu.spec_from_file_location("br_" + name, HERE.parent.parent / skill / "scripts" / (name + ".py"))
    m = _ilu.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m


PCORE = _module("sayfa-cekirdegi", "page_core")
_PAGE_MODULES = (("ayarlar-modulu", "settings_panel"), ("icindekiler-modulu", "contents_panel"), ("bul-modulu", "page_find"),
                 ("yazdirma-modulu", "page_print"), ("notlar-modulu", "page_notes"), ("zamanlayici-modulu", "page_timer"))
_sys.path.insert(0, str(HERE.parent.parent / "yapay-zeka-koprusu-modulu" / "scripts"))
from ai_bridge import page as AIB  # noqa: E402


def module_heads():
    """The shared page modules' <head> parts, one page core (the AI bridge without KaTeX: an answer file with formulas loads it)"""
    return PCORE.dedupe("".join(_module(s, n).head() for s, n in _PAGE_MODULES) + AIB.head(katex=False))


def word_lists(words):
    """The lists at the end of the file (filled by the module's page part: chips Abbreviations, Terms, Words, Off-list words,
    Off-list terms) and their Contents headings: ("" , []) when the page has no word meanings; else (html, [(anchor, label)])"""
    if not (words or {}).get("items"):
        return "", []
    ls = WMP.lists_of(words, lambda k: (k.split("@", 1)[1] if "@" in k else words.get("src")))
    return ('<div class="wall" id="wm-lists"></div>' if ls else ""), ls


def paragraphs(parts):
    return "\n".join(f'<p data-p="{i}">' + glosses(html.escape(p)) + "</p>" for i, p in enumerate(parts))



# The page's own style and JavaScript: one file a topic in assets/page/ (what each holds, who uses whom: references/page-structure.md), joined
# here in this order. The JavaScript is one script: a function may be used before its file, a const or let only after it; what runs at once runs in this order
PAGE_FILES = HERE.parent / "assets" / "page"
CSS_FILES = ("base.css", "controls.css", "colors.css", "two-languages.css", "text.css", "top-bar.css", "panels.css",
             "single-page.css", "words.css", "flags.css", "edit-text.css", "read-aloud.css", "accessibility.css", "print.css")
JS_FILES = ("copies.js", "base.js", "storage.js", "display-language.js", "settings.js", "reading-place.js", "sentences.js",
            "colors.js", "two-languages.js", "text-look.js", "top-bar.js", "read-marks.js", "keys.js", "print.js",
            "more-menu.js", "read-aloud.js", "read-voices.js", "read-recorded.js", "read-highlight.js", "read-player.js",
            "flags.js", "about.js", "edit-text.js", "words.js", "single-page.js", "opening.js", "accessibility.js", "reset.js",
            "modules.js")


def _joined(names):
    return "\n" + "".join((PAGE_FILES / n).read_text(encoding="utf-8") for n in names)


CSS = _joined(CSS_FILES)
JS = _joined(JS_FILES)
LOCALE = {x["code"]: x["locale"] for x in LANG_TABLE}
# the voices a language's list shows: its locale (English: British and American); Arabic: every Arabic voice
VLOC = {c: ([l.lower()] + (["en-us"] if c == "en" else [])) for c, l in LOCALE.items() if c != "ar"}
AI_QUESTIONS = json.loads((HERE / "ai_questions.json").read_text(encoding="utf-8"))   # the ready questions of Ask AI
JS = (JS.replace("__LNAME__", json.dumps(LANG_NAME, ensure_ascii=False)).replace("__AIQ__", json.dumps(AI_QUESTIONS, ensure_ascii=False, separators=(",", ":"))).replace("__NOVELTY__", json.dumps(sorted(NOVELTY))).replace("__KEY_OF__", json.dumps(KEY_OF))
      .replace("__LOCALE__", json.dumps(LOCALE)).replace("__VLOC__", json.dumps(VLOC)).replace("__RTL__", json.dumps(RTL))
      .replace("__ABBR__", json.dumps({x["code"]: sorted({a.lower() for a in x.get("abbr", [])}) for x in LANG_TABLE if x.get("abbr")}, ensure_ascii=False)))
# The comments and the formatter's spaces stay in those files, not in every page (about 120 of 370 KB). tests/ui_text_test.py looks for what would
# break here: a text over several lines in the JavaScript
def _tight(css):
    css = re.sub(r"/\*.*?\*/", "", css, flags=re.S).replace("'", '"')
    out = re.split(r'("[^"]*")', css)                       # a string stays as it is: the space after an escape in it means something
    for i in range(0, len(out), 2):
        for a, b in ((r"\s+", " "), (r" ?([{};]) ?", r"\1"), (r", ", ","), (r"\( ", "("), (r" \)", ")"), (r"([{;][\w-]+): ", r"\1:"), (r";}", "}")):
            out[i] = re.sub(a, b, out[i])
    return "".join(out).strip()


CSS = _tight(CSS).replace('[lang="ar"]', RTL_SEL)               # Persian, Urdu and Pashto read right to left like Arabic
JS = "\n".join(s for s in map(str.strip, JS.split("\n")) if s and not s.startswith("//"))


# Arabic fonts: first Shaikh Hamdullah Mushaf (Muhammet Abay, Turkish mushaf naskh; Quran letters only; its license
# allows embedding to display content, not redistribution). It comes from READER_ARABIC_FONT (a .ttf, .otf or .woff2 the
# user downloaded; the Bilingual Reader app sets it), else from fonts/ when this copy of the skill has it. If the page's
# Arabic has a letter this font lacks, or there is none, Amiri (SIL OFL, 108 KB) is embedded and prints the rest.
FONTS = HERE / "fonts"
AR_RANGE = ((0x0600, 0x06FF), (0x0750, 0x077F), (0x0870, 0x08FF), (0xFB50, 0xFDFF), (0xFE70, 0xFEFF))


def _face(family, f):
    mime, fmt = {".ttf": ("font/ttf", "truetype"), ".otf": ("font/otf", "opentype")}.get(f.suffix.lower(), ("font/woff2", "woff2"))
    return ('@font-face{font-family:"' + family + '";font-weight:400;font-display:swap;src:url(data:' + mime + ';base64,'
            + base64.b64encode(f.read_bytes()).decode() + ') format("' + fmt + '")}')


def _mushaf_font():
    """(font file, its characters) of Shaikh Hamdullah Mushaf, or (None, set())"""
    import sys
    if str(HERE) not in sys.path:
        sys.path.insert(0, str(HERE))
    import font_info
    user = os.environ.get("READER_ARABIC_FONT")
    if user and os.path.isfile(user):
        try:
            return pathlib.Path(user), font_info.info(user)["chars"]
        except (OSError, ValueError):
            pass
    shm = FONTS / "shaikh-hamdullah-mushaf.woff2"
    if shm.exists():
        return shm, {int(x, 16) for x in (FONTS / "shaikh-hamdullah-mushaf.chars.txt").read_text().split()}
    return None, set()


def arabic_fonts(main_html):
    """<style> block: the fonts to embed for the Arabic letters on the page. The number of missing letters is printed."""
    used = {ord(ch) for ch in re.sub(r"<[^>]+>", "", main_html) if any(a <= ord(ch) <= b for a, b in AR_RANGE)}
    # ÖNERİ-263: the mushaf script only for verses (data-ayah); other Arabic is set in Amiri (Naskh: a final ي keeps its dots)
    verses = "".join(m[1] for m in re.findall(r"<(\w+)[^>]*data-ayah[^>]*>(.*?)</\1>", main_html, re.S))
    vused = {ord(ch) for ch in re.sub(r"<[^>]+>", "", verses) if any(a <= ord(ch) <= b for a, b in AR_RANGE)}
    rest = re.sub(r"<(\w+)[^>]*data-ayah[^>]*>.*?</\1>", "", main_html, flags=re.S)
    prose = any(any(a <= ord(ch) <= b for a, b in AR_RANGE) for ch in re.sub(r"<[^>]+>", "", rest))
    shm, have = _mushaf_font() if vused else (None, set())
    ami = FONTS / "amiri-arabic-400.woff2"
    faces, miss = [], set()
    if shm:
        miss = vused - have
        faces.append(_face("Shaikh Hamdullah Mushaf", shm))
    if (miss or not shm or prose) and ami.exists():
        faces.append(_face("Amiri", ami))
        if shm and miss:
            from reader_messages import msg
            print(msg("Arabic: %d letters missing in Shaikh Hamdullah Mushaf, printed with Amiri: %s") % (len(miss), " ".join(chr(x) for x in sorted(miss))))
    return "<style>" + "".join(faces) + "</style>" if faces else ""


# SVG icon set (ÖNERİ-264): one embedded sprite, drawn in currentColor; gear from Feather Icons (MIT)
ICONS = {
 "play": '<path fill="currentColor" stroke="none" d="M7 4.5v15l12.5-7.5z"/>',
 "pause": '<path fill="currentColor" stroke="none" d="M6 4.5h4v15H6zM14 4.5h4v15h-4z"/>',
 "prev": '<path fill="currentColor" stroke="none" d="M5 5h2.5v14H5zM20 5v14L8.5 12z"/>',
 "next": '<path fill="currentColor" stroke="none" d="M16.5 5H19v14h-2.5zM4 5v14l11.5-7z"/>',
 "stop": '<rect fill="currentColor" stroke="none" x="5.5" y="5.5" width="13" height="13" rx="1.5"/>',
 "swap": '<path d="M4 8h15M15 4l4 4-4 4M20 16H5M9 12l-4 4 4 4"/>',
 "pencil": '<path d="M4 20h4L19.5 8.5l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>',
 "gear": '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>',
 "ellipsis": '<circle fill="currentColor" stroke="none" cx="5" cy="12" r="2"/><circle fill="currentColor" stroke="none" cx="12" cy="12" r="2"/><circle fill="currentColor" stroke="none" cx="19" cy="12" r="2"/>',
 "more": '<circle fill="currentColor" stroke="none" cx="12" cy="5" r="2.2"/><circle fill="currentColor" stroke="none" cx="12" cy="12" r="2.2"/><circle fill="currentColor" stroke="none" cx="12" cy="19" r="2.2"/>',
 "speaker": '<path fill="currentColor" stroke="none" d="M3.5 9h4l5-4v14l-5-4h-4z"/><path d="M16 9a4.2 4.2 0 0 1 0 6M18.6 6.4a8 8 0 0 1 0 11.2"/>',
 "pin": '<path d="M9 3.5h6l-1 5.5 3.5 4h-11L10 9zM12 13v7.5"/>',
 "globe": '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.6 2.6 3.8 5.6 3.8 9s-1.2 6.4-3.8 9c-2.6-2.6-3.8-5.6-3.8-9S9.4 5.6 12 3z"/>',
 "repeat": '<path d="M20 12a8 8 0 1 1-2.35-5.65M20 4v5h-5"/>',
 "check": '<path d="M5 12.5l4.5 4.5L19 7"/>',
 "flag": '<path d="M5.5 21V4h12l-2.5 4.5 2.5 4.5h-12"/>',
 "close": '<path d="M6 6l12 12M18 6L6 18"/>',
 "search": '<circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5 21 21"/>',
 "up": '<path d="M6 15l6-6 6 6"/>',
 "down": '<path d="M6 9l6 6 6-6"/>',
 "plus": '<path d="M12 5v14M5 12h14"/>',
 "minus": '<path d="M5 12h14"/>',
 "lock": '<rect x="5" y="11" width="14" height="9.5" rx="2"/><path d="M8.5 11V7.5a3.5 3.5 0 0 1 7 0V11"/>',
 "info": '<circle cx="12" cy="12" r="9"/><path d="M12 11v6"/><circle fill="currentColor" stroke="none" cx="12" cy="7.6" r="1.2"/>',
}
SPRITE = ('<svg width="0" height="0" style="position:absolute" aria-hidden="true">'
          + "".join(f'<symbol id="i-{k}" viewBox="0 0 24 24">{v}</symbol>' for k, v in ICONS.items()) + "</svg>")


def ic(name):
    return f'<svg class="ic" aria-hidden="true"><use href="#i-{name}"/></svg>'

def theme_head():
    """The theme module (tema-modulu, beside this folder as in ~/.agent-skills, in vendor/ and in the app) through its head(): this page's
    attribute data-theme (Ivory and, on a dark device, Night while no theme is chosen), its CSS in the last layer (te, after base, sizes and
    touch: the page's control rules do not reach into the editor), then the stored theme before the first paint"""
    # the settings module's paintTheme; the choice of an earlier version of this page (rmode, rlight, rdark) is carried over once; the old keys
    # stay for files made before
    first = ("<script>(function(){try{var g=function(k){return localStorage.getItem(k)},s=function(k,v){localStorage.setItem(k,v)},T=PageCore.THEMES,f='reading-page.migrated:rmode';"
             "if(g(f)==null){s(f,'1');if(g('rmode')!=null&&g('reading-page.theme')==null){"
             "var l={classic:'ivory',light:'fresh'}[g('rlight')]||g('rlight'),d={dark:'slate',paper:'gray'}[g('rdark')]||g('rdark');"
             "s('reading-page.theme',JSON.stringify({mode:g('rmode'),light:T.light.indexOf(l)<0?'ivory':l,dark:T.dark.indexOf(d)<0?'night':d}));}}}catch(e){}"
             "SettingsPanel.paintTheme({key:'reading-page',attr:'data-theme'});})();</script>")
    return _module("tema-modulu", "theme_head").head(attr="data-theme", fallback=("ivory", "night"), layer="te", plain_langs=True) + first


ARTWORK = HERE / "artwork-256.png"            # the app icon, 256 px, on the lock screen while recorded audio plays


UI_TEXT = json.loads((pathlib.Path(__file__).parent / "ui_text.json").read_text(encoding="utf-8"))
_OR = {"en": "or", "tr": "ya da", "de": "oder"}


def ui_json(langs):
    """Interface dictionary: English text shown on this page -> {"tr": ..., "de": ...}. {letters}, {names}, {nl} are filled
    with the page's languages (as in the template); on a one-language page the shortened key hint is added too."""
    letters = " · ".join(key_of(l, i) for i, l in enumerate(langs))

    def fill(s, ul):
        # the languages named in the interface language of the text (languages.json "name"), not in their own
        names = ", ".join((f"{KEY_OF[l]} {_OR[ul]} {i + 1}" if l in KEY_OF else str(i + 1)) + f" = {LANG_NAMES.get(l, {}).get(ul, LANG_NAME[l])}" for i, l in enumerate(langs))
        return s.replace("{letters}", letters).replace("{names}", names).replace("{nl}", str(len(langs)))
    m = {}
    for en, tr, de in WMP.text_rows() + (WCP.text_rows() if WCP else []) + UI_TEXT:
        m[fill(en, "en")] = {"tr": fill(tr, "tr"), "de": fill(de, "de")}
        if en.startswith("Keys: "):
            cut = lambda s: re.sub(r"^(\S+: ).*?· V · ", r"\1", s)
            m[cut(fill(en, "en"))] = {"tr": cut(fill(tr, "tr")), "de": cut(fill(de, "de"))}
    return json.dumps(m, ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/")



_HEX = re.compile(r"#[0-9a-fA-F]{6}([0-9a-fA-F]{2})?")


def _cfg():
    try:
        c = json.loads(os.environ.get("READER_COLORS") or "{}")
    except ValueError:
        return {}
    return c if isinstance(c, dict) else {}


def color_defaults(cfg=None):
    """The colours a page is made with, every key filled (the page's own values, overridden by READER_COLORS):
    the reading page's colour settings start from them and Reset goes back to them (#colorDefaults)."""
    cfg = _cfg() if cfg is None else cfg
    ok = lambda c: isinstance(c, str) and _HEX.fullmatch(c)
    light = re.search(r":root\{(--c0:[^}]*)", CSS).group(1)
    dark = re.search(r"prefers-color-scheme: ?dark\)\{:root:not\(\[data-theme\]\)\{(--c0:[^}]*)", CSS).group(1)
    pick = lambda s: [re.search(r"--c%d:(#[0-9a-fA-F]{6})" % i, s).group(1) for i in range(12)]
    d = {"light": pick(light), "dark": pick(dark), "off": [], "fill": "auto", "frame": "auto", "width": 2, "style": "solid", "text": "auto", "anim": True}
    # colours switched off (ÖNERİ-273): positions 0-11 skipped by the colouring; at least two stay on
    off = sorted({i for i in (cfg.get("off") or []) if isinstance(i, int) and not isinstance(i, bool) and 0 <= i < 12})
    if len(off) <= 10:
        d["off"] = off
    for k in ("light", "dark"):
        for i, c in enumerate((cfg.get(k) or [])[:12]):
            if ok(c):
                d[k][i] = c
    if ok(cfg.get("fill")):
        d["fill"] = cfg["fill"] if len(cfg["fill"]) == 9 else cfg["fill"] + "ff"
    if ok(cfg.get("frame")):
        d["frame"] = cfg["frame"][:7]
    if isinstance(cfg.get("width"), (int, float)) and 1 <= cfg["width"] <= 4:
        d["width"] = int(cfg["width"])
    if cfg.get("style") in ("solid", "dashed", "dotted", "none"):
        d["style"] = cfg["style"]
    d["text"] = cfg["text"][:7] if ok(cfg.get("text")) else "auto"
    if cfg.get("anim") is False or cfg.get("anim") == "none":
        d["anim"] = False
    elif cfg.get("anim") in ("pulse", "sweep", "wipe", "glow"):
        d["anim"] = cfg["anim"]
    return d


def colors_css(cfg=None):
    """The reader's own colours (READER_COLORS, JSON; the Bilingual Reader app sets it from Settings > Reading Page):
    {"light": [12 colours], "dark": [12 colours], "off": [positions switched off], "fill": "#rrggbbaa", "frame": "#rrggbb", "width": 2,
    "style": "solid|dashed|dotted|none", "text": "auto|#rrggbb", "anim": true (fade in) | false (none) | "pulse" | "sweep" | "wipe" | "glow"}. The frame is an outline outside the highlight (the text
    does not move); text "auto": dark or light text, whichever reaches 7:1 on the fill (the page computes it per theme). light / dark: the sentence and paragraph colours --c0..c11 in turn; fill, frame,
    width, style: the sentence being read aloud (its counterpart in the second language gets about half the fill).
    Every key is optional; a missing one keeps the page's own value. -> a <style> after the page CSS, or ""."""
    cfg = _cfg() if cfg is None else cfg
    if not isinstance(cfg, dict):
        return ""
    ok = lambda c: isinstance(c, str) and _HEX.fullmatch(c)
    pal = lambda k: ";".join(f"--c{i}:{c}" for i, c in enumerate((cfg.get(k) or [])[:12]) if ok(c))
    out = []
    if pal("light"):
        out.append(":root{" + pal("light") + "}")
    if pal("dark"):
        dark_sel = re.search(r'(:root:is\(\[data-theme="night"\][^{]*)\{--c0:', CSS).group(1)
        out.append("@media (prefers-color-scheme:dark){:root:not([data-theme]){" + pal("dark") + "}}" + dark_sel + "{" + pal("dark") + "}")
    v = []
    if ok(cfg.get("fill")):
        v += [f"--spf:{cfg['fill']}", f"--spf2:color-mix(in srgb,{cfg['fill']} 55%,transparent)"]
    if ok(cfg.get("frame")):
        v.append(f"--spb:{cfg['frame']}")
    w = cfg.get("width")
    if isinstance(w, (int, float)) and 0 <= w <= 8:
        v.append(f"--spw:{w:g}px")
    if cfg.get("style") in ("solid", "dashed", "dotted", "none"):
        v.append(f"--sps:{cfg['style']}")
    if ok(cfg.get("text")):                     # a chosen text colour on the highlight; "auto" is set by the page (spText)
        v += [f"--spt:{cfg['text']}", f"--spt2:{cfg['text']}"]
    if v:
        out.append(":root{" + ";".join(v) + "}")
    return f'<style id="reader-colors">@layer base{{{"".join(out)}}}</style>' if out else ""


def palettes_json():
    """The app's colour palettes (READER_PALETTES, JSON: [{"id", "name", and the keys of colors_css}], from Settings > Reading Page):
    a browser without palettes of its own takes them once (ÖNERİ-290). -> a <script id="palettes"> or ""."""
    try:
        ps = json.loads(os.environ.get("READER_PALETTES") or "[]")
    except ValueError:
        return ""
    out = []
    for p in ps if isinstance(ps, list) else []:
        if not isinstance(p, dict) or not isinstance(p.get("name"), str) or not p["name"].strip():
            continue
        pid = p.get("id") if isinstance(p.get("id"), str) and re.fullmatch(r"[\w.-]{1,64}", p.get("id") or "") else f"app{len(out)}"
        if pid in ("file", "original"):
            continue
        out.append({"id": pid, "name": p["name"].strip()[:60], **color_defaults(p)})
    if not out:
        return ""
    return '<script id="palettes" type="application/json">' + json.dumps(out[:50], ensure_ascii=False).replace("</", "<\\/") + "</script>"


# The page's lasting id: written when the file is made for the first time and kept when it is made, translated or edited again and in
# its copies, whatever its name and folder. In the page <meta name="page-id"> and buildinfo "page_id", in the source's meta.json "page_id"
PAGE_ID = re.compile(r'<meta name="page-id" content="([a-z0-9]{6,40})">')


def page_id_of(text):
    """The lasting id of a reading file, or None (a file made before it had one)"""
    m = PAGE_ID.search(text.split("</title>", 1)[0])
    return m and m.group(1)


def new_page_id():
    return "".join(secrets.choice("abcdefghijkmnpqrstuvwxyz23456789") for _ in range(10))      # no l, o, 0, 1: a person may have to read it


def page(title, heading, toc, main, footer="", lang="en", langs=DEFAULT_LANGS, audio="", page_id=""):
    """The whole page: top bar (side panel, file name and position, search, ⚙ settings), contents, text. toc and main are ready HTML.
    audio: output of reader_audio.html_of() (recorded audio and time table), else empty.
    langs: the page's languages in menu order (language keys 1, 2, 3 ... follow this order).
    page_id: its lasting id (page_id_of, new_page_id)."""
    opts = "".join(f'<option value="{l}">{LANG_NAME[l]}</option>' for l in langs)
    letters = " · ".join(key_of(l, i) for i, l in enumerate(langs))
    has_ar = any(l in RTL for l in langs) or any(f'lang="{c}"' in main for c in RTL)   # an Arabic-script tab, block or run
    ar_font = arabic_fonts(main) if has_ar else ""
    # lock-screen picture of recorded audio (Media Session artwork, ÖNERİ-260): the app icon, only in a file with audio
    art = ""
    if audio and ARTWORK.exists():
        art = '<script id="artwork" type="text/plain">data:image/png;base64,' + base64.b64encode(ARTWORK.read_bytes()).decode() + "</script>"
    head = ('<!doctype html>\n<html lang="' + lang + '" data-langs="' + " ".join(langs) + '"' + (' data-arabic' if has_ar else '') + '><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">\n'
            + (f'<meta name="page-id" content="{page_id}">\n' if page_id else '') + '<title>' + html.escape(title) + '</title><style>' + CSS + '</style>' + PCORE.dedupe(module_heads() + WMP.head() + (WCP.head() if WCP else '')) + theme_head() + colors_css()
            + '<script id="colorDefaults" type="application/json">' + json.dumps(color_defaults()) + '</script><script id="colorFactory" type="application/json">' + json.dumps(color_defaults({})) + '</script>'
            + palettes_json()
            + ar_font + '<script id="ui18n" type="application/json">' + ui_json(langs) + '</script></head>\n')
    bar = ('<body>' + SPRITE + '<div id="prog" role="progressbar" aria-label="Position in the file" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"></div><header>'
           '<button id="navbtn" type="button"></button>\n'
           '<div class="ttl"><strong>' + html.escape(heading) + '</strong><span id="hpos" class="muted" aria-live="off"></span></div>\n'
           '<button id="findbtn" type="button"></button><button id="menubtn" type="button"></button>'
           '<button id="morebtn" type="button" aria-label="More" aria-haspopup="menu" aria-expanded="false" aria-controls="moremenu" title="Opens Print, Translation Issues, Word Cards, the Scratchpad, Ask AI, the timer, Keyboard Shortcuts, How This Page Works and Clear This File\'s Browser Data">' + ic("ellipsis") + '</button>\n')
    # ⋯ More (ÖNERİ-283): the commands; Save as PDF… opens its own small dialog, Translation Issues, Keyboard Shortcuts and
    # How This Page Works open in the side panel (where Contents opens)
    more = ('<div id="moremenu" role="menu" aria-label="More" hidden>'
            '<button id="mPrint" type="button" role="menuitem" title="Chooses what to print, then opens the browser\'s print window; Save as PDF is there">Print…</button>'
            '<button id="mApp" type="button" role="menuitem" title="Opens this reading file in Bilingual Reader to change its languages, engines or audio; needs the app on this Mac" hidden>Open in Bilingual Reader</button>'
            '<button id="mNoAud" type="button" role="menuitem" hidden title="Saves a copy of this file without the recorded audio (much smaller). The copy reads aloud with the voices of the device. On iPad: choose “Save to Files”.">Save Copy Without Audio…</button>'
            '<button id="mFlags" type="button" role="menuitem" title="Collects the paragraphs you flagged as badly translated, so you can copy them for an AI to fix (F flags a paragraph)"><span><span>Translation Issues</span> (<span id="flagn">0</span>)</span></button>'
            '<button id="mCards" type="button" role="menuitem" title="Looks up words on the page and collects them for your word cards">Word Cards</button>'
            '<button id="mScratch" type="button" role="menuitem" title="Opens the Scratchpad: notes in tabs; marked text goes in with its place">Scratchpad</button>'
            '<button id="mAsk" type="button" role="menuitem">Ask AI…</button><button id="mSend" type="button" role="menuitem"></button><button id="mCopyAi" type="button" role="menuitem">Copy for the AI</button>'
            '<button id="mAnswers" type="button" role="menuitem" title="Lists the questions the AI answered for this page; needs a folder chosen in Settings > AI">AI Answers</button>'
            '<button id="empty" type="button" role="menuitem" title="Hides or shows items whose text was not collected, e.g. quizzes, exercises, discussions">Hide Empty Items</button>'
            '<button id="mKeys" type="button" role="menuitem" title="Lists every key of this page and what it does (?)">Keyboard Shortcuts</button>'
            '<button id="mHow" type="button" role="menuitem">How This Page Works</button><div class="msep" role="separator"></div>'
            '<button id="resetfile" type="button" role="menuitem" title="Removes everything this browser keeps for this reading file: settings for this file, palette choice, read marks, reading position, flags, word cards, text edits, list changes, sticky notes and the Scratchpad. The file itself does not change">Clear This File\'s Browser Data…</button></div>\n'
            '<div id="brprint" class="brprint" hidden><label>Orientation <select id="pdforient"><option value="portrait">Portrait</option><option value="landscape">Landscape</option></select></label>'
            '<label>Paper size <select id="pdfsize"><option value="A4">A4</option><option value="A5">A5</option></select></label>'
            '</div>\n')
    # ⚙ Settings is the settings module's panel (ayarlar-modulu); the page's own controls stay these elements, kept here until the
    # panel mounts them in its rows (custom rows): their ids, handlers and stored keys do not change
    brset = ('<div id="brset" hidden>'
             '<div class="brset" id="bs-pal"><div class="grp" id="palgrp"><span class="pgt" id="palL">Color Palettes</span><div id="palList" role="radiogroup" aria-labelledby="palL" title="Saves a change to the selected palette at once; it applies to every reading file that uses it"></div><div class="palbar"><button id="palAdd" type="button" aria-label="Add palette" title="Adds a copy of the selected palette: change only what you want">' + ic("plus") + '</button><button id="palDel" type="button" aria-label="Remove palette" title="Removes the selected palette after asking">' + ic("minus") + '</button><button id="palMore" type="button" aria-label="More" aria-haspopup="menu" aria-expanded="false" aria-controls="palMenu" title="Duplicates or renames the selected palette">' + ic("ellipsis") + '</button><div id="palMenu" role="menu" aria-label="More" hidden><button id="palDup" type="button" role="menuitem">Duplicate Palette</button><button id="palRen" type="button" role="menuitem">Rename…</button></div></div></div>'
              '<details id="palbox" class="box"><summary title="Changes the sentence and paragraph colors and the read-aloud highlight of the selected palette; a change is saved in it at once">Edit Colors</summary><div class="palin"><div class="spm-seg spm-seg3" id="palmode" role="radiogroup" aria-label="Palette"><button type="button" role="radio" data-k="light">Light Appearance</button><button type="button" role="radio" data-k="dark">Dark Appearance</button></div><div class="sws" id="sws" title="Changes the order when you drag a number (Alt+← → on a color); a switched-off color keeps its place and is skipped"></div>'
                            '<div id="pHi"><span class="pgt">Read-Aloud Highlight</span><label class="sel">Background color <input id="hiFill" type="color"></label><label class="sel">Opacity <span class="opr"><input id="hiOp" type="range" min="10" max="100" step="5" aria-label="Background opacity in percent"><output id="hiOpV" for="hiOp"></output></span></label><label class="sel">Border color <input id="hiFrame" type="color"></label><label class="sel">Border width <select id="hiW"><option value="1">1 px</option><option value="2">2 px</option><option value="3">3 px</option><option value="4">4 px</option></select></label><label class="sel">Border style <select id="hiS"><option value="solid">Solid</option><option value="dashed">Dashed</option><option value="dotted">Dotted</option><option value="none">None</option></select></label><label class="sel" title="Picks dark text on a light highlight, light text on a dark one (contrast at least 7:1)">Text color <select id="hiT"><option value="auto">Automatic</option><option value="custom">Custom</option></select></label><input id="hiTc" type="color" aria-label="Custom text color" hidden><label class="sel" title="Chooses how the highlight appears on the next sentence; only the sentence read moves, never when the device asks for reduced motion">Animation <select id="hiAn"><option value="fade">Fade In</option><option value="pulse">Pulse Once</option><option value="sweep">Underline Sweep</option><option value="wipe">Wipe</option><option value="glow">Glow</option><option value="none">None</option></select></label>'
              '</div></div></details></div>'
             '<div class="brset" id="bs-voice"><label class="spm-l" id="pVoiceL" for="pVoice">Voice</label><select id="pVoice"></select><button id="pVreset" class="spm-sb" type="button" aria-label="Reload the voice list" title="Reloads the voice list and brings back voices hidden after failing twice">↺</button></div>'
             '<div class="brset" id="bs-sleep"><span class="spm-l">Sleep Timer</span><div class="spm-seg spm-seg3" id="pSleep" role="radiogroup" aria-label="Sleep timer"><button type="button" role="radio" data-m="0" title="Keeps reading until you stop it">Off</button><button type="button" role="radio" data-m="15" title="Pauses reading after 15 minutes, at the end of a sentence; ▶ goes on from there">15 min</button><button type="button" role="radio" data-m="30" title="Pauses reading after 30 minutes, at the end of a sentence; ▶ goes on from there">30 min</button><button type="button" role="radio" data-m="end" title="Pauses reading at the end of the text being read; ▶ goes on with the next text">End of Text</button></div><span id="pSleepT" class="muted" role="status"></span></div>'
             '</div>\n')
    tools = brset + more + '</header>\n'
    player = ('<div id="player" role="region" aria-label="Read aloud player"><div id="pprog" role="slider" tabindex="0" aria-label="Position in the text" aria-valuemin="1" title="Goes to a sentence: click or tap on the line"><span id="pprogf"></span></div><div class="pr"><span class="tp">'
              '<button id="pPrev" class="tb" type="button" aria-label="Previous sentence" title="Goes back one sentence (←); ↑ goes back one paragraph">' + ic("prev") + '</button>'
              '<button id="pPlay" class="tb" type="button" aria-label="Play" title="Plays or pauses (Space bar while reading). After a pause, play goes on where it stopped, even after scrolling (a device voice repeats that sentence from its start). After Stop, or nothing read yet: from the sentence at the reading line. Key R reads from the reading line, Alt+click from a sentence.">' + ic("play") + '</button>'
              '<span id="pEnd" class="pend" hidden><span id="pEndT"></span> <button id="pAgain" type="button">' + ic("repeat") + ' <span>Read Again</span></button></span>'
              '<button id="pOther" class="tb" type="button" aria-label="Read the other column" title="Goes on reading in the other column (the other language) from the same sentence; while stopped, moves the reading place (X)">' + ic("swap") + '<span class="pol"></span></button>'
              '<button id="pNext" class="tb" type="button" aria-label="Next sentence" title="Goes forward one sentence (→); ↓ goes forward one paragraph">' + ic("next") + '</button>'
              '<button id="pStop" class="tb" type="button" aria-label="Stop" title="Stops reading; the next ▶ starts at the reading line (Esc)">' + ic("stop") + '</button>'
              '<button id="pFlag" class="tb" type="button" aria-label="Flag translation" title="Flags the sentence being read as badly translated; again to remove">⚑\uFE0E</button>'
              '<button id="pRep" type="button" hidden title="Opens the repeat settings; shows repeats done / repeats set while Repeat is on">' + ic("repeat") + '<span class="prn"></span></button>'
              '<button id="pFollow" type="button" hidden title="Scrolls the page along with the sentence being read again">Follow</button><button id="pSel" type="button" hidden title="Reads the selected text aloud (R)">Speak Selection</button><button id="pErr" type="button" hidden title="Shows the last read-aloud error; a click clears it"></button>'
              '<span id="pCount" class="pcount" aria-live="off"></span></span>'
              '<span class="rtg"><span class="rate"><span>Speed</span><button id="pRateM" class="sb" type="button" aria-label="Slower" title="Lowers the speed by 0.1 (key <)">−</button><input id="pRate" type="range" min="0.1" max="4" step="0.05" aria-label="Speed" title="Reads this language slower or faster, 0.1–4 (type a larger value in the box; keys < / >)"><button id="pRateP" class="sb" type="button" aria-label="Faster" title="Raises the speed by 0.1 (key >)">+</button><span class="val"><input id="pRateN" type="number" inputmode="decimal" min="0.01" step="any" aria-label="Speed value" title="Reads this language slower or faster; any value above 0 (browsers read at most about ×10)"><span class="unit">×</span></span></span>'
              '<button id="pSet" class="tb" type="button" aria-label="Audio settings" title="Opens voice, continuous reading, pause, repeat and sleep timer settings">' + ic("gear") + '</button></span></div></div>')
    # the Contents panel is the contents module's (icindekiler-modulu): its tree is read from this list; Translation Issues, Word
    # Cards, Keyboard Shortcuts and How This Page Works are its other views (these sections, mounted when shown)
    body = ('<a id="skip" class="skip" href="#main">Skip to Text</a><div class="wrap"><div id="brviews" hidden><ol id="toc">' + toc + '</ol>'
            '<section id="sv-flags" class="sv" hidden><p class="muted">Paragraphs flagged as badly translated in this file. Copy them and paste them to the AI to fix; a flag clears itself when the text changes.</p>'
            '<div class="lv"><button id="review" class="sw" type="button" role="switch" aria-checked="false" title="Flags a clicked or tapped sentence instead of reading it aloud; ⚑ in the player flags the sentence being read">Check translations</button>'
            '<button id="flagtext" type="button" title="Flags every paragraph of the text on screen">Flag This Text</button><button id="flagall" type="button" title="Flags every paragraph of the document">Flag All</button></div>'
            '<div class="lv"><button id="flag" type="button" title="Marks the selected paragraph, or the one at the reading line, as badly translated; again to remove (F)">Flag Translation</button>'
            '<button id="flagcopy" type="button" title="Copies every flagged paragraph in all languages; paste it to the AI to fix">Copy Flagged (0)</button><button id="flagclear" type="button">Remove All Flags</button></div>'
            '<div class="lv"><button id="flagapp" type="button" title="Opens Bilingual Reader on this Mac with the flagged paragraphs to translate them again; needs the app on this Mac">Retranslate in Bilingual Reader</button>'
            '<button id="flagsave" type="button" title="Saves a copy of this file with its flags inside; open it in Bilingual Reader on any Mac to translate them again">Save Copy with Flags…</button>'
            '<button id="checkapp" type="button" title="Opens Bilingual Reader on this Mac: a second engine checks the flagged paragraphs (nothing flagged: the whole file) and what it reports is translated again">Check in Bilingual Reader</button></div><ol id="flaglist"></ol>'
            '<details id="ckinfo" hidden><summary>Second-Engine Check</summary><p id="cksum" class="muted"></p><ol id="cklist"></ol></details>'
            '<h3 class="svh" data-ui>Edit Text</h3><p class="muted">Correct the original text: with Edit text on, a click on a sentence opens it; ⌘ click or ⇧ click (a tap on a touch screen) selects several to delete or merge at once. Bilingual Reader translates and voices only the changed sentences again.</p>'
            '<div class="lv"><button id="edit" class="sw" type="button" role="switch" aria-checked="false" title="Opens a clicked sentence of the original language for editing">Edit text</button></div><p id="edcount" class="muted"></p>'
            '<div class="lv"><button id="edapp" type="button" title="Opens Bilingual Reader on this Mac with the changes; it makes a new reading file">Apply in Bilingual Reader</button>'
            '<button id="edsave" type="button" title="Saves a copy of this file with the changes inside; open it in Bilingual Reader on any Mac to apply them">Save Copy with Changes…</button><button id="edclear" type="button">Discard Changes</button></div></section>'
            '</div><main id="main" tabindex="-1">' + main + '\n'
            + footer + '\n</main></div>'
            '<dialog id="edbox" aria-labelledby="edT"><h2 id="edT">Edit Sentence</h2><textarea id="edtext" rows="4" aria-labelledby="edT"></textarea>'
            '<ol id="edlist"></ol><p class="muted edone">Split at Cursor makes two sentences where the cursor is (a period is added when the first part has no end mark).</p>'
            '<div class="lv edmany"><button id="eddelall" type="button">Delete Selected</button><button id="edmergeall" type="button" title="Joins the selected sentences of one paragraph that follow each other">Merge Selected</button><button id="edcancel2" type="button">Cancel</button></div>'
            '<div class="lv edone"><button id="edok" type="button">Save</button>'
            '<button id="edsplit" type="button">Split at Cursor</button><button id="edmerge" type="button">Merge with Next</button><button id="eddel" type="button">Delete Sentence</button>'
            '<button id="edcancel" type="button">Cancel</button></div></dialog>'
            '<div id="edsel" hidden role="status"><span id="edseln"></span><button id="edselgo" type="button">Edit Selected…</button><button id="edselx" type="button">Clear Selection</button></div>')
    return head + bar + tools + body + player + audio + art + '<script>' + JS + '</script></body></html>'
