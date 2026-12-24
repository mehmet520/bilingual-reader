# HTML reading file: the shared look (CSS, JS, page frame) and Markdown block parsing.
# Used by build_reader.py (any text) and by the collection builder; both share the same interface.
# Interface decisions: the skill's README.
import base64, html, json, os, pathlib, re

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
    u = html.unescape(url).strip()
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


_WMARK = re.compile(r"\[[a-z]{2,3}(?::[A-Za-z0-9]+)?\]\s*")


def list_row(e, src, tgt, controls=""):
    """One row of every word list (ui-template.md 10.5): the dictionary form — the meaning (a term: its equivalent, its
    explanation in the text's language under it; an abbreviation: — its expansion; its translation), then the engine's example
    and its translation in an inner box, each line in its language's colour (as in the word box); controls on the right.
    The page's All Words / All Terms rows (wallRow) are the same."""
    esc, cl = html.escape, (lambda v: esc(_WMARK.sub("", v or "").strip()))
    col = lambda l: f' lang="{esc(l)}" style="color:var(--g-{esc(l[:2])},var(--fg))"' if l else ""
    k = e.get("k")
    if k == "abbr":
        # an abbreviation from another language: first its own expansion with a small language code, then the text's language, then
        # the translation; the same expansion is never written twice (ui-template.md 10.8)
        m, ex, al = cl(e.get("m")), cl(e.get("e")), e.get("al") or ""
        parts = [f'<span lang="{esc(al)}">{ex}</span> <span class="wal">({esc(al)})</span>'] if al and ex and ex.lower() != m.lower() else []
        parts.append(f'<span lang="{esc(src)}">{m}</span>')
        if e.get("t") and cl(e["t"]).lower() not in (m.lower(), ex.lower()):
            parts.append(f'<span lang="{esc(tgt)}">{cl(e["t"])}</span>')
        head = f'<b>{cl(e["w"])}</b> — ' + "; ".join(parts)
    else:
        term = k == "term" and e.get("t")
        head = f'<b>{cl(e.get("l") or e["w"])}</b> — <span lang="{esc(tgt)}">{cl(e["t"] if term else e["m"])}</span>'
    out = f'<div class="wl1">{head}</div>'
    if k == "term" and e.get("t"):
        out += f'<div class="wle" lang="{esc(src)}">{cl(e["m"])}</div>'
    if e.get("x"):
        out += f'<div class="wex"><i{col(src)}>{cl(e["x"])}</i>' + (f'<span class="wxt"{col(tgt)}>{cl(e["xt"])}</span>' if e.get("xt") else "") + "</div>"
    return f'<div class="wlt" translate="no">{out}</div>{controls}'


def word_list(words, prefix, ident, kinds=("term", "word")):
    """The "Words and Terms" section at the end of a section's last text (an appendix; the contents list it after its texts): the
    words and terms of buildinfo "words" whose paragraph key starts with prefix ("a0-": section 0), terms first, then words, each in
    text order; kinds=("abbr",) makes the section's "Abbreviations" list the same way. One list per section, not per text: a web
    article's subheadings are texts too. Rows: list_row; ↩ goes to the word's sentence, + adds it to Word Cards. "" when none."""
    kd = lambda e: e.get("k") if e.get("k") in ("term", "abbr") else "word"
    items = [(k, e) for k, v in ((words or {}).get("items") or {}).items() if k.startswith(prefix) for e in v
             if isinstance(e, dict) and e.get("w") and e.get("m") and kd(e) in kinds]
    if not items:
        return ""
    esc = html.escape
    tgt = (words or {}).get("lang") or ""
    src = (words or {}).get("src") or ""
    btn = ('<span class="wlb"><button type="button" class="wgo" aria-label="Go to the sentence" title="Go to the sentence">↩</button>'
           '<button type="button" class="wplus" aria-label="Add to word cards" title="Add to word cards">+</button></span>')
    groups = [(h, [x for x in items if kd(x[1]) == k_]) for k_, h in (("term", "Terms"), ("word", "Words"), ("abbr", "Abbreviations")) if k_ in kinds]
    groups = [g for g in groups if g[1]]
    body = "".join((f'<p class="wlh">{h}</p>' if len(groups) > 1 else "") + '<ul>' + "".join(
        f'<li data-k="{esc(k)}" data-w="{esc(e["w"])}">' + list_row(e, src, tgt, btn) + "</li>" for k, e in g) + "</ul>" for h, g in groups)
    title = "Abbreviations" if kinds == ("abbr",) else "Words and Terms"
    return (f'<details class="wlist" id="{esc(ident)}" open><summary>{title} <span class="wln">({len(items)})</span>'
            f'</summary>{body}</details>')


def all_lists(words):
    """All Words / All Terms at the end of the file: two buttons, each opening its ranked candidate list (filled and edited by the
    page). [] when the page has no word meanings; else (html, [(anchor, label)] for the contents)"""
    if not (words or {}).get("items"):
        return "", []
    kinds = [("word", "All Words")] + ([("term", "All Terms")] if any(e.get("k") == "term" for g in ("items", "more")
                                                                      for v in (words.get(g) or {}).values() for e in v) else [])
    btns = "".join(f'<button type="button" class="wallbtn" data-kind="{k}" aria-expanded="false" aria-controls="wall-{k}-p"><span>{n}</span> '
                   f'<span class="wln" id="wall-{k}-n"></span></button>' for k, n in kinds)
    pans = "".join(f'<div class="wpan" id="wall-{k}-p" hidden><h3 id="wall-{k}" data-ui>{n}</h3><p class="whelp">The list is ranked, the ones marked in the text first. × removes an entry, '
                   f'dragging ≡ or ⌥↑ ⌥↓ changes the order and Undo takes back each change in turn. Apply in Bilingual Reader makes the reading file again in this order.</p>'
                   f'<button type="button" class="wundo" id="wall-{k}-u" hidden>Undo</button><button type="button" class="wallapp" '
                   f'onclick="document.getElementById(\'edapp\').click()">Apply in Bilingual Reader</button>'
                   f'<ol id="wall-{k}-l" data-kind="{k}" translate="no"></ol></div>' for k, n in kinds)
    return f'<div class="wall"><div class="wallb">{btns}</div>{pans}</div>', [(f"wall-{k}", n) for k, n in kinds]


def paragraphs(parts):
    return "\n".join(f'<p data-p="{i}">' + glosses(html.escape(p)) + "</p>" for i, p in enumerate(parts))



CSS = """
@layer base,sizes,touch,te;
@layer base{
/* Quote box: the border on the side where the text starts (right in Arabic) */
.v blockquote{margin:.9em 0;padding:.45em .9em;background:var(--side);border-inline-start:3px solid var(--accent);border-radius:4px}
.v blockquote p{margin:0}
/* Side by side alignment: Arabic text is 1.3 times larger, so gaps between blocks given in em grew too and
   added up to ~5 px per paragraph (in a long document all 962 pairs shifted, up to 611 px). The gap is tied to the base text size and line height
   (main p: 1em x --ls); tied to the text size alone it still shifted with a line height above 1 */
.v[lang="ar"] p{margin-block:calc(var(--fs,17px)*var(--ls,1))}.v[lang="ar"] ul,.v[lang="ar"] ol{margin-block:var(--fs,17px)}.v[lang="ar"] li{margin-block:calc(.2*var(--fs,17px)*var(--ls,1))}
article.sbs>.v:not([lang="ar"]) [data-p]{padding-top:var(--bt,0px)}
.v .ln>.s{display:block}.v .ln>.s>br{display:none}
.v[lang="ar"] blockquote{margin-block:calc(.9*var(--fs,17px));padding-block:calc(.45*var(--fs,17px))}.v[lang="ar"] blockquote p{margin:0}
/* Circled number (①-⑳): the character stays in the text (copying, translating back), its look is drawn per language; circle --c, digit --d
   (multiples of the text size): in Arabic a smaller circle and a slightly smaller digit; in Turkish both slightly larger */
.cn{position:relative;-webkit-text-fill-color:transparent;--c:1.15;--d:.72;margin-inline:.08em .14em}
[lang="ar"] .cn{--c:.85;--d:.5}
.cn::before{content:attr(data-n);-webkit-text-fill-color:currentColor;position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);font-size:calc(var(--d)*1em);width:calc(var(--c)/var(--d)*1em);height:calc(var(--c)/var(--d)*1em);box-sizing:border-box;border:calc(.07em/var(--d)) solid currentColor;border-radius:50%;display:flex;align-items:center;justify-content:center;line-height:1;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;direction:ltr}
/* One-language file: no second language, layout, language buttons, ⇄ or Both languages */
body.one-lang :is(#twobox,#pOther,.tabs,.tabs2),body.one-lang label:has(#pBoth){display:none}
/* Themes: Appearance Light / Dark / System; each appearance remembers its own theme (default light Ivory, dark Night). The colours are
   the shared theme set of the arayuz-tasarimi skill (assets/theme-editor/themes.css, inlined by theme_head() as <style id="te-themes">
   with this page's selector :root[data-theme="…"]); this page maps two names once: --bg is the page (--paper), --fg the text (--ink);
   --side panel and button fill, --code group box, --line divider (3:1), --outline control border (4.5:1), --accent, --link, --muted
   come from the set under their own names. The reader edits a theme with ✎ (Edit Theme, the module's editor, reader profile). */
/* corner radii shared by every control (ÖNERİ-265) */
:root{--r-s:6px;--r-m:8px;--r-l:10px;--r-xl:12px;
 /* type scale: the app's macOS text styles (caption 11, callout 12, body 13, title3 15, title2 17, title1 22, large title 26) and the
    page's own steps (14 and 16 for touch-size control text, 16 keeps iPhone from zooming into a field; 18 sub-headings and panel
    titles, 20 and 24 symbol glyphs, 21 a text's title) */
 --fs-caption:11px;--fs-callout:12px;--fs-body:13px;--fs-ui-m:14px;--fs-title3:15px;--fs-ui-l:16px;--fs-title2:17px;--fs-heading:18px;
 --fs-icon:20px;--fs-text-title:21px;--fs-title1:22px;--fs-glyph:24px;--fs-large-title:26px;
 /* control heights: small 32, medium 36; hit areas 44 (Apple HIG minimum) and 48 (a touch row); the app's 24 is --ctl-h (layer sizes) */
 --ctl-s:32px;--ctl-m:36px;--hit:44px;--hit-l:48px}
:root{--c0:#c6e6e1;--c1:#f5cba3;--c2:#d9f2df;--c3:#ffcccc;--c4:#cceeff;--c5:#e5d8bd;--c6:#cdebc6;--c7:#fce1e8;--c8:#c6dbe6;--c9:#fde3cc;--c10:#ccddaa;--c11:#fbe4f8;--g-en:#5b3985;--g-de:#12471b;--g-tr:#802e41;--hl:#f4ce14;--hlmark:#6f5d05;--err:#88281f;--spfa:30%;--bg:var(--paper);--fg:var(--ink)}
@media (prefers-color-scheme:dark){:root:not([data-theme]){--c0:#39413f;--c1:#483e34;--c2:#3b413c;--c3:#493d3c;--c4:#394145;--c5:#423f38;--c6:#3a4238;--c7:#443e3f;--c8:#3b4043;--c9:#443f38;--c10:#3d4134;--c11:#433e42;--g-en:#dac6f5;--g-de:#99e6a6;--g-tr:#f1c3cb;--hlmark:var(--hl);--err:#f1c4bf;color-scheme:dark}}
:root:is([data-theme="night"],[data-theme="quiet"],[data-theme="gray"],[data-theme="slate"],[data-theme="calm"],[data-theme="focus"],[data-theme="ocean"],[data-theme="forest"]){--c0:#39413f;--c1:#483e34;--c2:#3b413c;--c3:#493d3c;--c4:#394145;--c5:#423f38;--c6:#3a4238;--c7:#443e3f;--c8:#3b4043;--c9:#443f38;--c10:#3d4134;--c11:#433e42;--g-en:#dac6f5;--g-de:#99e6a6;--g-tr:#f1c3cb;--hlmark:var(--hl);--err:#f1c4bf;color-scheme:dark}
:root[data-theme="slate"]{--spfa:29%;}
:root[data-theme="calm"]{--gearfg:#ffffff;--spfa:13%;}
:root[data-theme="gray"]{--spfa:20%;}
:root[data-theme="quiet"]{--gearfg:#ffffff;}
*{box-sizing:border-box}
/* scroll-margin instead of scroll-padding: scroll-padding on html scrolled the page when the list in the top bar got focus */
section,article{scroll-margin-top:calc(var(--hh,56px) - 12px)}body.single article,.pager,.pager button{scroll-margin-top:calc(var(--hh,56px) + 8px)}
body{margin:0;background:var(--bg);color:var(--fg);font:var(--fs,17px)/calc(1.65*var(--ls,1)) -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}
header{position:sticky;top:0;z-index:5;display:flex;gap:8px;align-items:center;padding:8px 12px;background:var(--bg);border-bottom:1px solid var(--line)}
/* One line, the common layout: side panel (contents) on the left, file name in the middle, ⚙ settings menu on the right */
header strong{flex:1 1 0;min-width:0;text-align:center;line-height:1.2;overflow:hidden;overflow-wrap:anywhere}header.multi{padding-top:4px;padding-bottom:4px}
#navbtn{display:flex;align-items:center;justify-content:center;min-width:48px;min-height:var(--hit-l);padding:6px}#navbtn svg{display:block;width:26px;height:21px}
#menubtn{font-size:var(--fs-large-title);font-weight:700;line-height:1;min-width:48px;min-height:var(--hit-l);padding:4px 10px}button#menubtn[aria-expanded="true"]{background:var(--line)}
#tools{display:none;position:absolute;right:8px;top:calc(100% + 4px);flex-direction:column;align-items:stretch;gap:7px;width:min(360px,calc(100vw - 16px));max-height:calc(100vh - var(--hh,53px) - 16px);max-height:calc(100dvh - var(--hh,53px) - 16px);overflow:auto;padding:0 12px 12px;background:var(--bg);border:1px solid var(--line);border-radius:var(--r-l);box-shadow:0 6px 20px rgba(0,0,0,.18);z-index:9}
body.tools-open #tools{display:flex}
/* With the player open the menu stays above the player and ends above it: the top bar's layer (5) is put above the player's (8) */
body.tools-open header{z-index:10}body.player #tools{max-height:calc(100vh - var(--hh,53px) - var(--ph,64px) - 16px);max-height:calc(100dvh - var(--hh,53px) - var(--ph,64px) - 16px)}
#tools .grp{display:flex;flex-direction:column;gap:7px;padding-top:8px;border-top:1px solid var(--line)}
label.sel,.row2{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:var(--fs-title3);color:var(--muted)}label.sel select{flex:0 1 62%}
/* Value box: the unit (px, ×, s) inside the value's box; − / + buttons apart from the value and in the same column on every row */
.row2 .ctl{display:grid;grid-template-columns:48px 104px 48px;gap:10px;align-items:center}
.val{display:inline-flex;align-items:center;min-height:var(--hit-l);padding:0 10px 0 4px;border:1px solid var(--line);border-radius:var(--r-s);background:var(--bg)}.val:focus-within{outline:2px solid var(--accent);outline-offset:1px}
.val input{flex:1 1 auto;width:3em;min-width:0;border:0!important;outline:0;background:transparent!important;color:var(--fg);font:inherit;font-size:var(--fs-ui-l);text-align:right;padding:0 4px!important;min-height:var(--hit);box-shadow:none}
.val .unit{color:var(--muted);font-size:var(--fs-title3);-webkit-user-select:none;user-select:none}:is(#player,#pset) .val{min-width:5.2em}:is(#player,#pset) .rate,:is(#player,#pset) .pg{gap:10px}
#two[aria-pressed="true"]{background:var(--accent);color:var(--bg);border-color:var(--accent)}#tools .twoon{display:none}body.two #tools .twoon{display:flex}
#tools button,#tools summary{text-align:left}
#tools #flagbox .boxb{display:flex;flex-direction:column;gap:7px;padding-top:7px}#flagbox summary::-webkit-details-marker{display:none}#flagbox summary::after{content:" ▸"}#flagbox[open] summary::after{content:" ▾"}
#tools #pdf .menu{position:static;box-shadow:none;margin:0;padding:6px 0 0;min-width:0;background:transparent;border:0}
/* Opening group (two languages, PDF): its button and options in one box with its own background */
#tools .box{display:flex;flex-direction:column;gap:7px;border:1px solid transparent;border-radius:var(--r-m)}#tools details.box{display:block}
body.two #twobox,#tools details.box[open]{background:var(--code);border-color:var(--line);padding:8px;box-shadow:0 1px 4px rgba(0,0,0,.12)}#tools .keys{white-space:normal;line-height:1.5}#tools .boxh{font-size:.85em;font-weight:600}
#tools input[type=search]{width:100%;box-sizing:border-box}
/* Buttons are not selectable like text: clicking several times selected text and distracted */
header button,header summary,header label,header .keys,header strong{-webkit-user-select:none;user-select:none}
header input{padding:6px 10px;border:1px solid var(--line);border-radius:var(--r-s);background:var(--bg);color:var(--fg);font:inherit;font-size:var(--fs-ui-l)}
header button,header select{padding:6px 10px;border:1px solid var(--line);border-radius:var(--r-s);background:var(--side);color:var(--fg);font:inherit;font-size:var(--fs-ui-m);cursor:pointer}
.wrap{display:grid;grid-template-columns:320px minmax(0,1fr)}
nav{position:sticky;top:var(--hh,53px);height:calc(100vh - var(--hh,53px));height:calc(100dvh - var(--hh,53px));overflow:auto;padding:0 12px 96px;background:var(--side);border-right:1px solid var(--line);font-size:var(--fs-title2);line-height:1.35}
nav ol{list-style:none;margin:0;padding:0}nav li{margin:0}nav .mod>.mh{width:100%;border:0;font:inherit;line-height:inherit;text-align:left}nav .mod>:is(a,.mh){display:flex;margin:14px 0 4px;font-weight:700;color:var(--fg)}
nav a{color:var(--fg);text-decoration:none;display:flex;align-items:center;min-height:var(--hit-l);padding:10px 10px;border-radius:var(--r-s)}nav li li+li>a{border-top:1px solid var(--line)}nav a:is(:hover,:focus-visible){background:var(--code)}
nav li.t-ungradedAssignment a,nav li.t-staffGraded a,nav li.t-coach a{color:var(--muted)}
main{padding:16px 32px 80px;max-width:860px}
/* Side by side: two languages in two columns, the title and language buttons above both */
body.sbs main{max-width:1500px}
article.sbs{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);column-gap:28px}
article.sbs>h3{grid-column:1/-1}article.sbs>.tabs{grid-column:1;grid-row:2}.tabs.tabs2{display:none}article.sbs>.tabs.tabs2{display:flex;grid-column:2;grid-row:2;padding-left:21px}article.sbs>.v.on{grid-column:1;grid-row:3}article.sbs>.v.side{display:block;grid-column:2;grid-row:3;border-left:1px solid var(--line);padding-left:20px}
/* Progress bar and contents: the text being read is highlighted, texts read are marked, modules fold */
#prog{position:fixed;left:0;top:0;height:3px;width:0;background:var(--hlmark);z-index:7}
/* The hidden top bar is also invisible: otherwise the browser scrolled the page to its list when it got focus */
header{transition:transform .2s,visibility 0s}body.hdr-hidden header{transform:translateY(-100%);visibility:hidden;transition:transform .2s,visibility 0s .2s}
button[aria-pressed="false"]#pin{opacity:.5}button#menubtn[aria-expanded="true"]{background:var(--line)}
body.nonav .wrap{grid-template-columns:minmax(0,1fr)}body.nonav nav{display:none}
/* Opened by hand at a width where the panel is closed by default, it opens over the text; side by side columns do not narrow */
body.navover .wrap{grid-template-columns:minmax(0,1fr)}body.navover nav{position:fixed;top:var(--hh,53px);left:0;bottom:0;height:auto;width:min(340px,86vw);z-index:7;box-shadow:4px 0 18px rgba(0,0,0,.18)}
@media (min-width:700px) and (max-width:1199px){body.sbs article.sbs>.v.side,body.sbs article.sbs>.tabs2{padding-left:9px}}
#pdf{position:relative}#pdf summary,#flagbox summary{list-style:none;padding:6px 10px;border:1px solid var(--line);border-radius:var(--r-s);background:var(--side);font-size:var(--fs-ui-m);cursor:pointer}
#pdf .menu{position:absolute;left:0;top:110%;max-width:calc(100vw - 16px);display:flex;flex-direction:column;gap:2px;min-width:220px;padding:6px;background:var(--bg);border:1px solid var(--line);border-radius:var(--r-m);box-shadow:0 4px 14px rgba(0,0,0,.15);z-index:9}
#pdf .menu a,#pdf .menu button{display:block;text-align:left;padding:5px 8px;border-radius:5px;font-size:var(--fs-ui-m);color:var(--fg);text-decoration:none;border:0;background:none;cursor:pointer}
#pdf .menu a:hover,#pdf .menu button:hover{background:var(--code)}#pdf .menu #savepdf,#tools #pdf .menu #savepdf{margin-top:6px;padding:7px 10px;text-align:center;font-weight:600;background:var(--accent);color:var(--bg);border:1px solid var(--accent);border-radius:var(--r-s);box-shadow:0 2px 5px rgba(0,0,0,.3)}#pdf .menu #savepdf:hover{filter:brightness(1.1)}#pdf .menu #savenoaud{margin-top:6px;padding:6px 10px;text-align:center;border:1px solid var(--line);border-radius:var(--r-s)}#pdf .menu #savenoaud[hidden]{display:none}#pdf .menu #savepdf:active{box-shadow:0 1px 2px rgba(0,0,0,.3);transform:translateY(1px)}#pdf .menu label{display:flex;justify-content:space-between;gap:10px;align-items:center;padding:4px 8px;font-size:var(--fs-ui-m)}#pdf .menu select{font:inherit;font-size:var(--fs-ui-m)}
/* Contents: the text being read has a light yellow background and a yellow line; module titles a green band; texts read ✓ */
nav a.cur{background:color-mix(in srgb,var(--hl) 28%,transparent);box-shadow:inset 3px 0 0 var(--hlmark);font-weight:600}
nav a.read::after{content:" ✓";color:var(--accent);font-weight:700}
nav .mod>:is(a,.mh){background:var(--accent);color:var(--bg)!important;border-radius:var(--r-m);padding:12px 56px 12px 14px;cursor:pointer}nav .mod>:is(a,.mh):hover{background:var(--accent);opacity:.9}
.readrow{display:flex;align-items:center;gap:10px;margin:10px 0 0}.readst{display:none;color:var(--accent);font-size:var(--fs-body);font-weight:600}.readrow.on .readst{display:inline}
.readbtn{margin:0;min-height:var(--hit);padding:6px 16px;border:1px solid var(--line);border-radius:22px;background:transparent;color:var(--muted);font-size:var(--fs-title3);cursor:pointer}
article.sbs>.readrow{grid-column:1/-1}
/* Under each other: the second language under each paragraph (each sentence in sentence mode), indented and slightly smaller */
.ilc{display:block;margin:-.4em 0 1em;padding-left:12px;border-left:3px solid var(--line);font-size:.92em}
/* Arabic: right to left, the system font (Mac/iOS Geeza Pro; equivalents on Windows, Android), its own size */
:not(html)[lang="ar"]{direction:rtl;font-family:"Amiri","Geeza Pro","Noto Naskh Arabic","Traditional Arabic","Arabic Typesetting","Segoe UI",serif;font-size:var(--fs-ar,calc(var(--fs,17px)*1.3));line-height:1.9}
[lang="ar"] .ilc:not([lang="ar"]){direction:ltr;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;font-size:calc(var(--fs,17px)*.92);line-height:calc(1.65*var(--ls,1))}
.ilc[lang="ar"]{padding-left:0;padding-right:12px;border-left:0;border-right:3px solid var(--line)}li.ilc{list-style:none;margin-left:-12px}
/* A block or sentence in another language in the source (meta.json block_langs): sentence in italics; an Arabic run of 4 words or more on its own line */
span.ol{font-style:italic}span[lang="ar"].arl{display:block;margin:.3em 0}
.v[lang="ar"] [data-p][lang]:not([lang="ar"]),[lang="ar"] span.ol{direction:ltr;unicode-bidi:isolate;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;font-size:var(--fs,17px);line-height:calc(1.65*var(--ls,1))}
article.il-s .v.on .sm>.s{display:block}article.il-s .v.on .sm>.s.ilc{margin:.15em 0 .6em}
/* Pastel background: the paragraph or sentence with the same number has the same colour in every language and layout */
[data-c="0"]{--cbg:var(--c0)}[data-c="1"]{--cbg:var(--c1)}[data-c="2"]{--cbg:var(--c2)}[data-c="3"]{--cbg:var(--c3)}[data-c="4"]{--cbg:var(--c4)}[data-c="5"]{--cbg:var(--c5)}[data-c="6"]{--cbg:var(--c6)}[data-c="7"]{--cbg:var(--c7)}[data-c="8"]{--cbg:var(--c8)}[data-c="9"]{--cbg:var(--c9)}[data-c="10"]{--cbg:var(--c10)}[data-c="11"]{--cbg:var(--c11)}
body.col-p :is(.v,.cell) [data-p][data-c],body.col-p :is(.v,.cell) .ilc:not(.s)[data-c],body.col-s :is(.v,.cell) .sm>.s[data-c],body.col-s :is(.v,.cell) .s.ilc[data-c],body.col-s :is(.v,.cell) [data-p][data-c]:not(.sm),body.col-s :is(.v,.cell) .ilc:not(.s):not(.sm)[data-c]{background:var(--cbg);box-shadow:0 0 0 3px var(--cbg);border-radius:3px;-webkit-box-decoration-break:clone;box-decoration-break:clone;-webkit-print-color-adjust:exact;print-color-adjust:exact}
nav .mod{position:relative}nav .fold{position:absolute;right:0;top:0;z-index:2;width:56px;height:var(--hit-l);display:flex;align-items:center;justify-content:center;border:0;background:none;color:var(--bg);cursor:pointer;padding:0}nav .fold svg{width:22px;height:22px;transition:transform .2s}nav .mod.folded .fold svg{transform:rotate(180deg)}@media (prefers-reduced-motion:reduce){nav .fold svg{transition:none}}
nav .mod.folded>ol{display:none}
/* Module title a coloured band, lesson title coloured text and a left line */
:is(h1,h2.modh){font-size:var(--fs-large-title);margin:40px 0 8px;padding:10px 16px;border-radius:var(--r-m);background:var(--accent);color:var(--bg)}
h2.lesson{font-size:var(--fs-title3);text-transform:uppercase;letter-spacing:.06em;color:var(--accent);margin:32px 0 0;padding:4px 10px;border-left:4px solid var(--hl);background:var(--side)}
.wlist{margin:16px 0 4px;border-top:1px solid var(--line);padding-top:4px}.wlist>summary{cursor:pointer;font-weight:600;color:var(--accent);min-height:var(--hit);display:flex;align-items:center;gap:6px}.wlist>summary{list-style:none}.wlist>summary::-webkit-details-marker{display:none}.wlist>summary::before{content:"›";display:inline-block;width:1em;font-size:1.25em;transition:transform .15s}.wlist[open]>summary::before{transform:rotate(90deg)}.wlist .wln{color:var(--muted);font-weight:400}.wlist .wlh{margin:10px 0 2px;color:var(--muted);font-weight:600;font-size:.92em}.wlist ul{list-style:none;margin:0;padding:0}.wlist li{display:flex;align-items:center;gap:8px;padding:2px 0;border-bottom:1px solid var(--line)}.wall{margin:18px 0 6px;border-top:1px solid var(--line);padding-top:8px}.wall .wallb{display:flex;flex-wrap:wrap;gap:8px}.wall .wallbtn{min-height:var(--hit);padding:6px 14px;border:1px solid var(--line);border-radius:22px;background:transparent;color:var(--fg);font:inherit;cursor:pointer}.wall .wallbtn[aria-expanded="true"]{background:var(--code)}.wall .wpan{margin-top:10px}.wall .wpan h3{font-size:1em;margin:6px 0}.wall .whelp{color:var(--muted);font-size:.88em;margin:2px 0 8px}article.sbs>.wall{grid-column:1/-1}.wall ol{margin:0;padding:0;list-style:none;counter-reset:wr;max-width:68ch}.wall ol li{break-inside:avoid;display:flex;align-items:flex-start;gap:6px;padding:6px 0;border-bottom:1px solid var(--line);cursor:grab;counter-increment:wr}.wall ol li::before{content:counter(wr) ".";min-width:2em;text-align:right;color:var(--muted);font-variant-numeric:tabular-nums}.wall ol li:focus-visible{outline:2px solid var(--accent);outline-offset:1px}.wall ol li.won .wlt b{color:var(--accent)}.wall ol li.wdrag{opacity:.5}.wall .wgrip{color:var(--muted);cursor:grab}.wall .wlt{flex:1;min-width:0}/* × removes a row (undoable: neutral, no red, no trash; ui-template.md 10.2): a small bordered button, stronger on hover and focus */
.wall .wdel{min-width:28px;min-height:28px;padding:0 6px;border:1px solid var(--outline);border-radius:var(--r-s);background:transparent;color:var(--muted);font-size:var(--fs-title3);line-height:1;cursor:pointer;align-self:flex-start}
.wall .wdel:is(:hover,:focus-visible){color:var(--fg);background:var(--code);border-color:var(--fg)}.wall .wundo,.wall .wallapp{min-height:var(--ctl-m);padding:4px 12px;border:1px solid var(--line);border-radius:var(--r-m);background:transparent;color:var(--fg);font:inherit;cursor:pointer;margin:0 8px 8px 0}.wall .wallapp{background:var(--accent);border-color:var(--accent);color:var(--bg);font-weight:600}.wall .wallapp:disabled{background:transparent;color:var(--muted);border-color:var(--outline);font-weight:400}@media print{.wall .wallb,.wall .wdel,.wall .wgrip,.wall .wundo,.wall .wallapp{display:none}}.wlist .wlt{flex:1;min-width:0}.wlist .wl2{font-size:.88em;color:var(--muted);margin-top:1px}.wlist .wl2:empty{display:none}.wlist .wl3{font-size:.88em;margin-top:2px}.wlist .wl2 mark{background:none;color:var(--fg);font-weight:600}.wlist .wlb{display:flex;gap:6px}.wlist button{min-width:44px;min-height:var(--hit);border:1px solid var(--line);border-radius:var(--r-m);background:transparent;color:var(--fg);font-size:var(--fs-title2);cursor:pointer}.wlist button:is(:hover,:focus-visible){background:var(--code)}article.sbs>.wlist{grid-column:1/-1}nav li.wl>a{padding-left:26px;font-size:.92em;color:var(--muted)}
@media (max-width:560px){.wlist li{flex-wrap:wrap;padding:6px 0}.wlist .wlt{flex-basis:100%}.wlist .wlb{margin-left:auto}}
@media print{.wlist .wlb{display:none}.wlist>summary{min-height:0;list-style:none}.wlist li{break-inside:avoid}}
/* One list component (the user, 24.12.2026; ui-template.md 10.5) for Words and Terms, Abbreviations, All Words and All Terms: one
   column at every width, a thin line between rows, the same row (list_row / wallRow); All Words / All Terms add the number, ≡ and × */
.wlist ul{max-width:68ch}
.wex{margin:6px 0 2px;padding:6px 9px;background:var(--bg);border:1px solid var(--line);border-radius:var(--r-m);line-height:1.4}.wex i{display:block}
.wlist .wle{display:block;color:var(--muted);font-size:.88em;margin-top:2px}
.wall ol li::before{line-height:inherit}.wall .wgrip,.wall .wdel{flex:none}.wall ol li .wlt{max-width:none}
article{padding:6px 0 18px;border-bottom:1px dashed var(--line)}article>:is(h2,h3){font-size:var(--fs-text-title);margin:22px 0 8px;padding-bottom:4px;color:var(--accent);border-bottom:2px solid var(--line)}
/* Headings inside a text: the same look in every text */
:is(h3,h4,h5,h6).sub{margin:20px 0 6px;padding:1px 0 1px 10px;border-left:3px solid var(--hl);color:var(--accent)}:is(h4.sub:not([data-s]),.sub[data-s="4"]){font-size:var(--fs-heading)}:is(h5.sub:not([data-s]),h4.sub[data-h="3"]:not([data-s]),.sub[data-s="5"],.sub[data-s="4"][data-h="3"]){font-size:var(--fs-ui-l)}:is(h6.sub:not([data-s]),h5.sub[data-h="4"]:not([data-s]),.sub[data-s="6"],.sub[data-s="5"][data-h="4"]){font-size:var(--fs-title3)}
article.empty h3{font-size:var(--fs-ui-l);color:var(--muted);margin:10px 0 0}article.empty p{margin:2px 0;font-size:var(--fs-ui-m)}
.tag{display:inline-block;font-size:var(--fs-caption);font-weight:700;text-transform:uppercase;letter-spacing:.05em;padding:1px 6px;border-radius:4px;background:var(--side);color:var(--fg);vertical-align:middle}
.src{font-size:var(--fs-title3);text-decoration:none;color:var(--muted)}
/* Links in another colour than headings (blue), underlined */
a{color:var(--link)}
pre{background:var(--code);padding:10px 12px;border-radius:var(--r-s);overflow:auto;font-size:var(--fs-ui-m)}code{background:var(--code);padding:0 3px;border-radius:3px;font-size:.92em}pre code{padding:0}
.muted{color:var(--muted)}
/* A term in another language in parentheses: italic, small, each language in its own colour */
.gl{font-style:italic;font-size:.9em;color:var(--muted);cursor:help}.gl [lang=en]{color:var(--g-en)}.gl [lang=de]{color:var(--g-de)}.gl [lang=tr]{color:var(--g-tr)}
.tabs{display:flex;gap:6px;flex-wrap:wrap;margin:4px 0 8px}.tabs button{min-height:var(--hit);padding:6px 16px;border:1px solid var(--line);border-radius:22px;background:transparent;color:var(--fg);font-size:var(--fs-title3);cursor:pointer}
.tabs button:is([aria-pressed="true"],[aria-checked="true"]){background:var(--accent);color:var(--bg);border-color:var(--accent)}
.v{display:none}.v.on{display:block}
html{overflow-anchor:none}
/* empty space at the end of the page so the browser does not clip scrolling when the text gets shorter (the reading line is at 1/3 of the screen; one screen high so it is not clipped either after going to the last article and changing the language) */
main::after{content:'';display:block;height:100vh;height:100dvh}
/* Line height factor (--ls): line height, paragraph and list gaps grow together */
main p{margin-block:calc(1em*var(--ls,1))}main li{margin-block:calc(.2em*var(--ls,1))}
.keys{font-size:var(--fs-body);letter-spacing:.05em;cursor:help}
@keyframes flash{from{background:var(--hl);color:#000}to{background:transparent}}.flash{animation:flash 1.6s ease-out}
mark{background:var(--hl);color:#000}
.hidden{display:none!important}
/* View Single page: only the text being read is on screen (with module and lesson title); hidden on screen only. Follows the
   "This text / All texts" choice in the print PDF box (@media print: body.pr-one .pr-off) */
@media screen{body.single .sp-off{display:none!important}}
.pager{display:none;align-items:center;justify-content:space-between;gap:8px;margin:10px 0;grid-column:1/-1}body.single .pager{display:flex}
.pager button{min-height:var(--hit-l);padding:8px 18px;border:1px solid var(--line);border-radius:var(--r-m);background:var(--side);color:var(--fg);font:inherit;font-size:var(--fs-ui-l);cursor:pointer}.pager button:disabled{opacity:.4;cursor:default}.pager .pgn{color:var(--muted);font-size:var(--fs-body)}
/* With read-aloud on a sentence can be clicked; the block being read has a frame. The wrong-translation flag at the start of a paragraph (not in print) */
body.tts main .v [data-p],body.tts main .ilc{cursor:pointer}.speaking{position:relative;z-index:1;outline:var(--spw,2px) var(--sps,solid) var(--spb,var(--hlmark,var(--hl)));outline-offset:0;color:var(--spt,inherit);-webkit-box-decoration-break:clone;box-decoration-break:clone;border-radius:3px;background:linear-gradient(var(--spf,color-mix(in srgb,var(--hl) var(--spfa,30%),transparent)),var(--spf,color-mix(in srgb,var(--hl) var(--spfa,30%),transparent))) var(--bg)}
/* Read-aloud player: a fixed bar at the bottom, thumb-sized buttons (44 px); while open the text gets space below of its own height (--ph).
   The sentence being read has a yellow background and a frame, its counterpart in the second language light yellow (.speaking2). */
.speaking2{outline:var(--spw,2px) var(--sps,solid) var(--spb,var(--hlmark,var(--hl)));outline-offset:0;color:var(--spt2,inherit);background:linear-gradient(var(--spf2,color-mix(in srgb,var(--hl) calc(var(--spfa,30%)*.55),transparent)),var(--spf2,color-mix(in srgb,var(--hl) calc(var(--spfa,30%)*.55),transparent))) var(--bg);border-radius:3px}
/* The highlight of the sentence being read fills the line height, no gap stays between lines (as in Arabic).
   The Arabic font's own height fills the line already (43 / 42 px); Latin text had 20 / 28 px: padding (1.65 x line height - 1.18) / 2 em */
.v:not([lang="ar"]) span:is(.speaking,.speaking2){padding-block:max(0px,calc((1.65*var(--ls,1) - 1.18)*.5em))}
/* The space at the start and end of the sentence is highlighted too; a negative margin keeps the layout in place */
span:is(.speaking,.speaking2){padding-inline:.22em;margin-inline:-.22em}
@keyframes hlIn{from{opacity:0}to{opacity:1}}/* the fill appears at once (opaque, with the text colour that goes on it: never dark text on a dark sentence colour mid-fade); only the frame animates */
.hlf:not(.hlf2){animation:hlIn .22s ease-out}body:is(.hla-none,.hla-pulse,.hla-wipe,.hla-glow) :is(.hlb,.hlf){animation:none}
@keyframes hlPulse{from{stroke-width:6px;opacity:.4}}body.hla-pulse .hlf:not(.hlf2) .hfr{animation:hlPulse .6s ease-out}
:is(.hlf,.hlu) .hsw{display:none;fill:none;stroke:var(--spb,var(--hlmark,var(--hl)));stroke-width:3px}@keyframes hlSweep{to{stroke-dashoffset:0}}@keyframes hlOut{to{opacity:0}}
body.hla-sweep :is(.hlf:not(.hlf2),.hlu) .hsw{display:inline;stroke-dasharray:100;stroke-dashoffset:100;animation:hlSweep .35s ease-out forwards,hlOut .2s linear .5s forwards}
body.hla-sweep .hlf:not(.hlf2) .hfr{animation:hlIn .2s ease-out .35s both}body.hla-sweep .hlf:not(.hlf2){animation:none}
@keyframes hlWipe{from{clip-path:inset(0 100% 0 0)}to{clip-path:inset(0 0 0 0)}}body.hla-wipe .hlf:not(.hlf2) path{animation:hlWipe .3s ease-out}
@keyframes hlGlow{from{filter:drop-shadow(0 0 7px var(--hl)) drop-shadow(0 0 3px var(--hl))}to{filter:drop-shadow(0 0 0 transparent)}}body.hla-glow .hlf:not(.hlf2){animation:hlGlow .5s ease-out}
@media (prefers-reduced-motion:reduce){:is(.hlf,.hlu) .hsw{display:none!important}}@media (prefers-reduced-motion:reduce){.hlb,.hlf{animation:none}}.hlhost{position:relative;isolation:isolate}
span.boxed:is(.speaking,.speaking2),body:is(.col-s,.col-p) span.boxed:is(.speaking,.speaking2)[data-c]:not(#_){background:transparent;box-shadow:none;outline:none}
@media print{.hlb,.hlf{display:none}}
#palbox .palin{display:flex;flex-direction:column;gap:6px;padding:8px 2px 2px}#palbox .sws{display:grid;grid-template-columns:repeat(6,1fr);gap:6px}#palbox .sw{display:flex;flex-direction:column;align-items:center;gap:2px;cursor:grab;font-size:var(--fs-callout);color:var(--muted);border-radius:var(--r-s)}#palbox .sw.drop{outline:2px dashed var(--accent)}.lv{display:flex;flex-wrap:wrap;gap:6px}#palmode{display:grid;grid-template-columns:1fr 1fr;border:1px solid var(--outline);border-radius:var(--r-l);overflow:hidden}#palmode button{min-height:40px;border:0;border-radius:0;background:var(--side);color:var(--fg)}#palmode button+button{border-left:1px solid var(--outline)}#palmode button[aria-checked="true"]{background:var(--accent);color:var(--bg);font-weight:600}:is(#palbox,#pHi) input[type=color]{width:44px;height:var(--ctl-s);padding:0 2px;border:1px solid var(--outline);border-radius:var(--r-s);background:var(--side);cursor:pointer}@media (pointer:fine){#pHi :is(select,input[type=color],button),#pHi .lv .sb,#palbox .lv button,#palmode button{min-height:30px;height:30px;padding-block:2px;font-size:var(--fs-ui-m)}#pHi input[type=color]{width:44px}nav .phd button,#tools .phd button{min-height:var(--ctl-s);padding:4px 10px;font-size:var(--fs-ui-m)}}#pHi{display:flex;flex-wrap:wrap;align-items:center;gap:6px 12px}#pHi .pgt{flex:1 1 100%;font-weight:600}#pHi .lv .sb{font-size:var(--fs-ui-m);padding:4px 10px}#pHi label{display:inline-flex;align-items:center;gap:6px}#pHi #hiOp{width:110px}
/* With colours on (Colours: paragraph / sentence) the colour background covered the yellow background of the sentence being read (the highlight
   did not show on coloured sentences): the highlight goes above the colour background (:not(#_) only for specificity) */
body:is(.col-s,.col-p) .speaking[data-c]:not(#_){background:linear-gradient(var(--spf,color-mix(in srgb,var(--hl) var(--spfa,30%),transparent)),var(--spf,color-mix(in srgb,var(--hl) var(--spfa,30%),transparent))) var(--bg)}
body:is(.col-s,.col-p) .speaking2[data-c]:not(#_){background:linear-gradient(var(--spf2,color-mix(in srgb,var(--hl) calc(var(--spfa,30%)*.55),transparent)),var(--spf2,color-mix(in srgb,var(--hl) calc(var(--spfa,30%)*.55),transparent))) var(--bg)}
#player{display:none;position:fixed;left:0;right:0;bottom:0;z-index:8;padding:6px 8px calc(6px + env(safe-area-inset-bottom));background:var(--bg);color:var(--fg);border-top:1px solid var(--line);box-shadow:0 -4px 14px rgba(0,0,0,.12);font-size:var(--fs-title3)}
body.player #player{display:block}body.player{padding-bottom:var(--ph,64px)}body.player #note{bottom:calc(var(--ph,64px) + 12px)}
:is(#player,#pset) .pr{display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:6px;max-width:960px;margin:0 auto}:is(#player,#pset) .pset{padding-top:6px;gap:8px 14px}
:is(#player,#pset) button,:is(#player,#pset) select{min-height:var(--hit-l);padding:4px 12px;border:1px solid var(--line);border-radius:var(--r-m);background:var(--side);color:var(--fg);font:inherit;cursor:pointer;touch-action:manipulation;-webkit-user-select:none;user-select:none}
:is(#player,#pset) .tb{min-width:56px;min-height:56px;font-size:var(--fs-large-title);line-height:1;background:color-mix(in srgb,var(--accent) 22%,var(--bg));border-color:var(--accent)}:is(#player,#pset) #pPlay{min-width:64px;background:var(--accent);color:var(--bg);border-color:var(--accent)}:is(#player,#pset) button:disabled{opacity:.4;cursor:default}
:is(#player,#pset) .rate,:is(#player,#pset) .pset label{display:flex;align-items:center;gap:5px;color:var(--muted)}
/* Audio settings (⚙) in boxes by function: voice, reading mode, pause between sentences, repeat. Box in the group box tone (--code) */
:is(#player,#pset) .pset{flex-direction:column;align-items:stretch;gap:8px}:is(#player,#pset) .pgrp{display:flex;flex-wrap:wrap;align-items:center;gap:8px 14px;padding:8px 10px;background:var(--code);border:1px solid var(--line);border-radius:var(--r-l)}
:is(#player,#pset) .pgv{flex-wrap:nowrap}:is(#player,#pset) .pgv>label{flex:1 1 auto;min-width:0}:is(#player,#pset) .pgv #pVoice{flex:1 1 auto;min-width:0;max-width:none}#pVoiceL{display:inline-block;max-width:5.5em;line-height:1.25}:is(#player,#pset) .pset{display:grid;grid-template-columns:minmax(0,1fr)}:is(#player,#pset) .pgrp{min-width:0}:is(#player,#pset) .pgrp .pg{flex:1 1 100%;flex-wrap:wrap;min-width:0}:is(#player,#pset) .pgv #pVoice{width:100%}#pRate{width:120px}:is(#player,#pset) #pVoice{max-width:min(280px,72vw);font-size:var(--fs-ui-l)}
/* The voice list opens inside the page, upwards when there is no room: on the Mac Edge's own menu put the selected row over the box and
   pushed the voices below off the screen. A browser without support (iOS) shows its own picker. */
@supports (appearance:base-select){#pVoice,#pVoice::picker(select){appearance:base-select}#pVoice::picker(select){max-height:min(60vh,440px);max-height:min(60dvh,440px);overflow:auto;padding:4px;background:var(--bg);color:var(--fg);border:1px solid var(--line);border-radius:var(--r-m);box-shadow:0 4px 14px rgba(0,0,0,.2);position-try-order:most-block-size;position-try-fallbacks:flip-block}#pVoice option{padding:6px 10px;border-radius:var(--r-s)}#pVoice option:hover{background:var(--code)}#pVoice option:checked{background:var(--hl);color:#000}}
:is(#player,#pset) #pErr{color:var(--err);font-size:var(--fs-body)}
#pRateN{width:4.6em;min-height:var(--hit-l);font-size:var(--fs-ui-l);padding:4px;border:1px solid var(--line);border-radius:var(--r-s);background:var(--bg);color:var(--fg);font:inherit;text-align:center}
:is(#player,#pset) [hidden]{display:none!important}:is(#player,#pset) #pFollow{background:var(--hl);color:#000;border-color:var(--hl)}
/* Small buttons (− / +) and number boxes; the pause and repeat groups wrap inside themselves on a narrow screen */
:is(#player,#pset) .sb{min-width:48px;padding:4px 8px;font-size:var(--fs-title1);line-height:1}/* Switch: settings apply at once, so a switch instead of a checkbox (Material, iOS). 52×32 px, the whole row
   is a 48 px touch target. Off: framed, small pale knob; on: accent colour, large knob. Accent and background colours of each theme */
:is(#player,#pset) input[type=checkbox]{-webkit-appearance:none;appearance:none;flex:none;position:relative;width:52px;height:var(--ctl-s);margin:0;border:2px solid var(--muted);border-radius:16px;background:var(--side);cursor:pointer;transition:background .2s,border-color .2s}
:is(#player,#pset) input[type=checkbox]::before{content:"";position:absolute;top:50%;left:6px;width:16px;height:16px;border-radius:50%;background:var(--muted);transform:translateY(-50%);transition:left .2s,width .2s,height .2s,background .2s}
:is(#player,#pset) input[type=checkbox]:checked{background:var(--accent);border-color:var(--accent)}:is(#player,#pset) input[type=checkbox]:checked::before{left:24px;width:22px;height:22px;background:var(--bg)}
:is(#player,#pset) input[type=checkbox]:focus-visible{outline:2px solid var(--accent);outline-offset:2px}:is(#player,#pset) input[type=checkbox]:disabled{cursor:default}
@media (prefers-reduced-motion:reduce){:is(#player,#pset) input[type=checkbox],:is(#player,#pset) input[type=checkbox]::before{transition:none}}:is(#player,#pset) .pset label{min-height:var(--hit-l)}:is(#player,#pset) .pg{display:flex;flex-wrap:wrap;align-items:center;gap:5px;color:var(--muted)}
:is(#player,#pset) .num{width:4.2em;min-height:var(--hit-l);font-size:var(--fs-ui-l);padding:4px;border:1px solid var(--line);border-radius:var(--r-s);background:var(--bg);color:var(--fg);font:inherit;text-align:center}
#pGapR{width:110px}:is(#player,#pset) label.off{opacity:.5}body.marks button#pin[aria-pressed="true"]{background:var(--accent);color:var(--bg);opacity:1}body.marks button#pin[aria-pressed="true"]::after{content:var(--t-on);font-size:var(--fs-callout);margin-left:4px}body.marks button#pin[aria-pressed="false"]::after{content:var(--t-off);font-size:var(--fs-callout);margin-left:4px}body.marks nav li.t-ungradedAssignment>a::after{content:var(--t-quiz)}body.marks nav li.t-staffGraded>a::after{content:var(--t-task)}body.marks nav li.t-coach>a::after{content:var(--t-coach)}body.marks nav li:is(.t-ungradedAssignment,.t-staffGraded,.t-coach)>a::after{margin-left:auto;padding:1px 6px;border-radius:4px;background:var(--side);color:var(--fg);font-size:var(--fs-caption);font-weight:700;text-transform:uppercase}.match:not(.mboxed){outline:1.5px solid var(--fg);outline-offset:1px;border-radius:3px}#pRep{background:var(--hl);color:#000;border-color:var(--hl)}
@media (max-width:520px){#pRate{flex:1 1 60px;width:auto;max-width:160px}#pGapR{width:80px}:is(#player,#pset) .pr{gap:4px}:is(#player,#pset) .rate{flex-basis:100%;justify-content:center;font-size:var(--fs-body)}:is(#player,#pset) .rtg>*{order:4}:is(#player,#pset) .pr .tb{order:0}:is(#player,#pset) .rtg>.rate{order:5}:is(#player,#pset) #pPlay{min-width:56px}#player{padding-left:6px;padding-right:6px}:is(#player,#pset) .rate,:is(#player,#pset) .pg{gap:6px;flex-wrap:nowrap;max-width:100%}:is(#player,#pset) .pg{flex:1 1 100%;justify-content:center}#pRate,#pGapR{flex:1 1 40px;min-width:40px;width:auto;max-width:140px}:is(#player,#pset) .val{min-width:4.4em}:is(#player,#pset) .pgrp .pg{flex-wrap:wrap;justify-content:flex-start}:is(#player,#pset) .pgrp .pg>label{flex:1 1 100%}:is(#player,#pset) .pgrp .pg #pGapR{flex:1 1 60px;max-width:none}}
/* Wide screen: the speed group apart from the play buttons; audio settings in a two-column box, slider at most 200 px */
:is(#player,#pset) .tp,:is(#player,#pset) .rtg{display:contents}
@media (min-width:521px){:is(#player,#pset) .rate{margin-left:18px;padding-left:18px;border-left:1px solid var(--line)}:is(#player,#pset) .pgrp .pg{flex:1 1 auto;flex-wrap:nowrap}:is(#player,#pset) .pgrp .pg>label{white-space:nowrap}#pGapR{width:auto;flex:1 1 120px;min-width:40px;max-width:200px}}
/* Wide screen: the play buttons in the middle of the left half, speed in the middle of the right half (aligned with the two columns of the audio settings); ⚙ set apart from speed by a line */
@media (min-width:760px){:is(#player,#pset) .pr:not(.pset){display:grid;grid-template-columns:repeat(2,minmax(0,1fr));column-gap:8px}:is(#player,#pset) .tp,:is(#player,#pset) .rtg{display:flex;align-items:center;justify-content:center;gap:6px;flex-wrap:wrap}
 :is(#player,#pset) .rate{margin-left:0;padding-left:0;border-left:0}:is(#player,#pset) #pSet{position:relative;margin-left:14px}:is(#player,#pset) #pSet::before{content:"";position:absolute;left:-12px;top:6px;bottom:6px;border-left:1px solid var(--outline)}
 :is(#player,#pset) .pset{grid-template-columns:repeat(2,minmax(0,1fr));align-items:start}:is(#player,#pset) .pgrp .pg{flex-wrap:wrap}:is(#player,#pset) .pgrp .pg>label{flex:1 1 100%}#pGapR{max-width:none}}
.flagged::before{content:"⚑\\FE0E  ";color:var(--err);font-style:normal}
#note{position:fixed;left:50%;bottom:24px;transform:translateX(-50%);max-width:calc(100vw - 32px);padding:8px 14px;border-radius:var(--r-m);background:var(--fg);color:var(--bg);font-size:var(--fs-ui-m);z-index:20;opacity:0;pointer-events:none;transition:opacity .2s}#note.on{opacity:1;pointer-events:auto}#note{display:flex;align-items:center;gap:10px}#note .ni{width:1em;height:1em;vertical-align:-.15em;margin:0 .1em}#note #notex{border:0;background:none;color:inherit;padding:4px;min-width:24px;min-height:var(--ctl-h);cursor:pointer;opacity:.8}
/* On a narrow screen the contents are not above the page but a panel opening from the left (C or ☰); it closes when a text is chosen */
@media (max-width:860px){.wrap{grid-template-columns:minmax(0,1fr)}nav{position:fixed;top:var(--hh,53px);left:0;bottom:0;height:auto;width:min(340px,86vw);z-index:7;box-shadow:4px 0 18px rgba(0,0,0,.18)}main{padding:8px 16px 60px}}
/* Contents opening at the top do not stay under the player */
@media (max-width:860px){body.player nav{bottom:var(--ph,64px)}}body.player.navover nav{bottom:var(--ph,64px)}
/* With the player open the contents end above the player at every width; the last title is fully visible when scrolled */
body.player nav{height:calc(100vh - var(--hh,53px) - var(--ph,64px));height:calc(100dvh - var(--hh,53px) - var(--ph,64px))}
/* Panel header: name, Collapse/Expand all, Close; stays at the top when scrolling. Settings apply at once, so there is no Cancel */
.phd{position:sticky;top:0;z-index:2;display:flex;align-items:center;justify-content:space-between;gap:8px;margin:0 -12px;padding:8px 12px;background:inherit;border-bottom:1px solid var(--line)}
nav .phd{background:var(--side)}#tools .phd{background:var(--bg)}.phd strong{flex:none;text-align:left;font-size:var(--fs-heading)}.phd button{white-space:nowrap}nav .phd{gap:6px}nav .phd .phb{gap:4px}nav .phd strong{font-size:var(--fs-title2)}nav .phd button{padding:6px 8px;font-size:var(--fs-title3)}.phd .phb{display:flex;gap:6px}
.phd button{min-height:var(--hit-l);padding:8px 14px;border:1px solid var(--line);border-radius:var(--r-m);background:var(--side);color:var(--fg);font:inherit;font-size:var(--fs-ui-l);cursor:pointer}
#navpeek{min-width:24px;padding:0 4px;margin-left:-4px}nav .phd h2{margin-right:auto}#navkeep svg{fill:none}#navkeep[aria-pressed="true"]{border-color:var(--accent)}#navkeep[aria-pressed="true"] svg{fill:var(--accent);stroke:var(--accent)}#navkeep[hidden]{display:none}.phd .xbtn{font-weight:600;background:color-mix(in srgb,var(--accent) 22%,var(--bg));border-color:var(--accent)}:root[data-theme="calm"] :is(#player,#pset) .tb{background:color-mix(in srgb,var(--accent) 14%,var(--bg))}:root[data-theme="calm"] :is(#player,#pset) #pSet{background:color-mix(in srgb,var(--accent) var(--gearmix,45%),var(--bg))}:root[data-theme="quiet"] body:is(.col-s,.col-p) [data-c]{color:#d9d4c7}
/* Buttons and selects in the menu are finger-sized (at least 48 px, 16 px text: on iPhone a tap on a box with less than 16 px zooms the page) */
#tools :is(button,select,summary,input:not([type=checkbox])){min-height:var(--hit-l);font-size:var(--fs-ui-l)}#tools :is(button,summary):not(.tl):not(.seg button){padding:10px 14px}#tools .row2 .ctl button{min-width:48px;padding:6px}#tools .row2 input{min-height:var(--hit-l)}
#tools #pdf .menu :is(button,label,select){min-height:var(--hit-l);font-size:var(--fs-ui-l)}
@media (hover:none) and (pointer:coarse){#tools .keys{display:none}}
/* Scrim: with a panel open the text behind darkens; a tap closes the panel */
#scrim{display:none;position:fixed;inset:0;z-index:6;background:rgba(0,0,0,.4)}body.navover #scrim{display:block}
/* On a phone (below 600 px): contents full page, settings a panel from the bottom; the top of the text stays visible, a change shows at once */
@media (max-width:600px),(max-height:500px){body.navover nav,body.player.navover nav{top:0;height:auto;width:100vw;z-index:12;box-shadow:none;border-right:0}
 #tools{position:fixed;left:0;right:0;bottom:0;top:auto;width:auto;max-height:78vh;max-height:78dvh;border-radius:16px 16px 0 0;padding:0 16px calc(16px + env(safe-area-inset-bottom));z-index:12}body.player #tools{max-height:78vh;max-height:78dvh}
 #tools .phd{margin:0 -16px;padding:10px 16px}body.tools-open #scrim{display:block}}
/* Print ("Save as PDF") looks like the screen: colours, theme, text size and line height are kept. */
@media print{*{-webkit-print-color-adjust:exact!important;print-color-adjust:exact!important}
 header,nav,#prog,.tabs,.src,.readrow,.pager,main::after,#player{display:none!important}body.player{padding-bottom:0!important}.wrap{display:block}main{max-width:none;padding:0}
 .v{display:none!important}.v.on{display:block!important}article.sbs{display:block}
 .v [data-p]{min-height:0!important}article.printing>.v{display:none!important}
 .rows .row{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);column-gap:5mm;break-inside:avoid}
 .rows .cell+.cell{border-left:1px solid #ccc;padding-left:3mm}
 .rows .cell>*{margin-top:0}
 section.module+section.module :is(h1,h2.modh){break-before:page}p,li,pre,article>h2,h3,h4,h5,h6{break-inside:avoid}article>h2,h3,h4,h5,h6{break-after:avoid}
 article.empty{display:none}.flagged::before{content:none}body.pr-one .pr-off{display:none!important}}
/* Control border outline, slider and switch in the accent colour, value box in the panel tone */
input[type=range]{accent-color:var(--accent)}header :is(button,select,input),#tools :is(button,select,summary,input:not([type=checkbox])),#tools #pdf summary,#tools #flagbox summary,.tabs button,.pager button,.readbtn,.phd button,:is(#player,#pset) :is(button,select),:is(#player,#pset) .num,#pRateN,.val,.wall :is(.wallbtn,.wundo,.wallapp),.wlist button,#pdf .menu #savenoaud{border-color:var(--outline)}.val,header input{background:var(--side)}
/* Appearance (Light / Dark / System) and theme tiles: each tile shows "Aa" in its theme's colours; the selected one has an accent frame and ✓ */
#themebox .seg{display:grid;grid-template-columns:repeat(3,1fr);border:1px solid var(--outline);border-radius:var(--r-l);overflow:hidden}
#themebox .seg button{min-height:var(--hit);border:0;border-radius:0;background:var(--side);color:var(--fg);font-size:var(--fs-title3);text-align:center}#themebox .seg button+button{border-left:1px solid var(--outline)}
#themebox .seg button[aria-checked="true"]{background:var(--accent);color:var(--bg);font-weight:700}
#themebox .tiles{display:grid;grid-template-columns:repeat(4,1fr);gap:8px}#themebox.g-dark .tl[data-g="light"],#themebox:not(.g-dark) .tl[data-g="dark"]{display:none}
#themebox .tl{position:relative;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;min-height:76px;padding:6px;border:1px solid var(--outline);border-radius:var(--r-xl);text-align:center;cursor:pointer}
#themebox .tl .tn{font-size:var(--fs-body)}#themebox .tl.edited .tn::after{content:" •"}
#themebox .segrow{display:flex;gap:8px;align-items:stretch}#themebox .segrow .seg{flex:1}#themebox .tedit{flex:none;min-width:var(--hit);padding:0;display:grid;place-items:center}#themebox .tedit svg{width:20px;height:20px}
#teditor{margin-top:8px;border-radius:var(--r-l);padding:10px 12px;display:block}#teditor[hidden]{display:none}
#themebox .tl[aria-checked="true"]{outline:3px solid var(--accent);outline-offset:1px}#themebox .tl[aria-checked="true"]::after{content:"✓";position:absolute;top:4px;right:7px;font-size:var(--fs-body);font-weight:700}
/* "Read to the end of the document" only in Single page; the Repeat unit is a two-part choice */
#pDocRow{display:none!important}body.single #pDocRow{display:flex!important}
:is(#player,#pset) .seg2{display:grid;grid-template-columns:1fr 1fr;flex:1 1 100%;border:1px solid var(--outline);border-radius:var(--r-l);overflow:hidden}:is(#player,#pset) .seg2[hidden]{display:none}
:is(#player,#pset) .seg2 button{min-height:var(--hit);border:0;border-radius:0;background:var(--side);color:var(--fg)}:is(#player,#pset) .seg2 button+button{border-left:1px solid var(--outline)}
:is(#player,#pset) .seg2 button[aria-checked="true"]{background:var(--accent);color:var(--bg);font-weight:700}
/* Proximity: a label 8 px from its own switch, 28 px from the other one; a long label wraps to two lines */
:is(#player,#pset) .pset label{gap:6px}:is(#player,#pset) .pgrp{column-gap:28px}:is(#player,#pset) .pgrp>label{max-width:13em;line-height:1.25}:is(#player,#pset) .pgrp .pg>label{max-width:none}:is(#player,#pset) .pgv>label{max-width:none}
/* ⚙ always at the far right, its background one tone darker than the other buttons (45 % of the accent), the icon in the theme's text colour (Calm, Quiet: white); the
   Follow and repeat indicator that appears goes at the end of the play group, on a phone at the end of the speed row */
:is(#player,#pset) #pSet{background:color-mix(in srgb,var(--accent) var(--gearmix,45%),var(--bg));border-color:var(--accent);color:var(--gearfg,var(--fg))}
@media (max-width:520px){:is(#player,#pset) .tp>:is(#pRep,#pFollow,#pSel,#pErr){order:6}}
@media (min-width:521px) and (max-width:759px){:is(#player,#pset) #pSet{order:9;margin-left:auto}}
/* Right half: speed in the middle, ⚙ at the far right in the flow (no fixed position; it does not cover the speed in a narrow window) */
@media (min-width:760px){:is(#player,#pset) .rtg{flex-wrap:nowrap;justify-content:flex-start;gap:22px}:is(#player,#pset) .rtg>.rate{margin-left:auto;flex-wrap:nowrap;min-width:0}:is(#player,#pset) #pSet{margin-left:auto;flex:none}#pRate{flex:1 1 60px;min-width:40px;width:auto;max-width:120px}}

/* ---- Review fixes (docs/page-review, group a) ---- */
/* H-19 term colours 7:1 also on the pastel sentence colours */
/* Language colours: one per language (en purple, de green, tr wine, es cyan blue, nl brown, ar olive); >= 7:1 on every theme's
   background and every palette's sentence colours; another language takes a colour its file does not use (LANGS below).
   Measured with scripts/language_colors.py on the shared theme set */
:root{--g-en:#4c3070;--g-de:#12471b;--g-tr:#6c2737;--g-es:#0a4457;--g-nl:#5c3600;--g-ar:#404007}
@media (prefers-color-scheme:dark){:root:not([data-theme]){--g-en:#dfcdf6;--g-de:#99e6a6;--g-tr:#f3cbd2;--g-es:#9cdef4;--g-nl:#edd1a1;--g-ar:#dcdc18}}
:root:is([data-theme="night"],[data-theme="quiet"],[data-theme="gray"],[data-theme="slate"],[data-theme="calm"],[data-theme="focus"],[data-theme="ocean"],[data-theme="forest"]){--g-en:#dfcdf6;--g-de:#99e6a6;--g-tr:#f3cbd2;--g-es:#9cdef4;--g-nl:#edd1a1;--g-ar:#dcdc18}
/* H-20 the text being read in the contents of a dark theme: the mark colour with black text */
@media (prefers-color-scheme:dark){:root:not([data-theme]) nav a.cur{background:var(--hl);color:#000}}
:root:is([data-theme="night"],[data-theme="quiet"],[data-theme="gray"],[data-theme="slate"],[data-theme="calm"],[data-theme="focus"],[data-theme="ocean"],[data-theme="forest"]) nav a.cur{background:var(--hl);color:#000}
/* ⚙ in the player: its icon >= 7:1 on its fill in every theme: black on the light themes, white on the dark ones; the accent's share
   of the fill is smaller where white would not reach 7:1 */
:root{--gearfg:#000000}@media (prefers-color-scheme:dark){:root:not([data-theme]){--gearfg:#ffffff}}:root:is([data-theme="night"],[data-theme="quiet"],[data-theme="gray"],[data-theme="slate"],[data-theme="calm"],[data-theme="focus"],[data-theme="ocean"],[data-theme="forest"]){--gearfg:#ffffff}
:root:is([data-theme="gray"],[data-theme="ocean"],[data-theme="forest"]){--gearmix:30%}:root:is([data-theme="slate"],[data-theme="focus"]){--gearmix:40%}:root[data-theme="calm"]{--gearmix:15%}
/* inside the sentence or paragraph being read every marking takes the highlight's text colour (--spt, >= 7:1 on the fill): words
   with a meaning, terms, abbreviations, glosses and their language colours, links, sentence colours; weight, dotted line and italics
   stay as the cue; a search match (mark) keeps its own colours. The sentence itself too; Quiet's highlight text is its coloured-sentence text (--fgc), 7:1 also on the sentence colours.
   !important: the markings' own colours sit in several cascade layers */
:root[data-theme="quiet"]{--fgc:#d9d4c7}main .speaking{color:var(--spt,inherit)!important}main .speaking2{color:var(--spt2,inherit)!important}
main :is(.speaking,.speaking2) :is(.wm,.gl,.gl [lang],span[lang],a,abbr,sub,sup,i,b,em,strong,[data-c]){color:inherit!important}
@media (prefers-color-scheme:dark){:root:not([data-theme]){--ibname:#b4d0ff}}:root:is([data-theme="night"],[data-theme="quiet"],[data-theme="gray"],[data-theme="slate"],[data-theme="calm"],[data-theme="focus"],[data-theme="ocean"],[data-theme="forest"]){--ibname:#b4d0ff}
/* H-21 an off setting is not faded (faded means disabled) */
button[aria-pressed="false"]#pin,#pin,#navbtn,:is(#player,#pset) label.off{opacity:1}
/* H-22 Close in Calm and Quiet */
:root:is([data-theme="calm"],[data-theme="quiet"]) .phd .xbtn{background:var(--side);border-color:var(--accent)}
/* H-24 headings grow with the text size */
:is(h1,h2.modh){font-size:calc(var(--fs,17px)*1.53)}article>:is(h2,h3){font-size:calc(var(--fs,17px)*1.24)}:is(h4.sub:not([data-s]),.sub[data-s="4"]){font-size:calc(var(--fs,17px)*1.06)}
/* H-25 margins on medium screens */
@media (min-width:700px) and (max-width:1199px){main{padding-left:20px;padding-right:20px}article.sbs{column-gap:24px}}
/* H-26 the settings rows: label and value in two aligned columns */
#tools label.sel{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.2fr);align-items:center;gap:8px}#tools label.sel>select{width:100%}
/* H-27 the title in the bar: at most two lines, cut with … */
header strong{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;line-clamp:2;text-overflow:ellipsis}
/* H-28 the light/dark switch wraps instead of cutting its labels; the opacity value */
#palmode{grid-template-columns:repeat(auto-fit,minmax(130px,1fr))}#palmode button{white-space:normal}#hiOpV{min-width:3.5em;text-align:right;font-variant-numeric:tabular-nums}
/* H-29 a visible focus ring in every theme */
:focus-visible{outline:3px solid var(--accent);outline-offset:2px}
/* H-30 reduced motion: no movement, no fading; a found place gets a short fixed frame instead of the flash */
@media (prefers-reduced-motion:reduce){*,*::before,*::after{transition:none!important;animation:none!important;scroll-behavior:auto!important}.flash{outline:3px solid var(--hl);outline-offset:2px}}
/* H-31 increased contrast and forced colours */
@media (prefers-contrast:more){:root{--muted:var(--fg)}:is(button,select,input,.val,summary){border-width:2px!important}}
@media (forced-colors:active){:is(.tabs,.tabs2) button[aria-pressed="true"],[role=radio][aria-checked="true"],[role=switch][aria-checked="true"]{forced-color-adjust:none;background:Highlight;color:HighlightText}}
/* H-33 no CSS capitals (Turkish İ); the text is written as it should look */
.tag,h2.lesson{text-transform:none}
/* H-02 the on/off settings as switches (52 × 32, as in the player) */
button.sw{display:inline-flex;align-items:center;justify-content:space-between;gap:10px}
button.sw::after{content:"";flex:none;width:52px;height:var(--ctl-s);border-radius:16px;border:2px solid var(--muted);box-sizing:border-box;background:radial-gradient(circle at 14px 50%,var(--muted) 9px,transparent 10px) var(--side)}
button.sw[aria-checked="true"]::after{border-color:var(--accent);background:radial-gradient(circle at 36px 50%,var(--bg) 9px,transparent 10px) var(--accent)}
#tools input[type=checkbox][role=switch]:not(#pset *){-webkit-appearance:none;appearance:none;flex:none;position:relative;width:52px;height:var(--ctl-s);margin:0;border:2px solid var(--muted);border-radius:16px;background:radial-gradient(circle at 14px 50%,var(--muted) 9px,transparent 10px) var(--side);cursor:pointer}
#tools input[type=checkbox][role=switch]:not(#pset *):checked{border-color:var(--accent);background:radial-gradient(circle at 36px 50%,var(--bg) 9px,transparent 10px) var(--accent)}
/* H-11 the read mark is real text; .sr: for screen readers only */
.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}nav a .rd{margin-left:auto;padding-left:8px}nav a.read::after{content:none!important}
/* H-23 ✓ on the selected option (with Differentiate without color) */
.ck{font-weight:700}
/* H-15, H-16 end-of-text line; ⇄ shows its target language */
:is(#player,#pset) .pend{font-size:var(--fs-ui-m);color:var(--muted);display:inline-flex;align-items:center;gap:6px}:is(#player,#pset) .pend button{min-height:var(--ctl-m);padding:2px 10px}
/* H-17 521–759 px: the speed group starting a row has no left divider; ⚙ ends the speed row */
@media (min-width:521px) and (max-width:759px){:is(#player,#pset) .rate{border-left:0!important;padding-left:0!important;margin-left:0!important}:is(#player,#pset) #pSet{order:0;margin-left:auto}}
/* H-36 language names in their own script: Arabic a bit larger */
:is(.tabs,.tabs2) button:lang(ar),#lang option:lang(ar),#side option:lang(ar){font-size:1.15em}
/* H-37 the hidden bar is only moved, not made invisible: its buttons keep their tab stop */
body.hdr-hidden header{visibility:visible!important}
/* H-39 panel titles are headings, styled as before */
.phd h2{margin:0;font-size:var(--fs-title2);flex:none;text-align:left}#tools .phd h2{font-size:var(--fs-heading)}.psethd{display:flex;align-items:center;justify-content:space-between;flex:1 1 100%;margin:0 0 4px}
/* H-40 the read-aloud options fit on a phone: the player at most the screen below the bar, the options scroll inside */
#player{max-height:calc(100vh - var(--hh,53px) - 8px);max-height:calc(100dvh - var(--hh,53px) - 8px);display:none;flex-direction:column}
body.player #player{display:flex}:is(#player,#pset) .pset{overflow-y:auto;overscroll-behavior:contain;min-height:0;flex:1 1 auto}
/* H-42 touch screens: 48 px targets and 16 px text (iPhone does not zoom) */
@media (pointer:coarse){:is(.tabs,.tabs2) button,#themebox .seg button,.readbtn,.phd button,#pHi :is(select,input,button),#palbox button,#palmode button{min-height:var(--hit-l);font-size:var(--fs-ui-l)}
 input[type=range]{min-height:var(--hit-l)}#pRateN{min-height:var(--hit-l)}}
/* H-43 safe areas (notch, home indicator) */
header{padding-left:max(12px,env(safe-area-inset-left));padding-right:max(12px,env(safe-area-inset-right));padding-top:max(8px,env(safe-area-inset-top))}
#note{bottom:calc(24px + env(safe-area-inset-bottom))}

/* ---- Design decisions (docs/page-review, group b) ---- */
/* ÖNERİ-264 icons: one SVG set in the text colour */
.ic{width:1.05em;height:1.05em;vertical-align:-.17em;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round;flex:none}
#menubtn{font-size:var(--fs-glyph)}#findbtn{min-width:48px;min-height:var(--hit-l);font-size:var(--fs-title1);padding:4px 10px}#player .tb .ic{width:26px;height:26px}#pOther{display:inline-flex;align-items:center;gap:2px;font-size:var(--fs-ui-l);font-weight:700}#pOther .ic{width:24px;height:var(--ctl-h)}
/* Read-aloud highlight: one shape over every line of the sentence; frame on its inner edge (the line spacing), never on other lines */
svg.hlb,svg.hlf,svg.mtf{position:absolute;pointer-events:none}.hlb .hbg{fill:var(--bg)}.hlb .hfl{fill:var(--spf,color-mix(in srgb,var(--hl) var(--spfa,30%),transparent))}
.hlb2 .hfl{fill:var(--spf2,color-mix(in srgb,var(--hl) calc(var(--spfa,30%)*.55),transparent))}.hlf .hfr{fill:none;stroke:var(--spb,var(--hlmark,var(--hl)))}.mtf .hfr{fill:none;stroke:var(--fg)}
span.mboxed{outline:none}
/* ÖNERİ-256 the position under the file name */
.ttl{flex:1 1 0;min-width:0;display:flex;flex-direction:column;align-items:center;gap:0}.ttl strong{flex:none;max-width:100%}#hpos{font-size:var(--fs-callout);line-height:1.2;font-variant-numeric:tabular-nums}#hpos:empty{display:none}
/* ÖNERİ-251 find bar under the bar */
header{flex-wrap:wrap}#findbar{flex:1 1 100%;display:flex;align-items:center;gap:6px;padding:4px 0 0}#findbar[hidden]{display:none}#findbar input{flex:1 1 auto;min-width:0;min-height:var(--hit)}
#hits{min-width:4.5em;text-align:center;font-size:var(--fs-ui-m);font-variant-numeric:tabular-nums}#findbar button{min-width:44px;min-height:var(--hit);font-size:var(--fs-icon);padding:4px 8px}
mark.cur{background:#ff9632;color:#000;outline:2px solid var(--fg);outline-offset:1px}nav .hitn{margin-left:auto;padding:0 7px;border-radius:999px;background:var(--hl);color:#000;font-size:var(--fs-callout);font-weight:700}
/* ÖNERİ-244 commands at the top of the panel; ÖNERİ-243 four tabs */
#tools .cmds{display:flex;flex-wrap:wrap;gap:6px;padding-top:8px}#tools .cmds>*{flex:1 1 auto}#tools .cmds details[open]{flex-basis:100%}
.ttabs{display:grid;grid-template-columns:repeat(4,1fr);border:1px solid var(--outline);border-radius:var(--r-l);overflow:hidden;margin-top:4px}
.ttabs [role=tab]{min-height:var(--hit);border:0!important;border-radius:0!important;background:var(--side);color:var(--fg);font-size:var(--fs-ui-m);padding:6px 4px;text-align:center!important}
.ttabs [role=tab]+[role=tab]{border-left:1px solid var(--outline)!important}.ttabs [role=tab][aria-selected="true"]{background:var(--accent);color:var(--bg);font-weight:700}
#tools .tpan{display:flex;flex-direction:column;gap:8px;padding-top:4px}#tools .tpan[hidden]{display:none}
/* a scope note under the group of a setting saved for this reading file (ui-template.md 3, note style 10.4b) */
#tools .gnote{margin:4px 2px 6px}
/* ⓘ in the Settings title bar: where the open tab's settings apply (ui-template.md 10.8): title and close, at most 400 px, 13 px text,
   at most 60 % of the screen; topic and option names bold in blue (--ibname: >= 7:1 on every theme's background) */
:root{--ibname:#083d99}
#tools .phd #setinfo{min-width:var(--ctl-s);padding:4px 6px;border:0;background:none;color:var(--fg)}#tools .phd #setinfo .ic{width:18px;height:18px}
#setibox{position:absolute;top:96px;right:12px;z-index:6;width:min(400px,calc(100% - 24px));max-height:60vh;overflow:auto;padding:10px 12px 12px;background:var(--bg);color:var(--fg);
 border:1px solid var(--outline);border-radius:var(--r-l);box-shadow:0 6px 24px rgba(0,0,0,.25);font-size:13px;line-height:16px}#setibox[hidden]{display:none}
#setibox .ibhd{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px}#setibox h3{margin:0;font-size:14px;line-height:1.3}#setibox h3:focus{outline:none}
#setibox h3:focus-visible{outline:2px solid var(--accent);outline-offset:2px}#setibox p{margin:0}#setibox p+p{margin-top:17px}#setibox b{color:var(--ibname)}
#tools #setibox #setiboxx{min-height:var(--ctl-s);min-width:var(--ctl-s);padding:4px;border:1px solid var(--outline);border-radius:var(--r-m);background:var(--side);color:var(--fg)}
#tools .rdef,#resetfile{margin-top:6px}#keylist h3{font-size:var(--fs-title3);margin:10px 0 4px}#keylist ul,#howlist ul{margin:0;padding-left:18px;font-size:var(--fs-ui-m);line-height:1.45}#keylist li,#howlist li{margin:3px 0}
kbd{display:inline-block;min-width:1.4em;padding:0 5px;border:1px solid var(--outline);border-radius:5px;background:var(--side);font:inherit;font-size:.9em;font-weight:700;text-align:center}
/* the read-aloud options inside the Audio tab */
#pset{display:flex;flex-direction:column;gap:8px}#pset .pgrp{display:flex;flex-wrap:wrap;align-items:center;gap:8px 14px;padding:8px 10px;background:var(--code);border:1px solid var(--line);border-radius:var(--r-l)}
#pset label{display:flex;align-items:center;gap:6px;color:var(--fg);min-height:var(--hit-l)}#pset .pgrp>label{max-width:none}#pset .pg{flex:1 1 100%;flex-wrap:wrap}#pset .pg>label{flex:1 1 100%}#pset .pgt{flex:1 1 100%;font-weight:600}
#pset #pVoice{width:100%;max-width:none;min-width:0}#pset .pgv{flex-wrap:nowrap}#pset .pgv>label{flex:1 1 auto;min-width:0}#pGapR{flex:1 1 60px;min-width:40px}
#tts{display:flex;align-items:center;gap:8px}#tts>span{flex:1 1 auto}#pin{display:flex;align-items:center;gap:8px}#pin>span{flex:1 1 auto}
.seg2.seg4{grid-template-columns:repeat(4,1fr)!important}.seg2.seg4 button{font-size:var(--fs-ui-m);padding:4px 2px}
/* ÖNERİ-245, 265 B: the highlight settings under the colours, in the same rows as the other settings */
#pHi{display:flex;flex-direction:column;gap:6px;margin-top:10px;padding-top:8px;border-top:1px solid var(--line)}#pHi .pgt{font-weight:600}#pHi label.sel{min-height:40px}
#pHi .opr{display:flex;align-items:center;gap:6px}#pHi #hiOp{flex:1 1 auto;width:auto;min-width:0}#pHi input[type=color]{justify-self:start}
/* ÖNERİ-273 each colour on or off */
#palbox .sw.off :is(b,input){opacity:.4}#palbox .swon{min-height:26px;padding:0 4px;font-size:var(--fs-caption);border-radius:var(--r-s);min-width:0;width:100%}
#palbox .swon[aria-checked="true"]{background:var(--accent);color:var(--bg);border-color:var(--accent)}#palbox .sw.off .swon{font-weight:700}
/* ÖNERİ-262 serif body text; ÖNERİ-261 line length 68 characters in one column */
main{--tf:-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}body.serif main{--tf:ui-serif,"New York","Iowan Old Style",Charter,Georgia,serif}main .v:not([lang="ar"]){font-family:var(--tf)}
[lang="ar"] .ilc:not([lang="ar"]),.v[lang="ar"] [data-p][lang]:not([lang="ar"]),[lang="ar"] span.ol{font-family:var(--tf)}
article:not(.sbs)>.v.on{max-width:68ch}
#fontseg{display:grid;grid-template-columns:1fr 1fr;border:1px solid var(--outline);border-radius:var(--r-l);overflow:hidden;min-width:180px}#fontseg button{min-height:var(--hit);border:0!important;border-radius:0!important;background:var(--side);color:var(--fg);text-align:center!important}
#fontseg button+button{border-left:1px solid var(--outline)!important}#fontseg button[aria-checked="true"]{background:var(--accent);color:var(--bg);font-weight:700}
/* ÖNERİ-263 the mushaf script only in verses; other Arabic in Naskh */
:is([data-ayah][lang="ar"],[lang="ar"] [data-ayah],[data-ayah] [lang="ar"]){font-family:"Shaikh Hamdullah Mushaf","Amiri","Geeza Pro","Noto Naskh Arabic",serif}
/* ÖNERİ-254 "All texts" next to the language buttons; ÖNERİ-255 the second language's name on its first line */
.tall{align-self:center;font-size:var(--fs-body);color:var(--muted)}.ilc[data-lab]::before{content:attr(data-lab);display:inline-block;margin-inline-end:6px;padding:0 5px;border:1px solid var(--outline);border-radius:4px;font-size:var(--fs-caption);font-weight:700;font-style:normal;color:var(--muted);vertical-align:.1em}
/* ÖNERİ-257 player progress line and counter; ÖNERİ-268 one row until reading starts */
#pprog{position:absolute;left:0;right:0;top:0;height:6px;margin:0;cursor:pointer;background:color-mix(in srgb,var(--outline) 35%,transparent);touch-action:manipulation}#pprog[hidden]{display:none}
#pprog::after{content:"";position:absolute;left:0;right:0;top:-10px;bottom:-6px}#pprogf{display:block;height:100%;width:0;background:var(--accent)}
.pcount{font-size:var(--fs-body);color:var(--muted);font-variant-numeric:tabular-nums;white-space:nowrap}.pcount:empty{display:none}
body.pmini #player :is(#pPrev,#pNext,#pStop,#pOther,#pEnd){display:none!important}#tools .phd{flex-wrap:wrap}#tools .phd .ttabs{flex:1 1 100%;margin-top:2px}
@media (max-width:520px){body #player .rate{flex-basis:auto;order:5}#player :is(#pRate,#pRateM,#pRateP){display:none}body:not(.pmini) #player .rate>span:first-child{display:none}body #player .pr{flex-wrap:nowrap;justify-content:center}body #player #pSet{order:6}#pCount{order:0;flex:none;font-size:var(--fs-callout);line-height:1.2}}
/* Claude C2: on a phone the player is one row idle and playing (same height; the progress strip lies over its top edge); below 400 px tighter */
@media (max-width:400px){body #player .pr{gap:2px}body #player .rate{gap:0}body #player .rate .val{flex:none;min-width:0;width:3.8em}}
@media print{svg.hlb,svg.hlf,svg.mtf,.tall{display:none}.ilc[data-lab]::before{content:none}}
/* Switch rows: the name on the left, on one line when it fits; the switch at the right edge (macOS and iOS settings rows) */
#tools label.sel.swrow{display:flex;justify-content:space-between;gap:12px}#tools label.sel.swrow>span{flex:1 1 auto;min-width:0}.skip{position:fixed;left:8px;top:-60px;z-index:50;padding:4px 10px;background:var(--bg);color:var(--fg);border:2px solid var(--accent);border-radius:var(--r-m);font-size:var(--fs-body)}.skip:focus{top:8px}main:focus{outline:none}:is(#player,#pset) label.swrow{display:flex;justify-content:space-between;align-items:center;gap:12px;width:100%}:is(#player,#pset) label.swrow>span:first-child{flex:1 1 auto;min-width:0}:is(#player,#pset) .pg[hidden]{display:none!important}.swst{display:none;font-size:var(--fs-callout);color:var(--muted)}body.marks .swst{display:inline}#pSleep{align-items:stretch}#pSleep button{display:flex;align-items:center;justify-content:center;white-space:nowrap}
#pHi{align-items:stretch}#tools #pHi label.sel{display:grid;grid-template-columns:minmax(0,1fr) auto;justify-items:start;text-align:left}#tools #pHi label.sel>:last-child{justify-self:end}#pHi .pgt{text-align:left}
#tools button.sw{width:100%;border:0!important;background:transparent!important;box-shadow:none!important;color:var(--fg);font-weight:400}
#tools .hint{margin:-4px 0 2px;font-size:var(--fs-body);line-height:1.3;color:var(--muted)}
}
/* Every screen (ÖNERİ-289): the sizes of the Bilingual Reader app's own controls (macOS 26, measured in tests/render.sh
   output, 1 pt = 1 px): text 13, controls 24 high with 8 px corners, symbols 16, settings switch 36 × 20. On a touch screen the look
   is the same; every control keeps an invisible hit area of at least 44 px around it (Apple HIG), see the (pointer:coarse) block below. */
@layer sizes{
:root{--ui-fs:13px;--ui-fs-s:12px;--ctl-h:24px;--tb-h:28px}
#tools{font-size:var(--ui-fs);gap:6px}#pHi :is(select,input[type=color],button),#palbox .lv button{height:var(--ctl-h);min-height:var(--ctl-h);font-size:var(--ui-fs)}#fontseg button,#palmode button{min-height:var(--ctl-h);padding:2px 8px;font-size:var(--ui-fs);line-height:1.25}#palbox .sws{gap:4px}
#tools :is(button,select,summary,input:not([type=checkbox]):not([type=range]):not([type=color])),#tools #pdf .menu :is(button,label,select),#tools .row2 input,
.phd button,header :is(button,select,input),:is(.tabs,.tabs2) button,.readbtn,.pager button,:is(#player,#pset) :is(button,select),#pHi :is(select,input,button),
#palbox button,#palmode button,#themebox .seg button,.ttabs [role=tab]{min-height:var(--ctl-h);font-size:var(--ui-fs);line-height:1.25}
#tools :is(button,summary):not(.tl):not(.seg button):not([role=tab]):not([role=radio]):not(.swon),#tools #pdf summary,#tools #flagbox summary,.phd button,:is(.tabs,.tabs2) button,.readbtn,.pager button,:is(#player,#pset) select{padding:3px 10px;border-radius:var(--r-m)}
#tools select,header select{padding:2px 6px;border-radius:var(--r-s)}
.ttabs{border-radius:var(--r-m)}.ttabs [role=tab]{padding:2px 4px}#palmode{border-radius:var(--r-m)}#palmode button{min-height:var(--ctl-h)}
label.sel,.row2,#tools label.sel,#pHi label.sel{font-size:var(--ui-fs);min-height:var(--tb-h)}#tools .gnote,#keylist ul,#howlist ul{font-size:var(--ui-fs-s)}#keylist h3{font-size:var(--ui-fs)}
#tools .phd h2,.phd h2{font-size:var(--fs-title3)}
.val{min-height:var(--ctl-h);border-radius:var(--r-s)}.val input{min-height:22px;font-size:var(--ui-fs)}.val .unit{font-size:var(--ui-fs-s)}
.row2 .ctl{grid-template-columns:28px 76px 28px;gap:6px}#tools .row2 .ctl button,#tools .row2 .ctl button{min-width:var(--tb-h);padding:2px}
.ic{width:16px;height:16px}
#navbtn,#menubtn,#morebtn,#findbtn,#findbar button{min-width:var(--tb-h);min-height:var(--tb-h);padding:4px}#menubtn{line-height:1}#navbtn svg{width:18px;height:14px}
#tools #themebox .tl{min-height:var(--hit);padding:3px 6px;gap:1px;border-radius:var(--r-m)}#themebox .tl .tn{font-size:var(--ui-fs-s);line-height:1.2}#themebox .tl[aria-checked="true"]{outline-width:2px}#themebox .tl[aria-checked="true"]::after{top:2px;right:5px;font-size:var(--fs-caption)}
nav{font-size:var(--ui-fs)}nav a{min-height:var(--tb-h);padding:4px 8px}nav .mod>:is(a,.mh){padding:6px 44px 6px 10px;min-height:var(--ctl-s);align-items:center}nav .fold{width:40px;height:var(--ctl-s)}nav .fold svg{width:16px;height:16px}
:is(#player,#pset) .tb{min-width:var(--tb-h);min-height:var(--tb-h);padding:4px 8px;line-height:1}#player .tb .ic{width:16px;height:16px}:is(#player,#pset) #pPlay{min-width:40px}
#player{font-size:var(--ui-fs)}:is(#player,#pset) button:not(.tb){padding:2px 8px}:is(#player,#pset) .sb{min-width:var(--ctl-h);padding:0 6px;line-height:1}
:is(#player,#pset) .val{min-width:4.2em}:is(.tabs,.tabs2) button{border-radius:var(--r-xl)}
#tools input[type=checkbox][role=switch]:not(#pset *){min-height:0;width:36px;height:20px;border-width:1.5px;border-radius:var(--r-l);background:radial-gradient(circle at 8.5px 50%,var(--muted) 6px,transparent 7px) var(--side)}
#tools input[type=checkbox][role=switch]:not(#pset *):checked{background:radial-gradient(circle at 24.5px 50%,var(--bg) 6px,transparent 7px) var(--accent)}
:is(#player,#pset) input[type=checkbox]{width:36px;height:20px;border-width:1.5px;border-radius:var(--r-l)}
:is(#player,#pset) input[type=checkbox]::before{left:3px;width:11px;height:11px}:is(#player,#pset) input[type=checkbox]:checked::before{left:18px;width:13px;height:13px}
button.sw::after{width:36px;height:20px;border-width:1.5px;border-radius:var(--r-l);background:radial-gradient(circle at 8.5px 50%,var(--muted) 6px,transparent 7px) var(--side)}
button.sw[aria-checked="true"]::after{background:radial-gradient(circle at 24.5px 50%,var(--bg) 6px,transparent 7px) var(--accent)}
#pin.sw::after{width:36px;height:20px;border-radius:var(--r-l)}#pin.sw:not([aria-checked="true"])::after{background:radial-gradient(circle at 8.5px 50%,var(--muted) 6px,transparent 7px) var(--side)}
#pin.sw[aria-checked="true"]::after{background:radial-gradient(circle at 24.5px 50%,var(--bg) 6px,transparent 7px) var(--accent)}
header{padding-top:max(5px,env(safe-area-inset-top));padding-bottom:5px}header .ttl strong{font-size:var(--ui-fs)}#hpos{font-size:var(--fs-caption)}#note{font-size:var(--ui-fs);padding:6px 12px}
:is(h1,h2.modh){font-size:calc(var(--fs,17px)*1.31);margin:28px 0 8px;padding:6px 12px}article>:is(h2,h3){font-size:calc(var(--fs,17px)*1.15)}:is(h4.sub:not([data-s]),.sub[data-s="4"]){font-size:var(--fs,17px)}
h2.lesson{font-size:var(--ui-fs);margin-top:24px}.tall,.pgn,.pcount{font-size:var(--ui-fs-s)}
:is(#player,#pset) .val input{font-size:var(--ui-fs);min-height:22px}:is(#player,#pset) .val .unit{font-size:var(--ui-fs-s)}

#tools button.sw,#tools :is(#tts,#pin,#two).sw{padding:2px 0}#palbox .swon{padding:0 4px}
#pRate,#pRateN{min-height:var(--ctl-h)}
/* ⋯ More menu and the Save as PDF dialog (ÖNERİ-283): small panels under the toolbar's right end */
#moremenu,#pdf{position:absolute;right:8px;top:calc(100% + 4px);z-index:9;display:flex;flex-direction:column;min-width:240px;max-width:calc(100vw - 16px);padding:6px;background:var(--bg);color:var(--fg);border:1px solid var(--line);border-radius:var(--r-l);box-shadow:0 6px 20px rgba(0,0,0,.18);text-align:left}
#moremenu[hidden],#pdf[hidden]{display:none}
header #moremenu button{display:flex;align-items:center;gap:8px;width:100%;min-height:var(--ctl-h);padding:4px 10px;border:0;border-radius:var(--r-s);background:none;color:var(--fg);font:inherit;font-size:var(--ui-fs);text-align:left;cursor:pointer;white-space:nowrap}
header #moremenu button:hover,header #moremenu button:focus-visible{background:var(--code)}header #moremenu button:focus-visible,#tools #palMenu button:focus-visible,.wall ol li:focus-visible{outline:2px solid var(--fg);outline-offset:-2px}header #moremenu button[hidden]{display:none}#moremenu .msep{height:1px;margin:4px 6px;background:var(--line)}
#pdf{width:min(300px,calc(100vw - 16px));padding:0 12px 12px}#pdf>.phd{margin:0;padding:8px 0;background:transparent;position:static}#pdf .phd{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 0}#pdf .phd h2{font-size:var(--fs-title3);margin:0}
#pdf .menu{position:static;box-shadow:none;border:0;padding:0;margin:0;min-width:0;background:transparent;font-size:var(--ui-fs)}
/* Color palettes (ÖNERİ-290): radio rows in a box (name, a lock on the locked ones, the first colours), + − ⋯ under it */
#palgrp{display:flex;flex-direction:column;gap:6px}#palgrp .pgt{font-weight:600}
#palList{display:flex;flex-direction:column;border:1px solid var(--outline);border-radius:var(--r-m);overflow:hidden;background:var(--bg)}
#palList .prow{display:flex;align-items:center;gap:8px;min-height:var(--tb-h);padding:2px 10px;cursor:pointer;border-top:1px solid var(--line);color:var(--fg)}#palList .prow:first-child{border-top:0}
#palList .prow[aria-checked="true"]{background:var(--side);font-weight:600}#palList .prow:focus-visible{outline:2px solid var(--accent);outline-offset:-2px}
#palList .prd{flex:none;width:14px;height:14px;border:1.5px solid var(--outline);border-radius:50%;box-sizing:border-box}#palList .prow[aria-checked="true"] .prd{border-color:var(--accent);background:radial-gradient(circle,var(--accent) 3px,transparent 3.5px)}
#palList .pnm{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}#palList .psub{flex:none;max-width:40%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:var(--ui-fs-s);font-weight:400;color:var(--muted)}
#palList .plk{flex:none;display:inline-flex;color:var(--muted)}#palList .plk .ic{width:14px;height:14px}
#palList .psw{flex:none;display:flex;gap:2px}#palList .psw i{width:9px;height:14px;border-radius:3px;box-shadow:inset 0 0 0 1px var(--line)}
#palList .pren{flex:1 1 auto;min-width:0;font:inherit;font-size:var(--ui-fs);padding:1px 4px;border:1px solid var(--accent);border-radius:4px;background:var(--bg);color:var(--fg)}
#tools .palbar{display:flex;gap:4px;align-items:center;position:relative}#tools .palbar>button{min-width:var(--tb-h);padding:2px 6px}#tools .palbar>button:disabled{opacity:.45;cursor:default}
#palMenu{position:absolute;left:0;top:calc(100% + 4px);z-index:9;display:flex;flex-direction:column;min-width:200px;padding:6px;background:var(--bg);color:var(--fg);border:1px solid var(--line);border-radius:var(--r-l);box-shadow:0 6px 20px rgba(0,0,0,.18)}
#palMenu[hidden]{display:none}#tools #palMenu button{display:flex;width:100%;min-height:var(--tb-h);padding:4px 10px;border:0;border-radius:var(--r-s);background:none;box-shadow:none;color:var(--fg);font:inherit;font-size:var(--ui-fs);text-align:left;white-space:nowrap}
#tools #palMenu button:hover,#tools #palMenu button:focus-visible{background:var(--code)}#tools #palMenu button:disabled{color:var(--muted);cursor:default}
}@layer touch{@media (pointer:coarse){#palList .prow{min-height:var(--hit)}#tools .palbar{gap:16px}#palList .pren{font-size:var(--fs-ui-l)}#tools #palMenu button{min-height:var(--hit);font-size:var(--fs-title3)}}}@layer sizes{
/* side panel views (ÖNERİ-288): Translation Issues, Keyboard Shortcuts, How This Page Works in the contents' place */
nav .sv{padding:8px 2px 24px;font-size:var(--ui-fs);line-height:1.4}nav .sv[hidden],nav ol[hidden]{display:none}nav .sv .lv{display:flex;flex-wrap:wrap;gap:6px;margin:8px 0}
#edbox{max-width:min(560px,92vw);width:560px;border:1px solid var(--outline);border-radius:var(--r-xl);background:var(--side);color:var(--fg);padding:14px 16px}
#edbox h2{font-size:var(--ui-fs);margin:0 0 8px}#edbox textarea{width:100%;box-sizing:border-box;font:inherit;font-size:var(--ui-fs);padding:6px 8px;border:1px solid var(--outline);border-radius:var(--r-m);background:var(--bg);color:var(--fg)}
#edbox p{font-size:var(--ui-fs-s);margin:6px 0}#edbox .lv{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}
#edbox button{min-height:var(--ctl-h);padding:3px 10px;border:1px solid var(--outline);border-radius:var(--r-m);background:var(--side);color:var(--fg);font:inherit;font-size:var(--ui-fs);cursor:pointer}#edbox button:disabled{color:var(--muted);cursor:default}
nav .sv h3.svh{font-size:var(--ui-fs);margin:18px 0 4px}nav .sv details{margin:10px 0}nav .sv details li{margin:6px 0}
body.review main .v [data-p]{cursor:pointer}body.editing main .v .s,body.editing main .v [data-p]{cursor:text}
.edited::before{content:"✎\\FE0E  ";color:var(--muted);font-style:normal}
#wpop #wpopX{margin:6px 0 8px}:is(#wpop,.wlt) .wal{font-size:.8em;color:var(--muted)}:is(#wpop,.wlist,.wall) .wex .wxt{display:block;font-size:inherit;margin-top:2px}#wpop #wpopX i{display:block}#wpop .wxt,.wlist .wxt,.wall .wxt{display:block;color:var(--muted);font-size:.9em}.wall .wle{display:block;color:var(--muted);font-size:.88em;margin-top:2px}.wall .wck{color:var(--accent);font-weight:700}#wpop{position:fixed;z-index:70;max-width:min(420px,92vw);overflow:visible;padding:10px 12px;border:1px solid var(--outline);border-radius:var(--r-l);background:var(--side);color:var(--fg);font-size:var(--ui-fs);box-shadow:0 4px 16px rgba(0,0,0,.25)}#wpop[hidden]{display:none}#wpop::before{content:"";position:absolute;left:var(--ax,50%);width:10px;height:10px;background:var(--side);border:1px solid var(--outline);transform:translateX(-50%) rotate(45deg)}#wpop[data-side="below"]::before{top:-6px;border-right:0;border-bottom:0}#wpop[data-side="above"]::before{bottom:-6px;border-left:0;border-top:0}#wpop:not([data-side])::before{display:none}@media (pointer:coarse),(max-width:600px){#wpop::before{display:none}}#wpop .wpin{max-height:calc(100dvh - 38px);overflow:auto;overscroll-behavior:contain}
#wpop p{margin:6px 0;line-height:1.4}#wpop .wph b{font-size:calc(var(--ui-fs) + 3px)}#wpop .lv{display:flex;gap:6px;flex-wrap:wrap}
#wpop button{min-height:var(--ctl-h);padding:3px 10px;border:1px solid var(--outline);border-radius:var(--r-m);background:var(--bg);color:var(--fg);font:inherit;cursor:pointer}#wpop button:disabled{color:var(--muted)}
@media (pointer:coarse),(max-width:600px){#wpop{left:8px!important;right:8px;bottom:84px;top:auto!important;max-width:none}#wpop .wpin{max-height:calc(100dvh - 122px)}}
#wpop .wph{margin:0 22px 4px 0;font-size:calc(var(--ui-fs) + 2px)}#wpop #wpopS{font-size:var(--ui-fs-s);margin:4px 0 0}#wpop #wpopS+#wpopT{margin-top:2px}#wpop #wpopT{font-size:var(--ui-fs-s);color:var(--muted);margin:4px 0 8px}#wpop .wx{position:absolute;top:4px;right:4px;min-height:28px;min-width:28px;padding:0;border:0;background:none;font-size:var(--fs-heading);color:var(--muted)}main .wm{font-weight:600;color:light-dark(color-mix(in srgb,var(--fg) 75%,#000),color-mix(in srgb,var(--fg) 75%,#fff))}body.marks main .wm{text-decoration:underline dotted 1px;text-underline-offset:3px}main .wm:focus-visible{outline:2px solid var(--accent);outline-offset:2px;border-radius:2px}main{touch-action:manipulation}#cardlist .xs{border:0;background:none;color:var(--muted);cursor:pointer;font:inherit}
#wtip{position:fixed;left:50%;transform:translateX(-50%);bottom:84px;z-index:55;display:flex;gap:10px;align-items:center;padding:6px 8px 6px 12px;border:1px solid var(--outline);border-radius:var(--r-l);background:var(--side);color:var(--fg);font-size:var(--ui-fs);box-shadow:0 2px 10px rgba(0,0,0,.2)}#wtip[hidden]{display:none}
#wtip button{min-height:var(--ctl-h);padding:3px 12px;border:1px solid var(--outline);border-radius:var(--r-m);background:var(--bg);color:var(--fg);font:inherit;cursor:pointer}
#player #pFlag{margin-left:10px}   /* its own hit area: not within reach of ▶ (21 px around the centre, touch) */
main .esel{outline:2px solid var(--accent);outline-offset:1px;border-radius:3px}main .esel::before{content:"☑\\FE0E ";font-style:normal}
#edbox #edlist{display:none;max-height:40vh;overflow:auto;margin:4px 0 0;padding-left:20px;font-size:var(--ui-fs-s)}#edbox.multi #edlist{display:block}
#edbox.multi textarea,#edbox.multi .edone,#edbox .edmany{display:none}#edbox.multi .edmany{display:flex}
#edsel{position:fixed;left:50%;transform:translateX(-50%);bottom:84px;z-index:60;display:flex;gap:8px;align-items:center;padding:6px 10px;border:1px solid var(--outline);border-radius:var(--r-l);background:var(--side);color:var(--fg);font-size:var(--ui-fs);box-shadow:0 2px 10px rgba(0,0,0,.2)}#edsel[hidden]{display:none}
#edsel button{min-height:var(--ctl-h);padding:3px 10px;border:1px solid var(--outline);border-radius:var(--r-m);background:var(--bg);color:var(--fg);font:inherit;cursor:pointer}
#tools .kbox{border:1px solid var(--line);border-radius:var(--r-m);padding:6px 8px}#tools .kbox .hint{margin:4px 0 0}
@media print{.edited::before{content:none}}
nav .sv button{min-height:var(--ctl-h);padding:3px 10px;border:1px solid var(--outline);border-radius:var(--r-m);background:var(--side);color:var(--fg);font:inherit;font-size:var(--ui-fs);cursor:pointer}nav .sv button:disabled{color:var(--muted);cursor:default}
nav .phd h2{flex:1 1 auto;min-width:0;overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;white-space:normal}nav .phd .phb{flex:none}
#flaglist{list-style:none;margin:8px 0 0;padding:0}#flaglist li{margin:0;padding:0}#flaglist li.muted{padding:8px 0}#flaglist a{display:block;min-height:0;padding:6px 8px;border-radius:var(--r-s);color:var(--fg);text-decoration:none;border-top:1px solid var(--line)}
/* Reset Text Size next to the value (Apple Books) */
.row2 .ctl{margin-left:auto}.row2 .rst{flex:none;margin-left:6px;min-width:24px;padding:2px 4px}.row2 .rst[hidden]{display:none}
}
@layer touch{
/* Touch screens (ÖNERİ-289): the same look, a hit area of at least 44 × 44 px around every control (an invisible ::before); text in a
   field stays 16 px (iPhone Safari zooms into a smaller field); a setting row is 44 px high, a tap on its name works its switch or list */
@media (pointer:coarse){
#tools :is(select,input:not([type=checkbox]):not([type=range]):not([type=color])),header :is(select,input:not([type=checkbox]):not([type=range]):not([type=color])),#pdf select,:is(#player,#pset) select{font-size:var(--fs-ui-l)}
#tools label.sel,#tools .row2,#pset label,#pHi label.sel,#pdf .menu label{min-height:var(--hit)}input[type=range]{height:var(--hit)}
:is(button,summary,[role=tab],[role=radio]):not(.fold){position:relative;z-index:1}
header>:is(button,.ttl)+:is(button,.ttl){margin-left:16px}:is(#player,#pset) .tp{gap:16px}:is(.tabs,.tabs2){gap:16px}#tools label.sel.swrow{margin-right:-10px;padding-right:10px}.ttabs,#palmode,#fontseg,#themebox .seg{overflow:visible}
:is(button,summary,[role=tab],[role=radio]):not(#pSet)::before{content:"";position:absolute;left:50%;top:50%;width:max(100%,44px);height:max(100%,44px);transform:translate(-50%,-50%)}
#pSet::after{content:"";position:absolute;left:50%;top:50%;width:max(100%,44px);height:max(100%,44px);transform:translate(-50%,-50%)}
nav .fold{width:44px;height:var(--hit)}#tools .phd .ttabs{margin-top:20px}#tools .phd{padding-top:12px}
}
}
"""
JS = """
// Silent copy: in a file with recorded audio "Save copy without audio" in the PDF box downloads the file strip_audio.py
// would make. The running page changes its DOM (sentence spans, classes, the "Other files" script a reader page adds)
// and a file:// page cannot fetch itself; so first, before anything changes, the document is copied and the audio blocks
// are removed from the copy at once (the audio is not held twice in memory). This script is the file's last element: everything after it was added later.
// The output has the same DOM as strip_audio.py's (not byte for byte: the browser rewrites, e.g. <rect/> → <rect></rect>).
const PRISTINE=(()=>{if(!document.getElementById('audmap'))return null;const c=document.documentElement.cloneNode(true);
 c.querySelectorAll('script#audmap[type="application/json"],script[type="text/plain"][id^="aud-"]').forEach(e=>e.remove());
 const bi=c.querySelector('script#buildinfo');if(bi)try{const d=JSON.parse(bi.textContent);Object.assign(d,{audio:'none',audio_langs:[],voices:{}});
 bi.textContent=JSON.stringify(d).replace(/<\\//g,'<\\\\/');}catch(e){}   // the copy says it has no recorded audio
 return c;})();
function noAudioHtml(){const d=document.doctype;return (d?'<!doctype '+d.name+'>\\n':'')+PRISTINE.outerHTML;}
// The whole document as it came, recorded audio included, for Save Copy with Flags… (the browsers share the text of the
// cloned script blocks, the audio is not copied in memory)
const ORIG=document.documentElement.cloneNode(true);
const root=document.documentElement;
// The page's languages in menu order; the original text first (build_reader: [source language] + the translations that exist)
const LANGS=(root.dataset.langs||'en de tr').split(' ');
// a language without its own colour takes one of the six its file does not use (--g-<lang> then works everywhere)
{const six=['en','de','tr','es','nl','ar'],free=six.filter(l=>!LANGS.some(x=>x.slice(0,2)===l));LANGS.forEach(l=>{const k=l.slice(0,2);if(!six.includes(k)&&free.length)root.style.setProperty('--g-'+k,'var(--g-'+free.shift()+')');});}
// One-language file: two-language controls are hidden, the key hint shows only keys that work
if(LANGS.length<2)document.body.classList.add('one-lang');
const KEY_OF=__KEY_OF__;
// Default second language: Turkish; German when the language being read is Turkish; if that language is not on the page,
// the first language other than the one being read
function defSide(){const c=root.dataset.lang,w=c==='tr'?'de':'tr';return w!==c&&LANGS.includes(w)?w:(LANGS.find(l=>l!==c)||'');}
// Read marks, reading position, folded modules and flags belong to the file: in Edge all file:// pages share the same
// storage; texts with the same id (a0-0) showed as read in another file too. Preferences (language, text size) are shared.
// In a reader page (web/) all files open at the same address; ?f=<file name> in the address tells them apart.
const FK=k=>'f:'+location.pathname+(new URLSearchParams(location.search).get('f')||'')+':'+k;
let lastPtr=0;addEventListener('pointerdown',()=>{lastPtr=Date.now();},true);addEventListener('keydown',()=>{lastPtr=0;},true);
const pblur=el=>{if(lastPtr&&Date.now()-lastPtr<10000)el.blur();};
// Notices (ui-template.md 10.10): a short one stays 4 s + 0.4 s a word, at most 10 s (Longer: twice as long, at most 20 s; Until
// Closed: until ✕); a longer text or stay=true stays until ✕. The time stops while the pointer, the focus or a touch is on it and while
// the tab is hidden; afterwards at least 3 s are left. Setting: ⚙ Settings > General > Notices (this browser).
const NT={t:0,left:0,at:0,paused:false,why:new Set()};   // why: the reasons it waits (hover, focus, touch, hidden): it goes on when none is left
function noteMs(t,stay){const m=store.get('notices')||'standard',w=(String(t).trim().match(/\\S+/g)||[]).length,ms=4000+400*w;
 if(stay||m==='closed'||ms>10000)return Infinity;return m==='longer'?Math.min(20000,ms*2):ms;}
function noteRun(ms){clearTimeout(NT.t);NT.left=ms;NT.at=Date.now();if(ms!==Infinity&&!NT.paused&&!document.hidden)NT.t=setTimeout(noteHide,ms);}
function noteHide(){clearTimeout(NT.t);const n=document.getElementById('note');n.classList.remove('on');n.inert=true;}
function notePause(r,v){const n=document.getElementById('note');v?NT.why.add(r):NT.why.delete(r);if(!n.classList.contains('on'))return;const on=NT.why.size>0;
 if(on&&!NT.paused){NT.paused=true;clearTimeout(NT.t);if(NT.left!==Infinity)NT.left=Math.max(0,NT.left-(Date.now()-NT.at));}
 else if(!on&&NT.paused){NT.paused=false;noteRun(NT.left===Infinity?Infinity:Math.max(3000,NT.left));}}
// ▶ ↺ ✓ in a notice are drawn with the page's icons (ÖNERİ-264); a screen reader reads the word instead
const NICON={'▶':['play','Play'],'↺':['repeat','Repeat'],'✓':['check','Done']};
function iconText(el,t){el.textContent='';String(t).split(/([▶↺✓])/).forEach(x=>{const i=NICON[x];if(!i){if(x)el.append(x);return;}
 el.insertAdjacentHTML('beforeend','<svg class="ic ni" aria-hidden="true"><use href="#i-'+i[0]+'"/></svg><span class="sr">'+T(i[1])+'</span>');});}
function note(t,stay){const n=document.getElementById('note');iconText(n.querySelector('#notet'),t);n.classList.add('on');n.inert=false;window.inertSync?.();NT.why=new Set([...(n.matches(':hover')?['hover']:[]),...(n.contains(document.activeElement)?['focus']:[]),...(document.hidden?['hidden']:[])]);NT.paused=NT.why.size>0;noteRun(noteMs(t,stay));}
{const n=document.getElementById('note');n.inert=true;n.addEventListener('mouseenter',()=>notePause('hover',true));n.addEventListener('mouseleave',()=>notePause('hover',false));
 n.addEventListener('focusin',()=>notePause('focus',true));n.addEventListener('focusout',e=>{if(!n.contains(e.relatedTarget))notePause('focus',false);});n.addEventListener('touchstart',()=>notePause('touch',true),{passive:true});
 n.addEventListener('touchend',()=>notePause('touch',false));document.getElementById('notex').addEventListener('click',noteHide);
 document.addEventListener('visibilitychange',()=>notePause('hidden',document.hidden));}
const store={get:k=>{try{return localStorage.getItem(k)}catch(e){return null}},set:(k,v)=>{try{localStorage.setItem(k,v)}catch(e){}}};
// Display language: menus, buttons, tooltips and messages in en / tr / de. The dictionary is embedded at build time from ui_text.json (#ui18n),
// keyed by the English text. Fixed texts are translated once at start (not the text content .v, headings and contents names),
// changing texts through T(). The choice is per device and shared by all files; default the browser's language (tr, de; else en). A change
// applies at once, without reloading: a reload of a file that was moved or renamed since it was opened shows "File not found"
// (11.12.2026). The first untouched copy (PRISTINE) is taken before translating; the silent copy opens in its own language too.
const I18N=(()=>{try{return JSON.parse(document.getElementById('ui18n').textContent)}catch(e){return {}}})();
let UIL=(()=>{const s=store.get('uiLang');if(s==='en'||s==='tr'||s==='de')return s;const n=(navigator.language||'').slice(0,2).toLowerCase();return n==='tr'||n==='de'?n:'en';})();
function T(s,o){let r=UIL!=='en'&&I18N[s]&&I18N[s][UIL]||s;if(o)r=r.replace(/\\{(\\w+)\\}/g,(m,k)=>k in o?o[k]:m);return r;}
// On a Mac, iPhone or iPad the modifier is written ⌥ (Option-click), elsewhere Alt+ (H-52)
const MACK=/Mac|iPhone|iPad/.test(navigator.platform||navigator.userAgent)?s=>s.replace(/Alt\\+(?=[←→])/g,'⌥').replace(/Alt\\+/g,'⌥-'):s=>s;
// Reverse dictionary of a language: its text -> the English key; texts with {placeholders} as patterns
const I18R={};
function i18nRev(l){if(I18R[l])return I18R[l];const ex={},tp=[];const esc=x=>x.replace(/[.*+?^$()|[\\]\\\\]/g,'\\\\$&');
 for(const k in I18N){const v=l==='en'?k:I18N[k]&&I18N[k][l];if(!v)continue;ex[v]=k;ex[MACK(v)]=k;
  if(/\\{\\w+\\}/.test(v)){const ns=[];const src='^'+v.split(/\\{(\\w+)\\}/).map((x,i)=>i%2?(ns.push(x),'([\\\\s\\\\S]+?)'):esc(x)).join('')+'$';tp.push([new RegExp(src),k,ns]);}}
 return I18R[l]={ex,tp};}
// One text from language a to language b; null when it is not an interface text
// Two English texts can share a translation (Auto, Automatic: Automatisch); the English key of a text written here is kept
// with its node and attribute (TK) and used again while the text is unchanged
const TK=new WeakMap();
function trText(x,a,b,tpl,node,att){const k=x.trim();if(!k)return null;const to=en=>b==='en'?en:(I18N[en]&&I18N[en][b])||en;
 const put=(en,g)=>{let v=to(en);if(g)Object.keys(g).forEach(n=>{v=v.split('{'+n+'}').join(g[n]);});v=MACK(v);const r=x.replace(k,v);if(node){const m=TK.get(node)||{};m[att]={w:r,en,g};TK.set(node,m);}return r===x?null:r;};
 const kept=node&&TK.get(node)?.[att];if(kept&&kept.w===x)return put(kept.en,kept.g);
 const R=i18nRev(a),e=R.ex[k];if(e!=null)return put(e);
 if(tpl)for(const [re,en,ns] of R.tp){const m=k.match(re);if(!m)continue;const g={};ns.forEach((n,i)=>{g[n]=m[i+1];});return put(en,g);}
 return null;}
// Every interface text of the page from language a to b (not the texts themselves, their headings and the contents names)
function retranslate(a,b,tpl){if(a===b)return;
 const w=document.createTreeWalker(document.body,NodeFilter.SHOW_ELEMENT|NodeFilter.SHOW_TEXT,{acceptNode:n=>n.nodeType===1&&(n.classList.contains('v')||n.getAttribute('translate')==='no'||n.tagName==='SCRIPT'||n.tagName==='STYLE'||(n.tagName==='H3'&&!n.hasAttribute('data-ui'))||(n.tagName==='STRONG'&&n.parentElement.tagName==='HEADER'))?NodeFilter.FILTER_REJECT:NodeFilter.FILTER_ACCEPT});
 let n;while(n=w.nextNode()){if(n.nodeType===3){if(n.parentElement.tagName==='A'&&n.parentElement.closest('nav'))continue;const v=trText(n.nodeValue,a,b,tpl,n,'#');if(v!=null)n.nodeValue=v;}
  else for(const t of ['title','aria-label','placeholder','aria-valuetext']){const x=n.getAttribute(t);if(x){const v=trText(x,a,b,tpl,n,t);if(v!=null)n.setAttribute(t,v);}}}
 document.querySelectorAll('h3 .tag,h3 a.src').forEach(e=>{if(e.title){const v=trText(e.title,a,b,tpl);if(v!=null)e.title=v;}const v=e.classList.contains('tag')&&trText(e.textContent,a,b,tpl);if(v)e.textContent=v;});}
retranslate('en',UIL,false);
// Display language changed in ⚙ Settings > General: the page changes language in place; texts made by the page itself
// (key list, tooltips with a language name, counters) are made again (relang, filled further down)
const RELANG=[];
// Reset All Settings… and Clear This File's Browser Data… (ÖNERİ-280): the keys are removed, then every setting is read again and applied
// in place by the same code as a change by hand (no reload: a moved file reloads as "File not found"); filled further down
const RESET=[];
function setUIL(l){const a=UIL;if(l===a)return;retranslate(a,l,true);UIL=l;RELANG.forEach(f=>{try{f()}catch(e){}});}
(()=>{const ul=document.getElementById('uilang');if(!ul)return;const s=store.get('uiLang');ul.value=s==='en'||s==='tr'||s==='de'?s:'';
 ul.addEventListener('change',()=>{if(ul.value)store.set('uiLang',ul.value);else try{localStorage.removeItem('uiLang')}catch(e){}
  const n=(navigator.language||'').slice(0,2).toLowerCase();setUIL(ul.value||(n==='tr'||n==='de'?n:'en'));
  note(T('Display language: {l}',{l:ul.options[ul.selectedIndex].textContent}));});})();
// When the language changes the paragraph at the top of the screen stays in place: find it first, change, then scroll to the same paragraph.
// Reading line: the first third of the area below the top bar (above the middle of the screen, where the eye usually is).
// The first visible text block (paragraph, heading, list line, code) that crosses the line or lies below it counts.
const BLOCKS='main h1,main h2,article h3,article h4,article h5,article h6,article p,article li,article pre';
function topAnchor(){const hb=document.querySelector('header').getBoundingClientRect().bottom;const y=hb+(innerHeight-hb)/3;
 for(const el of document.querySelectorAll(BLOCKS)){if(el.closest('.v:not(.on),.hidden'))continue;
  const r=el.getBoundingClientRect();if(!r.height||r.bottom<=y)continue;if(el.tagName==='P'&&el.closest('li'))continue;
  const il=el.classList.contains('ilc');const p=il?el.dataset.ilp:el.closest('.v [data-p]')?.dataset.p;const a=el.closest('article')||nextArticle(el);
  return {a,p:p??null,il,el,top:r.top,line:y,ratio:r.top<y?(y-r.top)/r.height:0};}
 return null;}
function nextArticle(el){let n=el;while(n&&!(n.tagName==='ARTICLE'&&!n.classList.contains('hidden')&&!n.classList.contains('sp-off')))n=n.nextElementSibling||n.parentElement?.nextElementSibling;return n||null;}
function show(a,v){const bs=a.querySelectorAll('.tabs button');if(!bs.length)return;const has=x=>[...bs].some(b=>b.dataset.v===x);const pick=has(v)?v:has('en')?'en':bs[0].dataset.v;
 bs.forEach(b=>{b.setAttribute('aria-checked',b.dataset.v===pick);b.tabIndex=b.dataset.v===pick?0:-1;});a.querySelectorAll('.v').forEach(d=>d.classList.toggle('on',d.dataset.v===pick));sideOf(a);}
// Side by side: the second language on the right; blocks with the same number get the same height, lines stay aligned
const wide=()=>matchMedia('(min-width: 700px)').matches;  // side by side from 700 px
// Layout: side by side (sbs), under each paragraph (p), under each sentence (s). Below 700 px p instead of side by side.
// Default: colours by paragraph, read-aloud on; the user's choice (off included) is saved and wins
let lay=store.get('lay')||'sbs',col=store.get('col')??'p';
const effLay=()=>lay==='sbs'&&!wide()?'p':lay;
// Colours that are off (ÖNERİ-273: the 12 colours each have an on/off switch; an off colour stays in its place and is skipped):
// the n-th paragraph or sentence gets the n-th colour that is on. data-cn keeps the number, data-c the colour; cRecolor after a change.
// The state comes from the selected palette (below), read here before the colour code runs.
// Color palettes (ÖNERİ-290, like the profiles of macOS Terminal): a palette is the 12 sentence and paragraph colours of the light
// and the dark themes (with their on/off state) and the read-aloud highlight. The list: File Colors (the colours the file was built
// with in the app; locked; only when they differ from Original), Original (the page's own colours; locked) and this browser's
// palettes (localStorage "palettes", shared by every reading file). A browser without palettes takes the file's embedded ones
// (#palettes: the app's palettes) once. Each file remembers its palette (FK palette); a file without a choice opens with File
// Colors when it has them (ÖNERİ-246), else with the palette chosen last in this browser ("lastPalette"). A change to a locked
// palette goes into a copy. Older data become palettes once: the browser's Set as Default (myColors) and this file's change (FK colors).
const PK=['light','dark','off','fill','frame','width','style','text','anim'];
const pjs=id=>{try{return JSON.parse(document.getElementById(id).textContent)}catch(e){return null}},jg=k=>{try{return JSON.parse(localStorage.getItem(k)||'null')}catch(e){return null}};
const CD=pjs('colorDefaults'),CF=pjs('colorFactory')||CD;
const pvals=o=>{const r={};PK.forEach(k=>{if(o&&o[k]!==undefined)r[k]=Array.isArray(o[k])?[...o[k]]:o[k];});return r;};
// o over base: the 12 light and dark colours position by position (an older value may hold fewer), the other keys whole
const pmerge=(base,o)=>{const r=Object.assign(pvals(base),pvals(o));['light','dark'].forEach(k=>{const a=[...(base[k]||[])];(Array.isArray(o&&o[k])?o[k]:[]).slice(0,12).forEach((c,i)=>{if(typeof c==='string'&&/^#[0-9a-fA-F]{6}$/.test(c))a[i]=c;});r[k]=a;});return r;};
const psame=(a,b)=>PK.every(k=>JSON.stringify(a&&a[k]!==undefined?a[k]:null)===JSON.stringify(b&&b[k]!==undefined?b[k]:null));
const OWN=!!CD&&!!CF&&!psame(CD,CF);
const palNewId=()=>'p'+Date.now().toString(36)+Math.random().toString(36).slice(2,7);
const palOk=x=>!!x&&typeof x.id==='string'&&!!x.id&&x.id!=='file'&&x.id!=='original'&&typeof x.name==='string'&&Array.isArray(x.light)&&x.light.length===12&&Array.isArray(x.dark)&&x.dark.length===12;
function palRead(){const p=jg('palettes');return Array.isArray(p)?p.filter(palOk):null;}
let PALS=[];
function palWrite(){store.set('palettes',JSON.stringify(PALS));}
function palAll(){const r=[];if(OWN)r.push(Object.assign({id:'file',name:T('File Colors'),locked:true},pvals(CD)));
 if(CF)r.push(Object.assign({id:'original',name:T('Original'),locked:true},pvals(CF)));return r.concat(PALS);}
const palById=id=>palAll().find(p=>p.id===id)||null;
// a name no other palette has: "Pastel copy", "Pastel copy 2" … (Finder); a copy of "Pastel copy" is "Pastel copy 2" too
function palUniq(n,skip){const used=new Set(palAll().filter(p=>p.id!==skip).map(p=>p.name));if(!used.has(n))return n;let k=2;while(used.has(n+' '+k))k++;return n+' '+k;}
function palCopyName(n){const suf=T('{n} copy',{n:''}),b=n.replace(/ [0-9]+$/,'');return palUniq(b.endsWith(suf)&&b.length>suf.length?b:n+suf);}
// Nothing chosen yet: Pastel when the app embedded it (the app's default palette), else Original
function palSel(){const s=store.get(FK('palette'));if(s&&palById(s))return s;if(OWN)return 'file';const l=store.get('lastPalette');return l&&l!=='file'&&palById(l)?l:(palById('pastel')?'pastel':'original');}
const eff=()=>Object.assign(pvals(CF),pvals(palById(palSel())));
// the app palette the file's colours come from (its name under File Colors)
function palSrc(){const e=(pjs('palettes')||[]).find(p=>p&&Array.isArray(p.light)&&psame(Object.assign(pvals(CF),pvals(p)),CD));return e&&e.name?String(e.name):'';}
function palInit(){if(!CD)return;let p=palRead();const emb=(pjs('palettes')||[]).filter(x=>x&&Array.isArray(x.light)).map(x=>Object.assign({id:String(x.id||palNewId()),name:String(x.name||'')},pmerge(CF,x))).filter(palOk);
 if((p===null||(!p.length&&!store.get('palettesIn')))&&emb.length){p=emb;store.set('palettesIn','1');}
 PALS=p||[];let ch=false;
 const add=(v,name)=>{let x=PALS.find(y=>psame(y,v));if(!x){x=Object.assign({id:palNewId(),name:palUniq(name)},v);PALS.push(x);}ch=true;return x;};
 const my=jg('myColors');if(my&&typeof my==='object'&&Object.keys(my).length){const x=add(pmerge(CF,my),T('My Default Colors'));if(!store.get('lastPalette'))store.set('lastPalette',x.id);}
 const fc=jg(FK('colors'));if(fc&&typeof fc==='object'&&Object.keys(fc).length){const t=(document.querySelector('header strong')||{}).textContent||document.title;
  const x=add(pmerge(CD,fc),T('Colors of “{t}”',{t:t.trim().slice(0,40)}));if(!store.get(FK('palette')))store.set(FK('palette'),x.id);}
 if(ch||store.get('palettes')===null&&PALS.length)palWrite();try{localStorage.removeItem('myColors');localStorage.removeItem(FK('colors'));}catch(e){}}
palInit();
function cOff(){const o=CD?eff().off:null;return Array.isArray(o)?o:[];}
let CON=null;const cOn=()=>CON||(CON=(o=>{const r=[...Array(12).keys()].filter(i=>!o.includes(i));return r.length>=2?r:[...Array(12).keys()];})(cOff()));
function cSet(e,n){e.dataset.cn=n;const o=cOn();e.dataset.c=o[((n%o.length)+o.length)%o.length];}
function cRecolor(){CON=null;document.querySelectorAll('[data-cn]').forEach(e=>{const o=cOn(),n=+e.dataset.cn;e.dataset.c=o[n%o.length];});}
// TTSH: read-aloud's hook for a language change; the read-aloud code below defines it
let TTSH=null;
function sideOf(a){const rh=TTSH&&TTSH.role(a),g=root.dataset.side||'',e=effLay();let side=null,sec=null;
 // The right column's language: the second language in the menu; another one if it equals the left column's
 const cur=a.querySelector('.v.on')?.dataset.v,has=v=>!!a.querySelector(':scope>.v[data-v="'+v+'"]');
 const s=g?[g,...LANGS].find(v=>v&&v!==cur&&has(v))||'':'';
 a.querySelectorAll('.ilc').forEach(x=>x.remove());a.classList.remove('il','il-s');a.querySelectorAll('.sm').forEach(x=>x.classList.remove('sm'));
 a.querySelectorAll('.v').forEach(d=>{const isSec=!!s&&!d.classList.contains('on')&&d.dataset.v===s;if(isSec)sec=d;
  const on=isSec&&e==='sbs';d.classList.toggle('side',on);if(on)side=d;});
 a.classList.toggle('sbs',!!side);const on=a.querySelector('.v.on');
 {const k2=[...a.querySelectorAll('.tabs2 button')];k2.forEach(b=>{const on=!!sec&&b.dataset.v===sec.dataset.v;b.setAttribute('aria-checked',on);b.tabIndex=on?0:-1;});if(k2.length&&!k2.some(b=>b.tabIndex===0))k2[0].tabIndex=0;}
 // sm: this paragraph's sentences match those in the other language one to one (every split paragraph when one language shows)
 // If the sentence counts differ (the translation split a sentence in two) sentences are grouped by length (alignS);
 // a group has the same colour in the left and right language and shows together in the under-each-other mode.
 on?.querySelectorAll('p[data-p],li[data-p]').forEach(x=>{const p=+x.dataset.p,L=sp(x);
  if(!sec){L.forEach((t,i)=>{t.dataset.g=i;cSet(t,p+i);});if(L.length)x.classList.add('sm');return;}
  const o=sec.querySelector('[data-p="'+x.dataset.p+'"]'),Rr=o?sp(o):[];if(!L.length||!Rr.length)return;
  const gs=L.length===Rr.length?L.map(()=>[1,1]):alignS(L.map(t=>t.textContent.length),Rr.map(t=>t.textContent.length));
  let i=0,j=0;gs.forEach(([da,db],g)=>{L.slice(i,i+da).concat(Rr.slice(j,j+db)).forEach(t=>{t.dataset.g=g;cSet(t,p+g);});i+=da;j+=db;});
  x.classList.add('sm');o.classList.add('sm');});
 if(sec&&!side&&on){a.classList.add('il');if(e==='s')a.classList.add('il-s');
  on.querySelectorAll('[data-p]').forEach(x=>{const o=sec.querySelector('[data-p="'+x.dataset.p+'"]');
   if(!o||(x.tagName==='PRE'&&o.textContent===x.textContent))return;
   if(e==='s'&&x.classList.contains('sm')){const L=sp(x),Rr=sp(o);
    for(let g=0;g<=+L[L.length-1].dataset.g;g++){const last=L.filter(t=>+t.dataset.g===g).pop();if(!last)continue;
     const k=document.createElement('span');k.className='s ilc';k.dataset.g=g;cSet(k,+last.dataset.cn);k.dataset.ilp=x.dataset.p;k.lang=sec.lang;
     Rr.filter(t=>+t.dataset.g===g).forEach(t=>t.childNodes.forEach(n=>k.appendChild(n.cloneNode(true))));last.after(k);}}
   else x.after(ilc(o,x.dataset.p,sec.lang));});}
 align(a);if(rh)TTSH.move(a,rh);}
const sp=x=>[...x.querySelectorAll(':scope>.s:not(.ilc)')];
// Sentence alignment (like the Gale-Church method, simplified): matches left and right sentence lengths in groups of 1-1, 1-2, 2-1, 1-3, 3-1, 2-2
// and picks the path with the smallest proportional length difference. Result [[left count, right count], ...].
function alignS(a,b){const n=a.length,m=b.length,sum=x=>x.reduce((u,v)=>u+v,0),ra=sum(b)/Math.max(1,sum(a));
 const D=[...Array(n+1)].map(()=>Array(m+1).fill(Infinity)),P=[...Array(n+1)].map(()=>Array(m+1).fill(null));D[0][0]=0;
 for(let i=0;i<=n;i++)for(let j=0;j<=m;j++){if(D[i][j]===Infinity)continue;
  for(const [di,dj] of [[1,1],[1,2],[2,1],[1,3],[3,1],[2,2]]){const I=i+di,J=j+dj;if(I>n||J>m)continue;
   const la=sum(a.slice(i,I))*ra,lb=sum(b.slice(j,J)),c=D[i][j]+Math.abs(la-lb)/(la+lb+1)+(di===1&&dj===1?0:0.15);
   if(c<D[I][J]){D[I][J]=c;P[I][J]=[i,j];}}}
 if(D[n][m]===Infinity)return [[n,m]];const g=[];let i=n,j=m;while(i||j){const [pi,pj]=P[i][j];g.unshift([i-pi,j-pj]);i=pi;j=pj;}return g;}
function ilc(o,p,lang){const k=o.cloneNode(true);k.removeAttribute('data-p');k.style.minHeight='';k.classList.remove('flash');k.classList.add('ilc');
 k.dataset.ilp=p;k.lang=o.getAttribute('lang')||lang;return k;}
// Sentences: the browser's sentence splitter (Intl.Segmenter). A paragraph is split only if it splits into the same number of sentences in every language
// and no boundary falls inside an inner element such as a link or bold text; otherwise it stays a paragraph.
const SEG={};const segOf=l=>SEG[l]||(SEG[l]=new Intl.Segmenter(l,{granularity:'sentence'}));
// Long Arabic sentence: Arabic has few full stops, the browser counts a paragraph as one sentence (measured in a long Arabic document:
// 127 of 381 paragraphs longer than 400 characters, the longest 2,059). A sentence over 300 characters is split at ، ؛ : and pause marks;
// a part has at least 120 characters. A verse paragraph is split the same way; only with an embedded recording it stays whole (ayWhole).
const LONG=300,PIECE=120,CLAUSE=/[\u060C\u061B:\u06D6-\u06DC]\\s*/g;
// Abbreviations: Intl.Segmenter ends a sentence after "z. B." or "Fr." before a capital ("Man kann z. | B. unter …"); a cut whose text
// ends in an abbreviation of the language (languages.json "abbr") or in a single letter with a dot is not a sentence end. Python
// (translate_doc.repair) uses the same list and rule, so the page and the translation count the same sentences. The rule
// for a single letter holds for Latin letters only ("z. B."); Arabic letters count only when listed (د. أ. ص.), so a year
// marker م. or هـ. at the end of a sentence still ends it. ، and ؛ never end a sentence, ؟ does (the browser's rules).
const ABBR=__ABBR__;
function abbrEnd(s,l){const m=s.replace(/\\s+$/,'').match(/(\\S+)\\.$/);if(!m)return false;const w=m[1].replace(/^[("„“«]+/,'');
 return /^\\p{Script=Latin}$/u.test(w)||(ABBR[l.slice(0,2)]||[]).includes(w.toLowerCase());}
function segCuts(t,l){const c=[];if(!window.Intl||!Intl.Segmenter)return c;for(const g of segOf(l).segment(t)){if(g.index>0&&!abbrEnd(t.slice(0,g.index),l))c.push(g.index);
 if(RTL.has(l)&&g.segment.length>LONG){let last=0;for(const m of g.segment.matchAll(CLAUSE)){const k=m.index+m[0].length;
  if(k-last>=PIECE&&g.segment.slice(k).trim().length>=PIECE/2){c.push(g.index+k);last=k;}}}}return c;}
function ayWhole(b){if(!b.dataset.ayah)return false;if(window.AYAH_WHOLE)return true;try{return !!AUD[langOf(b)]?.t?.[cleanText(b)]}catch(e){return false}}
// If a boundary falls inside bold, italic or a link the element is split in two at the boundary: <strong>A. B</strong> ->
// <strong>A. </strong><strong>B</strong>. Only an element with a single text node; term glosses (.gl) and nested elements are not split (the paragraph is not split).
const SPLITTABLE=/^(STRONG|EM|B|I|A)$/;
function splitAt(e,cuts){let off=0;for(const n of [...e.childNodes]){const len=n.textContent.length;
  if(n.nodeType===1&&SPLITTABLE.test(n.tagName)&&n.childNodes.length===1&&n.firstChild.nodeType===3)
   cuts.filter(c=>c>off&&c<off+len).sort((a,b)=>b-a).forEach(c=>{const k=n.cloneNode(false);k.appendChild(n.firstChild.splitText(c-off));n.after(k);});
  off+=len;}}
// Paragraph with line breaks ("\\" in md, e.g. a litany): the units are the lines; it is split only at line breaks
function brCuts(e){const c=[],L=e.textContent.length;let off=0;for(const n of e.childNodes){if(n.nodeName==='BR'&&off>0&&off<L)c.push(off);off+=n.textContent.length;}return c;}
function cutsOf(e,lang){const br=brCuts(e),cuts=br.length?br:segCuts(e.textContent,lang);
 if(cuts.length)splitAt(e,cuts);
 const ok=[];let off=0;for(const n of e.childNodes){const len=n.textContent.length;
  for(const c of cuts){if(c===off&&len)ok.push([n,0]);else if(n.nodeType===3&&c>off&&c<off+len)ok.push([n,c-off]);}off+=len;}
 return ok.length===cuts.length?ok:null;}
function wrapS(e,ok){const starts=new Set();const by=new Map();ok.forEach(([n,k])=>{if(!by.has(n))by.set(n,[]);by.get(n).push(k);});
 by.forEach((ks,n)=>{ks.sort((x,y)=>y-x).forEach(k=>starts.add(k?n.splitText(k):n));});
 let cur=null,i=0;for(const kid of [...e.childNodes]){if(!cur||starts.has(kid)){cur=document.createElement('span');cur.className='s';
  cur.dataset.s=i;cSet(cur,+e.dataset.p+i);i++;e.insertBefore(cur,kid);}cur.appendChild(kid);}
 e.classList.add('has-s');}
let sentDone=false;
// Each paragraph is split in its own language; sentence by sentence display and sentence colours apply only when the two languages on screen
// have the same sentence count (sm class, sideOf), else that paragraph stays a paragraph. Measured: when all languages had to match
// only 255 of 339 multi-sentence paragraphs were split; translations split long English sentences in two.
// Sentences are wrapped once, by whoever needs them first (colours by sentence, read-aloud, a paragraph with line breaks while an
// article is being laid out). The sentence groups of an article (sideOf: .sm, data-g, the colour per sentence) were made only
// when the caller ran sideOf afterwards: wrapped during the layout of one article, the articles laid out before it stayed
// without groups and showed the paragraph colour in "sentences" mode (Kita file: articles 0–3 of 5). After wrapping, every
// article is grouped again once the current step is done.
function ensureSentences(){if(sentDone)return false;sentDone=true;
 document.querySelectorAll('.v p[data-p],.v li[data-p]').forEach(e=>{if(ayWhole(e))return;const c=cutsOf(e,e.closest('.v').lang);if(c&&c.length)wrapS(e,c);});
 setTimeout(()=>keep(topAnchor(),()=>document.querySelectorAll('article').forEach(sideOf)),0);return true;}
function layoutBody(){const v=root.dataset.side||'',e=effLay(),b=document.body.classList;
 if(v&&e==='s')ensureSentences();b.toggle('sbs',!!v&&e==='sbs');b.toggle('il',!!v&&e!=='sbs');
 langLabels();laySync();}
function setLay(v){keep(topAnchor(),()=>{lay=v;layoutBody();applyNav();document.querySelectorAll('article').forEach(sideOf);});
 store.set('lay',v);document.getElementById('lay').value=v;if(v!=='sbs')store.set('layLast',v);}
function setCol(v){const fresh=v==='s'&&ensureSentences();col=v;const b=document.body.classList;
 keep(topAnchor(),()=>{b.toggle('col-p',v==='p');b.toggle('col-s',v==='s');if(fresh)document.querySelectorAll('article').forEach(sideOf);});
 store.set('col',v);document.getElementById('col').value=v;}
function baseOf(v){const p=v.querySelector('p[data-p]');if(!p)return NaN;const s=document.createElement('span');s.style.cssText='display:inline-block;width:0;height:0';p.prepend(s);
 const b=s.getBoundingClientRect().bottom-p.getBoundingClientRect().top;s.remove();return b;}
function align(a){a.querySelectorAll('.v [data-p]').forEach(e=>e.style.minHeight='');a.querySelectorAll('.v .ln').forEach(p=>{p.classList.remove('ln');p.querySelectorAll(':scope>.s').forEach(s=>s.style.minHeight='');});a.querySelectorAll('.v').forEach(v=>v.style.removeProperty('--bt'));if(!a.classList.contains('sbs'))return;
 const on=a.querySelector('.v.on'),sd=a.querySelector('.v.side');
 // The Arabic font has a large ascent: with the boxes aligned the Arabic line's baseline was 7.5 px lower.
 // The other column's paragraphs get half this difference as top padding: the boxes (colour, highlight) stay aligned, the text lines up.
 // Shifting the Arabic (position:relative) shifted its box too and broke the alignment. Half the difference was chosen by eye:
 // at 0 the Arabic sat lower, at the full difference (7 px) the tops of the letters stood above the Turkish.
 const ar=[on,sd].find(v=>RTL.has(v.lang)),ot=ar&&(ar===on?sd:on);if(ar&&ot&&!RTL.has(ot.lang)){const d=(baseOf(ar)-baseOf(ot))/2;if(isFinite(d)&&d>0)ot.style.setProperty('--bt',d.toFixed(1)+'px');}const pairs=[];
 on.querySelectorAll('[data-p]').forEach(e=>{const o=sd.querySelector('[data-p="'+e.dataset.p+'"]');if(o)pairs.push([e,o,Math.max(e.getBoundingClientRect().height,o.getBoundingClientRect().height)]);});
 // Fractional height: offsetHeight rounds to an integer, over 13 paragraphs 3 px of drift added up
 // Line alignment: in a paragraph with the same number of lines in both languages each line has the height of its counterpart; the paragraph (colour box) stays one
 if(a.querySelector('.v [data-p] br'))ensureSentences();const lp=[];
 on.querySelectorAll('[data-p]').forEach(e=>{const o=sd.querySelector('[data-p="'+e.dataset.p+'"]');if(!o||!e.querySelector(':scope>.s>br')||!o.querySelector(':scope>.s>br'))return;
  let A=[...e.querySelectorAll(':scope>.s')],B=[...o.querySelectorAll(':scope>.s')];
  // A trailing italic-only line (source or status note, e.g. "Narrated from the Prophet.") may exist in one language only: it is not counted in matching
  const note=x=>{const t=x.textContent.trim();return !!t&&[...x.querySelectorAll('em,i')].map(m=>m.textContent).join('').trim()===t;};
  if(A.length===B.length+1&&note(A[A.length-1]))A=A.slice(0,-1);else if(B.length===A.length+1&&note(B[B.length-1]))B=B.slice(0,-1);
  if(A.length&&A.length===B.length){e.classList.add('ln');o.classList.add('ln');lp.push([A,B]);}});
 if(lp.length){const hs=lp.map(([A,B])=>A.map((x,i)=>Math.max(x.getBoundingClientRect().height,B[i].getBoundingClientRect().height)));
  lp.forEach(([A,B],k)=>A.forEach((x,i)=>{x.style.minHeight=B[i].style.minHeight=hs[k][i]+'px';}));
  pairs.forEach(x=>{x[2]=Math.max(x[0].getBoundingClientRect().height,x[1].getBoundingClientRect().height);});}
 pairs.forEach(([e,o,h])=>{e.style.minHeight=o.style.minHeight=h+'px';});try{if(hlBox.length)requestAnimationFrame(hlDraw);}catch(e){}}
// The language being read and the second language are saved per file; init: the default at opening is not saved (so it does not count as the user's choice)
function setSide(v,init){(init?f=>keep(null,f):langKeep)(()=>{root.dataset.side=v;layoutBody();applyNav();document.querySelectorAll('article').forEach(sideOf);});
 if(!init){store.set(FK('side'),v);if(v)store.set('sideLast',v);}if(v)document.getElementById('side').value=v;
 document.body.classList.toggle('two',!!v);const t=document.getElementById('two');swSet('two',!!v);laySync();langLabels();}
// Scrolling done by the page itself (language, text size, window size) does not hide the top bar: the user should see the result
let quietUntil=0;function quiet(){quietUntil=Date.now()+500;}
// Flash on language change: the target is chosen in one function: while audio plays the paragraph being read,
// else the paragraph on the reading line. On a language change the target is not searched again but matched by data-p; exactly two elements flash (left and right
// paragraph with the same number; on a narrow screen the paragraph and the second-language line under it), the previous flash is cleared.
function flashTarget(){try{if(TS.st==='play'&&TS.follow&&TS.src){const x=ttsCur(),e=x&&x.el;if(e&&e.isConnected){const ic=e.closest('.ilc'),b=ic||e.closest('[data-p]');
  if(b)return {a:b.closest('article'),p:ic?ic.dataset.ilp:b.dataset.p,reading:true};}}}catch(e){}
 const an=topAnchor();return an&&an.a?{a:an.a,p:an.p,an,reading:false}:null;}
// When the flash ends the mark is removed: a leftover .flash replayed the animation in text that was hidden and shown again (Single page, search)
// and a paragraph not being read flashed
['animationend','animationcancel'].forEach(t=>addEventListener(t,e=>{if(e.animationName==='flash')e.target.classList.remove('flash');}));
function flashPair(a,p){document.querySelectorAll('.flash').forEach(e=>e.classList.remove('flash'));if(!a||p==null)return;
 const L=a.querySelector(':scope>.v.on [data-p="'+p+'"]'),R=a.querySelector(':scope>.v.side [data-p="'+p+'"]')||a.querySelector(':scope>.v.on .ilc[data-ilp="'+p+'"]:not(.s)');
 const E=[L,R].filter(Boolean);void document.body.offsetWidth;E.forEach(e=>e.classList.add('flash'));}
// Language change: with Follow on the paragraph being read, with it off or nothing being read the paragraph on the reading line stays in place
// and flashes in both columns; the page is not taken to the paragraph being read (that only happens in refocus).
function langKeep(change){const T=flashTarget();let an=T&&T.an;
 if(T&&T.reading){const e=T.a.querySelector(':scope>.v.on [data-p="'+T.p+'"]')||T.a.querySelector('.ilc[data-ilp="'+T.p+'"]');if(e){const r=e.getBoundingClientRect();an={a:T.a,p:T.p,il:false,el:e,top:r.top,line:r.top,ratio:0};}}
 keep(an||null,change,true);if(T&&T.p!=null)flashPair(T.a,T.p);}
function keep(anchor,change,noFlash){quiet();change();if(!anchor)return;let t=anchor.el;
 if(anchor.p!==null&&anchor.a){t=(anchor.il&&anchor.a.querySelector('.v.on .ilc[data-ilp="'+anchor.p+'"]'))||anchor.a.querySelector('.v.on [data-p="'+anchor.p+'"]')||anchor.a;}
 // If the block overflows the top of the screen keep the ratio of the line being read (the block height changes between languages)
 const r=t.getBoundingClientRect();window.scrollBy(0,anchor.ratio?r.top-(anchor.line-anchor.ratio*r.height):r.top-anchor.top);
 if(anchor.p!==null&&!noFlash)flashPair(anchor.a,anchor.p);}
// The language changes in all texts together.
// If the new language is the second language they swap: the left column gets the new language, the right column the old one.
function setLang(v,init){const old=root.dataset.lang,sd=root.dataset.side||'',swap=!!sd&&v===sd&&!!old&&old!==v;
 (init?f=>keep(null,f):langKeep)(()=>{if(swap){root.dataset.side=old;document.getElementById('side').value=old;}document.querySelectorAll('article').forEach(a=>show(a,v));root.dataset.lang=v;const q=document.getElementById('q');if(q&&q.value.trim())search(q.value.trim());});
 if(!init){store.set(FK('lang'),v);if(swap){store.set(FK('side'),old);store.set('sideLast',old);}}document.getElementById('lang').value=v;}
// Shortcuts (ÖNERİ-254): a language's letter (T, D, E, I Spanish, L Dutch, B Arabic) or its number (1-5, menu order) makes it the main
// language of all texts; ⇧ + the letter or number makes it the second language (on if it was off). Choosing the other column's
// language swaps the two. Every change is said in a note. S side by side, A under each paragraph, N/P next/previous text,
// R read aloud from the reading line (with text selected: the selection), F wrong translation flag, / search, ? keys,
// + / - text size, < > speech speed (ÖNERİ-304). With reading on (playing or paused): space play/pause, ← → sentence; ↑ ↓ paragraph while playing (ttsKey).
const KEYS={t:'tr',d:'de',e:'en',i:LANGS.includes('es')?'es':'en',l:'nl',b:'ar'};LANGS.forEach((l,i)=>KEYS[i+1]=l);
document.addEventListener('keydown',e=>{if(e.metaKey||e.ctrlKey||e.altKey||e.target.closest?.('input,select,textarea'))return;
 const k=e.key.toLowerCase(),dig=/^Digit[1-9]$/.test(e.code||'')?e.code.slice(5):null;
 // a character key: off with the setting "Single-key shortcuts"; it pauses only inside a text field (above) or an open menu or
 // dialog (type-to-select there); on a button or link (e.g. Skip to Text after Tab) it works (ui-template.md 10.13)
 if(k.length===1&&k!==' '&&(store.get('keys')==='0'||e.target.closest?.('[role=menu],[role=menuitem],[role=listbox],[role=dialog],dialog,details[open]')))return;
 if(k==='/'){e.preventDefault();findOpen();return;}if(k==='?'){e.preventDefault();showKeys();return;}
 if(ttsKey(e,k))return;
 // S always toggles side by side (even with an under-each-other layout chosen in the menu); on a narrow screen there is no side by side, so under each paragraph
 if(k==='s'){const v=root.dataset.side||'';if(v&&(effLay()==='sbs'||!wide())){setSide('');sayLay();return;}
  if(lay!=='sbs')setLay('sbs');if(!v)setSide(store.get('sideLast')||defSide());sayLay();return;}
 if(k==='n'||k==='p'){jump(k==='n'?1:-1);sayText();return;}
 if(SP.on&&(k==='arrowleft'||k==='arrowright')){e.preventDefault();goText(k==='arrowright'?1:-1);return;}
 // A toggles under each other: if under each other is on the second language closes (symmetric with S)
 if(k==='a'){const v=root.dataset.side||'';if(v&&effLay()!=='sbs'){setSide('');sayLay();return;}
  setLay(store.get('layLast')||'p');if(!v)setSide(store.get('sideLast')||defSide());sayLay();return;}
 if(k==='+'||k==='='){fontStep(1);return;}if(k==='-'){fontStep(-1);return;}
 if(k==='r'){if(selInfo())readSel();else fromHere();return;}if(k==='f'){toggleFlag();return;}if(k==='x'){ttsOther();return;}
 if(k==='c'){if(!document.body.classList.contains('nonav')&&!navPeek){const h=document.querySelector('nav .phd h2');h.tabIndex=-1;h.focus();return;}peekNav();note(T(document.body.classList.contains('nonav')?'Contents: hidden':'Contents: shown'));return;}if(k==='h'){hdrHide(!document.body.classList.contains('hdr-hidden'),true);note(T(document.body.classList.contains('hdr-hidden')?'Toolbar: hidden':'Toolbar: shown'));return;}
 const v=KEYS[dig||k];if(!v||!LANGS.includes(v))return;e.preventDefault();langKey(v,e.shiftKey);});
// The same rule for every key: without ⇧ the main language, with ⇧ the second language. The language already in its place:
// while reading, back to the paragraph being read (refocus); the note says what is shown.
function langKey(v,second){const L=root.dataset.lang,R=root.dataset.side||'';
 if(!second){if(v===L){refocus();note(T('Main language: {l}',{l:langName(v)}));return;}setLang(v);}
 else{if(v===R){refocus();note(T('Second language: {l}',{l:langName(v)}));return;}if(v===L&&R)setLang(R);else if(v!==L)setSide(v);else{note(T('{l} is the main language already.',{l:langName(v)}));return;}}
 const nl=root.dataset.lang,ns=root.dataset.side||'';note(T('Main language: {l}',{l:langName(nl)})+(ns?' | '+T('Second language: {l}',{l:langName(ns)}):''));}
// N / P: the next or previous text relative to the text whose title is right under the top bar. Measured from the reading line,
// after a short previous text (a quiz line) the line fell on the same text again and P stood still.
// Single page: N the next text; P inside a text goes to its start, at its start to the previous text (its start)
function sayLay(){const v=root.dataset.side;note(!v?T('Second language: off'):T('{l}: {how}',{l:langName(v),how:T(effLay()==='sbs'?'Side by side':effLay()==='s'?'Under each sentence':'Under each paragraph')}));}
function sayText(){const a=SP.on?SP.cur:null;if(a)note(T('Text {i} / {n}',{i:TEXTS.indexOf(a)+1,n:TEXTS.length})+': '+titleOf(a));}
function jump(d){if(SP.on){if(d<0&&SP.cur.getBoundingClientRect().top<document.querySelector('header').offsetHeight-26){hold();scrollTo(0,0);return;}goText(d);return;}
 const arts=[...document.querySelectorAll('article')].filter(a=>!a.classList.contains('hidden'));
 // Measuring line: where scrollIntoView brings the text (scroll-margin: top bar height - 12); the same with the top bar hidden
 const L=document.querySelector('header').offsetHeight-12;const top=a=>a.getBoundingClientRect().top-L;
 let t;if(d>0){t=arts.find(a=>top(a)>14);}
 else{let i=-1;arts.forEach((a,k)=>{if(top(a)<=14)i=k;});if(i<0)return;t=top(arts[i])<-14?arts[i]:arts[i-1];}
 if(t){hold();t.scrollIntoView({block:'start'});}}
// Text size (no upper limit); the place being read is kept
function fontStep(d){fontSet((parseInt(getComputedStyle(root).getPropertyValue('--fs'))||17)+d);}
const showFs=()=>{document.getElementById('fsin').value=parseInt(getComputedStyle(root).getPropertyValue('--fs'))||17;const r=document.getElementById('fsr');if(r)r.hidden=!store.get('fs');};
function fsReset(){keep(topAnchor(),()=>{root.style.removeProperty('--fs');document.querySelectorAll('article.sbs').forEach(align);});try{localStorage.removeItem('fs')}catch(e){}showFs();
 try{if(fsArEl)fsArEl.value=fsArCur();}catch(e){}}
function fontSet(n){n=Math.max(6,Math.round(n));  // no upper limit; a floor of 6 px so the text does not vanish
 keep(topAnchor(),()=>{root.style.setProperty('--fs',n+'px');document.querySelectorAll('article.sbs').forEach(align);});store.set('fs',n);showFs();
 try{if(fsArEl)fsArEl.value=fsArCur();}catch(e){}}
// Line spacing: one factor (--ls) grows line, paragraph and list spacing together
function lsSet(f){f=Math.max(0.5,Math.round(f*10)/10);keep(topAnchor(),()=>{root.style.setProperty('--ls',f);document.querySelectorAll('article.sbs').forEach(align);});store.set('ls',f);document.getElementById('lsin').value=f.toFixed(1);}

// The language buttons above a text change the language of all texts too: the left buttons the left column, the right buttons (tabs2) the second language;
// choosing the left column's language on the right swaps the two. Position and flash follow the langKeep rule (even if the language does not change).
document.addEventListener('click',e=>{const b=e.target.closest('.tabs button');if(!b)return;
 quiet();const v=b.dataset.v,L=root.dataset.lang,R=root.dataset.side||'';
 if(b.closest('.tabs2')){if(v===R){refocus();return;}if(v===L){if(R)setLang(R);}else setSide(v);}else{if(v===L){refocus();return;}setLang(v);}});
// Language buttons of the right column: a copy of the buttons at the start of the article, visible only side by side
// The tooltip says which button changes which column (left: main language, all texts; right: second language)
document.querySelectorAll('article>.tabs').forEach(t=>{const k=t.cloneNode(true);k.classList.add('tabs2');t.after(k);});
// J-26: arrow keys move in a language group and choose (radio group)
document.addEventListener('keydown',e=>{const b=e.target.closest?.(':is(.tabs,.tabs2) [role=radio]');const d={ArrowLeft:-1,ArrowUp:-1,ArrowRight:1,ArrowDown:1}[e.key];if(!b||d==null)return;
 e.preventDefault();e.stopPropagation();const bs=[...b.parentElement.querySelectorAll('[role=radio]')],n=bs[(bs.indexOf(b)+d+bs.length)%bs.length];n.focus();n.click();},true);
function tabTitles(){document.querySelectorAll('article>.tabs:not(.tabs2)').forEach(t=>{const k=t.nextElementSibling;k.setAttribute('aria-label',T('Right column language (all texts)'));
 t.setAttribute('aria-label',T('Left column language (all texts)'));
 t.querySelectorAll('button').forEach(b=>b.title=T('Shows all texts in {l} in the left column (main language)',{l:langName(b.dataset.v)}));
 k.querySelectorAll('button').forEach(b=>b.title=T('Shows {l} in the right column of all texts (key {k})',{l:langName(b.dataset.v),k:KEY_OF[b.dataset.v]||''}));});}
tabTitles();RELANG.push(tabTitles);
document.getElementById('lang').addEventListener('change',e=>{setLang(e.target.value);pblur(e.target);});
// Hidden if there is no element without text (general texts)
if(!document.querySelector('article.empty'))document.getElementById('empty').hidden=true;
document.getElementById('empty').addEventListener('click',e=>{const h=document.body.classList.toggle('hide-empty');
 document.querySelectorAll('article.empty').forEach(a=>a.classList.toggle('hidden',h));
 e.target.textContent=T(h?'Show Empty Items':'Hide Empty Items');});
// Search (ÖNERİ-251): 🔍 in the bar or / opens a find bar under the bar, as in Safari and Apple Books: every match in the languages
// shown is marked, the current one in its own colour, "3 / 35" counts them, ↑ ↓ (⇧ Enter / Enter) go to the previous / next
// match, Esc or ✕ closes the bar and removes the marks. The texts are not filtered: the contents show the number of matches
// of each text. In Single Page a match in another text shows that text.
let timer,HITS=[],HI=-1;const fbar=document.getElementById('findbar'),qin=document.getElementById('q');
qin.addEventListener('input',e=>{clearTimeout(timer);timer=setTimeout(()=>search(e.target.value.trim()),250)});
qin.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();clearTimeout(timer);if(qin.value.trim()&&!HITS.length)search(qin.value.trim());else goHit(HI+(e.shiftKey?-1:1));}});
function hitsText(){const h=document.getElementById('hits');h.textContent=!qin.value.trim()?'':HITS.length?T('{i} / {n}',{i:HI+1,n:HITS.length}):T('No matches');}
// Matching (J-01, J-03, ÖNERİ-298): the text and the query are lowered in the text's language (Turkish İ/i), a letter of the
// query without a mark also finds the marked ones (cocuk: çocuk, Ubung: Übung, ı/i, ss: ß); a marked letter only itself.
// Positions go back to the original text: the marks are built as nodes, the text is never parsed as HTML.
const noMark=c=>c.normalize('NFD').replace(/\\p{M}/gu,'').replace('ı','i');
function lowerIn(x,lg){try{return x.toLocaleLowerCase(lg||undefined)}catch(e){return x.toLowerCase()}}
function findIn(v,q,lg){const U=[];for(let i=0;i<v.length;i++)for(const c of lowerIn(v[i],lg)){const b=noMark(c);if(b)U.push({c,b,i});}
 const Q=[...lowerIn(q.normalize('NFC'),lg)].filter(c=>noMark(c)),R=[];if(!Q.length)return R;
 const plain=c=>noMark(c)===c&&c!=='ı';
 for(let p=0;p<U.length;){let j=0,k=p;
  while(j<Q.length&&k<U.length){const u=U[k],c=Q[j];if(u.c==='ß'&&c==='s'&&Q[j+1]==='s'){j+=2;k++;}else if(c===u.c||(plain(c)&&c===u.b)){j++;k++;}else break;}
  if(j===Q.length){R.push([U[p].i,U[k-1].i+1]);p=k;}else p++;}
 return R;}
function search(q){document.querySelectorAll('main mark').forEach(m=>m.replaceWith(m.textContent));document.querySelectorAll('article').forEach(a=>a.normalize());
 document.querySelectorAll('nav .hitn').forEach(x=>x.remove());HITS=[];HI=-1;
 const arts=[...document.querySelectorAll('article')].filter(a=>!a.classList.contains('hidden'));const h=document.getElementById('hits');h.title='';
 if(!q){hitsText();return}
 const per={};let n=0;
 arts.forEach(a=>{const w=document.createTreeWalker(a,NodeFilter.SHOW_TEXT);const nodes=[];let k=0;
  while(w.nextNode())if(!w.currentNode.parentElement.closest('.v:not(.on):not(.side),.tabs,.tabs2,.pager,.readrow'))nodes.push(w.currentNode);
  nodes.forEach(t=>{const lg=t.parentElement.closest('[lang]')?.lang||'';const v=t.nodeValue,M=findIn(v,q,lg);if(!M.length)return;
   const f=document.createDocumentFragment();let at=0;
   M.forEach(([x,y])=>{if(x>at)f.append(document.createTextNode(v.slice(at,x)));const m=document.createElement('mark');m.textContent=v.slice(x,y);f.append(m);at=y;n++;k++;per[lg]=(per[lg]||0)+1;});
   if(at<v.length)f.append(document.createTextNode(v.slice(at)));t.replaceWith(f);});
  const l=k&&document.querySelector('nav a[href="#'+a.id+'"]');if(l){const b=document.createElement('span');b.className='hitn';b.textContent=k;b.title=T('{n} matches',{n:k});l.append(b);}});
 HITS=[...document.querySelectorAll('main mark')];
 if(Object.keys(per).length>1)h.title=Object.entries(per).map(([l,c])=>l.toUpperCase()+' '+c).join(' | ');
 // the first match at or after the reading line
 if(HITS.length){const an=topAnchor(),y=an?an.line:0;let i=HITS.findIndex(m=>m.getBoundingClientRect().top>=y-4&&m.getClientRects().length);goHit(i<0?0:i);}else hitsText();}
function goHit(i){if(!HITS.length){hitsText();return;}HI=(i+HITS.length)%HITS.length;HITS.forEach(m=>m.classList.remove('cur'));const m=HITS[HI];m.classList.add('cur');
 const a=m.closest('article');if(SP.on&&a&&a!==SP.cur&&TEXTS.includes(a))showText(a,false,false);quiet();m.scrollIntoView({block:'center'});hitsText();}
function findOpen(){fbar.hidden=false;document.getElementById('findbtn').setAttribute('aria-expanded','true');hh();qin.focus();qin.select();}
function findClose(){if(fbar.hidden)return;fbar.hidden=true;document.getElementById('findbtn').setAttribute('aria-expanded','false');qin.value='';search('');hh();document.getElementById('findbtn').focus();}
document.getElementById('findbtn').addEventListener('click',()=>fbar.hidden?findOpen():findClose());
document.getElementById('qnext').addEventListener('click',()=>goHit(HI+1));document.getElementById('qprev').addEventListener('click',()=>goHit(HI-1));
document.getElementById('qx').addEventListener('click',()=>findClose());

// The file name is not shortened: first one line at the interface size (--ui-fs, 13 px), if it does not fit two lines 13 -> 12 px
// (9 pt), if it still does not fit as many lines as needed at 12 px; with several lines the bar's top/bottom padding shrinks.
function fitTitle(){const t=document.querySelector('header strong'),h=t.closest('header');
 const lines=()=>Math.round(t.getBoundingClientRect().height/(parseFloat(getComputedStyle(t).fontSize)*1.2));
 const fits=(px,n)=>{t.style.fontSize=px+'px';t.style.whiteSpace=n===1?'nowrap':'normal';
  return n===1?t.scrollWidth<=t.clientWidth:lines()<=n;};
 const f=parseFloat(getComputedStyle(root).getPropertyValue('--ui-fs'))||13;let ok=fits(f,1);if(!ok)ok=[f,12].some(px=>fits(px,2));if(!ok)fits(12,99);
 h.classList.toggle('multi',t.style.whiteSpace!=='nowrap'&&lines()>1);}
fitTitle();
const hh=()=>root.style.setProperty('--hh',document.querySelector('header').offsetHeight+'px');hh();
// When the window size changes the block being read stays in place: the block found at the last scroll (lastAn) is brought back
let lastAn=null,resizing=false;
addEventListener('resize',()=>{if(resizing)return;resizing=true;requestAnimationFrame(()=>{resizing=false;
 keep(lastAn&&lastAn.el.isConnected?lastAn:null,()=>{fitTitle();hh();layoutBody();document.querySelectorAll('article').forEach(sideOf);applyNav();});});});
// Second language list: choosing the main language swaps the two languages (otherwise both columns would show the same language), none turns it off
document.getElementById('side').addEventListener('change',e=>{const v=e.target.value,R=root.dataset.side||'';if(v&&R&&v===root.dataset.lang)setLang(R);else setSide(v);pblur(e.target);});
document.getElementById('lay').addEventListener('change',e=>{setLay(e.target.value);pblur(e.target);});
document.getElementById('col').addEventListener('change',e=>{setCol(e.target.value);pblur(e.target);});
document.getElementById('fsm').addEventListener('click',()=>fontStep(-1));document.getElementById('fsr').addEventListener('click',()=>{fsReset();byId('fsin').focus();});document.getElementById('fsp').addEventListener('click',()=>fontStep(1));
document.getElementById('fsin').addEventListener('change',e=>{const n=parseFloat(e.target.value);if(n>0)fontSet(n);else showFs();});
// Arabic text size: separate buttons, a shared preference; if not chosen 1.3 times the general size (CSS --fs-ar)
const fsArEl=document.getElementById('fsain');
const fsArCur=()=>parseInt(getComputedStyle(root).getPropertyValue('--fs-ar'))||Math.round((parseInt(getComputedStyle(root).getPropertyValue('--fs'))||17)*1.3);
function fsArSet(n){n=Math.max(6,Math.round(n));keep(topAnchor(),()=>{root.style.setProperty('--fs-ar',n+'px');document.querySelectorAll('article.sbs').forEach(align);});store.set('fsAr',n);fsArEl.value=n;}
if(fsArEl){if(store.get('fsAr'))root.style.setProperty('--fs-ar',store.get('fsAr')+'px');fsArEl.value=fsArCur();
 document.getElementById('fsam').addEventListener('click',()=>fsArSet(fsArCur()-1));document.getElementById('fsap').addEventListener('click',()=>fsArSet(fsArCur()+1));
 fsArEl.addEventListener('change',e=>{const n=parseFloat(e.target.value);if(n>0)fsArSet(n);else fsArEl.value=fsArCur();});}
const lsNow=()=>parseFloat(getComputedStyle(root).getPropertyValue('--ls'))||1;
document.getElementById('lsm').addEventListener('click',()=>lsSet(lsNow()-0.1));document.getElementById('lsp').addEventListener('click',()=>lsSet(lsNow()+0.1));
document.getElementById('lsin').addEventListener('change',e=>{const f=parseFloat(e.target.value);if(f>0)lsSet(f);else e.target.value=lsNow().toFixed(1);});
// Two languages: the button turns the second language on; only then the second language and layout lists show
document.getElementById('two').addEventListener('click',()=>{const v=root.dataset.side||'';
 setSide(v?'':(store.get('sideLast')||defSide()));});
// Progress bar, the text being read in the contents and the reading position (stored in the browser)
// The read mark is set by hand: a button at the end of each text (an automatic mark counted every text scrolled past as read)
// Old marks without a file name: all ids are moved to the first file on this page that has them, then deleted
function oldMarks(){let o=null;try{o=JSON.parse(store.get('readMarks')||'null')}catch(e){}
 if(!Array.isArray(o)||!o.length||!o.every(id=>document.getElementById(id)))return '[]';try{localStorage.removeItem('readMarks')}catch(e){}return JSON.stringify(o);}
const read=new Set(JSON.parse(store.get(FK('readMarks'))||oldMarks()));let curLink=null,saveT,ticking=false,lastY=scrollY;
const navOf=id=>document.querySelector('nav a[href="#'+id+'"]');
function markRead(id,on){on?read.add(id):read.delete(id);navOf(id)?.classList.toggle('read',on);
 // The state (✓ Read) is a separate label, the button always names the action (Mark as read / Mark as unread)
 const b=document.querySelector('#'+id+' .readbtn');if(b){b.textContent=T(on?'Mark as Unread':'Mark as Read');b.parentElement.classList.toggle('on',on);}
 store.set(FK('readMarks'),JSON.stringify([...read]));}
document.querySelectorAll('article:not(.empty)').forEach(a=>{const row=document.createElement('div');row.className='readrow';
 row.innerHTML='<span class="readst">'+T('✓ Already read')+'</span>';const b=document.createElement('button');b.type='button';b.className='readbtn';
 row.appendChild(b);a.appendChild(row);b.addEventListener('click',()=>markRead(a.id,!read.has(a.id)));markRead(a.id,read.has(a.id));});
// Contents column: button and C key; with side by side on it closes by itself when the screen gets narrower than 1200 px
let navAuto=null,navPeek=false,KEEPNAV=store.get('navKeep')!=='0';
// Two states (ui-template.md 2): Keep open (Contents button or ⌃ ⌘ S; beside the text, remembered) and Peek (⌄ or C; over the text,
// closes when a text is chosen, the text is clicked, the pointer leaves the panel or Esc). In a narrow window only Peek.
// The reason for closing is kept separately: otherwise a panel opened by hand below 1200 stayed open below 860 and covered the text.
// Each threshold crossing clears the manual choice; at a width where it is closed by default a panel opened by hand opens over the text.
function navAutoState(){return innerWidth<=860?'narrow':(document.body.classList.contains('sbs')&&innerWidth<1200)?'sbs':'open';}
function applyNav(){const a=navAutoState();if(a!==navAuto){navAuto=a;navPeek=false;}
 const pref=store.get('navKeep'),kept=!navPeek&&a!=='narrow'&&(pref==='1'||(pref!=='0'&&a==='open')),closed=!kept&&!navPeek;const was=document.body.classList.contains('nonav');
 document.body.classList.toggle('nonav',closed);document.body.classList.toggle('navover',navPeek);
 const pk=document.getElementById('navkeep');if(pk){pk.hidden=a==='narrow';pk.setAttribute('aria-pressed',String(kept));}
 if(was&&!closed)requestAnimationFrame(()=>revealCur(true));
 document.getElementById('navbtn').setAttribute('aria-expanded',String(!closed));if(window.inertSync)inertSync();
 // J-21: a contents panel opened over the text takes the focus; closed, the focus goes back to Contents
 const nav=document.querySelector('nav');if(!was&&closed&&nav&&nav.contains(document.activeElement))document.getElementById('navbtn').focus();
 if(was&&!closed&&document.body.classList.contains('navover')&&nav){const h=nav.querySelector('.phd h2')||nav;h.tabIndex=-1;h.focus({preventScroll:true});}}
// The line of the text being read stays visible in the panel; in a folded module the module line is shown
function revealCur(force){const nav=document.querySelector('nav');if(!curLink||getComputedStyle(nav).display==='none')return;
 const l=curLink.offsetParent?curLink:curLink.closest('.mod')?.querySelector(':scope>:is(.mh,a)');if(!l)return;
 const r=l.getBoundingClientRect(),nr=nav.getBoundingClientRect();
 if(force||r.top<nr.top+40||r.bottom>nr.bottom-40)nav.scrollTop+=r.top-nr.top-nr.height/3;}
// An element without text is not in the contents: on such an element the line of the previous text is highlighted
function prevLink(a){let n=a;while((n=n.previousElementSibling))if(n.tagName==='ARTICLE'&&navOf(n.id))return navOf(n.id);return null;}
function navApply(){keep(topAnchor(),()=>{applyNav();document.querySelectorAll('article.sbs').forEach(align);});}
// the Contents button: keeps the panel open beside the text or closes it (in a narrow window: Peek)
function toggleNav(){const open=!document.body.classList.contains('nonav');if(navAutoState()==='narrow'){navPeek=!open;}
 else if(navPeek){navPeek=false;}else{KEEPNAV=!open;store.set('navKeep',KEEPNAV?'1':'0');}if(navPeek||KEEPNAV)setTools(false);navApply();}
function peekNav(on){if(!navPeek&&!document.body.classList.contains('nonav')){const h=document.querySelector('nav .phd h2');h.tabIndex=-1;h.focus();return;}   // kept open: to the panel
 navPeek=on===undefined?!navPeek:on;if(navPeek)setTools(false);navApply();}
function keepNav(){KEEPNAV=true;store.set('navKeep','1');navPeek=false;setTools(false);navApply();}
// One window at a time: contents (when opened at the top), ⚙ settings and the player's ⚙ panel; opening one closes the others
function navOverClose(){if(navPeek){navPeek=false;applyNav();}}
document.getElementById('navpeek').addEventListener('click',()=>peekNav());
document.getElementById('navkeep').addEventListener('click',()=>{if(!navPeek&&!document.body.classList.contains('nonav')){KEEPNAV=false;store.set('navKeep','0');navPeek=true;navApply();}else keepNav();});
// Peek closes when the pointer leaves the panel (not when it was opened from the keyboard and the pointer never came in)
{let t=0;const nav=document.querySelector('nav');nav.addEventListener('mouseleave',()=>{if(navPeek)t=setTimeout(()=>{if(navPeek&&!nav.matches(':hover'))navOverClose();},400);});
 nav.addEventListener('mouseenter',()=>clearTimeout(t));}
document.addEventListener('keydown',e=>{if(e.ctrlKey&&e.metaKey&&!e.altKey&&(e.key||'').toLowerCase()==='s'){e.preventDefault();toggleNav();}});
document.getElementById('navx').addEventListener('click',()=>{if(navPeek)navOverClose();else if(!document.body.classList.contains('nonav')){KEEPNAV=false;store.set('navKeep','0');navApply();}if(typeof sideView==='function'&&SV!=='toc')setTimeout(()=>sideView('toc'),0);});
document.getElementById('scrim').addEventListener('click',()=>{navOverClose();setTools(false);});
document.getElementById('navbtn').addEventListener('click',toggleNav);
// ☰ menu: stays open after a choice inside it (so the result is seen); closes with a click outside or Esc
const menuBtn=document.getElementById('menubtn');
function setTools(o){if(o){navOverClose();if(typeof moreOpen==='function'&&!byId('moremenu').hidden)moreOpen(false);if(typeof pdfDlg==='function')pdfDlg(false);}document.body.classList.toggle('tools-open',o);menuBtn.setAttribute('aria-expanded',o);byId('pSet').setAttribute('aria-expanded',o&&TAB==='audio');}
// ⚙ Settings in four tabs: General, Appearance, Audio, Languages (the common order: arayuz-tasarimi references/ui-template.md). The last tab is kept in this browser.
// The player's ⚙ opens the Audio tab (the read-aloud options live there: on a phone the bottom panel scrolls, the player stays small).
let TAB=['lang','look','audio','gen'].includes(store.get('toolsTab'))?store.get('toolsTab'):'gen';
function setTab(t,focus){TAB=t;store.set('toolsTab',t);document.querySelectorAll('.ttabs [role=tab]').forEach(b=>{const on=b.dataset.tab===t;b.setAttribute('aria-selected',on);b.tabIndex=on?0:-1;if(on&&focus)b.focus();});
 document.querySelectorAll('#tools .tpan').forEach(p=>p.hidden=p.id!=='tp-'+t);byId('pSet').setAttribute('aria-expanded',document.body.classList.contains('tools-open')&&t==='audio');}
let TOPEN=null;function openTools(t,from){TOPEN=from||null;setTab(t);setTools(true);byId('tp-'+t).scrollIntoView({block:'nearest'});}
document.querySelectorAll('.ttabs [role=tab]').forEach(b=>{b.addEventListener('click',()=>setTab(b.dataset.tab));
 b.addEventListener('keydown',e=>{const all=[...document.querySelectorAll('.ttabs [role=tab]')],i=all.indexOf(b),d={ArrowLeft:-1,ArrowRight:1,Home:-99,End:99}[e.key];if(!d)return;e.preventDefault();e.stopPropagation();
  setTab(all[Math.max(0,Math.min(all.length-1,d===-99?0:d===99?all.length-1:(i+d+all.length)%all.length))].dataset.tab,true);});});
document.getElementById('toolsx').addEventListener('click',()=>setTools(false));
menuBtn.addEventListener('click',()=>{TOPEN=menuBtn;setTools(!document.body.classList.contains('tools-open'));});
// the path at the time of the click: a control that is drawn again on click (a colour's On/Off) is no longer in the panel
// when this runs, but it was clicked inside it (11.12.2026: the menu closed)
document.addEventListener('click',e=>{if(document.body.classList.contains('tools-open')&&!e.composedPath().some(n=>n.nodeType===1&&n.matches('#tools,#menubtn,#pSet,#pRep')))setTools(false);});
// Esc: with a menu open it only closes the menu; a second Esc stops reading
document.addEventListener('keydown',e=>{if(e.key!=='Escape')return;if(!byId('findbar').hidden&&(e.target.closest?.('#findbar')||document.activeElement===document.body)){e.preventDefault();findClose();return;}
 if(!byId('moremenu').hidden){e.preventDefault();moreOpen(false);byId('morebtn').focus();return;}if(!byId('pdf').hidden){e.preventDefault();pdfDlg(false);byId('morebtn').focus();return;}
 if(document.body.classList.contains('tools-open')){e.preventDefault();const t=TOPEN||menuBtn;setTools(false);t.focus();return;}if(document.body.classList.contains('navover')){navOverClose();return;}userStop();});
document.querySelector('nav').addEventListener('click',e=>{if(e.target.closest('a')&&navPeek)setTimeout(navOverClose,150);});   // a short moment: the choice is seen
// The top bar hides while reading: hidden when scrolling down, visible when scrolling up or when the mouse reaches the top edge; 📌 pins it, H key
let pinned=store.get('pin')==='1';
// Jumping from the contents or with N/P does not hide the bar: the text comes right under the bar, no space stays above it
let holdBar=0;const hold=()=>{holdBar=Date.now()+800;quiet();hdrHide(false);};
document.querySelector('header').addEventListener('click',quiet,true);document.querySelector('header').addEventListener('change',quiet,true);
function hdrHide(h,manual){if(h&&!manual&&(pinned||Date.now()<holdBar))return;document.body.classList.toggle('hdr-hidden',h);}
document.addEventListener('click',e=>{if(e.target.closest('nav a,a.src')&&!e.target.closest('a.src'))hold();},true);
document.getElementById('pin').addEventListener('click',e=>{pinned=!pinned;store.set('pin',pinned?'1':'0');swSet('pin',pinned);if(pinned)hdrHide(false);});
swSet('pin',pinned);
addEventListener('mousemove',e=>{if(e.clientY<24)hdrHide(false);},{passive:true});
document.querySelector('header').addEventListener('click',e=>{const b=e.target.closest('button');if(b&&e.detail)b.blur();});
// If an element in the hidden bar gets focus (Tab) the bar shows at once; otherwise the browser scrolled the page to show the element
document.querySelector('header').addEventListener('focusin',()=>{const h=document.querySelector('header');if(!document.body.classList.contains('hdr-hidden'))return;
 h.style.transition='none';document.body.classList.remove('hdr-hidden');void h.offsetHeight;requestAnimationFrame(()=>h.style.transition='');});
function onScroll(){if(location.hash&&!SP.on){const h=document.getElementById(decodeURIComponent(location.hash.slice(1)));
 if(h){const r=h.getBoundingClientRect();if(r.bottom<0||r.top>innerHeight)try{history.replaceState(history.state,'',location.pathname+location.search)}catch(e){}}}
 ticking=false;const dy=scrollY-lastY;lastY=scrollY;
 const busy=!document.getElementById('findbar').hidden||document.getElementById('pdf').open||document.body.classList.contains('tools-open')||Date.now()<quietUntil;
 if(!busy){if(dy>6&&scrollY>200)hdrHide(true);else if(dy<-6)hdrHide(false);}
 const max=document.documentElement.scrollHeight-innerHeight-innerHeight;
 document.getElementById('prog').style.width=Math.min(100,Math.max(0,scrollY/Math.max(1,max)*100))+'%';
 const an=topAnchor();if(an){lastAn=an;prMark(an.el);}if(!an||!an.a)return;const l=navOf(an.a.id)||prevLink(an.a);
 if(l!==curLink){curLink?.classList.remove('cur');curLink=l;if(l){l.classList.add('cur');revealCur(false);}}
 clearTimeout(saveT);saveT=setTimeout(()=>store.set(FK('pos'),JSON.stringify({a:an.a.id,p:an.p})),400);}
addEventListener('scroll',()=>{if(!ticking){ticking=true;requestAnimationFrame(onScroll);}},{passive:true});
// PDF: in print the side by side view is laid out row by row (the same block of both languages in each row); the on-screen height matching
// was invalid at the print width.
function buildRows(){document.querySelectorAll('article.sbs').forEach(a=>{const on=a.querySelector('.v.on'),sd=a.querySelector('.v.side');
 const box=document.createElement('div');box.className='rows';
 on.querySelectorAll('[data-p]').forEach(e=>{const o=sd.querySelector('[data-p="'+e.dataset.p+'"]');const row=document.createElement('div');row.className='row';
  [e,o].forEach((x,i)=>{const c=document.createElement('div');c.className='cell';c.lang=(i?sd:on).lang;
   if(x){let k=x.cloneNode(true);k.style.minHeight='';k.classList.remove('flash');if(x.tagName==='LI'){const ul=document.createElement(x.parentElement&&x.parentElement.tagName==='OL'?'ol':'ul');ul.appendChild(k);k=ul;}c.appendChild(k);}
   row.appendChild(c);});box.appendChild(row);});
 a.appendChild(box);a.classList.add('printing');});}
function clearRows(){document.querySelectorAll('.rows').forEach(r=>r.remove());document.querySelectorAll('article.printing').forEach(a=>a.classList.remove('printing'));}
const pageStyle=document.createElement('style');document.head.appendChild(pageStyle);
function preparePrint(){prMark(null,true);clearRows();if(document.body.classList.contains('sbs'))buildRows();
 const size=document.getElementById('pdfsize').value,o=document.getElementById('pdforient').value;
 pageStyle.textContent='@page{size:'+size+' '+o+';margin:'+(size==='A5'?'8mm 8mm 10mm':'12mm 12mm 14mm')+'}';}
addEventListener('beforeprint',preparePrint);addEventListener('afterprint',()=>{clearRows();prDefault();});
document.getElementById('savepdf').addEventListener('click',()=>{pdfDlg(false);window.print();});
// Name: file name + -no-audio.html (?f=<name> on a reader page). Mac: download (Blob + <a download>). iPad/iPhone: share sheet
// (Web Share, "Save to Files"); <a download> is not reliable in a home screen web app. Without sharing, download.
function noAudioName(){const f=new URLSearchParams(location.search).get('f')||decodeURIComponent(location.pathname.split('/').pop())||'reader.html';
 return f.replace(/\\.html?$/i,'')+'-no-audio.html';}
function dlBlob(b,n){const a=document.createElement('a'),u=URL.createObjectURL(b);a.href=u;a.download=n;a.hidden=true;document.body.appendChild(a);a.click();a.remove();
 setTimeout(()=>URL.revokeObjectURL(u),60000);note(T('Saved: {n}',{n}));}
if(PRISTINE){const b=document.getElementById('savenoaud');b.hidden=false;b.addEventListener('click',()=>{pdfDlg(false);
 const n=noAudioName(),blob=new Blob([noAudioHtml()],{type:'text/html'});
 if(IOS&&navigator.canShare){const f=new File([blob],n,{type:'text/html'});
  if(navigator.canShare({files:[f]})){navigator.share({files:[f]}).catch(e=>{if(e.name!=='AbortError')dlBlob(blob,n);});return;}}
 dlBlob(blob,n);});}
['pdfsize','pdforient'].forEach(id=>{const el=document.getElementById(id),v=store.get(id);if(v&&[...el.options].some(o=>o.value===v))el.value=v;
 el.addEventListener('change',()=>store.set(id,el.value));});
// ⋯ More (ÖNERİ-283): a menu of commands (arrow keys move, Esc closes and returns to ⋯); Save as PDF… opens a small dialog
const moreBtn=document.getElementById('morebtn'),moreM=document.getElementById('moremenu');
function moreOpen(o,focus){if(o){setTools(false);pdfDlg(false);}moreM.hidden=!o;moreBtn.setAttribute('aria-expanded',String(o));
 if(o)moreM.querySelector('[role=menuitem]:not([hidden])').focus();}
// Save as PDF… is a modal dialog (ui-template.md 10.9): everything outside it is inert while it is open, so Tab stays in it
let PDFIN=[];
function pdfDlg(o){const d=document.getElementById('pdf');if(!d)return;if(o){moreOpen(false);setTools(false);}d.hidden=!o;
 PDFIN.forEach(x=>x.inert=false);PDFIN=[];
 if(o){for(let n=d;n&&n.parentElement&&n!==document.body;n=n.parentElement)for(const c of n.parentElement.children)if(c!==n&&!c.inert&&!/^(SCRIPT|STYLE|svg)$/i.test(c.tagName)){c.inert=true;PDFIN.push(c);}
  document.getElementById('pdforient').focus();}}
moreBtn.addEventListener('click',e=>moreOpen(moreM.hidden,e.detail===0));
moreM.addEventListener('keydown',e=>{const it=[...moreM.querySelectorAll('[role=menuitem]:not([hidden])')],i=it.indexOf(document.activeElement);
 const d={ArrowDown:1,ArrowUp:-1,Home:-99,End:99}[e.key];if(d){e.preventDefault();e.stopPropagation();it[d===-99?0:d===99?it.length-1:(i+d+it.length)%it.length].focus();}
 else if(e.key==='Escape'){e.preventDefault();e.stopPropagation();moreOpen(false);moreBtn.focus();}else if(e.key==='Tab')moreOpen(false);});
moreM.addEventListener('click',e=>{if(e.target.closest('[role=menuitem]'))moreOpen(false);});
document.getElementById('mPdf').addEventListener('click',()=>pdfDlg(true));document.getElementById('pdfx').addEventListener('click',()=>{pdfDlg(false);moreBtn.focus();});
document.getElementById('pdf').addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();pdfDlg(false);moreBtn.focus();}});
// Open in Bilingual Reader: the app on this Mac takes this file as its source (bilingual-reader://; the browser asks once);
// only for a file opened from disk
if(location.protocol==='file:'){const b=document.getElementById('mApp');b.hidden=false;
 b.addEventListener('click',()=>{location.href='bilingual-reader://open?file='+encodeURIComponent(decodeURIComponent(location.pathname));});}
document.getElementById('mFlags').addEventListener('click',()=>sideView('flags'));document.getElementById('mCards').addEventListener('click',()=>sideView('cards'));document.getElementById('mKeys').addEventListener('click',()=>sideView('keys'));document.getElementById('mHow').addEventListener('click',()=>sideView('how'));
document.addEventListener('click',e=>{const p=e.composedPath();if(!moreM.hidden&&!p.some(n=>n===moreM||n===moreBtn))moreOpen(false);
 if(!document.getElementById('pdf').hidden&&!p.some(n=>n.nodeType===1&&n.matches('#pdf,#moremenu,#morebtn')))pdfDlg(false);});
// The side panel (where Contents opens) also shows Translation Issues, Keyboard Shortcuts and How This Page Works (ÖNERİ-288,
// Apple Books "Notes and Highlights"); ‹ Contents and ✕ go back to the contents
let SV='toc';
function sideView(v){SV=v;const n={toc:'Contents',flags:'Translation Issues',cards:'Word Cards',keys:'Keyboard Shortcuts',how:'How This Page Works'}[v];
 document.getElementById('navT').textContent=T(n);document.getElementById('toc').hidden=v!=='toc';['flags','cards','keys','how'].forEach(k=>document.getElementById('sv-'+k).hidden=k!==v);document.getElementById('navback').hidden=v==='toc';
 if(v==='toc')foldUi();else document.getElementById('foldall').hidden=true;if(v==='flags')showFlags();if(v==='cards')showCards();
 if(v!=='toc'&&document.body.classList.contains('nonav'))toggleNav();if(v!=='toc')document.getElementById('navpanel').scrollTop=0;}
document.getElementById('navback').addEventListener('click',()=>{sideView('toc');document.getElementById('navT').focus?.();});
RELANG.push(()=>sideView(SV));
// Folding modules in the contents
const folded=new Set(JSON.parse(store.get(FK('folded'))||'[]'));
// The section title and the arrow on the right (⌃ open, ⌄ closed) open/close the section; a line inside the section goes to the text.
// Collapse All / Expand All act on all sections together: with at least one open it closes them all (ui-template.md 2), with all closed it opens them.
const CHEV='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 15 12 9 18 15"/></svg>';
const MODS=[],foldAll=document.getElementById('foldall');
const foldSave=()=>store.set(FK('folded'),JSON.stringify([...folded]));
function foldUi(){if(!MODS.length)return;foldAll.hidden=false;foldAll.textContent=T(MODS.some(x=>!x.m.classList.contains('folded'))?'Collapse All':'Expand All');}
// J-04: the module line is a <button> (Enter and Space); data-href names its section (older files: a link with href)
document.querySelectorAll('nav .mod').forEach(m=>{const a=m.querySelector(':scope>:is(.mh,a)'),id=a.dataset.href||a.getAttribute('href');const b=document.createElement('button');
 b.type='button';b.className='fold';b.setAttribute('aria-label',T('Collapse or expand module'));b.innerHTML=CHEV;m.prepend(b);
 const set=f=>{m.classList.toggle('folded',f);b.setAttribute('aria-expanded',!f);a.setAttribute('aria-expanded',!f);};set(folded.has(id));
 const flip=()=>{const f=!m.classList.contains('folded');set(f);f?folded.add(id):folded.delete(id);foldSave();foldUi();};
 b.addEventListener('click',e=>{e.stopPropagation();flip();});a.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();flip();});if(a.tagName==='A')a.addEventListener('keydown',e=>{if(e.key===' '){e.preventDefault();flip();}});MODS.push({m,id,set});});
foldAll.addEventListener('click',()=>{const f=MODS.some(x=>!x.m.classList.contains('folded'));MODS.forEach(x=>{x.set(f);f?folded.add(x.id):folded.delete(x.id);});foldSave();foldUi();});
foldUi();
// Appearance and theme: rmode light | dark | system (default system); the light and dark themes are stored separately
// (rlight default ivory, rdark default night). With System the theme changes when the device's mode changes. Old saved values are converted
// once: the older ids Classic, Fresh, Slate and the dark Paper are Ivory, Fresh, Slate and Gray of the shared theme set.
{const LT=['original','ivory','paper','sepia','parchment','green','fresh','blue'],DT=['night','quiet','gray','slate','calm','focus','ocean','forest'],mq=matchMedia('(prefers-color-scheme: dark)');
 const ML={classic:'ivory',light:'fresh'},MD={dark:'slate',paper:'gray'};
 let mode=store.get('rmode'),lt=store.get('rlight'),dt=store.get('rdark');
 if(ML[lt]){lt=ML[lt];store.set('rlight',lt);}if(MD[dt]){dt=MD[dt];store.set('rdark',dt);}
 if(mode===null){const o0=store.get('rtheme'),o=MD[o0]||ML[o0]||o0,t=store.get('theme');mode='system';
  if(LT.includes(o)){lt=o;mode='light';}else if(DT.includes(o)){dt=o;mode='dark';}else if(t==='light')mode='light';else if(t==='dark')mode='dark';
  store.set('rmode',mode);}
 if(!LT.includes(lt))lt='ivory';if(!DT.includes(dt))dt='night';
 const box=document.getElementById('themebox');
 // Edit Theme (✎, the shared theme module, reader profile): an edit is stored per theme in this browser ('reading-page.themes') and
 // laid over the theme as inline variables; the language colours and --err are this page's own and are re-derived with it; the
 // sentence colours of the palette are constraints (text and language colours keep 7.2:1 on them)
 const TE=window.ThemeEditor,TKEY='reading-page.themes',PRE=TE?TE.parseThemes(document.getElementById('te-themes').textContent):{},OWN=['g-en','g-de','g-tr','g-es','g-nl','g-ar','err'],TV=new Set(OWN),hx=/^#[0-9a-f]{6}$/i;
 Object.values(PRE).forEach(t=>Object.keys(t).forEach(k=>TV.add(k)));
 let ted=null;const tedEl=document.getElementById('teditor'),tedBtn=document.getElementById('tedit');
 function teSet(t){TV.forEach(k=>root.style.removeProperty('--'+k));if(t)Object.keys(t).forEach(k=>{if(hx.test(t[k]))root.style.setProperty('--'+k,t[k]);});}
 function teOwn(){teSet(null);const cs=getComputedStyle(root),o={},x={},v=k=>cs.getPropertyValue('--'+k).trim().toLowerCase();
  OWN.forEach(k=>{if(hx.test(v(k)))o[k]=v(k);});for(let i=0;i<12;i++)if(hx.test(v('c'+i)))x['c'+i]=v('c'+i);return [o,x];}
 function teTiles(){box.querySelectorAll('.tl').forEach(b=>{const id=b.dataset.t,e=TE.stored(TKEY,id),t=Object.assign({},PRE[id],e||{}),sw=b.querySelector('.te-sw');
  if(sw&&PRE[id]){sw.style.background=t.paper;const c=sw.querySelector('.te-sw-c');c.style.background=t.side;c.style.color=t.ink;sw.querySelector('.te-sw-b').style.background=t.code;}
  b.classList.toggle('edited',!!e);});}
 function teMount(){if(!TE||tedEl.hidden)return;if(ted)ted.destroy();const id=root.dataset.theme,[o,x]=teOwn();
  ted=TE.mount({el:tedEl,preset:Object.assign({},PRE[id],o),themeId:id,lang:UIL,storageKey:TKEY,profile:'reader',extra:x,fileTokens:Object.keys(PRE[id]),
   onChange:t=>{teSet(t);teTiles();}});}
 function teApply(){if(!TE)return;teSet(TE.stored(TKEY,root.dataset.theme));teTiles();teMount();}
 tedBtn.addEventListener('click',()=>{const o=tedEl.hidden;tedEl.hidden=!o;tedBtn.setAttribute('aria-expanded',String(o));if(o)teMount();else if(ted){ted.destroy();ted=null;}});
 function apply(){const dark=mode==='dark'||(mode==='system'&&mq.matches);root.dataset.theme=dark?dt:lt;box.classList.toggle('g-dark',dark);
  box.querySelectorAll('.seg button').forEach(b=>b.setAttribute('aria-checked',b.dataset.mode===mode));
  box.querySelectorAll('.tl').forEach(b=>b.setAttribute('aria-checked',b.dataset.t===(dark?dt:lt)));teApply();}
 box.querySelectorAll('.seg button').forEach(b=>b.addEventListener('click',()=>{mode=b.dataset.mode;store.set('rmode',mode);apply();}));
 box.querySelectorAll('.tl').forEach(b=>b.addEventListener('click',()=>{const t=b.dataset.t;if(LT.includes(t)){lt=t;store.set('rlight',t);}else{dt=t;store.set('rdark',t);}apply();}));
 mq.addEventListener('change',()=>{if(mode==='system')apply();});apply();
 RESET.push(()=>{mode=store.get('rmode')||'system';lt=LT.includes(store.get('rlight'))?store.get('rlight'):'ivory';dt=DT.includes(store.get('rdark'))?store.get('rdark'):'night';apply();});
 const tnames=()=>box.querySelectorAll('.tn').forEach(x=>{x.textContent=x.dataset[UIL]||x.dataset.en;});tnames();RELANG.push(tnames);RELANG.push(teMount);}
if(store.get('fs'))root.style.setProperty('--fs',store.get('fs')+'px');showFs();
{const f=parseFloat(store.get('ls'));if(f>0)root.style.setProperty('--ls',f);document.getElementById('lsin').value=(f>0?f:1).toFixed(1);}
// Read aloud: each sentence is a separate utterance
// (SpeechSynthesisUtterance), the next starts on onend: Chrome/Edge cut a long utterance at ~15 s, onboundary does not fire with every voice.
// Pause = cancel + remember the position, resume = the same sentence from its start (pause()/resume() are unreliable in browsers). After cancel
// a new speak waits ~80 ms (Safari dropped events); the first speak runs inside the click/key handler (iOS speaks only on a user gesture).
// Voice: the voice chosen for the language; if none chosen autoVoice (a high-quality voice, male first).
// Triggers: click on a sentence (to the end with Continuous on), click on an empty spot of a paragraph (from its start), Alt+click and R (from the reading
// line to the end), selection + S, ▶ (from where it stopped). Speed and voice are a shared per-language preference; the last sentence read is saved per file.
// Repeat: TS.src.unit is the reading unit 's' sentence, 'b' paragraph, 'all' the whole reading; TS.src.rep counts the readings of the unit (from 0).
const LOCALE=__LOCALE__,RTL=new Set(__RTL__);
const byId=id=>document.getElementById(id),hasTTS='speechSynthesis' in window;
const icon=n=>'<svg class="ic" aria-hidden="true"><use href="#i-'+n+'"/></svg>';
// iPad/iPhone (also with the iPadOS desktop identity)
const IOS=/iPad|iPhone|iPod/.test(navigator.userAgent)||(navigator.maxTouchPoints>1&&/Mac/.test(navigator.platform));
const TS={st:'idle',src:null,u:null,gen:0,timer:0,vt:0,cx:0,follow:true,wl:null,lastUnit:'s',sel:null,selT:0,skip:new Set()};
let ttsOn=store.get('tts')!=='0',speakingEl=null,hlEls=[];
// Circled numbers (①-⑳, ⓪, ❶-➓) show on the page but are not read aloud
const NUMS=/[\\u2460-\\u2473\\u24EA-\\u24FF\\u2776-\\u2793]/g;
const cleanText=e=>{const k=e.cloneNode(true);k.querySelectorAll('.gl,.ilc').forEach(g=>g.remove());return k.textContent.replace(NUMS,'').replace(/\\s+/g,' ').trim();};
const langOf=e=>((e&&e.closest('span[lang],[data-p][lang],.ilc[lang],.v[lang]')?.lang)||root.dataset.lang||'en').slice(0,2);
// Splits text into sentences (selection, a paragraph that could not be split): Intl.Segmenter, else punctuation
function sents(t,l){t=t.replace(/\\s+/g,' ').trim();if(!t)return [];if(!window.Intl||!Intl.Segmenter)return t.split(/(?<=[.!?…])\\s+/).filter(Boolean);
 const c=[0,...segCuts(t,l),t.length];return c.slice(1).map((e,i)=>t.slice(c[i],e).trim()).filter(Boolean);}
// Reading unit: the sentence span; in a block whose sentences could not be split the block's text is split into sentences, the highlight stays on the block
// A sentence without letters or digits (a mark like (＊＊)) is not read and not saved (Microsoft voices gave no sound, the macOS voice read it)
const sayable=t=>/[\\p{L}\\p{N}]/u.test(t);
// A sentence marked on its own as another language (span[lang], meta.json block_langs) is read with its own voice
const sLang=(x,l)=>{const t=x.textContent.trim(),s=[...x.querySelectorAll('span[lang]')].find(s=>s.textContent.trim()===t);return s?s.lang.slice(0,2):l;};
// A run in another language inside a sentence (span.ol that is not the whole sentence, meta.json block_langs "s"): the sentence is
// read in parts, each with its own voice; the highlight stays on the sentence. Recorded audio takes the same parts (audio_texts.mjs).
function partsOf(x,l){const R=[...x.querySelectorAll('span.ol[lang]')].filter(s=>s.lang.slice(0,2)!==l&&s.textContent.trim()!==x.textContent.trim()&&!s.parentElement.closest('span.ol'));
 if(!R.length)return null;const out=[],r=document.createRange();
 const add=(n,lang)=>{const d=document.createElement('span');d.appendChild(n);const t=cleanText(d).replace(/^[ "“”„«»]+|[ "“”„«»]+$/g,'');if(t&&sayable(t))out.push({text:t,lang});};
 r.setStart(x,0);for(const s of R){r.setEndBefore(s);add(r.cloneContents(),l);add(s.cloneNode(true),s.lang.slice(0,2));r.setStartAfter(s);}
 r.setEnd(x,x.childNodes.length);add(r.cloneContents(),l);return out;}
function unitsOf(b){const l=langOf(b),S=sp(b);if(ayWhole(b)){const t=cleanText(b);return t?[{el:b,b,text:t,lang:l}]:[];}if(S.length)return S.flatMap(x=>{const P=partsOf(x,l);return P?P.map(p=>({el:x,b,text:p.text,lang:p.lang})):[{el:x,b,text:cleanText(x),lang:sLang(x,l)}];}).filter(u=>u.text&&sayable(u.text));
 return sents(cleanText(b),l).filter(sayable).map(text=>({el:b,b,text,lang:l}));}
const blocksOf=v=>[...v.querySelectorAll('[data-p]')];
// Next/previous text: the same column (left = .v.on, right = .v.side); hidden texts (filtered out by search, empty) are skipped
function nextCol(v,d){const role=v.classList.contains('side')?'side':'on',arts=[...document.querySelectorAll('main article')].filter(a=>!a.classList.contains('hidden'));
 for(let i=arts.indexOf(v.closest('article'))+d;i>=0&&i<arts.length;i+=d){const w=arts[i].querySelector(':scope>.v.'+role)||arts[i].querySelector(':scope>.v.on');if(w)return w;}return null;}
function blkStep(b,d){let v=b.closest('.v'),L=blocksOf(v),i=L.indexOf(b)+d;
 for(;;){if(i>=0&&i<L.length){if(L[i].tagName!=='PRE'&&unitsOf(L[i]).length)return L[i];i+=d;continue;}v=nextCol(v,d);if(!v)return null;L=blocksOf(v);i=d>0?0:L.length-1;}}
// Queue: the document (block + sentence order; lim 's' / 'b' = only this sentence / paragraph) or a list (selection, second-language line)
function ttsCur(){const s=TS.src;if(!s)return null;if(s.alt){const q=s.P&&s.P[s.pi];if(q&&q.el&&q.el.isConnected)return q;s.alt=0;s.P=null;}if(s.L)return s.L[s.i]||null;if(!s.b.isConnected)return null;const U=s.U||(s.U=unitsOf(s.b));return U[Math.min(s.k,U.length-1)]||null;}
function ttsStep(d,auto,s=TS.src){if(!s)return false;if(s.L){if(s.i+d<0||s.i+d>=s.L.length||(auto&&s.lim))return false;s.i+=d;return true;}
 if(auto&&s.lim==='s')return false;const U=s.U||(s.U=unitsOf(s.b));if(s.k+d>=0&&s.k+d<U.length){s.k+=d;return true;}
 if(auto&&s.lim==='b')return false;const b=blkStep(s.b,d);if(!b)return false;
 // Single page: continuous reading and repeat only on the page on screen; at the end of the page it stops or repeats from the start
 if(auto&&SP.on&&store.get('ttsDocEnd')!=='1'&&b.closest('article')!==s.b.closest('article')){s.pgEnd=1;return false;}s.b=b;s.U=null;s.k=d>0?0:unitsOf(b).length-1;return true;}
function stepBlk(d){const s=TS.src;if(!s||s.L)return ttsStep(d);const b=blkStep(s.b,d);if(!b)return false;s.b=b;s.U=null;s.k=0;return true;}
// Voice list: only the page's locales (en: en-GB and en-US; de-DE, tr-TR, es-ES, nl-NL), the voices on the device
// and only the Natural ones of the online voices; no novelty and Eloquence voices ("Eddy
// (English (US))"); NOVELTY is shared with reader_audio.py. A voice that does not work (synthesis-failed or did not start within 3 s) goes on this
// browser's broken list (ttsBroken) and drops out of the list; reading goes on with Automatic. An entry expires by itself: after 7 days,
// and the whole list when the browser version (navigator.userAgent) changes; the voice shows in the list again and is tried.
const VLOC=__VLOC__,NOVELTY=new Set(__NOVELTY__);
const BROKEN_MS=7*864e5,brokenRaw=()=>{let o=null;try{o=JSON.parse(store.get('ttsBroken')||'null')}catch(e){}
 return o&&o.ua===navigator.userAgent&&o.v&&typeof o.v==='object'?o:{ua:navigator.userAgent,v:{}};};
// {voiceURI: reason}; an expired entry or one written by another browser version is ignored
function vBroken(){const o=brokenRaw(),now=Date.now(),r={};for(const [k,x] of Object.entries(o.v))if(Array.isArray(x)&&now-x[1]<BROKEN_MS)r[k]=x[0];return r;}
const vOk=(v,l)=>{const L=v.lang.replace('_','-').toLowerCase();return (VLOC[l]?VLOC[l].includes(L):L.startsWith(l))&&(v.localService!==false||/natural/i.test(v.name))&&!NOVELTY.has(v.name)&&!/\\([^()]*\\(/.test(v.name);};
const voicesOf=l=>{if(!hasTTS)return [];const b=vBroken();return speechSynthesis.getVoices().filter(v=>vOk(v,l)&&!b[v.voiceURI]);};
function markBroken(v,why){const o=brokenRaw(),now=Date.now();for(const k in o.v)if(!Array.isArray(o.v[k])||now-o.v[k][1]>=BROKEN_MS)delete o.v[k];
 o.v[v.voiceURI]=[why,now];store.set('ttsBroken',JSON.stringify(o));lastErr(v.name+': '+why);
 note(T('{v} does not work in this browser ({why}); removed from the voice list.',{v:v.name,why}));fillVoices(true);}
// When a broken voice is skipped the same sentence plays with another voice; if no voice is left it stops
// Voice error: on the first error the voice is skipped for this reading only (it goes on with another voice); a second error in a row puts it on the broken
// list. The counter (ttsFail) resets when the voice starts successfully. The same for online and device voices.
function vFails(){try{return JSON.parse(store.get('ttsFail')||'{}')||{}}catch(e){return {}}}
function vFail(v,why){const f=vFails(),n=(f[v.voiceURI]||0)+1;
 if(n>=2){delete f[v.voiceURI];store.set('ttsFail',JSON.stringify(f));markBroken(v,why);}
 else{f[v.voiceURI]=n;store.set('ttsFail',JSON.stringify(f));TS.skip.add(v.voiceURI);note(T('{v} failed ({why}); another voice reads for now.',{v:v.name,why}));}
 vRetry();}
function vStarted(v){const f=vFails();if(f[v.voiceURI]){delete f[v.voiceURI];store.set('ttsFail',JSON.stringify(f));}}
function vRetry(){if(voicesOf(plLang()).some(v=>!TS.skip.has(v.voiceURI)))ttsPlay();else{note(T('No working {l} voice in this browser.',{l:langName(plLang())}));pauseSpeak();}}
// Voice quality: 2 high quality on the device (Premium, Enhanced, Siri, Neural), 1 online natural (Edge
// "Online (Natural)", Google), 0 ordinary (compact, mechanical). A male voice is preferred if its name tells. Every voice in the list can be chosen;
// order: high quality on the device, online natural, standard last (Edge "Online (Natural)" works in Edge 156, gave
// synthesis-failed in 135; a voice that fails drops to the broken list). Automatic chooses only among the device's voices (so it works offline too).
const vQ=v=>/premium|enhanced|siri|neural/i.test(v.name)&&v.localService?2:!v.localService&&/natural|neural|google/i.test(v.name)?1:0;
const MALE_V=new Set('andrew brian christopher eric guy roger steffan ryan thomas conrad florian killian ahmet alvaro maarten cem yannick evan jamie daniel xander alex aaron arthur oliver tom nathan jorge diego markus martin lee rishi luca'.split(' '));
const vMale=v=>!/female/i.test(v.name)&&v.name.toLowerCase().split(/[^a-z]+/).some(w=>MALE_V.has(w));
const vRank=(v,l)=>[2,1,0][vQ(v)]*4+(vMale(v)?0:2)+(v.lang.replace('_','-')===LOCALE[l]?0:1);
// Automatic: the chosen voice; else the system default if it is high quality; else the device's
// Premium/Enhanced (male first); if all are ordinary voices the system default, and without one the page's locale (Edge picked the first device voice
// even if compact). In a language with recorded audio the choice is per file: FK('voice:'+lang), 'rec' recorded audio (default), 'auto', a voice.
function voiceFor(l){const vs=voicesOf(l).filter(v=>!TS.skip.has(v.voiceURI)),id=AUD[l]?vSel(l):store.get('ttsVoice:'+l),c=id&&vs.find(v=>v.voiceURI===id);return c||autoVoice(l,vs);}
// Automatic: a high-quality voice on the device (the system default if it is one, else male first), else online Natural; a standard
// (compact) voice only if there is no other voice.
function autoVoice(l,vs){if(!vs.length)return null;const by=q=>vs.filter(v=>vQ(v)===q).sort((x,y)=>vRank(x,l)-vRank(y,l))[0],d=vs.find(v=>v.default&&vQ(v)===2);
 const loc=vs.filter(v=>v.localService!==false);
 return d||by(2)||(navigator.onLine!==false?by(1):null)||loc.find(v=>v.default)||loc.find(v=>v.lang.replace('_','-')===LOCALE[l])||loc[0]||vs[0];}
const rateOf=l=>{const r=parseFloat(store.get('ttsRate:'+l));return r>0?r:1;};
const plLang=()=>ttsCur()?.lang||root.dataset.lang||'en',contOn=()=>store.get('ttsCont')!=='0';
// a language named inside a sentence: in the interface language (Intl.DisplayNames); the buttons keep the language's own name
function langName(l){try{return new Intl.DisplayNames([UIL],{type:'language'}).of(l)||l}catch(e){return document.querySelector('#lang option[value="'+l+'"]')?.textContent||l}}
function noVoice(l){if(!hasTTS){note(T('This browser cannot read aloud.'));return true;}
 if(speechSynthesis.getVoices().length&&!voicesOf(l).length){note(T('No {l} voice on this device. Add one in the system settings for speech or spoken content (Mac: System Settings > Accessibility > Spoken Content > System voice > Manage Voices…).',{l:langName(l)}));return true;}return false;}
// Highlight: the sentence being read; with two languages visible its counterpart (same paragraph, same sentence group data-g; the paragraph if the sentences did not match)
function mates(el){const a=el.closest('article');if(!a)return [];const vis=e=>e!==el&&!e.closest('.v:not(.on):not(.side)');
 if(el.classList.contains('s')){const b=el.parentElement,P=b.dataset.p,G=el.dataset.g;if(P==null||G==null||!b.classList.contains('sm'))return [];
  const q='[data-p="'+P+'"]>.s[data-g="'+G+'"]',v=el.closest('.v');
  return [...a.querySelectorAll('.v.on '+q+',.v.side '+q+',.v.on .ilc[data-ilp="'+P+'"]>.s[data-g="'+G+'"]')].filter(e=>vis(e)&&(e.closest('.v')!==v||e.closest('.ilc')));}
 const P=el.dataset.p;if(P==null)return [];return [...a.querySelectorAll('.v.on [data-p="'+P+'"],.v.side [data-p="'+P+'"],.v.on .ilc[data-ilp="'+P+'"]')].filter(vis);}
// With Follow off it is stored whether the new sentence is on screen: when the user brings it onto the screen Follow turns on; when this was
// measured only at the moment of scrolling, bringing the sentence back with the scroll bar after it left the screen did not turn Follow on
// Sentence highlight as boxes: an inline highlight in a multi-sentence paragraph was indented and left gaps between lines.
// Drawn like a text selection: the first line from the sentence start to the line end, middle lines full width, the last line from the line start
// to the sentence end; the height is the line height (padding: span.speaking). The boxes go into the paragraph (.hlhost: its own stacking context) under the text and over the paragraph's colour: opaque, the same on every
// sentence colour (a semi-transparent box over the text mixed with the colour: yellow on pink turned brown).
let hlBox=[],hlN=0;
// One outline for a sentence over several lines (11.12.2026: the frame was drawn line by line in one column and as one shape
// under the paragraph). The line boxes of the sentence (first line from the sentence start, middle lines across the column, last
// line to the sentence end) are joined into one polygon, as a text selection; lines that touch share their border.
// Where the frame goes (measured: a frame drawn outside the line boxes lay on the first letters of every line and on the last
// letter of the sentence before): its top and bottom edges lie inside the sentence's own line boxes (the line spacing above and
// below its letters), never on the lines above or below; at the sentence start and end inside a line it stands in the middle of
// the space between the two sentences; at the column edge it lies just outside the column. The fill is the same shape without
// the frame width. w: frame width (0 = the fill).
function inkOf(x){const t0=document.createTreeWalker(x,NodeFilter.SHOW_TEXT);let f=null,l=null,t;const rg=document.createRange();
 while(t=t0.nextNode()){if(t.parentElement.closest('.ilc')!==x.closest('.ilc'))continue;const v=t.nodeValue,a=v.search(/\\S/);if(a<0)continue;const b=v.length-v.match(/\\s*$/)[0].length;
  if(!f){rg.setStart(t,a);rg.setEnd(t,a+1);f=rg.getClientRects()[0]||null;}rg.setStart(t,b-1);rg.setEnd(t,b);l=rg.getClientRects()[0]||l;}return f&&l?{f,l}:null;}
function polyOf(e,w){const p=e.closest('.ilc:not(.s),[data-p]');if(!p)return null;w=w||0;const o=w/2;
 const P=p.getBoundingClientRect(),cs=getComputedStyle(p),rtl=cs.direction==='rtl',m=rtl?-1:1,L=[];
 const pl=P.left+p.clientLeft+parseFloat(cs.paddingLeft),pr=P.right-p.clientLeft-parseFloat(cs.paddingRight);
 for(const r of e.getClientRects()){if(!r.width)continue;const l=L.find(x=>Math.abs(x.top-r.top)<4);if(l){l.left=Math.min(l.left,r.left);l.right=Math.max(l.right,r.right);l.bottom=Math.max(l.bottom,r.bottom);}else L.push({top:r.top,bottom:r.bottom,left:r.left,right:r.right});}
 if(!L.length)return null;L.sort((a,b)=>a.top-b.top);const n=L.length,ink=inkOf(e);
 // in the reading direction: s = start side, z = end side (x mirrored for right-to-left text)
 const cS=m>0?pl:-pr,cZ=m>0?pr:-pl,X=v=>m*v,sameLine=(a,b)=>a&&b&&Math.abs((a.top+a.bottom)/2-(b.top+b.bottom)/2)<4;
 const sib=d=>{let x=e;while((x=d<0?x.previousElementSibling:x.nextElementSibling))if(x.matches('span.s:not(.ilc)'))return x;return null;};
 const pv=sib(-1),nx=sib(1),pi=pv&&inkOf(pv),ni=nx&&inkOf(nx);
 const own0=ink?X(m>0?ink.f.left:ink.f.right):X(m>0?L[0].left:L[0].right),own1=ink?X(m>0?ink.l.right:ink.l.left):X(m>0?L[n-1].right:L[n-1].left);
 const start=pi&&ink&&sameLine(pi.l,ink.f)?(X(m>0?pi.l.right:pi.l.left)+own0)/2:Math.min(own0,cS)-o;
 const end=ni&&ink&&sameLine(ni.f,ink.l)?(own1+X(m>0?ni.f.left:ni.f.right))/2:own1+o;
 const ox=P.left+p.clientLeft,oy=P.top+p.clientTop;
 const R=L.map((r,i)=>({s:i===0?start:cS-o,z:i===n-1?end:cZ+o,t:r.top-oy,b:r.bottom-oy}));
 // lines next to each other share the border in the middle of their gap; a larger gap starts a separate shape
 const G=[[R[0]]];for(let i=1;i<n;i++){const u=R[i-1],v=R[i];if(Math.abs(u.b-v.t)<8){const y=(u.b+v.t)/2;u.b=y;v.t=y;G[G.length-1].push(v);}else G.push([v]);}
 const f=(x,y)=>(m*x-ox+(m>0?0:0)).toFixed(1)+' '+y.toFixed(1);let d='';
 for(const g of G){const k=g.length,pts=[[g[0].s,g[0].t+o],[g[0].z,g[0].t+o]];
  for(let i=0;i<k;i++){if(i<k-1){const y=g[i].b,yy=g[i+1].z<g[i].z?y-o:g[i+1].z>g[i].z?y+o:y;pts.push([g[i].z,yy],[g[i+1].z,yy]);}else pts.push([g[i].z,g[i].b-o]);}
  pts.push([g[k-1].s,g[k-1].b-o]);
  for(let i=k-1;i>0;i--){const y=g[i].t,yy=g[i-1].s>g[i].s?y+o:g[i-1].s<g[i].s?y-o:y;pts.push([g[i].s,yy],[g[i-1].s,yy]);}
  d+='M'+pts.map(q=>f(q[0],q[1])).join('L')+'Z';}
 const u=R.map(r=>'M'+f(r.s,r.b-o)+'L'+f(r.z,r.b-o)).join('');
 return {p,d,u};}
const SVGNS='http://www.w3.org/2000/svg';
function hlSvg(p,cls,z,inner){const s=document.createElementNS(SVGNS,'svg');s.setAttribute('class',cls);s.setAttribute('aria-hidden','true');
 s.style.cssText='position:absolute;left:0;top:0;width:1px;height:1px;overflow:visible;pointer-events:none;z-index:'+z;s.innerHTML=inner;p.classList.add('hlhost');p.appendChild(s);hlBox.push(s);return s;}
// the frame: the shape's line, width w, solid / dashed / dotted; its lines are horizontal and vertical only, so they are drawn on
// whole pixels (crispEdges): a 1 px line at a fractional x (a sentence starting mid-line) is otherwise two pale half-lines
function frameSvg(p,d,cls,w,st,u){const da=st==='dashed'?' stroke-dasharray="'+3*w+' '+2*w+'"':st==='dotted'?' stroke-dasharray="'+w+' '+w+'"':'';
 return hlSvg(p,cls,2,'<path class="hfr" d="'+d+'" stroke-width="'+w+'" shape-rendering="crispEdges"'+da+'/>'+(u?'<path class="hsw" d="'+u+'" pathLength="100"/>':''));}
function hlDraw(){hlBox.forEach(b=>{b.parentElement&&b.parentElement.classList.remove('hlhost');b.remove();});hlBox=[];
 for(const e of hlEls){if(e.tagName!=='SPAN'||!e.isConnected)continue;const q=polyOf(e,0);if(!q)continue;const two=e===speakingEl?'':'2',cs=getComputedStyle(q.p);
  hlSvg(q.p,'hlb'+(two?' hlb2':''),-1,'<path class="hbg" d="'+q.d+'"/><path class="hfl" d="'+q.d+'"/>');
  const w=parseFloat(cs.getPropertyValue('--spw'))||2,st=(cs.getPropertyValue('--sps')||'solid').trim();const q2=polyOf(e,w);if(st!=='none')frameSvg(q.p,q2.d,'hlf'+(two?' hlf2':''),w,st,two?'':q2.u);else if(!two)hlSvg(q.p,'hlu',2,'<path class="hsw" d="'+q2.u+'" pathLength="100"/>');
  e.classList.add('boxed');}
 matchDraw();}
// The matching sentence of the other language (a click with Differentiate without color and Colours on): a 1.5 px frame in the
// text colour (>= 7:1), the same one shape over several lines; a block (paragraph) keeps its CSS outline
function matchDraw(){document.querySelectorAll('svg.mtf').forEach(s=>{s.parentElement&&s.parentElement.classList.remove('hlhost');s.remove();});
 document.querySelectorAll('span.match').forEach(e=>{const q=polyOf(e,1.5);if(!q)return;const s=frameSvg(q.p,q.d,'mtf',1.5,'solid');hlBox.splice(hlBox.indexOf(s),1);e.classList.add('mboxed');});}
addEventListener('resize',()=>requestAnimationFrame(()=>{if(hlBox.length)hlDraw();}));
function ttsHi(x){hlEls.forEach(e=>e.classList.remove('speaking','speaking2','boxed'));hlEls=[];speakingEl=x&&x.el||null;if(!speakingEl){hlDraw();return;}spFollow(speakingEl);
 speakingEl.classList.add('speaking');hlEls=[speakingEl,...mates(speakingEl)];hlEls.slice(1).forEach(e=>e.classList.add('speaking2'));hlDraw();if(TS.follow)ttsFollow(speakingEl);else TS.wasVis=onScreen(speakingEl);}
// Follow: if the sentence being read is not visible between the top bar and the player it is brought to the reading line; scrolling by hand stops Follow (Follow turns it back on)
const playerH=()=>document.body.classList.contains('player')?byId('player').offsetHeight:0;
// A hidden (zero size) element is not followed: a sentence hidden by a language change scrolled the page up at every sentence
function ttsFollow(el){const r=el.getBoundingClientRect();if(!r.height)return;const hb=Math.max(0,document.querySelector('header').getBoundingClientRect().bottom),top=hb+8,bot=innerHeight-playerH()-8;
 if(r.height<bot-top?(r.top>=top&&r.bottom<=bot):(r.bottom>top+40&&r.top<bot-40))return;quiet();window.scrollBy(0,r.top-(hb+(bot-hb)/3));}
// from: start inside the sentence (when the speed changes while reading, from the word reached; TS.boff + last onboundary position TS.bi)
function sayCur(from=0){clearTimeout(TS.timer);const x=ttsCur();if(!x){stopSpeak();return;}ttsHi(x);savePos(x,false);if(!from&&audSay(x))return;
 const u=new SpeechSynthesisUtterance(from?x.text.slice(from):x.text),v=voiceFor(x.lang),g=++TS.gen,r=rateOf(x.lang);u.lang=v?v.lang:(LOCALE[x.lang]||x.lang);if(v)u.voice=v;
 TS.boff=from;TS.bi=0;u.onboundary=e=>{if(g===TS.gen&&e.name!=='sentence')TS.bi=e.charIndex;};
 // No upper limit for the speed: the browser lowers it to its own limit (Web Speech at most 10); if setting it throws it reads at 10
 try{u.rate=r;}catch(e){u.rate=Math.min(r,10);note(T('This browser cannot read at ×{r}; reading at ×{a}.',{r,a:u.rate}));}
 u.onstart=()=>{if(g===TS.gen){clearTimeout(TS.vt);TS.kick=false;}if(v)vStarted(v);};
 u.onend=()=>{clearTimeout(TS.vt);if(g===TS.gen){TS.u=null;TS.ir=0;savePos(x,true);adv();}};
 // With our own cancels (halt, restart, speed) TS.gen is increased first, so this point is not reached. 'interrupted' on the same utterance comes from the browser itself:
 // Edge on the Mac cut the first utterance right after it started (measured: 2 ms after start, without the page calling cancel); the button
 // stayed ⏸ and no sound came. It is retried at most 2 times from the same place, then reading pauses and shows ⚠
 u.onerror=e=>{if(g!==TS.gen)return;clearTimeout(TS.vt);TS.u=null;
  if(e.error==='interrupted'||e.error==='canceled'){if(TS.st!=='play')return;
   if((TS.ir=(TS.ir||0)+1)<=2){TS.cx=Date.now();TS.timer=setTimeout(()=>{if(TS.st==='play')sayCur(TS.boff||0);},150);return;}
   TS.ir=0;lastErr('speech interrupted');note(T('The browser interrupted the speech. Press ▶ again.'));pauseSpeak();return;}
  if(v&&e.error==='synthesis-failed'){vFail(v,e.error);return;}
  lastErr(e.error);note(errMsg(e.error));pauseSpeak();};
 // A voice that does not start: if onstart does not come within 3 s and the browser is not speaking it counts as broken; not tried while the page is hidden
 // After stop → play the Chrome/Edge speech engine sometimes did not start the new utterance (▶ sometimes played only after ⏸ ▶):
 // if it does not start within 1.5 s the engine is restarted once (cancel + the same sentence), if that fails too a voice error after 3 s
 clearTimeout(TS.vt);TS.vt=setTimeout(()=>{if(g!==TS.gen||TS.u!==u||TS.st!=='play'||document.visibilityState!=='visible')return;
  if(!TS.kick){TS.kick=true;TS.u=null;TS.gen++;speechSynthesis.cancel();TS.cx=Date.now();TS.timer=setTimeout(()=>{if(TS.st==='play')sayCur();},120);return;}
  // If the speech engine is stuck (Chrome/Edge: speaking true but no sound; ▶ showed ⏸, no sound and no Follow)
  // the button must not lie: the engine is reset, reading pauses, ⚠; without a voice or with the engine idle a voice error
  TS.kick=false;TS.u=null;if(v&&!speechSynthesis.speaking){vFail(v,'did not start in time');return;}
  speechSynthesis.cancel();TS.cx=Date.now();lastErr('speech did not start');note(T('The speech engine of the browser did not start. Press ▶ again.'));pauseSpeak();},
  // An online voice starts late over the network (measured: cut at 1.5 s it never started): 4 s, 6 s after a restart
  v&&v.localService===false?(TS.kick?6000:4000):(TS.kick?3000:1500));
 // An engine left paused (seen in Chrome even without a pause() call) is resumed first
 TS.u=u;if(speechSynthesis.paused)speechSynthesis.resume();speechSynthesis.speak(u);ui();}
// Recorded audio: build_reader.py --audio embeds the audio of the whole document for each language (AAC, macOS say) and the sentence
// timing table {sentence: [start, end] s} in the page. If that language has a recording a sentence is read with <audio> instead of Web Speech: it
// plays with the screen locked too, play/pause/next/previous on the lock screen (Media Session). Queue, repeat, pause and resume logic are shared;
// only the "read the sentence" back end differs (audSay). Sentence end: a timer (exact while visible) and timeupdate (in the background). If the next
// sentence follows right after it in the file the audio flows without stopping; if JavaScript lags the audio goes on in order, the highlight catches up. Text not
// in the recording (selection, a language without recording) and a device voice chosen in the voice list use Web Speech.
const AUD=(()=>{try{return JSON.parse(byId('audmap')?.textContent||'{}')}catch(e){return {}}})();
const AU={el:null,lang:'',url:{},last:null,timer:0};
const vSel=l=>store.get(FK('voice:'+l))||'rec';
const audClip=x=>(x&&AUD[x.lang]&&vSel(x.lang)==='rec'&&AUD[x.lang].t[x.text])||null;
// Sentence silence: reader_audio.py trims each sentence's own leading/trailing silence and puts a fixed pad instead (pad [start, end] s);
// the Pause wait gets shorter by the sum of these pads, so only the setting decides the silence between sentences. Older files have no pad: 0.
const padSum=l=>{const p=AUD[l]&&AUD[l].pad;return p?(+p[0]||0)+(+p[1]||0):0;};
function audUrl(l){if(!AU.url[l]){const s=atob(byId('aud-'+l).textContent.trim()),b=new Uint8Array(s.length);for(let i=0;i<s.length;i++)b[i]=s.charCodeAt(i);
 AU.url[l]=URL.createObjectURL(new Blob([b],{type:AUD[l].mime||'audio/mp4'}));}return AU.url[l];}
// Events are handled only from the current audio element (AU.el); in a home screen app the element is renewed on resume (audRenew)
function audWire(a){a.preload='auto';const me=()=>a===AU.el;a.addEventListener('timeupdate',()=>{if(me())audTick();});a.addEventListener('ended',()=>{if(me())audTick();});
  // Pausing from outside (phone, headphones, lock screen) pauses reading too. Our own pause (audPause) is flagged: the pause event
  // arrives asynchronously, telling them apart by guessing the state was unreliable (after a language change while reading, reading sometimes stayed paused)
  a.addEventListener('pause',()=>{if(a.selfPause){a.selfPause=false;return;}if(me()&&a.paused&&TS.st==='play'&&TS.u&&(TS.u.aud||TS.u.gap))pauseSpeak();});
  // Resume from outside (when the lock screen browser itself calls play()): reading resumes too
  a.addEventListener('play',()=>{if(me()&&TS.st==='pause'&&TS.u&&(TS.u.aud||TS.u.gap)){clearTimeout(AU.mt);a.muted=false;audGo();}});return a;}
// When the source changes the browser drops a pending pause event (load algorithm); if our own pause flag stayed, the next real external
// pause (headphones, a call) was ignored and the button stayed ⏸ while the audio stopped
function audEl(l){let a=AU.el;if(!a)a=AU.el=audWire(new Audio());
 if(AU.lang!==l){AU.lang=l;AU.last=null;a.selfPause=false;a.src=audUrl(l);}return a;}
// Our own pause; mute: so nothing is heard even if the stop is applied late (iOS ~0.2 s)
function audPause(a,mute){if(!a||a.paused)return;a.selfPause=true;if(mute)a.muted=true;a.pause();}
// Switch to playing (resume or the browser's own resume): state, screen wake lock, lock screen info, sentence end timer
function audGo(){tapOff();const u=TS.u;TS.st='play';wake(true);if(u&&u.x)audMeta(u.x);audArm();ui();}
// Audio session (WebKit Audio Session API, iOS 17+; with feature detection, not in Chromium): type 'playback' (plays with the silent switch on,
// continues on the lock screen). Set at start and on the first touch.
const ASess=navigator.audioSession;function asPlayback(){try{if(ASess&&ASess.type!=='playback')ASess.type='playback';}catch(e){}}
asPlayback();['pointerdown','keydown'].forEach(t=>addEventListener(t,function f(){removeEventListener(t,f,true);asPlayback();},true));
// Resume in a home screen app (standalone): after ⏸ ▶ on the lock screen the audio advanced but could not be heard; it came back after touching
// the audio output picker once (the audio session stays ineffective after a pause). The session type is changed for a moment and set back to 'playback'
// and a new Audio element is set up (same source, position, speed, pitch); the old one is released. Cannot be measured on the Mac.
function audRenew(){const o=AU.el,t=o.currentTime,r=o.playbackRate,src=o.src;
 try{if(ASess){ASess.type='transient';ASess.type='playback';}}catch(e){}
 const a=audWire(new Audio());a.src=src;a.currentTime=t;try{a.playbackRate=r;}catch(e){}a.preservesPitch=true;AU.el=a;
 a.addEventListener('loadedmetadata',function f(){a.removeEventListener('loadedmetadata',f);if(Math.abs(a.currentTime-t)>0.2)a.currentTime=t;});
 try{o.pause();o.removeAttribute('src');o.load();}catch(e){}return a;}
// play(): if rejected (iOS: no user gesture) reading stops, the error stays in the player
// Seeking while playing (repeat, pause region): iOS applied the seek late and played audio from the old position (after a sentence ended the first
// syllable of the next sentence was heard). The audio is muted until the seek ends (seeked; at most 0.8 s).
function audSeek(a,t){if(!a.paused&&Math.abs(a.currentTime-t)>0.05){a.muted=true;const un=()=>{a.removeEventListener('seeked',un);clearTimeout(AU.mt);a.muted=false;};
  a.addEventListener('seeked',un);clearTimeout(AU.mt);AU.mt=setTimeout(un,800);}a.currentTime=t;}
// If play() is rejected (iOS home screen shortcut, lock screen: not counted as a user gesture) reading pauses softly, the position stays; on the first
// touch or key it resumes by itself. Any other error: reading stops.
// The "resume on touch" listener is single and temporary: it is removed when playing starts another way or the user
// pauses (otherwise a later touch started a paused reading). If the touch is inside the player or is the space key
// it is left to them (otherwise ▶ first resumed and then paused on the same press: two presses were needed).
function tapOff(){if(AU.tap){removeEventListener('pointerdown',AU.tap,true);removeEventListener('keydown',AU.tap,true);AU.tap=null;}}
function audPlay(a,g){const p=a.play();if(p&&p.catch)p.catch(e=>{if(g!==TS.gen||!TS.u||e.name==='AbortError')return;lastErr(e.name);
  if(e.name==='NotAllowedError'&&(TS.u.aud||TS.u.gap)){clearTimeout(AU.timer);TS.st='pause';ui();note(T('Tap anywhere to go on reading.'));
   tapOff();const go=ev=>{tapOff();if(ev.target?.closest?.('#player')||ev.key===' ')return;if(TS.st==='pause'&&audSoft())audResume();};
   AU.tap=go;addEventListener('pointerdown',go,true);addEventListener('keydown',go,true);return;}
  TS.u=null;note(T('Read aloud stopped ({e}).',{e:e.name}));pauseSpeak();});}
function audSay(x){const c=audClip(x);if(!c)return false;const a=audEl(x.lang),g=++TS.gen,r=rateOf(x.lang);
 // Speed and pitch are set only when they change: iOS stops the audio for a moment on every assignment (a stutter at the sentence start in the flow)
 if(a.playbackRate!==r){try{a.playbackRate=r;}catch(e){a.playbackRate=Math.min(Math.max(r,0.0625),16);note(T('This browser cannot play at ×{r}; playing at ×{a}.',{r,a:a.playbackRate}));}}
 if(a.preservesPitch!==true)a.preservesPitch=true;if('webkitPreservesPitch' in a&&a.webkitPreservesPitch!==true)a.webkitPreservesPitch=true;
 const flow=!a.paused&&AU.last&&AU.last[1]===c[0]&&a.currentTime>=c[0]-0.3;if(flow||a.paused){clearTimeout(AU.mt);a.muted=false;}if(!flow)audSeek(a,c[0]);
 TS.u={aud:c,g,x};audMeta(x);audPlay(a,g);audArm();ui();
 // If playing did not start (play() silently stuck) once more
 clearTimeout(AU.kt);const t0=c[0];AU.kt=setTimeout(()=>{if(g===TS.gen&&TS.st==='play'&&TS.u&&TS.u.aud&&a.currentTime<=t0+0.01)audPlay(a,g);},1200);return true;}
// End of sentence or wait: a timer while the screen is on (exact), timeupdate in the background
// The sentence ends where the speech ends: at the start of the recording's trailing pad (pad[1]). iOS plays audio ~0.2 s ahead from its buffer;
// with the decision at the end of the pad stop/seek applied late and a syllable of the next sentence was heard. In the flow (no wait) there is no difference.
const padTail=l=>{const p=AUD[l]&&AUD[l].pad;return p?(+p[1]||0):0;};
const audEnd=u=>u.aud?u.aud[1]-padTail(u.x.lang):Math.min(u.end,u.sil[1]-0.05);
function audArm(){clearTimeout(AU.timer);const u=TS.u,a=AU.el;if(!u||!(u.aud||u.gap)||!a)return;AU.timer=setTimeout(audTick,Math.max(20,(audEnd(u)-a.currentTime)/(a.playbackRate||1)*1000));}
function audTick(){const u=TS.u,a=AU.el;if(!u||!(u.aud||u.gap)||u.g!==TS.gen||TS.st!=='play')return;
 if(a.currentTime<audEnd(u)-0.02&&!a.ended){audArm();return;}clearTimeout(AU.timer);
 // If the wait is longer than the silence region it goes back to the start of the region
 if(u.gap){if(u.end>u.sil[1]-0.05){u.end-=Math.max(0.05,a.currentTime-u.sil[0]);audSeek(a,u.sil[0]);if(a.paused||a.ended)audPlay(a,u.g);audArm();return;}
  TS.u=null;sayCur();return;}
 // If it will not flow (wait, end) the audio is muted first, then stopped: nothing is heard even if the stop is applied late
 TS.u=null;AU.last=u.aud;savePos(u.x,true);adv();if(!TS.u||!(TS.u.aud||TS.u.gap)){audPause(a,true);AU.last=null;}}
// Waiting with the screen locked too: <audio> does not stop, it plays in the silence region at the end of the file (sil) for the length of the wait;
// the end is measured from currentTime. iOS froze the page of stopped audio, the timer did not run. Without a region (older file) or when the next
// sentence is in another language's recording a timer.
function audGap(w){const a=AU.el,S=AUD[AU.lang]&&AUD[AU.lang].sil;if(!a||!S)return false;const g=++TS.gen;
 TS.u={gap:true,g,sil:S,end:S[0]+w*(a.playbackRate||1)};AU.last=null;audSeek(a,S[0]);if(a.paused)audPlay(a,g);audArm();return true;}
// On stop the audio is muted first too (iOS applies the stop ~0.2 s late; end of reading, a single sentence with Continuous off, language change).
// Every later play unmutes (audSay, audResume, play from outside).
function audStop(){clearTimeout(AU.timer);AU.last=null;audPause(AU.el,true);}
function audMeta(x){const ms=navigator.mediaSession;if(!ms||!window.MediaMetadata)return;
 const t=x.el?.closest('article')?.querySelector(':scope>:is(h2,h3)')?.textContent||document.title;
 if(!ms.metadata||ms.metadata.title!==t)ms.metadata=new MediaMetadata({title:t,artist:document.title,album:langName(x.lang)});}
// Pause with recorded audio is soft: only <audio> stops, the sentence and position (TS.u) stay; resume from the same place, without seeking back.
// The lock screen's ▶ button calls play() first (iOS allows playing only inside the gesture), the state comes after.
const audSoft=()=>TS.st==='pause'&&!!AU.el&&!!TS.u&&(TS.u.gap?!!audClip(ttsCur()):!!TS.u.aud&&TS.u.x.text===ttsCur()?.text&&audClip(TS.u.x)===TS.u.aud);
// Resume: the audio is always unmuted (it may be muted from a seek); in a home screen app (standalone) the audio element is renewed (audRenew)
const standalone=()=>{try{return matchMedia('(display-mode: standalone)').matches||navigator.standalone===true}catch(e){return false}};
function audResume(){const u=TS.u;clearTimeout(AU.mt);asPlayback();const a=standalone()?audRenew():AU.el;a.muted=false;
 audPlay(a,u.g);const r=rateOf(u.x?u.x.lang:AU.lang);if(a.playbackRate!==r)try{a.playbackRate=r;}catch(e){}audGo();}
// The lock screen ▶ takes the same path as the ▶ on screen
function msPlay(){if(TS.st!=='play')playOn();}
// The last error stays in the player with ⚠ (a note shown on the locked screen gets lost); a click clears it
let errMsg=c=>T('Read aloud stopped ({e}).',{e:c});
function lastErr(n){store.set('ttsErr',n+' · '+new Date().toLocaleTimeString());showErr();}
function showErr(){const b=byId('pErr'),t=store.get('ttsErr');if(!b)return;b.hidden=!t;b.textContent=t?'⚠ '+t:'';}
if(navigator.mediaSession&&Object.keys(AUD).length){const h=(k,f)=>{try{navigator.mediaSession.setActionHandler(k,f)}catch(e){}};
 h('play',msPlay);h('pause',()=>pauseSpeak());h('stop',()=>userStop());
 h('nexttrack',()=>navSent(1));h('previoustrack',()=>navSent(-1));}
// Repeat: the number is the count of extra readings, 1 = repeat once (read twice), default 1; repN is the total number of readings
// (1 with Repeat off). An old saved value (ttsRepN, total) is moved once to ttsRepX (total - 1). Wait (0 with Pause off); shared preferences.
if(store.get('ttsRepX')===null&&store.get('ttsRepN')!==null)store.set('ttsRepX',Math.max(1,Math.round(parseFloat(store.get('ttsRepN'))||2)-1));
const repX=()=>Math.max(1,Math.round(parseFloat(store.get('ttsRepX'))||1));
const repN=()=>store.get('ttsRep')==='1'?1+repX():1;
// An unsaved wait = the default shown (1 s; otherwise 0 was used until the value was first changed)
// Pause = the TOTAL silence between sentences (including the natural gap in the recording); at least 0.3 s
const gapS=()=>store.get('ttsGapOn')==='1'?Math.max(0.3,parseFloat(store.get('ttsGap'))||1):0;
// End of the unit: sentence every utterance; paragraph at its last sentence (list: at the last item); whole reading when it cannot advance. Start: the paragraph's first
// sentence, in a whole reading the place where it started (TS.src.st).
function unitEnd(s){if(s.unit==='s')return true;if(s.unit==='b')return s.L?s.i>=s.L.length-1:s.k>=(s.U||unitsOf(s.b)).length-1;return !ttsStep(1,true,{...s});}
function unitStart(s){if(s.unit==='s')return;if(s.L){s.i=s.unit==='b'?0:s.st.i;return;}if(s.unit==='b'){s.k=0;return;}s.b=s.st.b;s.U=null;s.k=s.st.k;}
function begin(s,cont){s.unit=cont&&store.get('ttsRepAll')==='1'?'all':TS.lastUnit;s.rep=0;s.st={b:s.b,k:s.k,i:s.i};}
// When an utterance ends: back to the unit's start if it was not read N times yet, else to the next utterance (the counter is zero in a new unit). The wait comes after every utterance,
// between repeats too. iOS may block a speak after a timer, to be tried on a device.
function advOne(s){const end=unitEnd(s);
 if(end&&s.rep<repN()-1){s.rep++;unitStart(s);}else{if(!ttsStep(1,true)){if(s.pgEnd)note(T('End of section'));stopSpeak();return false;}if(end&&s.unit!=='all')s.rep=0;}return true;}
// Reading in both languages (Both languages): after the sentence group being read its counterpart in the other column (same
// data-g; the whole paragraph in a paragraph whose sentences do not match), then the next group. The first column read is the column where reading started; X changes the order
// too. Voice, Pause, Repeat (together with the unit's counterpart) follow the existing rules. s.alt: the counterpart is being read, s.P/s.pi the counterpart units.
const bothOn=s=>store.get('ttsBoth')==='1'&&!!root.dataset.side&&!!s&&!!(s.L?s.L[0]&&s.L[0].el:s.b);
const grpOf=u=>u&&u.el&&u.el.classList&&u.el.classList.contains('s')&&(u.el.closest('.sm')||u.el.classList.contains('ilc'))?u.el.dataset.g:null;
const prim=s=>s.L?[s.L,s.i]:[s.U||(s.U=unitsOf(s.b)),s.k];
function chunkEnd(s){const [A,i]=prim(s),g=grpOf(A[i]);return g==null?i>=A.length-1:!(i+1<A.length&&grpOf(A[i+1])===g);}
function chunkStart(A,i){const g=grpOf(A[i]);if(g==null)return 0;let j=i;while(j>0&&grpOf(A[j-1])===g)j--;return j;}
function partnerOf(s){const [A,i]=prim(s),x=A[i];if(!x||!x.el)return null;const a=x.el.closest('article');if(!a)return null;
 const ic=x.el.closest('.ilc'),P=ic?ic.dataset.ilp:(x.b||x.el.closest('[data-p]'))?.dataset.p,g=grpOf(x);if(P==null)return null;let blk=null;
 if(ic)blk=a.querySelector(':scope>.v.on [data-p="'+P+'"]');
 else{const w=x.el.closest('.v.side')?a.querySelector(':scope>.v.on'):a.querySelector(':scope>.v.side');
  if(w)blk=w.querySelector('[data-p="'+P+'"]');
  else{const ics=[...a.querySelectorAll('.ilc[data-ilp="'+P+'"]')],one=e=>({el:e,text:cleanText(e),lang:langOf(e)});if(!ics.length)return null;
   if(g!=null){const t=ics.find(e=>e.classList.contains('s')&&e.dataset.g===g);if(t)return [one(t)];}
   blk=ics.find(e=>!e.classList.contains('s'))||null;if(!blk)return ics.map(one).filter(u=>u.text);}}
 if(!blk)return null;const U=unitsOf(blk);if(!U.length)return null;
 if(g!=null){const G=U.filter(u=>grpOf(u)===g);return G.length?G:null;}return U;}
function advBoth(s){
 if(s.alt){if(s.pi<s.P.length-1){s.pi++;return true;}s.alt=0;s.P=null;const end=unitEnd(s);
  if(end&&s.rep<repN()-1){s.rep++;unitStart(s);if(s.unit==='s'){const [A,i]=prim(s),j=chunkStart(A,i);if(s.L)s.i=j;else s.k=j;}return true;}
  if(!ttsStep(1,true)){if(s.pgEnd)note(T('End of section'));stopSpeak();return false;}if(end&&s.unit!=='all')s.rep=0;return true;}
 if(!chunkEnd(s)){if(s.L)s.i++;else s.k++;return true;}
 const P=partnerOf(s);if(P&&P.length){s.alt=1;s.P=P;s.pi=0;return true;}
 return advOne(s);}
function adv(){if(TS.st!=='play')return;const s=TS.src;if(!s){stopSpeak();return;}if(!(bothOn(s)?advBoth(s):advOne(s)))return;
 // If Pause is not longer than the natural gap in the recording the audio flows without stopping. While visible the audio stops at the end of speech; wait = Pause - the next
 // sentence's leading pad (the silence the listener hears adds up to Pause)
 const x=ttsCur(),au=audClip(x),g=gapS(),w=g-(au?padSum(x.lang):0);
 // Language switch: the previous recording's trailing pad is not played (the decision is at the end of speech), the new sentence started with its leading pad only
 // (gap 0.19 s, 0.40-0.49 within one language). It waits for the trailing pad; with the screen locked in the previous language's silence region (audGap)
 const sw=au&&AU.last&&AU.el&&AU.lang&&AU.lang!==x.lang?padTail(AU.lang):0;
 if(w<0.02){if(sw<0.02){sayCur();return;}ttsHi(x);ui();if(document.visibilityState!=='visible'&&audGap(sw))return;
  TS.timer=setTimeout(()=>{if(TS.st==='play')sayCur();},sw*1000);return;}
 // Wait: while the page is visible the audio stops, the wait runs on a timer (while playing in the silence region iOS let the next sentence
 // be heard); with the screen locked (page hidden) a silence region so the audio does not stop
 ttsHi(x);ui();if(au&&AU.el&&AU.lang===x.lang&&document.visibilityState!=='visible'&&audGap(w))return;
 TS.timer=setTimeout(()=>{if(TS.st==='play')sayCur();},(au?Math.max(0,g-(padSum(x.lang)-padTail(x.lang))):g)*1000);}
function ttsPlay(){const x=ttsCur(),au=audClip(x);if(!x)return;
 // If the engine speaks while we have no utterance or an utterance is pending (stuck) it is cleared first, the new utterance after 80 ms
 if(!au&&hasTTS&&!TS.u&&(speechSynthesis.speaking||speechSynthesis.pending)){speechSynthesis.cancel();TS.cx=Date.now();}
 if(!au&&noVoice(x.lang))return;TS.st='play';tapOff();wake(true);clearTimeout(TS.timer);
 // No wait with recorded audio: iOS accepts the first play() only inside a touch
 const wait=au?0:TS.u?80:Math.max(0,80-(Date.now()-TS.cx));if(TS.u){TS.gen++;TS.u=null;audStop();if(hasTTS)speechSynthesis.cancel();TS.cx=Date.now();}
 if(wait){ttsHi(x);ui();TS.timer=setTimeout(()=>{if(TS.st==='play')sayCur();},wait);}else sayCur();}
// All reading timers (wait, sentence end, start watchers)
function clrTimers(){clearTimeout(TS.timer);clearTimeout(TS.vt);clearTimeout(AU.timer);clearTimeout(AU.kt);}
function halt(){tapOff();audStop();TS.kick=false;TS.gen++;TS.u=null;clrTimers();if(hasTTS){speechSynthesis.cancel();TS.cx=Date.now();}wake(false);}
function pauseSpeak(){tapOff();if(TS.st!=='play')return;
 if(TS.u&&(TS.u.aud||TS.u.gap)&&AU.el){clrTimers();TS.st='pause';audPause(AU.el);wake(false);ui();return;}
 halt();TS.st='pause';ui();}
function stopSpeak(){halt();TS.skip.clear();TS.st='idle';TS.src=null;ttsHi(null);ui();}
// A stop by the user (■, Esc, lock screen ■) clears the reading position: the next ▶ starts from the reading line. The reading's own
// end does not clear the position (▶ from the next sentence).
function userStop(){const was=TS.st!=='idle';stopSpeak();if(was)store.set(FK('ttsPos'),'');}
function toggleSpeak(){if(TS.st==='play')pauseSpeak();else playOn();}
// ⏮ ⏭ and arrows: in a new unit the repeat counter starts from zero (in a whole reading the pass count is kept)
// Moving reading to the other column (X, ⇄): it goes on in the other language from the same sentence of the same paragraph (sentence group data-g);
// while audio plays with that language's voice (with recorded audio that language's timing table), while paused only the reading position moves. On a narrow screen
// the "other column" is the second-language line under the paragraph/sentence.
// Follow does not change: X does not start playing; with Follow off the page does not scroll
function ttsOther(){const s=TS.src,x=ttsCur();if(!s||!x||!x.el){note(T('Nothing is being read.'));return;}
 // Reading in both languages: while the counterpart is read X moves reading to the other column and the counterpart's column becomes the first column (the order changes); on a narrow screen
 // (second-language line) only the position changes. While the first column is read X takes the path below: the other column becomes the first column.
 if(bothOn(s)){const go=()=>{if(TS.st==='play')ttsPlay();else{if(TS.u){TS.gen++;TS.u=null;audStop();}ttsHi(ttsCur());ui();}};
  if(s.alt){if(x.el.closest('.ilc')){s.alt=0;s.P=null;go();return;}const b=x.b||x.el.closest('[data-p]'),U=b&&unitsOf(b);if(!U||!U.length)return;
   let k=Math.max(0,U.findIndex(u=>u.el===x.el));const g=grpOf(U[k]);if(g!=null)while(k+1<U.length&&grpOf(U[k+1])===g)k++;
   const ns={b,U,k,lim:contOn()?null:'s',unit:s.unit,rep:s.rep,st:{b,k}},P=partnerOf(ns);if(P&&P.length){ns.alt=1;ns.P=P;ns.pi=0;}TS.src=ns;go();return;}
  if(!x.el.closest('.v.side')&&!document.querySelector('article.sbs')){const P=partnerOf(s);if(P&&P.length){s.alt=1;s.P=P;s.pi=0;go();}return;}}
 const a=x.el.closest('article'),ic=x.el.closest('.ilc');if(!a)return;const P=ic?ic.dataset.ilp:s.b&&s.b.dataset.p,G=x.el.dataset&&x.el.dataset.g;
 const pickU=b=>{const U=b&&unitsOf(b);if(!U||!U.length)return null;const k=G!=null?U.findIndex(u=>u.el.dataset&&u.el.dataset.g===G):-1;return {b,U,k:Math.max(0,k)};};
 let ns=null;
 if(ic)ns=pickU(a.querySelector(':scope>.v.on [data-p="'+P+'"]'));
 else{const w=s.b.closest('.v.side')?a.querySelector(':scope>.v.on'):a.querySelector(':scope>.v.side');
  if(w)ns=pickU(w.querySelector('[data-p="'+P+'"]'));
  else{const ics=[...a.querySelectorAll('.ilc[data-ilp="'+P+'"]')],t=ics.find(e=>e.classList.contains('s')&&e.dataset.g===G)||ics.find(e=>!e.classList.contains('s'))||ics[0];
   if(t){const l=langOf(t),S=t.classList.contains('s')?[]:sp(t);let L,i=0;if(S.length){L=S.map(e=>({el:e,text:cleanText(e),lang:l}));const j=S.findIndex(e=>e.dataset.g===G);if(j>=0)i=j;}
    else L=sents(cleanText(t),l).map(text=>({el:t,text,lang:l}));ns={L,i};}}}
 if(!ns){note(T('Show a second language first (key S or A).'));return;}
 if(ns.L){ns.lim=!contOn();ns.st={i:ns.i};}else{ns.lim=contOn()?null:'s';ns.st={b:ns.b,k:ns.k};}ns.unit=s.unit;ns.rep=s.rep;
 TS.src=ns;if(TS.st==='play')ttsPlay();else{if(TS.u){TS.gen++;TS.u=null;audStop();}ttsHi(ttsCur());savePos(ttsCur());ui();}}
function navSent(d,blk){const s=TS.src;if(!s)return;s.alt=0;s.P=null;s.lim=null;if(!(blk?stepBlk(d):ttsStep(d)))return;if(s.unit!=='all')s.rep=0;
 if(TS.st==='play')ttsPlay();else{if(TS.u){TS.gen++;TS.u=null;audStop();}ttsHi(ttsCur());savePos(ttsCur());ui();}}
function needS(){if(ensureSentences())keep(topAnchor(),()=>document.querySelectorAll('article').forEach(sideOf));}
// A second-language line (.ilc) is read on its own only; when reading to the end it moves to its counterpart in the main column
function toMain(el){const ic=el.closest('.ilc');if(!ic)return el;const a=el.closest('article'),b=a&&a.querySelector('.v.on [data-p="'+ic.dataset.ilp+'"]');if(!b)return el;
 const G=el.dataset.g;return (G!=null&&b.querySelector(':scope>.s:not(.ilc)[data-g="'+G+'"]'))||b;}
// click: started by a click; the repeat unit follows what was clicked (sentence or paragraph) and is remembered for the next ▶ / R / Alt+click
function startAt(el,toEnd,click){needS();if(!el||!el.isConnected)return;TS.follow=true;const cont=toEnd||contOn(),ic=el.closest('.ilc');
 if(ic){if(toEnd){const m=toMain(el);if(m!==el)return startAt(m,true,click);}const l=langOf(ic),S=ic.classList.contains('s')?[]:sp(ic);
  let L,i=0;if(S.length){L=S.map(x=>({el:x,text:cleanText(x),lang:l}));i=Math.max(0,S.indexOf(el));}else L=sents(cleanText(ic),l).map(text=>({el:ic,text,lang:l}));
  TS.src={L,i,lim:!cont&&S.length&&el!==ic};if(click)TS.lastUnit=S.length&&el!==ic?'s':'b';}
 else{const s=el.classList.contains('s'),b=s?el.parentElement:el,U=unitsOf(b);if(!U.length)return;
  TS.src={b,U,k:s?Math.max(0,U.findIndex(u=>u.el===el)):0,lim:cont?null:(s?'s':'b')};if(click)TS.lastUnit=s?'s':'b';}
 begin(TS.src,cont);ttsPlay();}
// R and the reading line: from the sentence on the line to the end
function fromHere(){needS();const an=topAnchor();if(!an)return;let b=toMain(an.el);
 b=b.closest('.v [data-p]')||(an.a&&[...an.a.querySelectorAll('.v.on [data-p]')].find(x=>x.tagName!=='PRE'));if(!b)return;
 const S=sp(b);startAt(S.find(x=>x.getBoundingClientRect().bottom>an.line)||S[0]||b,true);}
// ▶: if paused, always from where it stopped (scrolling does not change it; Follow turns on, the page goes back to the sentence being read). Else from the last
// sentence read (the next one if it was finished; also after the page is reopened) if that sentence is on screen; if stopped with ■ (position cleared), if the sentence is not
// on screen or nothing was read yet, from the sentence on the reading line (like R). It reads to the end.
function onScreen(el){if(!el||!el.isConnected)return false;const r=el.getBoundingClientRect(),hb=Math.max(0,document.querySelector('header').getBoundingClientRect().bottom);
 return r.height>0&&r.bottom>hb&&r.top<innerHeight-playerH();}
function playOn(){needS();const c=TS.st==='pause'&&ttsCur();
 if(c){TS.follow=true;TS.wasVis=true;if(speakingEl)ttsFollow(speakingEl);if(audSoft())audResume();else ttsPlay();return;}
 let q=null;try{q=JSON.parse(store.get(FK('ttsPos'))||'null')}catch(e){}const a=q&&document.getElementById(q.a);
 const v=a&&(a.querySelector(':scope>.v.on[data-v="'+q.l+'"],:scope>.v.side[data-v="'+q.l+'"]')||a.querySelector(':scope>.v.on')),b=v&&v.querySelector('[data-p="'+q.p+'"]');
 let s=null;const U=b?unitsOf(b):[];if(U.length){s={b,U,k:Math.max(0,Math.min(+q.k||0,U.length-1)),lim:null};if(!onScreen(U[s.k].el)||(q.d&&!ttsStep(1,false,s)))s=null;}
 if(!s){fromHere();return;}
 TS.follow=true;TS.src=s;begin(s,true);ttsPlay();}
function selInfo(){const s=getSelection();if(!s||s.isCollapsed||!s.rangeCount)return null;const t=String(s).replace(/\\s+/g,' ').trim(),n=s.anchorNode,e=n&&(n.nodeType===1?n:n.parentElement);
 if(!t||!e||!e.closest('main'))return null;return {t,l:langOf(e)};}
// A selection is repeated as a whole (N times with Repeat on)
function readSel(){const i=selInfo()||TS.sel;if(!i){note(T('Select some text first.'));return;}TS.follow=false;
 TS.src={L:sents(i.t,i.l).map(text=>({el:null,text,lang:i.l})),i:0};begin(TS.src,false);TS.src.unit='all';ttsPlay();}
// Speed: slider 0.1-4; the number, − / + and keys without limit (only > 0); per language; when it changes while reading the same sentence at the new speed
// A speed change does not restart reading: with recorded audio playbackRate changes in place; in Web Speech the speed can change only with a new
// utterance, so the sentence being read is not cut, the new speed applies from the next sentence.
function setRate(r){r=Math.round(r*100)/100;if(!(r>0)){ui();return;}const l=plLang();store.set('ttsRate:'+l,r);ui();
 // Recorded audio: the new speed applies at once, in place, on every device
 const a=AU.el,u=TS.u;if(a&&u&&(u.aud||u.gap)){try{a.playbackRate=r;}catch(e){}if(TS.st==='play')audArm();return;}
 // Device voice (Web Speech): the speed cannot change after the utterance started; so that it applies at once while reading the utterance is cut and
 // goes on at the new speed from the word reached (from the sentence start with a voice without onboundary). When paused the new speed applies on resume
 if(TS.st==='play'&&u&&!u.aud&&!u.gap&&hasTTS){const from=(TS.boff||0)+(TS.bi||0);TS.gen++;TS.u=null;clearTimeout(TS.vt);speechSynthesis.cancel();TS.cx=Date.now();
  clearTimeout(TS.timer);TS.timer=setTimeout(()=>{if(TS.st==='play')sayCur(from);},80);}}
const rStep=d=>{const n=Math.round((rateOf(plLang())+d)*100)/100;if(n>0)setRate(n);};
// Last sentence read (per file): d=1 read to its end (▶ resumes from the next one), 0 left halfway (▶ reads it again)
function savePos(x,done){const s=TS.src;if(!x||!s||s.L||s.alt||!x.b||!x.b.isConnected)return;const a=x.b.closest('article');
 if(a&&a.id)store.set(FK('ttsPos'),JSON.stringify({a:a.id,l:x.lang,p:x.b.dataset.p,k:s.k,d:done?1:0}));}
// Screen wake lock: while reading the screen does not dim by itself (Screen Wake Lock); released on stop. Reading with the screen locked does not work this way.
async function wake(on){try{if(on){if(!TS.wl&&navigator.wakeLock&&document.visibilityState==='visible'){const w=await navigator.wakeLock.request('screen');
  if(TS.st==='play'&&!TS.wl){TS.wl=w;w.addEventListener('release',()=>{if(TS.wl===w)TS.wl=null;});}else w.release();}}
 else if(TS.wl){const w=TS.wl;TS.wl=null;await w.release();}}catch(e){}}
// When the page becomes visible again the player state is synced with the audio's real state (the lock screen or a home screen shortcut can stop and
// start the audio itself; the button stayed in the wrong state)
document.addEventListener('visibilitychange',()=>{if(document.visibilityState!=='visible')return;const a=AU.el,u=TS.u;
 if(a&&u&&(u.aud||u.gap)){if(!a.paused&&TS.st==='pause'){TS.st='play';audArm();}else if(a.paused&&TS.st==='play'){clearTimeout(AU.timer);TS.st='pause';}ui();}
 if(TS.st==='play')wake(true);});
addEventListener('pagehide',()=>{audStop();if(hasTTS)speechSynthesis.cancel();});
// On a language change reading follows the column: if the left column was being read, the left column's new language, if the right one, the right's new language;
// the block with the same number, the same sentence group (data-g; else the paragraph start); if reading goes on it continues there in the new language (after the
// language change is done). If the right column closed, the left column. Otherwise reading went on in a hidden language and the page scrolled up at every sentence;
// and after T switched the left column to Turkish the old language moved to the right (still visible), so reading stayed in the old language.
// If a second-language line (.ilc) was being read in the under-each-other mode: sideOf rebuilds the lines; reading moves to the new line of the same paragraph
// (and sentence group), or to the paragraph in the left column if the second language closed (otherwise it went on in deleted lines, without highlight).
TTSH={role(a){const s=TS.src;if(!s)return null;
  if(s.L){const e=s.L[s.i]&&s.L[s.i].el,ic=e&&e.closest('.ilc');if(!ic||!a.contains(ic))return null;TTSH.il={p:ic.dataset.ilp,g:e.dataset.g};return 'ilc';}
  if(!s.b||!a.contains(s.b))return null;return s.b.closest('.v.side')?'side':'on';},
 move(a,role){const s=TTSH.fix(a,role);if(!s)return;
  Promise.resolve().then(()=>{if(TS.src!==s)return;if(TS.st==='play')ttsPlay();else if(TS.st==='pause'){if(TS.u){TS.gen++;TS.u=null;audStop();}ttsHi(ttsCur());ui();}});},
 fix(a,role){const s=TS.src;if(!s)return null;if(s.alt){s.alt=0;s.P=null;}
  if(role==='ilc'){if(!s.L)return null;const e=s.L[s.i]&&s.L[s.i].el;if(e&&e.isConnected)return null;const o=TTSH.il;
   const ics=[...a.querySelectorAll('.ilc[data-ilp="'+o.p+'"]')],ic=ics.find(x=>x.classList.contains('s')&&x.dataset.g===o.g)||ics.find(x=>!x.classList.contains('s'))||ics[0];
   if(!ic){const b=a.querySelector(':scope>.v.on [data-p="'+o.p+'"]'),U=b&&unitsOf(b);if(!U||!U.length)return null;
    const k=Math.max(0,U.findIndex(u=>u.el.dataset&&u.el.dataset.g===o.g));delete s.L;delete s.i;s.b=b;s.U=U;s.k=k;s.st={b,k,i:0};return s;}
   const l=langOf(ic),S=ic.classList.contains('s')?[]:sp(ic);let L,i=0;
   if(S.length){L=S.map(x=>({el:x,text:cleanText(x),lang:l}));const j=S.findIndex(x=>x.dataset.g===o.g);if(j>=0)i=j;}else L=sents(cleanText(ic),l).map(text=>({el:ic,text,lang:l}));
   s.L=L;s.i=Math.min(i,L.length-1);s.st={i:s.i};return s;}
  if(s.L||!s.b||!a.contains(s.b))return null;
  const w=(role==='side'&&a.querySelector(':scope>.v.side'))||a.querySelector(':scope>.v.on');if(!w||w.contains(s.b))return null;
  const b=w.querySelector('[data-p="'+s.b.dataset.p+'"]');if(!b)return null;
  const U=unitsOf(b);if(!U.length)return null;const x=ttsCur(),G=x&&x.el&&x.el!==s.b?x.el.dataset.g:null;let k=0;
  if(G!=null){const i=U.findIndex(u=>u.el.dataset.g===G);if(i>=0)k=i;}
  const old=s.b;s.b=b;s.U=U;s.k=k;if(s.st&&s.st.b===old){s.st.b=b;s.st.k=0;}return s;}};
// Voice list (ÖNERİ-258) in three groups: the recorded voice (reads with the screen locked too), the voices of this device and the
// online voices, with short names ("Christoph · Microsoft", "Anna · high quality"). Leaving the recorded voice for another
// says once that only the recording reads on with the screen locked.
function vShort(v){const n=v.name,m=n.match(/^Microsoft (\\S+)(?: Online)?/)||n.match(/^Google /);
 if(m&&m[1])return m[1]+' · Microsoft';if(/^Google /.test(n))return n.replace(/^Google\\s*/,'')+' · Google';
 const b=n.replace(/\\s*\\((Enhanced|Premium|Siri)\\)/i,'').replace(/\\s*\\(.*\\)$/,'');return vQ(v)===2?b+' · '+T('high quality'):b;}
function recShort(id){const m=String(id||'').match(/^[a-z]{2,3}-[A-Z]{2}-(\\w+?)(?:Multilingual)?Neural$/);return m?m[1]+' · Microsoft':String(id||'');}
function fillVoices(force){const s=byId('pVoice'),l=plLang(),all=hasTTS?speechSynthesis.getVoices():[],A=AUD[l],k=l+':'+all.length;if(!force&&s.dataset.k===k)return;s.dataset.k=k;
 byId('pVoiceL').textContent=T('Voice ({l})',{l:langName(l)});const o=(v,t)=>{const x=document.createElement('option');x.value=v;x.textContent=t;return x;};
 const grp=t=>{const g=document.createElement('optgroup');g.label=t;return g;};
 const vs=voicesOf(l).sort((a,b)=>vRank(a,l)-vRank(b,l)||a.name.localeCompare(b.name));s.replaceChildren();s.disabled=!vs.length&&!A;
 if(A){const g=grp(T('Recorded voice: reads with the screen locked too'));g.append(o('rec',recShort(A.voice)));s.append(g);}
 if(!vs.length){if(!A)s.append(o('',!hasTTS?T('not available'):all.length?T('no voice for this language'):T('loading voices…')));return;}
 const M=autoVoice(l,vs),dev=grp(T('Voices of this device')),onl=grp(T('Online voices'));
 dev.append(o(A?'auto':'',T('Automatic')+(M?' ('+vShort(M)+')':'')));vs.forEach(v=>(v.localService===false?onl:dev).append(o(v.voiceURI,vShort(v))));
 s.append(dev);if(onl.children.length)s.append(onl);
 s.value=A?vSel(l):store.get('ttsVoice:'+l)||'';if(s.selectedIndex<0)s.value=A?'rec':'';}
function ui(){const p=byId('player'),on=ttsOn||TS.st!=='idle';document.body.classList.toggle('player',on);if(!on)return;
 const pl=byId('pPlay'),playing=TS.st==='play';if(navigator.mediaSession&&Object.keys(AUD).length)navigator.mediaSession.playbackState=playing?'playing':TS.st==='pause'?'paused':'none';
 pl.innerHTML=icon(playing?'pause':'play');pl.setAttribute('aria-label',T(playing?'Pause':'Play'));
 const r=rateOf(plLang());byId('pRate').value=r;if(document.activeElement!==byId('pRateN'))byId('pRateN').value=r;
 byId('pFollow').hidden=TS.st==='idle'||TS.follow||!speakingEl;
 const n=repN()-1,rp=byId('pRep');rp.hidden=n<1;if(n>0)rp.querySelector('.prn').textContent=' '+(TS.st!=='idle'&&TS.src?TS.src.rep+'/'+n:n+'×');
 byId('pBoth').disabled=!root.dataset.side;byId('pPrev').disabled=byId('pNext').disabled=!TS.src;byId('pStop').disabled=TS.st==='idle';fillVoices();root.style.setProperty('--ph',p.offsetHeight+'px');}
if(window.ResizeObserver)new ResizeObserver(()=>root.style.setProperty('--ph',byId('player').offsetHeight+'px')).observe(byId('player'));
// Player buttons take no focus or text selection with the mouse (so a selection can be read, the space key does not go to the button)
const pBtn=(id,f)=>{const b=byId(id);b.addEventListener('mousedown',e=>e.preventDefault());b.addEventListener('click',f);};
pBtn('pPrev',()=>navSent(-1));pBtn('pNext',()=>navSent(1));pBtn('pPlay',()=>toggleSpeak());pBtn('pStop',()=>userStop());
pBtn('pSel',()=>readSel());pBtn('pOther',()=>ttsOther());pBtn('pErr',()=>{store.set('ttsErr','');showErr();});
// Bring back hidden voices: the broken list and the error counter are cleared, the list is rebuilt; the button is hidden while the list is empty
pBtn('pVreset',()=>{store.set('ttsBroken','{}');store.set('ttsFail','{}');TS.skip.clear();if(hasTTS)speechSynthesis.getVoices();fillVoices(true);note((n=>n===1?T('Voice list reloaded (1 voice).'):T('Voice list reloaded ({n} voices).',{n}))(hasTTS?voicesOf(plLang()).length:0));});showErr();pBtn('pFollow',()=>{TS.follow=true;if(speakingEl)ttsFollow(speakingEl);ui();});
pBtn('pRateM',()=>rStep(-0.1));pBtn('pRateP',()=>rStep(0.1));pBtn('pRep',()=>openTools('audio'));
pBtn('pSet',()=>{if(document.body.classList.contains('tools-open')&&TAB==='audio')setTools(false);else openTools('audio',byId('pSet'));});
byId('pRate').addEventListener('input',e=>{byId('pRateN').value=e.target.value;});byId('pRate').addEventListener('change',e=>setRate(parseFloat(e.target.value)));
byId('pRateN').addEventListener('change',e=>{setRate(parseFloat(e.target.value));pblur(e.target);});
byId('pVoice').addEventListener('change',e=>{const l=plLang();if(AUD[l]&&vSel(l)==='rec'&&e.target.value!=='rec'&&store.get('recNote')!=='1'){store.set('recNote','1');note(T('Only the recorded voice reads on with the screen locked; this voice stops when the screen locks.'));}store.set(AUD[l]?FK('voice:'+l):'ttsVoice:'+l,e.target.value);pblur(e.target);fillVoices(true);if(TS.st==='play')ttsPlay();});
{const c=byId('pBoth');c.checked=store.get('ttsBoth')==='1';c.addEventListener('change',()=>{store.set('ttsBoth',c.checked?'1':'0');const s=TS.src;if(s&&!c.checked&&s.alt){s.alt=0;s.P=null;}});}
{const c=byId('pContin');c.checked=contOn();c.addEventListener('change',()=>{store.set('ttsCont',c.checked?'1':'0');if(c.checked&&TS.src)TS.src.lim=null;});}
// Wait: checkbox (off by default), slider 0.1-5 s, − / + 0.1 s, a number that can be typed; no upper limit in the number and buttons
// (above 5 the slider stays at the end). Changing the value ticks the box too. The value of the old selection list (ttsGap > 0) counts as on.
{const on=byId('pGapOn'),R=byId('pGapR'),N=byId('pGapN'),cur=()=>Math.max(0.3,parseFloat(store.get('ttsGap'))||1);
 if(store.get('ttsGapOn')===null&&parseFloat(store.get('ttsGap'))>0)store.set('ttsGapOn','1');
 if(parseFloat(store.get('ttsGap'))<0.3)store.set('ttsGap',0.3);
 const show=g=>{R.value=Math.min(5,Math.max(0.3,g));N.value=g;};
 const set=g=>{g=Math.round(g*100)/100;if(!(g>0)){show(cur());return;}g=Math.max(0.3,g);store.set('ttsGap',g);show(g);};
 on.checked=store.get('ttsGapOn')==='1';show(cur());const dep=()=>{byId('pGapC').hidden=!on.checked;};dep();on.addEventListener('change',()=>{store.set('ttsGapOn',on.checked?'1':'0');dep();});
 R.addEventListener('input',()=>{N.value=R.value;});R.addEventListener('change',()=>set(parseFloat(R.value)));
 N.addEventListener('change',()=>{set(parseFloat(N.value));pblur(N);});
 pBtn('pGapM',()=>{const g=Math.round((cur()-0.1)*100)/100;if(g>=0.3)set(g);});pBtn('pGapP',()=>set(cur()+0.1));}
// Repeat: checkbox, count of extra readings (default 1, at least 1, no upper limit) and − / +; Whole reading only with Repeat on
{const on=byId('pRepOn'),N=byId('pRepN'),all=byId('pRepAll'),cnt=repX;
 const set=n=>{n=Math.round(n);if(n>=1)store.set('ttsRepX',n);N.value=cnt();ui();};
 // Unit choice: visible with Repeat and Continuous on; the state is in the hidden pRepAll box (ttsRepAll)
 const U=byId('pRepU'),C=byId('pContin'),dis=()=>{U.hidden=!(on.checked&&C.checked);byId('pRepC').hidden=!on.checked;U.querySelectorAll('button').forEach(b=>b.setAttribute('aria-checked',(b.dataset.u==='1')===all.checked));};
 U.querySelectorAll('button').forEach(b=>b.addEventListener('click',()=>{all.checked=b.dataset.u==='1';all.dispatchEvent(new Event('change'));}));C.addEventListener('change',dis);
 on.checked=store.get('ttsRep')==='1';all.checked=store.get('ttsRepAll')==='1';N.value=cnt();dis();
 on.addEventListener('change',()=>{store.set('ttsRep',on.checked?'1':'0');dis();ui();});
 all.addEventListener('change',()=>{store.set('ttsRepAll',all.checked?'1':'0');dis();});
 {const d=byId('pDocEnd');d.checked=store.get('ttsDocEnd')==='1';d.addEventListener('change',()=>store.set('ttsDocEnd',d.checked?'1':'0'));}
 N.addEventListener('change',()=>{set(parseFloat(N.value));pblur(N);});pBtn('pRepM',()=>set(cnt()-1));pBtn('pRepP',()=>set(cnt()+1));}
if(hasTTS)speechSynthesis.addEventListener?.('voiceschanged',()=>fillVoices(true));
// With a selection the player shows "Speak Selection"; on touch the selection can get lost when the button is pressed, the last selection is kept for 1.5 s
document.addEventListener('selectionchange',()=>{const i=selInfo(),b=byId('pSel');clearTimeout(TS.selT);
 if(i){TS.sel=i;if(b.hidden){b.hidden=false;ui();}}else TS.selT=setTimeout(()=>{TS.sel=null;if(!b.hidden){b.hidden=true;ui();}},1500);});
// Follow: on when playing starts; it turns off when the user scrolls (wheel, touch, keyboard, scroll bar)
// and the page does not scroll when the sentence being read changes. It turns on again: (a) the button/key of the language already shown in the column while playing
// (refocus), (b) when the user scrolls the sentence being read onto the screen. The program's own scrolling (quiet) does not count as user scrolling.
function userScrolled(){if(TS.st==='idle'||!speakingEl)return;const v=onScreen(speakingEl);
 if(TS.follow){TS.follow=false;TS.wasVis=v;ui();}else{if(v&&!TS.wasVis){TS.follow=true;ui();}TS.wasVis=v;}}
// Scrolling/touching in the player, the menu (⚙), the top bar and the contents panel is not scrolling the page: scrolling down to Colours in the menu
// turned Follow off (iPad)
const UI_SEL='#player,#tools,header,nav,select,input';
const manualScroll=e=>{if(e.target?.closest?.(UI_SEL))return;TS.uT=Date.now();userScrolled();};
['pointerdown','touchstart','keydown'].forEach(t=>addEventListener(t,e=>{if(!e.target?.closest?.(UI_SEL))TS.uT=Date.now();},{capture:true,passive:true}));
// Scroll bar and continued touch: user scrolling if there was user input in the last 1.5 s and the program is not scrolling
addEventListener('scroll',()=>{if(Date.now()>=quietUntil&&Date.now()-(TS.uT||0)<1500)userScrolled();},{passive:true});
// The button/key of the language already shown in the column while playing: go to the paragraph being read, flash in both columns, Follow on. Does nothing when nothing is being read.
function refocus(){if(TS.st!=='play'||!speakingEl)return;const ic=speakingEl.closest('.ilc'),b=ic||speakingEl.closest('[data-p]');if(!b)return;
 const a=b.closest('article'),p=ic?ic.dataset.ilp:b.dataset.p,hb=Math.max(0,document.querySelector('header').getBoundingClientRect().bottom);
 quiet();window.scrollBy(0,b.getBoundingClientRect().top-(hb+(innerHeight-hb)/3));TS.follow=true;TS.wasVis=true;flashPair(a,p);ui();}
addEventListener('wheel',e=>{if(!e.ctrlKey)manualScroll(e);},{passive:true});addEventListener('touchmove',manualScroll,{passive:true});
// Keys: space play/pause while the player is visible; ← → ↑ ↓ and + / − only while reading (else scrolling and text size)
function ttsKey(e,k){const act=TS.st!=='idle',pl=document.body.classList.contains('player');
 if(['pageup','pagedown','home','end'].includes(k)||(TS.st!=='play'&&(k==='arrowup'||k==='arrowdown'))||(k===' '&&(!pl||!act))){manualScroll(e);return false;}
 if(k===' '){if(e.target.closest?.('button,summary,a'))return false;e.preventDefault();toggleSpeak();return true;}
 if(k==='<'||k==='>'){rStep(k==='<'?-0.1:0.1);return true;}
 if(!act)return false;const n={arrowleft:[-1],arrowright:[1],arrowup:[-1,1],arrowdown:[1,1]}[k];
 if(n){e.preventDefault();navSent(n[0],!!n[1]);return true;}
 return false;}
function setTts(on){ttsOn=on;store.set('tts',on?'1':'0');document.body.classList.toggle('tts',on);const b=byId('tts');
 swSet('tts',on);if(!on)stopSpeak();
 // Sentences are split so a sentence can be clicked; colours and the under-each-other sentence layout are rebuilt
 if(on)needS();ui();}
// Turning Read aloud off clears the reading position: the next ▶ starts from the reading line
byId('tts').addEventListener('click',()=>{if(ttsOn)store.set(FK('ttsPos'),'');setTts(!ttsOn);});
// With Look Up Words on, a click waits for the double-click interval (macOS: about 250 ms; a double tap: 350 ms): a second
// click opens only the word window and reading does not start (openLookup clears the waiting click)
let clickT=0;
document.addEventListener('click',e=>{if(e.target.closest('nav a'))manualScroll(e);if(e.target.closest('a,button,header,nav,.tabs,.readrow,#player'))return;
 if(e.detail>1){clearTimeout(clickT);return;}
 const sel='main .s,main .ilc,main .v [data-p]';let el=e.target.closest(sel);if(!el)return;
 if((!ttsOn&&!e.altKey)||String(getSelection()).trim())return;
 const alt=e.altKey,x=e.clientX,y=e.clientY;
 const go=()=>{if(!ttsOn){setTts(true);el=document.elementFromPoint(x,y)?.closest(sel)||el;}
  // Click on the sentence being read: pauses, another click resumes from where it stopped
  if(el===speakingEl&&!alt){toggleSpeak();return;}startAt(alt?toMain(el):el,alt,!alt);};
 clearTimeout(clickT);if(LOOKUP&&!alt&&(COARSE||wShow()==='dblclick'))clickT=setTimeout(go,COARSE?350:250);else go();});
// Wrong translation flag (⚑): F or the button in the menu flags the paragraph of the selected text or on the reading line;
// "Copy flagged" copies every flagged paragraph with all its languages, to paste into an AI and fix. The first line names the skill,
// "(source)" names the original language: whichever agent the list is pasted into understands what to do.
const flags=new Set(JSON.parse(store.get(FK('flags'))||'[]'));
// A copy saved with its flags (Save Copy with Flags…) carries them in buildinfo: they come back when this browser has none for the file
try{const bi=JSON.parse(document.getElementById('buildinfo')?.textContent||'{}');if(Array.isArray(bi.flags)&&!store.get(FK('flags')))bi.flags.forEach(k=>flags.add(k));}catch(e){}
function flagKey(el){const a=el?.closest('article'),p=el?.classList.contains('ilc')?el.dataset.ilp:el?.closest('[data-p]')?.dataset.p;return a&&p!=null?a.id+':'+p:null;}
// A flag clears itself when fixed: when it is set a short hash of the paragraph's text in all languages
// (FNV-1a) is stored (FK('flagh')); when the page opens and the text has changed (the AI fixed it, the file was rebuilt) the flag silently clears.
// Old flags without a hash get one on the first opening. Term glosses (.gl) are not part of the hash: a glossary change does not clear a flag.
function flagHash(k){const [id,pp]=k.split(':'),p=(pp||'').split('.')[0],a=document.getElementById(id);if(!a)return '';let h=0x811c9dc5;
 const t=[...a.querySelectorAll(':scope>.v')].map(v=>{const e=v.querySelector('[data-p="'+p+'"]');if(!e)return '';const c=e.cloneNode(true);
  c.querySelectorAll('.gl,.ilc').forEach(g=>g.remove());return v.dataset.v+':'+c.textContent.replace(/\\s+/g,' ').trim();}).join('\\n');
 for(let i=0;i<t.length;i++){h^=t.charCodeAt(i);h=Math.imul(h,16777619);}return (h>>>0).toString(36);}
const flagH=(()=>{try{return JSON.parse(store.get(FK('flagh'))||'{}')||{}}catch(e){return {}}})();
function saveFlags(){for(const k in flagH)if(!flags.has(k))delete flagH[k];store.set(FK('flags'),JSON.stringify([...flags]));store.set(FK('flagh'),JSON.stringify(flagH));}
{let ch=0;[...flags].forEach(k=>{const h=flagHash(k);if(!(k in flagH)){flagH[k]=h;ch=1;}else if(flagH[k]!==h){flags.delete(k);ch=1;}});if(ch)saveFlags();}
// A sentence flag (Check Translations: "<article>:<block>.<sentence>") marks that sentence once the page has split it, else its paragraph
function flagEls(k){const [id,pp]=k.split(':'),[p,s]=(pp||'').split('.'),a=document.getElementById(id);if(!a)return [];
 if(s!=null){const x=[...a.querySelectorAll('.v [data-p="'+p+'"]>.s[data-s="'+s+'"]')];if(x.length)return x;}
 return [...a.querySelectorAll('.v [data-p="'+p+'"],.ilc[data-ilp="'+p+'"]')];}
function toggleFlag(){const s=getSelection(),n=s.rangeCount&&!s.isCollapsed?s.anchorNode:null;
 let el=n&&(n.nodeType===1?n:n.parentElement).closest('main .ilc,main .v [data-p]');if(!el){const an=topAnchor();el=an&&an.el;}
 const k=flagKey(el);if(!k){note(T('Select a paragraph first.'));return;}const on=!flags.has(k);if(on){flags.add(k);flagH[k]=flagHash(k);}else flags.delete(k);
 flagEls(k).forEach(e=>e.classList.toggle('flagged',on));saveFlags();showFlags();
 note(T(on?'⚑ Flagged. ⋯ More > Translation Issues > Copy Flagged':'Flag removed'));}
function showFlags(){document.getElementById('flagcopy').textContent=T('Copy Flagged ({n})',{n:flags.size});document.getElementById('flagn').textContent=flags.size;
 document.getElementById('flagcopy').disabled=document.getElementById('flagclear').disabled=document.getElementById('flagsave').disabled=!flags.size;
 document.getElementById('flagapp').disabled=!flags.size||location.protocol!=='file:';
 // the list (ÖNERİ-288): each flagged paragraph with its text title and first words; a click goes there
 const L=byId('flaglist');L.textContent='';[...flags].forEach(k=>{const [id,p]=k.split(':'),a=document.getElementById(id),e=flagEls(k)[0];if(!a||!e)return;
  const li=document.createElement('li'),b=document.createElement('a');b.href='#'+id;const t=cleanText(e);b.textContent=titleOf(a)+' · '+(t.length>90?t.slice(0,90)+'…':t);
  b.addEventListener('click',ev=>{ev.preventDefault();if(SP.on&&SP.cur!==a)showText(a,true);e.scrollIntoView({block:'center'});e.classList.add('flash');});li.appendChild(b);L.appendChild(li);});
 if(!flags.size){const li=document.createElement('li');li.className='muted';li.textContent=T('No translation issues flagged. F flags the paragraph at the reading line.');L.appendChild(li);}}
function flagText(){
 const out=['Flagged translations — '+document.title+' (fix with the bilingual-reader skill)','File: '+decodeURIComponent(location.pathname+(new URLSearchParams(location.search).get('f')||'')),''];
 [...flags].forEach(k=>{const [id,pp]=k.split(':'),[p,s]=pp.split('.'),a=document.getElementById(id);if(!a)return;out.push('## '+a.querySelector(':scope>:is(h2,h3)').textContent+' · block '+(+p+1)+(s!=null?' · sentence '+(+s+1):''));
  a.querySelectorAll(':scope>.v').forEach(v=>{const e=v.querySelector('[data-p="'+p+'"]');if(e)out.push(v.dataset.v.toUpperCase()+(v.dataset.v===LANGS[0]?' (source)':'')+': '+cleanText(e));});out.push('');});
 return out.join('\\n');}
document.getElementById('flag').addEventListener('click',toggleFlag);
document.getElementById('flagcopy').addEventListener('click',()=>{const t=flagText(),done=()=>note(flags.size===1?T('Copied: 1 flagged paragraph'):T('Copied: {n} flagged paragraphs',{n:flags.size}));
 const old=()=>{const x=document.createElement('textarea');x.value=t;document.body.appendChild(x);x.select();document.execCommand('copy');x.remove();done();};
 navigator.clipboard?.writeText(t).then(done,old)??old();});
// Retranslate in Bilingual Reader: the app on this Mac opens with these paragraphs (bilingual-reader://; the browser asks once)
document.getElementById('flagapp').addEventListener('click',()=>{if(!flags.size)return;
 const ed=typeof editList==='function'?editList():[];
 location.href='bilingual-reader://retranslate?file='+encodeURIComponent(decodeURIComponent(location.pathname))+'&paras='+encodeURIComponent([...flags].join(','))+(ed.length?'&edits='+encodeURIComponent(JSON.stringify(ed)):'');});
// Save Copy with Flags…: the file with its flags written inside; opened in Bilingual Reader on any Mac, it offers to retranslate them
document.getElementById('flagsave').addEventListener('click',()=>{if(!flags.size)return;const c=ORIG.cloneNode(true);
 let bi=c.querySelector('script#buildinfo');if(!bi){bi=document.createElement('script');bi.type='application/json';bi.id='buildinfo';bi.textContent='{}';c.querySelector('body').appendChild(bi);}
 let d={};try{d=JSON.parse(bi.textContent)||{}}catch(e){}d.flags=[...flags];bi.textContent=JSON.stringify(d).replace(/<\\//g,'<\\\\/');
 const f=new URLSearchParams(location.search).get('f')||decodeURIComponent(location.pathname.split('/').pop())||'reader.html',n=f.replace(/\\.html?$/i,'')+'-flags.html';
 const dt=document.doctype;dlBlob(new Blob([(dt?'<!doctype '+dt.name+'>\\n':'')+c.outerHTML],{type:'text/html'}),n);});
document.getElementById('flagclear').addEventListener('click',()=>{if(!confirm(flags.size===1?T('Remove the flag?'):T('Remove all {n} flags?',{n:flags.size})))return;
 flags.forEach(k=>flagEls(k).forEach(e=>e.classList.remove('flagged')));flags.clear();saveFlags();showFlags();});
// Check Translations (the panel's switch, review mode): a click or tap on a sentence flags it instead of reading it aloud; ⚑ in
// the player flags the sentence being read; Flag This Text / Flag All flag every paragraph of the text on screen / the document.
// The app retranslates or checks a flagged sentence's whole paragraph (retranslate.py keys_of).
let REVIEW=false,EDITING=false;
function sKey(el){const k=flagKey(el),s=el&&el.closest&&el.closest('.s[data-s]');return k&&s&&!s.classList.contains('ilc')?k+'.'+s.dataset.s:k;}
function setFlag(k,on){if(!k)return;if(on){flags.add(k);flagH[k]=flagHash(k);}else flags.delete(k);flagEls(k).forEach(e=>e.classList.toggle('flagged',on));}
function flipFlag(k){if(!k)return;const on=!flags.has(k);setFlag(k,on);saveFlags();showFlags();note(T(on?'⚑ Flagged':'Flag removed'));}
function paraKeys(arts){const out=[];arts.forEach(a=>a&&a.querySelectorAll(':scope>.v[data-v="'+LANGS[0]+'"] [data-p]').forEach(e=>{const k=flagKey(e);if(k)out.push(k);}));return out;}
function flagMany(ks){let n=0;ks.forEach(k=>{if(!flags.has(k)){setFlag(k,true);n++;}});saveFlags();showFlags();note(T('Flagged: {n} paragraphs',{n}));}
function setReview(on){REVIEW=on;if(on&&EDITING)setEditing(false);if(on){needS();flags.forEach(k=>flagEls(k).forEach(e=>e.classList.add('flagged')));}
 document.body.classList.toggle('review',on);swSet('review',on);note(T(on?'Check translations is on: a click or tap flags a sentence.':'Check translations is off.'));}
function setEditing(on){EDITING=on;if(on&&REVIEW)setReview(false);if(on)needS();document.body.classList.toggle('editing',on);swSet('edit',on);
 note(T(on?'Edit text is on: click a sentence of the original text.':'Edit text is off.'));}
byId('review').addEventListener('click',()=>setReview(!REVIEW));
byId('edit').addEventListener('click',()=>setEditing(!EDITING));
byId('flagtext').addEventListener('click',()=>{const a=(SP.on&&SP.cur)||topAnchor()?.el?.closest('article');if(a)flagMany(paraKeys([a]));});
byId('flagall').addEventListener('click',()=>flagMany(paraKeys(TEXTS)));
byId('pFlag').addEventListener('click',()=>{if(!speakingEl){note(T('Nothing is being read.'));return;}flipFlag(sKey(speakingEl));});
// before the read-aloud click (capture): in these modes a click flags or edits
document.addEventListener('click',e=>{if(!REVIEW&&!EDITING)return;if(e.target.closest('a,button,input,textarea,header,nav,.tabs,.readrow,#player,#edbox'))return;
 const el=e.target.closest('main .s,main .ilc,main .v [data-p]');if(!el||String(getSelection()).trim())return;e.preventDefault();e.stopPropagation();
 if(EDITING){if(e.metaKey||e.ctrlKey||e.shiftKey||COARSE)selPick(el,e.shiftKey);else openEdit(el);}else flipFlag(sKey(el));},true);
// Check in Bilingual Reader: a second engine checks the flagged paragraphs (none flagged: the whole file) in the app
byId('checkapp').disabled=location.protocol!=='file:';
byId('checkapp').addEventListener('click',()=>{location.href='bilingual-reader://check?file='+encodeURIComponent(decodeURIComponent(location.pathname))+'&keys='+encodeURIComponent([...flags].join(','));});
// The second engine's check is a step of making the file: nothing marks the text; How This Page Works says who translated and
// checked it, and Translation Issues lists each correction (closed until opened)
const CK=(()=>{try{return JSON.parse(byId('buildinfo')?.textContent||'{}').check||null}catch(e){return null}})();
function checkLine(c){const nm=c.names||{},d=new Date(c.date);
 return T('Translated by {a} and checked by {b} on {d}: {n} of {m} sentences corrected.',{a:nm[c.translator]||c.translator,b:nm[c.checker]||c.checker,
  d:isNaN(d)?c.date:d.toLocaleDateString(UIL),n:c.corrected||0,m:c.checked||0});}
// Who made the page (shown on request: How This Page Works): the engine that translated it and, when a second engine checked it
// while it was made, that engine. Later small fixes (checks, retranslations, edits) stay in buildinfo "history" and are not shown.
// A page made before the history: its check's translator and checker.
const MAINTR=(()=>{try{const b=JSON.parse(byId('buildinfo')?.textContent||'{}'),h=Array.isArray(b.history)?b.history:null;
 if(h){const i=h.findIndex(x=>x.a==='translate');if(i<0)return null;const t=h[i],c=h.slice(i+1).find(x=>x.a==='check'&&x.main);
  return {t:(t.names||{})[t.engine]||t.engine,c:c?((c.names||{})[c.engine]||c.engine):'',d:t.date||(c&&c.date)||''};}
 const c=b.check;return c?{t:(c.names||{})[c.translator]||c.translator,c:(c.names||{})[c.checker]||c.checker,d:c.date||''}:null;}catch(e){return null}})();
// The language level (buildinfo "level"): shown on request only, like the engines
function levelLine(){let l=null;try{l=JSON.parse(byId('buildinfo')?.textContent||'{}').level}catch(e){}if(!l||!l.level)return '';
 const n=l.level==='conv'?T('Conversational'):l.level;return l.mode==='simplify'?T('Simplified ({l}): the original text was rewritten at this level, then translated.',{l:n}):T('Translated at level {l}.',{l:n});}
function mainLine(){if(!MAINTR||!MAINTR.t)return '';const x=new Date(MAINTR.d),d=isNaN(x)?'':x.toLocaleDateString(UIL);
 return T(MAINTR.c?(d?'Translated by {e} and checked by {c} ({d}).':'Translated by {e} and checked by {c}.'):(d?'Translated by {e} ({d}).':'Translated by {e}.'),{e:MAINTR.t,c:MAINTR.c,d});}
function showCheck(){const box=byId('ckinfo');if(!CK||!box)return;box.hidden=false;byId('cksum').textContent=checkLine(CK);const L=byId('cklist');L.textContent='';
 (CK.items||[]).forEach(x=>{const li=document.createElement('li'),b=document.createElement('a'),e=flagEls(x.k)[0];b.href='#';
  b.textContent=(x.lang||'').toUpperCase()+' · '+x.problem;b.addEventListener('click',ev=>{ev.preventDefault();if(!e)return;const a=e.closest('article');if(SP.on&&SP.cur!==a)showText(a,true);e.scrollIntoView({block:'center'});e.classList.add('flash');});
  li.appendChild(b);[[T('Before'),x.before],[T('Now'),x.after||T('unchanged')]].forEach(([h,t])=>{const d=document.createElement('div');d.className='muted';d.textContent=h+': '+t;li.appendChild(d);});L.appendChild(li);});}
showCheck();RELANG.push(showCheck);
// Edit Text (the panel's switch): a click on a sentence of the original language opens a small editor: change it, delete it, merge
// it with the next one or split it at the cursor. The changes stay per file in this browser and go to the app (Apply in Bilingual
// Reader, or Save Copy with Changes… opened there): only changed sentences are translated and voiced again (page_edits.py).
// "old" is the paragraph's sentences as this page split them; "from" ties each new sentence to them.
const EDITS=(()=>{try{return JSON.parse(store.get(FK('edits'))||'{}')||{}}catch(e){return {}}})();
function srcEl(k){const [id,p]=k.split(':'),a=document.getElementById(id);return a&&a.querySelector(':scope>.v[data-v="'+LANGS[0]+'"] [data-p="'+p+'"]');}
function sentsOf(e){const s=[...e.querySelectorAll(':scope>.s')];return (s.length?s:[e]).map(x=>cleanText(x).trim()).filter(Boolean);}
function drawEdit(k){const e=srcEl(k),d=EDITS[k];if(!e||!d)return;e.textContent='';
 d.new.forEach((n,i)=>{const s=document.createElement('span');s.className='s';s.dataset.s=i;s.textContent=n.t+(i<d.new.length-1?' ':'');e.appendChild(s);});
 if(!d.new.length){const s=document.createElement('span');s.className='muted';s.textContent=T('(paragraph deleted)');e.appendChild(s);}e.classList.add('has-s','edited');}
function editList(){return Object.entries(EDITS).map(([k,d])=>({k,old:d.old,new:d.new.map(n=>({t:n.t,from:n.from,changed:!!n.changed}))}));}
// the changes sent to the app: the sentence edits, with the All Words / All Terms changes an object {edits, words} (page_edits.load)
function editPayload(){const l=editList(),w=typeof wedPayload==='function'?wedPayload():null;return w?{edits:l,words:w}:l;}
function editAny(){return Object.keys(EDITS).length+(typeof wedCount==='function'?wedCount():0);}
function showEdits(){const n=Object.keys(EDITS).length,a=editAny();byId('edcount').textContent=T('Changed paragraphs: {n}',{n})+(a>n?' · '+T('All Words or All Terms changed'):'');
 byId('edsave').disabled=byId('edclear').disabled=!a;byId('edapp').disabled=!a||location.protocol!=='file:';
 document.querySelectorAll('.wallapp').forEach(b=>{b.disabled=!a||location.protocol!=='file:';});}
function saveEdits(){store.set(FK('edits'),JSON.stringify(EDITS));showEdits();}
let edK=null,edI=0;
// Several sentences at once (⌘ or Ctrl click, ⇧ click for a range; on a touch screen a tap): the bar shows how many, Edit Selected…
// opens one dialog to delete them all or merge neighbours of one paragraph
const COARSE=matchMedia('(pointer: coarse)').matches;let SEL=[],selLast=null;
function unitOf(el){const p=el.closest('[data-p]'),v=el.closest('.v');if(!p||!v||v.dataset.v!==LANGS[0])return null;const s=el.closest('.s[data-s]');return s||p;}
function units(){return [...document.querySelectorAll('main article>.v[data-v="'+LANGS[0]+'"] [data-p]')].flatMap(p=>{const s=[...p.querySelectorAll(':scope>.s[data-s]')];return s.length?s:[p];});}
function selPick(el,range){const u=unitOf(el);if(!u){note(T('Edit the sentence in the original language; its translations follow.'));return;}
 if(range&&selLast){const all=units(),a=all.indexOf(selLast),b=all.indexOf(u);if(a>=0&&b>=0)all.slice(Math.min(a,b),Math.max(a,b)+1).forEach(x=>{if(!SEL.includes(x))SEL.push(x);});}
 else if(SEL.includes(u))SEL=SEL.filter(x=>x!==u);else SEL.push(u);
 selLast=u;showSel();}
function showSel(){document.querySelectorAll('main .esel').forEach(x=>x.classList.remove('esel'));SEL=SEL.filter(x=>x.isConnected);SEL.forEach(x=>x.classList.add('esel'));
 const b=byId('edsel');b.hidden=!SEL.length;byId('edseln').textContent=T('Selected: {n}',{n:SEL.length});}
function selInfo(){const it=SEL.map(u=>{const p=u.closest('[data-p]');return {u,k:flagKey(p),p,i:u.classList.contains('s')?+u.dataset.s:0};});
 const one=new Set(it.map(x=>x.k)).size===1,ix=it.map(x=>x.i).sort((a,b)=>a-b),adj=one&&ix.every((x,j)=>!j||x===ix[j-1]+1);return {it,merge:it.length>1&&adj};}
function prepEdit(p){const k=flagKey(p);if(!EDITS[k]){const o=sentsOf(p);EDITS[k]={old:o,new:o.map((t,i)=>({t,from:[i]}))};}return k;}
byId('edselgo').addEventListener('click',()=>{if(!SEL.length)return;if(SEL.length===1){const u=SEL[0];SEL=[];showSel();openEdit(u);return;}
 const {it,merge}=selInfo(),L=byId('edlist');L.textContent='';it.forEach(x=>{const li=document.createElement('li');li.textContent=cleanText(x.u).trim();L.appendChild(li);});
 byId('edbox').classList.add('multi');byId('edmergeall').disabled=!merge;byId('edT').textContent=T('Edit {n} Sentences',{n:it.length});byId('edbox').showModal();});
byId('edselx').addEventListener('click',()=>{SEL=[];showSel();});
byId('edcancel2').addEventListener('click',()=>byId('edbox').close());
function multiDone(){byId('edbox').close();byId('edbox').classList.remove('multi');byId('edT').textContent=T('Edit Sentence');SEL=[];showSel();saveEdits();}
byId('eddelall').addEventListener('click',()=>{const {it}=selInfo(),by={};it.forEach(x=>{const k=prepEdit(x.p);(by[k]=by[k]||[]).push(x.i);});
 Object.entries(by).forEach(([k,ix])=>{ix.sort((a,b)=>b-a).forEach(i=>EDITS[k].new.splice(i,1));drawEdit(k);});multiDone();});
byId('edmergeall').addEventListener('click',()=>{const {it,merge}=selInfo();if(!merge)return;const k=prepEdit(it[0].p),d=EDITS[k],ix=it.map(x=>x.i).sort((a,b)=>a-b),a=ix[0],b=ix[ix.length-1];
 const part=d.new.slice(a,b+1);d.new.splice(a,b-a+1,{t:part.map(n=>n.t).join(' '),from:part.flatMap(n=>n.from),changed:part.some(n=>n.changed)});drawEdit(k);multiDone();});
byId('edbox').addEventListener('close',()=>{if(byId('edbox').classList.contains('multi')){byId('edbox').classList.remove('multi');byId('edT').textContent=T('Edit Sentence');}});
function openEdit(el){const p=el.closest('[data-p]'),v=el.closest('.v');
 if(!p||!v||v.dataset.v!==LANGS[0]){note(T('Edit the sentence in the original language; its translations follow.'));return;}
 const k=flagKey(p);if(!k)return;if(!EDITS[k]){const o=sentsOf(p);EDITS[k]={old:o,new:o.map((t,i)=>({t,from:[i]}))};}
 const s=el.closest('.s[data-s]'),d=EDITS[k];edK=k;edI=s&&d.new[+s.dataset.s]?+s.dataset.s:0;
 byId('edtext').value=d.new[edI]?d.new[edI].t:'';byId('edmerge').disabled=edI>=d.new.length-1;byId('eddel').disabled=byId('edsplit').disabled=!d.new.length;
 byId('edbox').showModal();byId('edtext').focus();}
function edClose(){const d=EDITS[edK];if(d){drawEdit(edK);if(JSON.stringify(d.new)===JSON.stringify(d.old.map((t,i)=>({t,from:[i]})))){delete EDITS[edK];srcEl(edK)?.classList.remove('edited');}}
 saveEdits();byId('edbox').close();}
const edVal=()=>byId('edtext').value.split(/\\s+/).join(' ').trim();
byId('edok').addEventListener('click',()=>{const d=EDITS[edK],t=edVal(),c=d.new[edI];
 if(!c){if(t)d.new.push({t,from:[],changed:true});}else if(!t)d.new.splice(edI,1);else if(t!==c.t)d.new[edI]={t,from:c.from,changed:true};edClose();});
byId('eddel').addEventListener('click',()=>{EDITS[edK].new.splice(edI,1);edClose();});
byId('edmerge').addEventListener('click',()=>{const d=EDITS[edK],a=d.new[edI],b=d.new[edI+1];if(!a||!b)return;const t=edVal()||a.t;
 d.new.splice(edI,2,{t:t+' '+b.t,from:[...a.from,...b.from],changed:!!(a.changed||b.changed||t!==a.t)});edClose();});
byId('edsplit').addEventListener('click',()=>{const x=byId('edtext'),v=x.value,i=x.selectionStart,p=[v.slice(0,i).trim(),v.slice(i).trim()],d=EDITS[edK],c=d.new[edI];
 if(!c||!p[0]||!p[1]){note(T('Put the cursor where the sentence should be split.'));return;}
 if(!/[.!?…:;。？！]$/.test(p[0]))p[0]+='.';   // the page splits sentences at their end marks: without one the split would not last
 d.new.splice(edI,1,{t:p[0],from:c.from,changed:true},{t:p[1],from:c.from,changed:true});edClose();});
byId('edcancel').addEventListener('click',()=>{if(byId('edbox').classList.contains('multi')){byId('edbox').close();return;}const d=EDITS[edK];if(d&&JSON.stringify(d.new)===JSON.stringify(d.old.map((t,i)=>({t,from:[i]}))))delete EDITS[edK];byId('edbox').close();});
// Apply and Retranslate carry each other's part: flagged paragraphs and sentence edits go to the app in one job
byId('edapp').addEventListener('click',()=>{if(!editAny())return;const l=editPayload();
 location.href='bilingual-reader://edit?file='+encodeURIComponent(decodeURIComponent(location.pathname))+'&edits='+encodeURIComponent(JSON.stringify(l))+(flags.size?'&paras='+encodeURIComponent([...flags].join(',')):'');});
byId('edsave').addEventListener('click',()=>{if(!editAny())return;const l=editPayload();const c=ORIG.cloneNode(true);
 let bi=c.querySelector('script#buildinfo');if(!bi){bi=document.createElement('script');bi.type='application/json';bi.id='buildinfo';bi.textContent='{}';c.querySelector('body').appendChild(bi);}
 let d={};try{d=JSON.parse(bi.textContent)||{}}catch(e){}d.edits=l;bi.textContent=JSON.stringify(d).replace(/<\\//g,'<\\\\/');
 const f=new URLSearchParams(location.search).get('f')||decodeURIComponent(location.pathname.split('/').pop())||'reader.html',n=f.replace(/\\.html?$/i,'')+'-changes.html';
 const dt=document.doctype;dlBlob(new Blob([(dt?'<!doctype '+dt.name+'>\\n':'')+c.outerHTML],{type:'text/html'}),n);});
byId('edclear').addEventListener('click',()=>{const n=Object.keys(EDITS).length;if(!n||!confirm(T('Discard the changes in {n} paragraphs?',{n})))return;
 Object.keys(EDITS).forEach(k=>delete EDITS[k]);saveEdits();location.reload();});
Object.keys(EDITS).forEach(drawEdit);showEdits();
// Word cards: with Look Up Words on (⋯ More > Word Cards), a click or tap on a word opens a small window: the word, its
// sentence, that sentence in the other language on screen (the meaning in context) and a term gloss when the page has one.
// Add to Word Cards collects it per file in this browser; Add to Word Cards in Bilingual Reader sends the list to the app
// (bilingual-reader://cards), whose AI engine writes complete cards into the user's word list (word_cards.py, the Kelime Kartı
// format); Copy for an AI is the way without the app (phone, another computer). On a touch screen the window sits at the bottom.
let LOOKUP=store.get('lookup')!=='0';const CARDS=(()=>{try{return JSON.parse(store.get(FK('cards'))||'[]')||[]}catch(e){return []}})();let WPICK=null;
function saveCards(){store.set(FK('cards'),JSON.stringify(CARDS));showCards();}
function showCards(){byId('cardn').textContent=CARDS.length;const L=byId('cardlist');L.textContent='';
 CARDS.forEach((c,i)=>{const li=document.createElement('li'),x=document.createElement('button');li.textContent=c.w+' ('+c.lang.toUpperCase()+') · '+(c.s.length>70?c.s.slice(0,70)+'…':c.s)+' ';
  x.type='button';x.className='xs';x.textContent='×';x.setAttribute('aria-label',T('Remove {w}',{w:c.w}));x.addEventListener('click',()=>{CARDS.splice(i,1);saveCards();});li.appendChild(x);L.appendChild(li);});
 if(!CARDS.length){const li=document.createElement('li');li.className='muted';li.textContent=T('No words yet. Double-click or double-tap a word.');L.appendChild(li);}
 byId('cardcopy').disabled=byId('cardclear').disabled=!CARDS.length;byId('cardapp').disabled=!CARDS.length||location.protocol!=='file:';}
function setLookup(on){LOOKUP=on;store.set('lookup',on?'1':'0');if(on){if(REVIEW)setReview(false);if(EDITING)setEditing(false);}document.body.classList.toggle('lookup',on);swSet('lookup',on);
 if(!on)byId('wpop').hidden=true;note(T(on?'Look up words is on: double-click or double-tap a word.':'Look up words is off.'));}
byId('lookup').addEventListener('click',()=>setLookup(!LOOKUP));swSet('lookup',LOOKUP);document.body.classList.toggle('lookup',LOOKUP);
// the word under the pointer: the browser's caret at that point, widened to the word (Intl.Segmenter, the text's language)
function wordAt(x,y){let n,o;if(document.caretPositionFromPoint){const c=document.caretPositionFromPoint(x,y);n=c&&c.offsetNode;o=c&&c.offset;}
 else if(document.caretRangeFromPoint){const r=document.caretRangeFromPoint(x,y);n=r&&r.startContainer;o=r&&r.startOffset;}
 if(!n||n.nodeType!==3)return null;const lang=n.parentElement.closest('[lang]')?.lang||LANGS[0],t=n.textContent;
 if(window.Intl&&Intl.Segmenter)for(const g of new Intl.Segmenter(lang,{granularity:'word'}).segment(t)){if(g.isWordLike&&o>=g.index&&o<=g.index+g.segment.length)return {w:g.segment,node:n,lang,i:g.index};}
 const b=Math.max(0,t.lastIndexOf(' ',o-1)+1),m=/[\\p{L}\\p{M}'’-]+/u.exec(t.slice(b));return m?{w:m[0],node:n,lang,i:b+m.index}:null;}
// The translation of a word's sentence comes from the column the reader sees opposite the word: the second language on screen when
// the word is in the main one, the main language when it is in the second (an inline copy under a paragraph is the second); with
// one language on screen the meaning language, else the next column. -> {t: the text, l: its language code}
function pairOf(el){const s=el.closest('.s[data-s]'),ic=el.closest('.ilc'),a=el.closest('article'),v=el.closest('.v'),no={t:'',l:''};
 const pk=ic?ic.dataset.ilp:el.closest('[data-p]')?.dataset.p;if(pk==null||!a||!v)return no;
 const mine=ic?(root.dataset.side||''):v.dataset.v,main=root.dataset.lang,side=root.dataset.side||'',cols=[...a.querySelectorAll(':scope>.v')].map(x=>x.dataset.v);
 const ml=typeof WORDS!=='undefined'&&WORDS&&WORDS.lang,want=mine===main&&side&&side!==mine?side:mine===side&&main!==mine?main:ml&&ml!==mine&&cols.includes(ml)?ml:cols.find(c=>c!==mine);
 const other=want&&a.querySelector(':scope>.v[data-v="'+want+'"]'),op=other&&other.querySelector('[data-p="'+pk+'"]');if(!op)return no;
 const out=t=>({t,l:want}),sk=s&&s.dataset.s;if(sk==null)return out(cleanText(op).trim());
 const os=op.querySelector(':scope>.s[data-s="'+sk+'"]');if(os)return out(cleanText(os).trim());
 // the other paragraph is not split: its sentence at the same place when both have as many sentences, never the whole paragraph
 const host=ic||el.closest('[data-p]'),mn=[...host.querySelectorAll(':scope>.s[data-s]')],P=sents(cleanText(op),langOf(op));return out(P.length===mn.length?P[mn.indexOf(s)]||'':'');}
// A word as a whole word in a text ("Haus" not in "Krankenhaus")
const hasWord=(x,w)=>{const L=/[\\p{L}\\p{M}]/u;let i=x.indexOf(w);while(i>=0){if(!L.test(x[i-1]||'')&&!L.test(x[i+w.length]||''))return true;i=x.indexOf(w,i+1);}return false;};
// Double-click (desktop) or double-tap (touch) on a word opens the word window; a single click still reads aloud. With Look
// Up Words off a double-click only selects the word, as the browser does. The meaning comes from the page itself (buildinfo
// "words", written by the AI engine while the file was made: word_meanings.py), so it works offline and on the phone.
const WORDS=(()=>{try{return JSON.parse(byId('buildinfo')?.textContent||'{}').words||null}catch(e){return null}})();
// Show meaning (Settings > Words in the app, buildinfo words.show): hover (default), alt (hover with ⌥ / Alt held) or dblclick.
// A touch screen always uses a double tap; a double-click opens the word window in every mode
function wShow(){const ok=v=>v==='hover'||v==='alt'||v==='dblclick',u=store.get('wordShow'),v=WORDS&&WORDS.show;return ok(u)?u:ok(v)?v:'hover';}
function meaningOf(w,host){if(!WORDS||!WORDS.items)return null;const v=host.closest('.v');if(!v||v.dataset.v!==LANGS[0])return null;
 const p=host.closest('[data-p]'),k=p&&flagKey(p),l=k&&WORDS.items[k];if(!l)return null;const x=w.toLowerCase();
 return l.find(e=>e.w.toLowerCase()===x)||l.find(e=>(e.l||'').toLowerCase().replace(/^(der|die|das) /,'')===x)||l.find(e=>e.w.toLowerCase().startsWith(x)||x.startsWith(e.w.toLowerCase()))||null;}
// The one sentence a word stands in and its translation, for the word box, the Words and Terms rows and Word Cards alike: the
// page's sentence span, or in a paragraph not split yet the same cuts (sents: Intl.Segmenter with the abbreviation rule)
// -> [sentence, its translation, the translation's language]; a word found in no sentence gives no sentence, never the paragraph
function sentOf(unit,w){const one=x=>{const p=pairOf(x);return [cleanText(x).trim(),p.t,p.l];};if(unit.matches?.('.s[data-s]'))return one(unit);
 const sp=[...unit.querySelectorAll(':scope>.s[data-s]')].find(x=>hasWord(cleanText(x),w));if(sp)return one(sp);
 const S=sents(cleanText(unit),langOf(unit)),i=S.findIndex(x=>hasWord(x,w));if(i<0)return ['','',''];
 const pr=pairOf(unit),P=pr.t?sents(pr.t,pr.l||langOf(unit)):[];return [S[i],P.length===S.length?P[i]:'',pr.l];}
// An abbreviation's parts in display order (ui-template.md 10.8): its own expansion when it comes from another language (with that
// language's code), the text's language, the translation; an expansion equal to one before it is left out. -> [[text, lang, code?]]
function abbrParts(e){const c=t=>(t||'').replace(/\\[[a-z]{2,3}(?::[A-Za-z0-9]+)?\\]\\s*/g,'').trim(),m=c(e.m),x=c(e.e),t=c(e.t),out=[];
 if(e.al&&x&&x.toLowerCase()!==m.toLowerCase())out.push([x,e.al,1]);if(m)out.push([m,LANGS[0]]);
 if(t&&![m,x].some(v=>v&&v.toLowerCase()===t.toLowerCase()))out.push([t,(WORDS&&WORDS.lang)||'']);return out;}
const abbrText=e=>abbrParts(e).map(p=>p[0]+(p[2]?' ('+p[1]+')':'')).join('; ');
// A marked word (.wm) opens with its own entry: the whole term, also when it has several words or breaks over two lines
function wmWord(m){const n=m&&m.firstChild;return n&&n.nodeType===3?{w:m.dataset.w||n.textContent,node:n,lang:m.closest('[lang]')?.lang||LANGS[0],i:0}:null;}
// The word box is a bottom sheet on a touch screen and in a window up to 600 px wide (the template's phone width, as Settings)
const popSheet=()=>COARSE||matchMedia('(max-width:600px)').matches;
function openLookup(x,y,target,hov,wd){if(!LOOKUP||REVIEW||EDITING)return false;if(target.closest('a,button,input,select,textarea,header,nav,.tabs,.readrow,#player,#wpop'))return false;
 const host=target.closest('main .v [data-p],main .ilc');if(!host)return false;needS();const w=wd||wmWord(target.closest('.wm'))||wordAt(x,y);if(!w)return false;
 const unit=w.node.parentElement.closest('.s[data-s]')||host,gl=w.node.parentElement.closest('.gt')?.querySelector('.gl')||(w.node.nextSibling?.classList?.contains('gl')?w.node.nextSibling:null);
 clearTimeout(clickT);const mean=meaningOf(w.w,host);
 // the word, its meaning (a technical term: its equivalent · its explanation; or the page's term gloss), the sentence's
 // translation; an engine's tags ([tr], [tr:B1]) never show
 const clean=t=>(t||'').replace(/\\[[a-z]{2,3}(?::[A-Za-z0-9]+)?\\]\\s*/g,'').trim(),m=clean(mean?(mean.k==='abbr'?abbrText(mean):mean.t?mean.t+' · '+mean.m:mean.m):gl?gl.textContent.replace(/^[(]|[)]$/g,''):'');
 const [ss,st,sl]=sentOf(unit,w.w);WPICK={w:w.w,lang:(w.lang||'').slice(0,2),s:ss,t:clean(st)};if(WPICK.t&&sl)WPICK.tl=sl.slice(0,2);if(mean){WPICK.l=mean.l||mean.w;}if(m)WPICK.m=m;WUNIT=unit;
 // every part carries its language, so a screen reader reads it with that language's voice
 const W=byId('wpopW'),MM=byId('wpopM'),tg=(WORDS&&WORDS.lang)||'',seg=(t,l)=>{const e=document.createElement('span');e.textContent=clean(t);if(l)e.lang=l;return e;};
 W.textContent=mean&&mean.l||WPICK.w;W.lang=w.lang||LANGS[0];MM.textContent='';
 if(m){MM.append(' — ');if(mean&&mean.k==='abbr'){abbrParts(mean).forEach((p,i)=>{if(i)MM.append('; ');MM.append(seg(p[0],p[1]));if(p[2]){const c=document.createElement('span');c.className='wal';c.textContent=' ('+p[1]+')';MM.append(c);}});}else if(mean&&mean.t)MM.append(seg(mean.t,tg),' · ',seg(mean.m,LANGS[0]));else MM.append(seg(m,mean?tg:langOf(gl)));}
 const sp=byId('wpopS');sp.textContent=WPICK.t?ss:'';sp.lang=langOf(unit);sp.hidden=!WPICK.t;byId('wpopT').textContent=WPICK.t;byId('wpopT').lang=sl||'';byId('wpopT').hidden=!WPICK.t;
 // the order: word — meaning; the translation of the text's own sentence (the translation column's sentence as it stands, in a
 // structure page with its "(natural …)" part); then in an inner box the example and its translation, each in its language's colour
 const ex=byId('wpopX'),lc=l=>'var(--g-'+(l||'').slice(0,2)+',var(--fg))';ex.textContent='';if(mean&&mean.x){const a=document.createElement('i');a.textContent=clean(mean.x);a.lang=LANGS[0];a.style.color=lc(LANGS[0]);ex.append(a);
  if(mean.xt){const b=document.createElement('span');b.className='wxt';b.textContent=clean(mean.xt);b.lang=(WORDS&&WORDS.lang)||'';b.style.color=lc(b.lang);ex.append(b);}}ex.hidden=!(mean&&mean.x);
 if(mean&&mean.x)WPICK.x=clean(mean.x);
 const pop=byId('wpop');pop.hidden=false;if(!popSheet())placePop(pop,x,y,unit,w);else delete pop.dataset.side;
 byId('wadd').disabled=CARDS.some(c=>c.w.toLowerCase()===WPICK.w.toLowerCase()&&c.lang===WPICK.lang);WHOV=!!hov;if(!hov)pop.focus({preventScroll:true});return true;}
// Word box position (⚙ Settings > General; the app's choice is the default, buildinfo words.pos): Auto puts the box right under the
// sentence being read (above it when there is no room), 8 px away, so the sentence stays readable; a sentence taller than a third
// of the window, Below the Word and Above the Word use the word's line. No room on the chosen side: the other side.
function wPos(){const ok=v=>v==='auto'||v==='below'||v==='above',u=store.get('wordPos'),v=WORDS&&WORDS.pos;return ok(u)?u:ok(v)?v:'auto';}
function placePop(pop,x,y,unit,wd){const pw=pop.offsetWidth,ph=pop.offsetHeight,G=8,mode=wPos();let L=null;
 try{const t=wd.node.textContent,i=wd.i!=null&&t.substr(wd.i,wd.w.length)===wd.w?wd.i:t.indexOf(wd.w);if(i>=0){const r=document.createRange();r.setStart(wd.node,i);r.setEnd(wd.node,i+wd.w.length);
  const rs=[...r.getClientRects()];L=rs.find(b=>y>=b.top-2&&y<=b.bottom+2)||rs[0]||null;}}catch(e){}
 if(!L){const lh=parseFloat(getComputedStyle(unit).lineHeight)||24;L={top:y-lh/2,bottom:y+lh/2};}
 const U=unit.getBoundingClientRect(),whole=mode==='auto'&&U.height<=innerHeight/3,below=(whole?U.bottom:L.bottom)+G,above=(whole?U.top:L.top)-G-ph;
 let top=mode==='above'?(above>=8?above:below):(below+ph<=innerHeight-8?below:above);top=Math.max(8,Math.min(innerHeight-ph-8,top));
 const left=Math.max(8,Math.min(innerWidth-pw-8,x-pw/2));pop.style.left=left+'px';pop.style.top=top+'px';
 // the notch points at the word: on the top edge when the box is below the word, on the bottom edge when above
 const wx=L.left!==undefined?(L.left+L.right)/2:x;pop.dataset.side=top>=L.bottom?'below':'above';pop.style.setProperty('--ax',Math.max(14,Math.min(pw-14,wx-left))+'px');}
// closes with Esc, a click or tap outside it, or × (Space stays play / pause); the focus goes back to the word's sentence
let WUNIT=null,WHOV=false;function closeWord(){const pop=byId('wpop');if(pop.hidden)return;pop.hidden=true;if(WHOV){WHOV=false;return;}if(WUNIT&&WUNIT.isConnected){if(!WUNIT.hasAttribute('tabindex'))WUNIT.tabIndex=-1;WUNIT.focus({preventScroll:true});}}
document.addEventListener('pointerdown',e=>{if(!byId('wpop').hidden&&!e.target.closest('#wpop'))closeWord();},true);
document.addEventListener('dblclick',e=>{if(openLookup(e.clientX,e.clientY,e.target)){getSelection()?.removeAllRanges();}});
{let last=null;document.addEventListener('pointerup',e=>{if(e.pointerType!=='touch')return;const now=Date.now();
 if(last&&now-last.t<350&&Math.hypot(e.clientX-last.x,e.clientY-last.y)<30){last=null;if(openLookup(e.clientX,e.clientY,e.target))e.preventDefault();return;}
 last={t:now,x:e.clientX,y:e.clientY};});}
byId('wadd').addEventListener('click',()=>{if(!WPICK)return;CARDS.push(WPICK);saveCards();closeWord();note(T('Added to Word Cards: {w}',{w:WPICK.w}));});
byId('wclose').addEventListener('click',closeWord);
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!byId('wpop').hidden){closeWord();e.stopPropagation();}},true);
byId('cardapp').addEventListener('click',()=>{if(!CARDS.length)return;
 location.href='bilingual-reader://cards?file='+encodeURIComponent(decodeURIComponent(location.pathname))+'&words='+encodeURIComponent(JSON.stringify(CARDS));});
byId('cardcopy').addEventListener('click',()=>{const t=['Word cards — '+document.title+' (write a card for each word in the word-list format of the dil-koclugu skill, kelime-listesi-bicimi.md)','']
  .concat(CARDS.map(c=>'- '+c.w+' ('+c.lang+') — '+c.s+(c.t?' — '+c.t:''))).join('\\n');const done=()=>note(T('Copied: {n} words',{n:CARDS.length}));
 navigator.clipboard?.writeText(t).then(done,()=>{})??0;});
byId('cardclear').addEventListener('click',()=>{if(!confirm(T('Remove all {n} words from the list?',{n:CARDS.length})))return;CARDS.length=0;saveCards();});
showCards();
// "Words and Terms" at the end of a text (word_list): ↩ goes to the word's sentence and marks it, + adds the word to Word Cards
// as the word window does (its sentence and the sentence's translation); for printing every list is open
document.addEventListener('click',e=>{const b=e.target.closest('.wlist button');if(!b)return;const li=b.closest('li'),p=srcEl(li.dataset.k),w=li.dataset.w;if(!p)return;
 const unit=[...p.querySelectorAll('.s[data-s]')].find(x=>hasWord(cleanText(x),w))||p;
 if(b.classList.contains('wgo')){const a=unit.closest('article');if(SP.on&&SP.cur!==a)showText(a,true);unit.scrollIntoView({block:'center'});unit.classList.remove('flash');void unit.offsetWidth;unit.classList.add('flash');return;}
 const mean=meaningOf(w,p),lang=LANGS[0].slice(0,2);if(CARDS.some(c=>c.w.toLowerCase()===w.toLowerCase()&&c.lang===lang)){note(T('Already in Word Cards: {w}',{w}));return;}
 const [cs,ct,cl]=sentOf(unit,w),c={w,lang,s:cs,t:(ct||'').trim()};if(c.t&&cl)c.tl=cl.slice(0,2);if(mean){c.l=mean.l||mean.w;c.m=mean.k==='abbr'?abbrText(mean):mean.t?mean.t+' · '+mean.m:mean.m;}
 CARDS.push(c);saveCards();note(T('Added to Word Cards: {w}',{w}));});
// the rows' source-language parts carry the text's language (list_row writes it when buildinfo words has "src")
document.querySelectorAll('.wlist .wle,.wlist .wex i,.wlist .wl1 span[lang=""]').forEach(x=>{if(!x.lang){x.lang=LANGS[0];if(x.tagName==='I')x.style.color='var(--g-'+LANGS[0].slice(0,2)+',var(--fg))';}});
addEventListener('beforeprint',()=>document.querySelectorAll('details.wlist').forEach(d=>{d.dataset.was=d.open?'1':'';d.open=true;}));
addEventListener('afterprint',()=>document.querySelectorAll('details.wlist').forEach(d=>{if(d.dataset.was==='')d.open=false;}));
document.addEventListener('click',e=>{const a=e.target.closest('nav a:is([href$="-words"],[href$="-abbr"])');if(a){const d=document.getElementById(a.getAttribute('href').slice(1));if(d)d.open=true;}},true);
// Hover (WCAG 1.4.13): a marked word opens the word window after the pointer rests on it (500 ms; with ⌥ held at once in alt
// mode); not while text is being selected, a button is down or the page scrolls. It stays while the pointer is on the word or
// in the window (the pointer can move into it) and closes 300 ms after it left both, or with Esc; it takes no focus.
{let hT=0,cT=0,hw=null,lastScroll=0,px=0,py=0,alt=false;const MAC=/Mac|iPhone|iPad/.test(navigator.platform||navigator.userAgent);
 addEventListener('scroll',()=>{lastScroll=Date.now();clearTimeout(hT);},{passive:true});
 const quiet=()=>Date.now()-lastScroll>300&&!String(getSelection()).trim();
 const open=()=>{if(hw&&hw.isConnected&&quiet()&&(wShow()!=='alt'||alt)&&byId('wpop').hidden)openLookup(px,py,hw,true);};
 document.addEventListener('pointermove',e=>{if(e.pointerType==='touch'||!WORDS||!LOOKUP||wShow()==='dblclick')return;
  px=e.clientX;py=e.clientY;alt=e.altKey;const pop=byId('wpop'),inPop=!!e.target.closest('#wpop'),m=e.target.closest('main .v .wm');
  if(WHOV&&!pop.hidden&&m&&m!==hw&&!inPop){clearTimeout(cT);closeWord();hw=m;if(quiet()&&(wShow()!=='alt'||alt))openLookup(px,py,m,true);return;}
  if(WHOV&&!pop.hidden){if(inPop||(m&&m===hw)){clearTimeout(cT);return;}clearTimeout(cT);cT=setTimeout(()=>{if(WHOV)closeWord();},popSheet()?1200:300);}
  if(m!==hw){hw=m;clearTimeout(hT);}
  if(!m||e.buttons||!pop.hidden)return;
  clearTimeout(hT);hT=setTimeout(open,wShow()==='alt'?(alt?60:1e9):500);},{passive:true});
 document.addEventListener('keydown',e=>{if(e.key==='Alt'&&wShow()==='alt'&&hw){alt=true;clearTimeout(hT);hT=setTimeout(open,60);}});
 document.addEventListener('keyup',e=>{if(e.key==='Alt')alt=false;});
 window.wordHoverNote=()=>wShow()==='alt'?T('Words in slightly bolder type have a meaning: hold {k} and point at one.',{k:MAC?'⌥':'Alt'}):T('Words in slightly bolder type have a meaning: rest the pointer on one.');}
{const n=byId('notices');n.value=['standard','longer','closed'].includes(store.get('notices'))?store.get('notices'):'standard';
 n.addEventListener('change',()=>store.set('notices',n.value));RESET.push(()=>{n.value=['standard','longer','closed'].includes(store.get('notices'))?store.get('notices'):'standard';});}
// Show meaning in ⚙ Settings > General (only on a page with word meanings); Reset All Settings goes back to the file's choice
if(WORDS&&WORDS.items){const r2=byId('wposrow'),s2=byId('wpos');r2.hidden=false;s2.value=wPos();s2.addEventListener('change',()=>store.set('wordPos',s2.value));RESET.push(()=>{s2.value=wPos();});}
if(WORDS&&WORDS.items){const r=byId('wshowrow'),sel=byId('wshow');r.hidden=false;sel.value=wShow();
 sel.addEventListener('change',()=>{store.set('wordShow',sel.value);});RESET.push(()=>{sel.value=wShow();});}
// All Words / All Terms (word_list's buttons at the end of the file): every ranked candidate of a kind, the marked ones first in
// rank order. The reader removes entries (× with Undo) and changes the order (drag by ≡; ⌥↑ / ⌥↓ on a focused row). The edited
// ranking stays in this browser for this file (wordEdits) and goes to the app with Edit Text's Apply in Bilingual Reader or Save
// Copy with Changes…: a rebuild marks the first ones within the range from it; removed ones are never shown.
var WED=(()=>{try{return JSON.parse(store.get(FK('wordEdits'))||'null')||{order:{},removed:[]}}catch(e){return {order:{},removed:[]}}})();
function wedCount(){return WED?(WED.removed||[]).length+Object.keys(WED.order||{}).length:0;}   // var: Edit Text asks before this line runs
function wedPayload(){return wedCount()?{order:WED.order||{},removed:WED.removed||[]}:null;}
function wedSave(){if(wedCount())store.set(FK('wordEdits'),JSON.stringify(WED));else store.del?store.del(FK('wordEdits')):store.set(FK('wordEdits'),'');if(typeof showEdits==='function')showEdits();}
const wKind=e=>e.k==='term'?'term':e.k==='abbr'?'abbr':'word';   // abbreviations have their own list, never in All Words
function wallAll(kind){const out=[],pos=new Map([...document.querySelectorAll('main [data-p]')].map((e,i)=>[e,i]));
 [['items',1],['more',0]].forEach(([g,on])=>Object.entries((WORDS&&WORDS[g])||{}).forEach(([k,v])=>v.forEach(e=>{if(wKind(e)!==kind)return;
  const p=srcEl(k);out.push({id:k+'|'+e.w,k,e,on,at:[p?pos.get(p)??1e9:1e9,p?cleanText(p).indexOf(e.w):0]});})));
 const rm=new Set(WED.removed||[]),ord=(WED.order||{})[kind];let L=out.filter(x=>!rm.has(x.id));
 if(ord){const ix=new Map(ord.map((id,i)=>[id,i]));L.sort((a,b)=>(ix.get(a.id)??1e9)-(ix.get(b.id)??1e9));}
 else L.sort((a,b)=>(b.on-a.on)||((b.e.r||5)-(a.e.r||5))||(a.at[0]-b.at[0])||(a.at[1]-b.at[1]));return L;}
// Undo per list: a stack of the list's changes (a removal, a move), undone one by one with the Undo button, which names the change it
// undoes, or ⌘Z / Ctrl+Z while the focus is in the list
const WUNDO={word:[],term:[],abbr:[]},MACZ=/Mac|iPhone|iPad/.test(navigator.platform||navigator.userAgent)?'⌘Z':'Ctrl+Z';
const wOrd=kind=>{const o=(WED.order||{})[kind];return o?o.slice():null;},wName=id=>id.split('|').slice(1).join('|');
function wUndoUi(kind){const b=byId('wall-'+kind+'-u');if(!b)return;const s=WUNDO[kind]||[],u=s[s.length-1];b.hidden=!u;if(!u)return;
 b.textContent=T(u.t==='rm'?'Undo Removal of “{w}”':'Undo Move of “{w}”',{w:u.w});b.title=T('Undoes the last change to this list; press again to undo the change before it ({k} in the list).',{k:MACZ});}
function wPush(kind,u){const s=WUNDO[kind]=WUNDO[kind]||[];s.push(u);if(s.length>100)s.shift();wUndoUi(kind);}
function wUndo(kind){const s=WUNDO[kind]||[],u=s.pop();if(!u)return;if(u.t==='rm')WED.removed=(WED.removed||[]).filter(v=>v!==u.id);
 WED.order=WED.order||{};if(u.order)WED.order[kind]=u.order;else delete WED.order[kind];wedSave();wallDraw(kind);wUndoUi(kind);
 const l=byId('wall-'+kind+'-l'),li=l&&l.querySelector('[data-id="'+CSS.escape(u.id)+'"]');(li||(s.length?byId('wall-'+kind+'-u'):null))?.focus();}
// The row of list_row (Python) built here: dictionary form — meaning [✓ marked in the text]; a term's explanation; the example box
function wallRow(e,on){const t=document.createElement('div');t.className='wlt';t.setAttribute('translate','no');const src=LANGS[0],tgt=(WORDS&&WORDS.lang)||'';
 const el=(tag,c,v,l,col)=>{const x=document.createElement(tag);if(c)x.className=c;x.textContent=v;if(l)x.lang=l;if(col)x.style.color='var(--g-'+l.slice(0,2)+',var(--fg))';return x;};
 const h=el('div','wl1',''),term=e.k==='term'&&e.t;h.append(el('b','',e.l||e.w),' — ',el('span','',term?e.t:e.m,tgt));
 if(on){const k=document.createElement('span');k.className='wck';k.innerHTML='<span aria-hidden="true"> ✓</span><span class="sr">'+T('marked in the text')+'</span>';h.append(k);}
 t.append(h);if(term)t.append(el('div','wle',e.m,src));
 if(e.x){const x=el('div','wex','');x.append(el('i','',e.x,src,1));if(e.xt)x.append(el('span','wxt',e.xt,tgt,1));t.append(x);}return t;}
function wallDraw(kind){const ol=byId('wall-'+kind+'-l');if(!ol)return;const L=wallAll(kind),n=L.filter(x=>x.on).length;ol.textContent='';
 byId('wall-'+kind+'-n').textContent='('+L.length+')';
 L.forEach((x,i)=>{const li=document.createElement('li');li.dataset.id=x.id;li.tabIndex=0;li.draggable=true;li.className=x.on?'won':'';
  const g=document.createElement('span');g.className='wgrip';g.setAttribute('aria-hidden','true');g.textContent='≡';
  const t=wallRow(x.e,x.on);const del=document.createElement('button');del.type='button';del.className='wdel';del.textContent='×';
  const rl=T('Remove “{w}” from the list',{w:x.e.l||x.e.w});del.title=rl;del.setAttribute('aria-label',rl);li.append(g,t,del);ol.appendChild(li);});}
function wallSet(kind,ids){WED.order=WED.order||{};WED.order[kind]=ids;wedSave();wallDraw(kind);}
function wallIds(kind){return [...byId('wall-'+kind+'-l').children].map(l=>l.dataset.id);}
document.addEventListener('click',e=>{const t=e.target.closest('.wallbtn');if(t){const on=t.getAttribute('aria-expanded')!=='true',d=byId(t.getAttribute('aria-controls'));
  t.setAttribute('aria-expanded',on);d.hidden=!on;if(on)wallDraw(t.dataset.kind);return;}
 const x=e.target.closest('.wall .wdel');if(x){const li=x.closest('li'),ol=li.parentElement,kind=ol.dataset.kind,ids=wallIds(kind),i=ids.indexOf(li.dataset.id),w=wName(li.dataset.id);
  wPush(kind,{t:'rm',id:li.dataset.id,w,order:wOrd(kind)});WED.removed=(WED.removed||[]).concat(li.dataset.id);WED.order=WED.order||{};WED.order[kind]=ids.filter(v=>v!==li.dataset.id);wedSave();wallDraw(kind);
  (ol.children[Math.min(i,ol.children.length-1)]||byId('wall-'+kind+'-u')).focus();note(T('Removed from the list: {w}',{w}));return;}
 const u=e.target.closest('.wall .wundo');if(u)wUndo(u.id.slice(5,-2));});
document.addEventListener('keydown',e=>{const p=e.target.closest?.('.wall .wpan');if(!p||(e.key||'').toLowerCase()!=='z'||!(e.metaKey||e.ctrlKey)||e.shiftKey||e.altKey)return;
 e.preventDefault();e.stopPropagation();wUndo(p.id.slice(5,-2));},true);
document.addEventListener('keydown',e=>{const li=e.target.closest?.('.wall ol li');if(!li)return;const kind=li.parentElement.dataset.kind;
 if(e.altKey&&(e.key==='ArrowUp'||e.key==='ArrowDown')){e.preventDefault();e.stopPropagation();const ids=wallIds(kind),i=ids.indexOf(li.dataset.id),j=i+(e.key==='ArrowUp'?-1:1);
  if(j<0||j>=ids.length)return;wPush(kind,{t:'mv',id:li.dataset.id,w:wName(li.dataset.id),order:wOrd(kind)});ids.splice(j,0,ids.splice(i,1)[0]);wallSet(kind,ids);byId('wall-'+kind+'-l').children[j].focus();note(T('Moved “{w}” to place {n}',{w:wName(li.dataset.id),n:j+1}));}
 else if(e.key==='Delete'||e.key==='Backspace'){e.preventDefault();e.stopPropagation();li.querySelector('.wdel').click();}},true);
{let drag=null,dIds=null,dOrd=null;document.addEventListener('dragstart',e=>{const li=e.target.closest?.('.wall ol li');if(!li)return;drag=li;dIds=wallIds(li.parentElement.dataset.kind).join('\\n');dOrd=wOrd(li.parentElement.dataset.kind);e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',li.dataset.id);li.classList.add('wdrag');});
 document.addEventListener('dragover',e=>{const li=e.target.closest?.('.wall ol li');if(!drag||!li||li.parentElement!==drag.parentElement)return;e.preventDefault();
  const r=li.getBoundingClientRect(),after=(e.clientY-r.top)>r.height/2;if(li!==drag)li.parentElement.insertBefore(drag,after?li.nextSibling:li);});
 document.addEventListener('dragend',()=>{if(!drag)return;const kind=drag.parentElement.dataset.kind;drag.classList.remove('wdrag');const id=drag.dataset.id;drag=null;
  const ids=wallIds(kind);if(ids.join('\\n')!==dIds)wPush(kind,{t:'mv',id,w:wName(id),order:dOrd});wallSet(kind,ids);byId('wall-'+kind+'-l').querySelector('[data-id="'+CSS.escape(id)+'"]')?.focus();});}
function wallCounts(){document.querySelectorAll('.wallbtn').forEach(b=>{const k=b.dataset.kind;byId('wall-'+k+'-n').textContent='('+wallAll(k).length+')';if(b.getAttribute('aria-expanded')==='true')wallDraw(k);});}
wallCounts();
// Clear This File's Browser Data… (and Reset All Settings…) take the list edits from the browser again: the lists, their counts and
// their Undo follow at once; a new display language draws the open lists again (the screen reader's "marked in the text")
RESET.push(()=>{const was=JSON.stringify(WED);try{WED=JSON.parse(store.get(FK('wordEdits'))||'null')||{order:{},removed:[]}}catch(e){WED={order:{},removed:[]}}
 if(JSON.stringify(WED)!==was)Object.keys(WUNDO).forEach(k=>{WUNDO[k]=[];wUndoUi(k);});wallCounts();if(typeof showEdits==='function')showEdits();});
RELANG.push(wallCounts,()=>Object.keys(WUNDO).forEach(wUndoUi));
document.addEventListener('click',e=>{const a=e.target.closest('nav a[href^="#wall-"]');if(!a)return;const b=document.querySelector('.wallbtn[aria-controls="'+a.getAttribute('href').slice(1)+'-p"]');
 if(b&&b.getAttribute('aria-expanded')!=='true')b.click();},true);
// Words with a meaning: one tone further from the background than the text (darker on light, lighter on dark themes: the
// contrast only grows) and slightly bolder, so the mark never rests on colour alone; Differentiate without color adds a dotted line
function markWords(){if(!WORDS||!WORDS.items)return;for(const [k,l] of Object.entries(WORDS.items)){const p=srcEl(k);if(!p)continue;
 for(const e of l){const tw=document.createTreeWalker(p,NodeFilter.SHOW_TEXT);let n;
  while(n=tw.nextNode()){if(n.parentElement.closest('.wm,.gl'))continue;const x=n.textContent,L=/[\\p{L}\\p{M}]/u;let i=x.indexOf(e.w);
   while(i>=0&&(L.test(x[i-1]||'')||L.test(x[i+e.w.length]||'')))i=x.indexOf(e.w,i+1);if(i<0)continue;
   const r=document.createRange();r.setStart(n,i);r.setEnd(n,i+e.w.length);const sp=document.createElement('span');sp.className='wm';sp.dataset.w=e.w;sp.tabIndex=0;sp.setAttribute('role','button');sp.setAttribute('aria-haspopup','dialog');r.surroundContents(sp);break;}}}}
markWords();
// Keyboard (WCAG 2.1.1): a marked word is a tab stop; Enter or Space opens its word box (Space does not play there), and the
// focus goes back to the word when the box closes
addEventListener('keydown',e=>{const m=e.target.closest?.('main .v .wm');if(!m||(e.key!=='Enter'&&e.key!==' ')||e.altKey||e.metaKey||e.ctrlKey)return;
 const r=m.getClientRects()[0];if(!r)return;e.preventDefault();e.stopPropagation();
 if(openLookup(r.left+Math.min(r.width/2,r.width-1),r.top+r.height/2,m,false,wmWord(m)))WUNIT=m;},true);
// The first page with word meanings in this browser: a note at the bottom says how to open them, once (closed: remembered)
if(WORDS&&WORDS.items&&store.get('wordsTip')!=='1'){const b=byId('wtip');b.querySelector('span').textContent=COARSE?T('Words in slightly bolder type have a meaning: double-tap one.'):wShow()==='dblclick'?T('Words in slightly bolder type have a meaning: double-click one.'):wordHoverNote();
 b.hidden=false;byId('wtipx').addEventListener('click',()=>{b.hidden=true;store.set('wordsTip','1');});}
// View: Seamless all texts on one page; Single page one text at a time (article; elements without text
// hidden). Changing text: ← → buttons and keys, contents, N / P; read aloud moves on to the next text when one ends (spFollow).
// Only in a file with several texts. The mode and the text being read are per file. Hidden on screen only (@media screen);
// the print rule is below (prMark).
const TEXTS=[...document.querySelectorAll('main article:not(.empty)')],SP={on:false,cur:null};
function mkPager(){const d=document.createElement('div');d.className='pager';
 d.innerHTML='<button type="button" data-d="-1">'+T('← Previous Text')+'</button><span class="pgn"></span><button type="button" data-d="1">'+T('Next Text →')+'</button>';
 d.addEventListener('click',e=>{const b=e.target.closest('button');if(b)goText(+b.dataset.d);});return d;}
const pgTop=mkPager(),pgBot=mkPager();
const lessonOf=a=>{let n=a.previousElementSibling;while(n&&n.tagName==='ARTICLE')n=n.previousElementSibling;return n&&n.matches('h2.lesson')?n:null;};
const titleOf=a=>{const k=a.querySelector(':scope>:is(h2,h3)').cloneNode(true);k.querySelectorAll('.src').forEach(x=>x.remove());return k.textContent.trim();};
// The element's text: itself or the article in it; for a section or an element without text the next text
function textOf(n){const a=n.closest?.('article');if(a&&TEXTS.includes(a))return a;return TEXTS.find(t=>n.compareDocumentPosition(t)&Node.DOCUMENT_POSITION_FOLLOWING)||null;}
function textAt(){const an=topAnchor();return (an&&textOf(an.el))||SP.cur||TEXTS[0];}
function spMark(){prMark(null,true);const a=SP.cur,sec=a&&a.closest('section.module'),les=a&&lessonOf(a);
 document.querySelectorAll('main section.module,main article,main h2.lesson').forEach(e=>e.classList.toggle('sp-off',SP.on&&e!==a&&e!==sec&&e!==les));
 document.body.classList.toggle('single',SP.on);if(!SP.on||!a)return;const i=TEXTS.indexOf(a);a.appendChild(pgBot);
 [pgTop,pgBot].forEach(p=>{const [b0,b1]=p.querySelectorAll('button');p.querySelector('.pgn').textContent=T('Text {i} / {n}',{i:i+1,n:TEXTS.length});
  b0.disabled=i<=0;b1.disabled=i>=TEXTS.length-1;b0.title=i>0?titleOf(TEXTS[i-1]):'';b1.title=i<TEXTS.length-1?titleOf(TEXTS[i+1]):'';});}
// Go to a text: top = to the top of the page (module and lesson title visible); user = a manual move (read aloud pauses if it is running,
// ▶ reads from the start of the new text)
function showText(a,top,user){if(!a||!TEXTS.includes(a))return;quiet();if(user&&a!==SP.cur&&TS.st==='play')pauseSpeak();
 SP.cur=a;store.set(FK('spText'),a.id);if(!SP.on)return;quiet();spMark();align(a);if(top){hold();scrollTo(0,0);}onScroll();
 if(!showText.pop)try{history[user?'pushState':'replaceState']({sp:a.id},'',location.pathname+location.search+'#'+a.id)}catch(e){}}
addEventListener('popstate',e=>{const a=e.state&&e.state.sp&&document.getElementById(e.state.sp);if(!SP.on||!a)return;showText.pop=true;try{showText(a,true,false)}finally{showText.pop=false}});
function goText(d){const i=TEXTS.indexOf(SP.cur)+d;if(i>=0&&i<TEXTS.length)showText(TEXTS[i],true,true);}
function spFollow(el){if(!SP.on)return;const a=el.closest('article');if(a&&a!==SP.cur&&TEXTS.includes(a)){showText(a,true);TS.follow=true;}}
// When the mode changes the paragraph on the reading line stays in place; when switching to Single page with the line on a spot without text, the start of the text
function setView(v,init){const on=v==='single'&&TEXTS.length>1;let an=init?null:topAnchor();
 if(on&&!init){SP.cur=textAt();if(!an||textOf(an.el)!==SP.cur||an.a!==SP.cur)an=null;}
 keep(an,()=>{SP.on=on;if(on)store.set(FK('spText'),SP.cur.id);spMark();if(on)align(SP.cur);else document.querySelectorAll('article.sbs').forEach(align);});
 if(on&&SP.cur)try{history.replaceState({sp:SP.cur.id},'',location.pathname+location.search+'#'+SP.cur.id)}catch(e){}
 if(on&&!init&&!an)scrollTo(0,0);if(!init)store.set(FK('view'),on?'single':'seamless');document.getElementById('view').value=on?'single':'seamless';prDefault();}
document.getElementById('view').addEventListener('change',e=>{setView(e.target.value);pblur(e.target);});
// Print: in the PDF box "This text" prints only the text being read (with module and lesson title), "All texts" all texts.
// Default by mode: Single page → This text, Seamless → All texts. A manual choice is saved per file (FK('pdfwhat')) and wins from then
// on: it stays after printing and after a mode change. The rule is in CSS (@media print: body.pr-one .pr-off): the browser's own print (⌘ P) follows it too.
// The text being read: in Single page the one shown, in Seamless the one on the reading line (onScroll and beforeprint mark it). Only in a file with several
// texts. PR exists: onScroll can be called before these lines too (TEXTS not there yet).
var PR;
function prMark(el,force){if(!PR||TEXTS.length<2)return;const a=SP.on?SP.cur:el?textOf(el):textAt();if(a===PR.cur&&!force)return;PR.cur=a;
 const sec=a&&a.closest('section.module'),les=a&&lessonOf(a);
 document.querySelectorAll('main section.module,main article,main h2.lesson').forEach(e=>e.classList.toggle('pr-off',!!a&&e!==a&&e!==sec&&e!==les));}
function prSync(){if(PR)document.body.classList.toggle('pr-one',byId('pdfwhat').value==='this');}
function prDefault(){if(!PR)return;const w=store.get(FK('pdfwhat'));byId('pdfwhat').value=w==='this'||w==='all'?w:SP.on?'this':'all';prSync();}
byId('pdfwhat').addEventListener('change',e=>{store.set(FK('pdfwhat'),e.target.value);prSync();pblur(e.target);});
// Contents and in-page links: the target's text is shown first, then the browser scrolls to it
document.querySelector('nav').addEventListener('click',e=>{const l=e.target.closest('a[href^="#"]');if(!l||!SP.on)return;
 const t=document.getElementById(decodeURIComponent(l.getAttribute('href').slice(1))),a=t&&textOf(t);if(a)showText(a,false,true);});
addEventListener('hashchange',()=>{if(!SP.on)return;const t=document.getElementById(decodeURIComponent(location.hash.slice(1))),a=t&&textOf(t);
 if(a&&a!==SP.cur){showText(a,false,true);t.scrollIntoView();}});
document.querySelectorAll('.v p[data-p],.v li[data-p]').forEach(e=>cSet(e,+e.dataset.p));
if(!['sbs','p','s'].includes(lay))lay='sbs';document.getElementById('lay').value=lay;
// Opening: in the original language, two languages on (second language defSide; layout side by side on a wide screen, under each paragraph below 700 px).
// A language and second language chosen in this file (even if off) are kept.
{const l=store.get(FK('lang'));setLang(LANGS.includes(l)?l:LANGS[0],true);const s=store.get(FK('side'));
 setSide(s===null?defSide():LANGS.includes(s)&&s!==root.dataset.lang?s:'',true);if(['p','s'].includes(col))setCol(col);}
applyNav();setTts(ttsOn);flags.forEach(k=>flagEls(k).forEach(e=>e.classList.add('flagged')));showFlags();
if(TEXTS.length>1){PR={cur:null};document.querySelector('main').prepend(pgTop);const h=location.hash&&document.getElementById(decodeURIComponent(location.hash.slice(1)));
 const s=document.getElementById(store.get(FK('spText'))||'');SP.cur=(h&&textOf(h))||(TEXTS.includes(s)?s:TEXTS[0]);
 if(store.get(FK('view'))==='single')setView('single',true);prDefault();prMark(null,true);}
else ['viewrow','viewnote','pdfwhatrow'].forEach(id=>byId(id).classList.add('hidden'));
// Resume where it stopped: if the address does not point to a place the last block read is brought to the reading line
if(!location.hash){try{const p=JSON.parse(store.get(FK('pos'))||'null');const a=p&&document.getElementById(p.a);
 if(a&&!(SP.on&&a!==SP.cur)){const t=(p.p!==null&&a.querySelector('.v.on [data-p="'+p.p+'"]'))||a;const hb=document.querySelector('header').getBoundingClientRect().bottom;
  scrollBy(0,t.getBoundingClientRect().top-(hb+(innerHeight-hb)/3));}}catch(e){}}
// Colours of this file: ⚙ Settings > Appearance: the palette list (radio rows; + copies the selected palette, − removes it after
// asking, ⋯ Duplicate Palette and Rename…) and Edit Colors… (the selected palette's sentence colours of the light and dark themes,
// each on or off, and the highlight of the sentence being read). Changes are saved at once (Apple HIG: no Save button); a change
// to File Colors or Original goes into a copy, which becomes this file's palette. fill / frame "auto": the theme's own highlight.
const jget=jg;
const DKT=['night','quiet','gray','slate','calm','focus','ocean','forest'];
function colCss(c){const pal=a=>a.map((x,i)=>'--c'+i+':'+x).join(';'),ds=':root:is('+DKT.map(t=>'[data-theme="'+t+'"]').join(',')+')';
 let v=pal(c.light)+';--spw:'+c.width+'px;--sps:'+c.style;v+=c.fill!=='auto'?';--spf:'+c.fill+';--spf2:color-mix(in srgb,'+c.fill+' 55%,transparent)':';--spf:initial;--spf2:initial';v+=c.frame!=='auto'?';--spb:'+c.frame:';--spb:initial';
 return ':root{'+v+'}@media (prefers-color-scheme:dark){:root:not([data-theme]){'+pal(c.dark)+'}}'+ds+'{'+pal(c.dark)+'}';}
// Text on the highlight: a chosen colour, or Auto: the theme's text colour when it reaches 7:1 on the fill (laid over the page
// background), else black or white, whichever is higher. Computed again on every theme and colour change.
const hexRgb=h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)),relL=a=>{const f=v=>{v/=255;return v<=0.03928?v/12.92:Math.pow((v+0.055)/1.055,2.4)};return 0.2126*f(a[0])+0.7152*f(a[1])+0.0722*f(a[2]);},
 ctr=(a,b)=>{const x=relL(a),y=relL(b);return (Math.max(x,y)+0.05)/(Math.min(x,y)+0.05);},hex2=a=>'#'+a.map(v=>Math.round(v).toString(16).padStart(2,'0')).join('');
function cssRgb(s){s=s.trim();if(s[0]==='#')return hexRgb(s.length===4?'#'+[...s.slice(1)].map(x=>x+x).join(''):s);const m=s.match(/[0-9.]+/g);return m?m.slice(0,3).map(Number):[255,255,255];}
const cv=k=>getComputedStyle(root).getPropertyValue(k);
// the fill as #rrggbbaa: a chosen one, or the theme's (--hl at --spfa)
function fillHex(c){if(c.fill!=='auto')return c.fill;return hex2(cssRgb(cv('--hl')))+Math.round((parseFloat(cv('--spfa'))||30)*2.55).toString(16).padStart(2,'0');}
function autoText(fill,k){const fc=cv('--fgc').trim(),bg=cssRgb(cv('--bg')),fg=cssRgb(fc||cv('--fg')),f=hexRgb(fill),a=(fill.length>7?parseInt(fill.slice(7,9),16)/255:1)*k;
 const m=bg.map((v,i)=>Math.round(f[i]*a+v*(1-a)));if(ctr(fg,m)>=7)return 'var(--fgc,var(--fg))';return ctr([0,0,0],m)>=ctr([255,255,255],m)?'#000000':'#ffffff';}
// highlight animation: true (and older files) fade in, false none, else the name (pulse, sweep, wipe, glow)
function animMode(v){return v===false?'none':['pulse','sweep','wipe','glow','none','fade'].includes(v)?v:'fade';}
function spText(){if(!CD)return;const c=eff(),r=root.style;const am=animMode(c.anim);['fade','pulse','sweep','wipe','glow','none'].forEach(k=>document.body.classList.toggle('hla-'+k,k===am));
 if(c.text&&c.text!=='auto'){r.setProperty('--spt',c.text);r.setProperty('--spt2',c.text);}else{const f=fillHex(c);r.setProperty('--spt',autoText(f,1));r.setProperty('--spt2',autoText(f,0.55));}}
// the file's own colours are in the page's CSS (#reader-colors); any other palette is written over them
function colApply(){let s=byId('userColors');if(!s){s=document.createElement('style');s.id='userColors';document.head.appendChild(s);}const id=palSel();
 s.textContent=CD&&id!=='file'&&(OWN||id!=='original')?'@layer base{'+colCss(eff())+'}':'';spText();}
function palApply(){colApply();cRecolor();if(hlBox.length)hlDraw();palShow();hiShow();palList();}
function palSelect(id){if(!palById(id))return;store.set(FK('palette'),id);if(id!=='file')store.set('lastPalette',id);palApply();}
// a change goes into the selected palette (every file using it); File Colors and Original stay: the change goes into a copy first
function palEdit(f,redraw){let p=palById(palSel());if(!p)return;
 if(p.locked){const x=Object.assign({id:palNewId(),name:palCopyName(p.name)},pvals(CF),pvals(p));PALS.push(x);store.set(FK('palette'),x.id);store.set('lastPalette',x.id);
  note(T('{a} stays as it is: the change went into “{b}”.',{a:p.name,b:x.name}));p=x;}
 f(p);palWrite();colApply();cRecolor();if(hlBox.length)hlDraw();palList();if(redraw)palShow();}
const isDark=()=>getComputedStyle(root).colorScheme.includes('dark'),sws=byId('sws');let palK=null;
function palMove(k,a,b,focus){const q=[...eff()[k]];if(b<0||b>=q.length||a===b)return;const x=q.splice(a,1)[0];q.splice(b,0,x);palEdit(v=>{v[k]=q;},true);if(focus)sws.children[b].querySelector('input').focus();}
// the colours shown: the light or the dark ones (switch); at first the ones of the theme shown
function palShow(){if(!sws||!CD)return;const k=palK||(isDark()?'dark':'light');
 byId('palmode').querySelectorAll('button').forEach(b=>b.setAttribute('aria-checked',String(b.dataset.k===k)));sws.textContent='';
 eff()[k].forEach((x,i)=>{const s=document.createElement('span');s.className='sw';s.draggable=true;const b=document.createElement('b');b.textContent=i+1;
  const inp=document.createElement('input');inp.type='color';inp.value=x;inp.setAttribute('aria-label',T('Color {n}',{n:i+1}));
  // ÖNERİ-273: each colour on or off; an off colour stays in its place, faded and marked Off, and is skipped; at least two stay on
  const off=(eff().off||[]).includes(i),t=document.createElement('button');t.type='button';t.className='swon';t.setAttribute('role','switch');t.setAttribute('aria-checked',String(!off));
  t.setAttribute('aria-label',T('Color {n}',{n:i+1}));t.textContent=T(off?'Off':'On');s.classList.toggle('off',off);s.append(b,inp,t);
  t.addEventListener('click',()=>{const o=[...(eff().off||[])];if(off)o.splice(o.indexOf(i),1);else{if(12-o.length<=2){note(T('At least two colors stay on: neighbouring paragraphs need two colors to be told apart.'));return;}o.push(i);o.sort((a,b)=>a-b);}
   palEdit(v=>{v.off=o;},true);sws.children[i].querySelector('.swon').focus();});
  inp.addEventListener('input',()=>{const q=[...eff()[k]];q[i]=inp.value;palEdit(v=>{v[k]=q;});});
  inp.addEventListener('keydown',e=>{if(e.altKey&&(e.key==='ArrowLeft'||e.key==='ArrowRight')){e.preventDefault();palMove(k,i,i+(e.key==='ArrowLeft'?-1:1),true);}});
  s.addEventListener('dragstart',e=>e.dataTransfer.setData('text/plain',String(i)));
  s.addEventListener('dragover',e=>{e.preventDefault();s.classList.add('drop');});s.addEventListener('dragleave',()=>s.classList.remove('drop'));
  s.addEventListener('drop',e=>{e.preventDefault();s.classList.remove('drop');const a=+e.dataTransfer.getData('text/plain');if(!isNaN(a))palMove(k,a,i);});
  sws.appendChild(s);});}
function hiShow(){if(!CD||!byId('hiFill'))return;const c=eff(),f=fillHex(c);byId('hiFill').value=f.slice(0,7);byId('hiOp').value=Math.round(parseInt(f.slice(7,9)||'ff',16)/2.55);
 byId('hiFrame').value=c.frame==='auto'?hex2(cssRgb(cv('--hlmark')||cv('--hl'))):c.frame;byId('hiW').value=String(c.width);byId('hiS').value=c.style;
 byId('hiAn').value=animMode(c.anim);byId('hiT').value=c.text&&c.text!=='auto'?'custom':'auto';byId('hiTc').value=c.text&&c.text!=='auto'?c.text:'#000000';byId('hiTc').hidden=byId('hiT').value==='auto';}
const hiOn={hiFill:v=>{v.fill=byId('hiFill').value+Math.round(byId('hiOp').value*2.55).toString(16).padStart(2,'0');},hiOp:v=>hiOn.hiFill(v),hiFrame:v=>{v.frame=byId('hiFrame').value;},
 hiW:v=>{v.width=+byId('hiW').value;},hiS:v=>{v.style=byId('hiS').value;},hiT:v=>{v.text=byId('hiT').value==='auto'?'auto':byId('hiTc').value;},hiAn:v=>{const x=byId('hiAn').value;v.anim=x==='fade'?true:x==='none'?false:x;},hiTc:v=>{v.text=byId('hiTc').value;}};
// the list: one radio row per palette (name, a lock on File Colors and Original, the first colours of the theme shown)
function palList(){const L=byId('palList');if(!L||!CD)return;const had=L.contains(document.activeElement)&&!document.activeElement.matches('input'),sel=palSel(),k=isDark()?'dark':'light';L.textContent='';
 palAll().forEach(p=>{const r=document.createElement('div');r.className='prow';r.setAttribute('role','radio');r.setAttribute('aria-checked',String(p.id===sel));r.tabIndex=p.id===sel?0:-1;r.dataset.id=p.id;
  const d=document.createElement('span');d.className='prd';d.setAttribute('aria-hidden','true');const nm=document.createElement('span');nm.className='pnm';nm.textContent=p.name;r.append(d,nm);
  const src=p.id==='file'?palSrc():'';if(src){const x=document.createElement('span');x.className='psub';x.textContent=src;r.append(x);}
  if(p.locked){const l=document.createElement('span');l.className='plk';l.innerHTML='<svg class="ic" aria-hidden="true"><use href="#i-lock"/></svg>';r.append(l);r.title=T('File Colors and Original are locked: a change to them goes into a copy');}
  r.setAttribute('aria-label',p.name+(src?' ('+src+')':'')+(p.locked?', '+T('Locked'):''));
  const sw=document.createElement('span');sw.className='psw';sw.setAttribute('aria-hidden','true');
  (p[k]||[]).filter((c,i)=>!(p.off||[]).includes(i)).slice(0,6).forEach(c=>{const b=document.createElement('i');b.style.background=c;sw.append(b);});r.append(sw);L.append(r);});
 const lk=palById(sel).locked;byId('palDel').disabled=lk;byId('palRen').disabled=lk;
 if(had){const c=L.querySelector('[aria-checked="true"]');if(c)c.focus();}}
// Rename in place (Finder): Return keeps the name, Esc goes back; a name another palette has is refused
function palRename(){const id=palSel(),p=palById(id);if(!p||p.locked)return;const r=byId('palList').querySelector('.prow[aria-checked="true"]');if(!r)return;
 const nm=r.querySelector('.pnm'),inp=document.createElement('input');inp.type='text';inp.className='pren';inp.value=p.name;inp.maxLength=60;inp.setAttribute('aria-label',T('Palette name'));nm.replaceWith(inp);inp.focus();inp.select();
 let done=false;const end=(ok,stay)=>{if(done)return;const v=inp.value.trim();
  if(ok&&v&&v!==p.name){if(palAll().some(x=>x.id!==id&&x.name===v)){note(T('A color palette with that name already exists.'));if(stay){inp.focus();inp.select();return;}}else{p.name=v;palWrite();}}
  done=true;palList();const c=byId('palList').querySelector('[aria-checked="true"]');if(c)c.focus();};
 inp.addEventListener('keydown',e=>{e.stopPropagation();if(e.key==='Enter'){e.preventDefault();end(true,true);}else if(e.key==='Escape'){e.preventDefault();end(false);}});
 inp.addEventListener('blur',()=>end(true,false));['click','pointerdown'].forEach(t=>inp.addEventListener(t,e=>e.stopPropagation()));}
// + and Duplicate Palette: a copy of the selected palette right after it, selected, its name ready to change
function palDup(){const p=palById(palSel());if(!p)return;const x=Object.assign({id:palNewId(),name:palCopyName(p.name)},pvals(CF),pvals(p));
 const i=PALS.findIndex(y=>y.id===p.id);PALS.splice(i<0?0:i+1,0,x);palWrite();palSelect(x.id);palRename();}
// − asks first (Apple's Colors panel); the next palette in the list is selected
function palRemove(){const id=palSel(),p=palById(id);if(!p||p.locked)return;
 if(!confirm(T('Remove color palette “{n}”?',{n:p.name})+' '+T('Removing a color palette is permanent.')))return;
 const i=palAll().findIndex(x=>x.id===id);PALS=PALS.filter(x=>x.id!==id);palWrite();const rest=palAll();palSelect(rest[Math.min(i,rest.length-1)].id);
 const c=byId('palList').querySelector('[aria-checked="true"]');if(c)c.focus();}
if(CD){const pm=byId('palMenu'),pb=byId('palMore');
 const menu=o=>{pm.hidden=!o;pb.setAttribute('aria-expanded',String(o));if(o)(pm.querySelector('button:not(:disabled)')||pm).focus();};
 colApply();palShow();hiShow();palList();
 Object.keys(hiOn).forEach(id=>byId(id).addEventListener(['hiW','hiS','hiT','hiAn'].includes(id)?'change':'input',()=>{byId('hiTc').hidden=byId('hiT').value==='auto';palEdit(hiOn[id]);}));
 byId('palmode').querySelectorAll('button').forEach(b=>b.addEventListener('click',()=>{palK=b.dataset.k;palShow();}));
 byId('palList').addEventListener('click',e=>{const r=e.target.closest('.prow');if(r&&!e.target.closest('input')&&r.dataset.id!==palSel())palSelect(r.dataset.id);});
 byId('palList').addEventListener('keydown',e=>{const r=e.target.closest('.prow');if(!r)return;if(e.key===' '){e.preventDefault();palSelect(r.dataset.id);}else if(e.key==='Enter'){e.preventDefault();palRename();}});
 byId('palAdd').addEventListener('click',palDup);byId('palDel').addEventListener('click',palRemove);
 pb.addEventListener('click',()=>menu(pm.hidden));byId('palDup').addEventListener('click',()=>{menu(false);palDup();});byId('palRen').addEventListener('click',()=>{menu(false);palRename();});
 pm.addEventListener('keydown',e=>{const it=[...pm.querySelectorAll('button:not(:disabled)')],i=it.indexOf(document.activeElement);
  if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();(it[(i+(e.key==='ArrowDown'?1:-1)+it.length)%it.length]||pm).focus();}else if(e.key==='Escape'){e.preventDefault();e.stopPropagation();menu(false);pb.focus();}else if(e.key==='Tab')menu(false);});
 document.addEventListener('click',e=>{if(!pm.hidden&&!e.composedPath().some(n=>n===pm||n===pb))menu(false);});
 // another tab of this browser changed the palettes: read them again
 addEventListener('storage',e=>{if(e.key==='palettes'||e.key===null){PALS=palRead()||[];palApply();}});
 RELANG.push(palList);RESET.push(()=>{PALS=palRead()||[];palApply();});
 byId('themebox').addEventListener('click',()=>setTimeout(()=>{palShow();spText();hiShow();palList();},0));matchMedia('(prefers-color-scheme: dark)').addEventListener('change',()=>{palShow();spText();hiShow();palList();});}
// Marks besides colours (one switch, on by default; this browser): on/off on switches, item types in the contents,
// the matching sentence of the other language framed when a sentence is clicked with Colours on
{const mk=byId('marks'),on=()=>store.get('marks')!=='0',set=()=>{document.body.classList.toggle('marks',on());if(mk)mk.checked=on();};
 const tv=()=>[['--t-on','on'],['--t-off','off'],['--t-quiz','Quiz'],['--t-task','Task'],['--t-coach','Coach']].forEach(([k,s])=>root.style.setProperty(k,JSON.stringify(' '+T(s))));tv();RELANG.push(tv);
 // J-29: the state of an audio switch as text (Differentiate without color), not CSS content
 const swst=()=>document.querySelectorAll('#pset input[role=switch],#player input[role=switch]').forEach(i=>{let x=i.parentElement.querySelector(':scope>.swst');
  if(!x){x=document.createElement('span');x.className='swst';x.setAttribute('aria-hidden','true');i.before(x);}x.textContent=T(i.checked?'on':'off');});
 swst();RELANG.push(swst);
 // J-36: the footer's date in the interface language
 const fdate=()=>document.querySelectorAll('p.muted time[datetime]').forEach(t=>{try{t.textContent=new Intl.DateTimeFormat(UIL,{dateStyle:UIL==='tr'?'long':'medium'}).format(new Date(t.getAttribute('datetime')+'T12:00'))}catch(e){}});
 fdate();RELANG.push(fdate);RESET.push(swst);document.addEventListener('change',e=>{if(e.target.matches&&e.target.matches('input[role=switch]'))swst();},true);
 set();RESET.push(set);if(mk)mk.addEventListener('change',()=>{store.set('marks',mk.checked?'1':'0');set();});
 document.addEventListener('click',e=>{document.querySelectorAll('.match').forEach(x=>x.classList.remove('match','mboxed'));
  if(!document.body.classList.contains('marks')||!document.body.matches('.col-s,.col-p'))return;
  const el=e.target.closest&&e.target.closest('main .v span.s,main .v [data-p]');if(el)matchOf(el).forEach(x=>x.classList.add('match'));matchDraw();},true);}
// the counterpart in the other language shown: the sentence group (mates), else the sentence with the same number (data-s)
// in the same paragraph, else the paragraph (a translation without sentence marks)
function matchOf(el){const m=mates(el);if(m.length)return m;const p=el.closest('[data-p]'),a=el.closest('article'),v=el.closest('.v');if(!p||!a)return [];
 const f=q=>[...a.querySelectorAll('.v.on '+q+',.v.side '+q)].filter(x=>x.closest('.v')!==v),P='[data-p="'+p.dataset.p+'"]';
 const s=el!==p&&el.dataset.s!=null?f(P+' span.s[data-s="'+el.dataset.s+'"]'):[];return s.length?s:f(P);}
// ---- Review fixes (docs/page-review, group a) ----
// H-06: single-key shortcuts on/off (this browser, every file)
{const k=byId('keys');if(k){k.checked=store.get('keys')!=='0';k.addEventListener('change',()=>store.set('keys',k.checked?'1':'0'));}}
// H-52: on a Mac, iPhone or iPad the modifier is written ⌥ (Option-click), elsewhere Alt+
function macKeys(){document.querySelectorAll('[title]').forEach(e=>{const v=e.getAttribute('title');if(v.includes('Alt+'))e.setAttribute('title',MACK(v));});
 document.querySelectorAll('#palbox .palin .muted').forEach(e=>{if(e.textContent.includes('Alt+'))e.textContent=MACK(e.textContent);});}
macKeys();RELANG.push(macKeys);
// H-32, H-36: the interface is marked with the interface language; language buttons and options with their own language,
// Arabic script right to left (dir) as well as by CSS
{const ui=['header','#tools','nav .phd','#sv-flags','#sv-cards','#sv-keys','#sv-how','#player','#note','.tabs','.tabs2','.readbtn','.pager','#scrim','#edbox','#edsel','#wpop','#wtip'],mark=()=>document.querySelectorAll(ui.join(',')).forEach(e=>e.setAttribute('lang',UIL));
 mark();RELANG.push(mark);
 document.querySelectorAll('.tabs button[data-v],.tabs2 button[data-v],#lang option,#side option').forEach(b=>{const l=b.dataset.v||b.value;if(!l)return;b.lang=l;if(RTL.has(l))b.dir='rtl';});
 document.querySelectorAll('.v[lang],.ilc[lang]').forEach(v=>{if(RTL.has(v.lang))v.dir='rtl';});}
// H-01: fixed names for the two language lists (the position is the Layout row's business)
function langLabels(){const a=document.getElementById('langlbl'),b=document.getElementById('sidelbl');if(a)a.textContent=T('Main language');if(b)b.textContent=T('Second language');}
// H-02: on/off settings are switches with a fixed name; the state is aria-checked only
function swSet(id,on){const b=document.getElementById(id);if(b){b.setAttribute('aria-checked',String(!!on));b.removeAttribute('aria-pressed');}}
// H-09: on a narrow screen the layout list shows the layout in use; Side by side is for wide screens only
function laySync(){const s=document.getElementById('lay');if(!s)return;const o=s.querySelector('option[value="sbs"]');if(o){o.disabled=!wide();o.textContent=T(wide()?'Side by Side':'Side by side — wide screens');}s.value=effLay();}
addEventListener('resize',()=>requestAnimationFrame(laySync));
// H-10: Collapse All from one collapsible module; the chevron is not a second tab stop
{const fu=foldUi;foldUi=function(){fu();if(MODS.length<1)foldAll.hidden=true;};   // from one collapsible section (the user, 24.12.2026)
 foldUi();document.querySelectorAll('nav .mod>button.fold').forEach(b=>b.tabIndex=-1);
 document.querySelectorAll('nav .mod>a').forEach(a=>a.setAttribute('role','button'));}
// H-11: the text being read is aria-current; a read text carries a real ✓ with a text for screen readers
function navMarks(){document.querySelectorAll('nav a').forEach(a=>{a.classList.contains('cur')?a.setAttribute('aria-current','location'):a.removeAttribute('aria-current');
 const r=a.classList.contains('read'),s=a.querySelector(':scope>.rd');if(r&&!s){const k=document.createElement('span');k.className='rd';k.innerHTML='<svg class="ic" aria-hidden="true"><use href="#i-check"/></svg><span class="sr">'+T('Read')+'</span>';a.append(k);}else if(!r&&s)s.remove();});}
new MutationObserver(navMarks).observe(document.querySelector('nav')||document.body,{subtree:true,attributes:true,attributeFilter:['class']});navMarks();
// H-23: with "Differentiate without color" a selected segment, tab or tile carries ✓ besides its colour (a palette row has its filled radio dot)
// H-38: a radio group has one tab stop (the selected option); arrow keys choose
function selMarks(){const on=document.body.classList.contains('marks');
 document.querySelectorAll('.tabs button,.tabs2 button,[role=radio]:not(.tl):not(.prow)').forEach(b=>{const sel=b.getAttribute('aria-pressed')==='true'||b.getAttribute('aria-checked')==='true';
  let c=b.querySelector(':scope>.ck');if(on&&sel&&!c){c=document.createElement('span');c.className='ck';c.setAttribute('aria-hidden','true');c.textContent='✓ ';b.prepend(c);}else if((!on||!sel)&&c)c.remove();});
 document.querySelectorAll('[role=radiogroup]').forEach(g=>{const r=[...g.querySelectorAll('[role=radio]')].filter(x=>x.offsetParent!==null);if(!r.length)return;
  const s=r.find(x=>x.getAttribute('aria-checked')==='true')||r[0];r.forEach(x=>x.tabIndex=x===s?0:-1);});}
new MutationObserver(selMarks).observe(document.body,{subtree:true,attributes:true,attributeFilter:['aria-pressed','aria-checked','class']});selMarks();
document.addEventListener('keydown',e=>{const r=e.target.closest?.('[role=radio]'),g=r&&r.closest('[role=radiogroup]');if(!g||!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key))return;
 const all=[...g.querySelectorAll('[role=radio]')].filter(x=>x.offsetParent!==null),i=all.indexOf(r),n=all[(i+(e.key==='ArrowLeft'||e.key==='ArrowUp'?-1:1)+all.length)%all.length];
 e.preventDefault();e.stopPropagation();n.focus();n.click();},true);
// H-34: focus goes into an opened panel and back to its button when it closes; on a phone the panel is modal (the rest is inert);
// on a desktop the menu closes when the focus leaves it
{const st=setTools,narrow=()=>matchMedia('(max-width:600px),(max-height:500px)').matches,wrap=document.querySelector('.wrap');
 window.inertSync=()=>{const tl=byId('tools'),modal=document.body.classList.contains('tools-open')&&narrow(),ov=document.body.classList.contains('navover');
  // the contents over the whole page (narrow window, Peek): the top bar is inert too, so Tab stays in the panel (Close, Esc)
  const full=ov&&!modal&&innerWidth<=860;
  if(wrap)wrap.inert=modal;document.querySelectorAll('header>*').forEach(c=>{if(!c.contains(tl))c.inert=modal||full;});
  const pl=byId('player');if(pl)pl.inert=modal||ov;const m=document.querySelector('main');if(m)m.inert=ov&&!modal;
  [byId('skip'),byId('wtip'),...(wrap?wrap.querySelectorAll(':scope>:not(nav):not(main)'):[])].forEach(x=>{if(x)x.inert=full;});
  const nt=byId('note');if(nt)nt.inert=full||!nt.classList.contains('on');};
 setTools=function(o){const was=document.body.classList.contains('tools-open');st(o);const tl=byId('tools');tl.setAttribute('aria-modal',String(o&&narrow()));
  inertSync();if(o&&!was){setTab(TAB);(tl.querySelector('.ttabs [aria-selected=true]')||tl).focus();}if(!o&&was&&tl.contains(document.activeElement))(TOPEN||menuBtn).focus();};
 // ÖNERİ-306: on a phone the bottom Settings panel keeps one height on every tab (the tallest tab, at most 78 % of the screen,
 // iOS sheet detents); a shorter tab keeps its content at the top. Measured with each tab shown in turn, in one frame.
 window.sheetH=()=>{const tl=byId('tools');tl.style.height='';if(!narrow()||!document.body.classList.contains('tools-open'))return;
  const ps=[...tl.querySelectorAll('.tpan')],was=ps.map(p=>p.hidden),top=tl.scrollTop;let h=0;
  ps.forEach(p=>{ps.forEach(q=>q.hidden=q!==p);h=Math.max(h,tl.scrollHeight);});ps.forEach((p,i)=>p.hidden=was[i]);
  tl.style.height=Math.min(h+tl.offsetHeight-tl.clientHeight,innerHeight*.78)+'px';tl.scrollTop=top;};
 {const so=setTools,sb=setTab;setTools=function(){so.apply(this,arguments);sheetH();};setTab=function(){sb.apply(this,arguments);sheetH();};
  addEventListener('resize',()=>requestAnimationFrame(sheetH));RELANG.push(sheetH);}
 byId('tools').addEventListener('focusout',e=>{if(!narrow()&&e.relatedTarget&&!byId('tools').contains(e.relatedTarget)&&e.relatedTarget!==menuBtn&&e.relatedTarget!==byId('pSet')&&!e.relatedTarget.closest?.('#player'))setTools(false);});
 }
// H-37: the bar comes back when the focus reaches it (it hides by moving, so its buttons stay in the tab order)
document.querySelector('header').addEventListener('focusin',()=>hdrHide(false,true));
// H-28: the opacity slider shows its value
{const o=byId('hiOp'),v=byId('hiOpV');if(o&&v){const s=()=>v.textContent=o.value+' %';o.addEventListener('input',s);s();new MutationObserver(s).observe(o,{attributes:true});setInterval(()=>{if(v.textContent!==o.value+' %')s();},1000);}}
// H-14: a read-aloud error in words of the interface language (the code stays in the tooltip); the time in its format
{const map={'speech interrupted':'The browser interrupted the speech. Press ▶ again.','speech did not start':'The speech engine of the browser did not start. Press ▶ again.',
 'not-allowed':'The browser blocked the sound: tap or press a key to allow it.','synthesis-failed':'This voice could not read the text. Choose another voice in Audio Settings.',
 'synthesis-unavailable':'This voice could not read the text. Choose another voice in Audio Settings.','voice-unavailable':'This voice could not read the text. Choose another voice in Audio Settings.',
 'language-unavailable':'This voice could not read the text. Choose another voice in Audio Settings.','audio-busy':'The sound output is busy. Stop the other sound and press ▶ again.',
 'audio-hardware':'The sound output is busy. Stop the other sound and press ▶ again.','network':'The online voice could not be reached. Check the connection or choose a voice of this device.',
 'text-too-long':'This sentence could not be read. Press ▶ to go on.','invalid-argument':'This sentence could not be read. Press ▶ to go on.',
 NotAllowedError:'The browser blocked the sound: tap or press a key to allow it.',NotSupportedError:'This voice or sound cannot be played here.',NetworkError:'The sound could not be loaded (network).',AbortError:'Reading was interrupted.'};
 lastErr=function(n){store.set('ttsErr',n+'\\t'+new Date().toLocaleTimeString(UIL,{hour:'2-digit',minute:'2-digit'}));showErr();};
 showErr=function(){const b=byId('pErr'),v=store.get('ttsErr');if(!b)return;b.hidden=!v;if(!v){b.textContent='';return;}const [c,tm]=v.split('\\t');
  b.textContent='⚠ '+errMsg(c)+(tm?' · '+tm:'');b.title=c;};errMsg=c=>T(map[c]||'Read aloud stopped ({e}).',{e:c});showErr();}
// H-15: the end of the text is said in the player until the next play; ↻ Read again starts the text again
{const pe=byId('pEnd'),ad=advOne,ab=advBoth,endSay=(s,r)=>{if(r===false&&pe){byId('pEndT').textContent=T(s&&s.pgEnd?'End of section':'End of text');pe.hidden=false;}return r;};
 advOne=function(s){return endSay(s,ad(s));};advBoth=function(s){return endSay(s,ab(s));};
 byId('pAgain')?.addEventListener('click',()=>{pe.hidden=true;const a=(SP.on&&SP.cur)||document.querySelector('main article');const p=a&&a.querySelector('.v.on [data-p]');if(p)p.scrollIntoView({block:'center'});fromHere();});
 const u=ui;ui=function(){u();if(TS.st==='play'&&pe)pe.hidden=true;const o=byId('pOther'),v=root.dataset.side;if(o){o.hidden=!v;o.querySelector('.pol').textContent=v?' '+otherLang().toUpperCase():'';}};}
// H-13 (part): headphone and lock-screen seek buttons step one sentence
if(navigator.mediaSession){const h=(k,f)=>{try{navigator.mediaSession.setActionHandler(k,f)}catch(e){}};h('seekbackward',()=>ttsStep(-1));h('seekforward',()=>ttsStep(1));}
const ALTK=/Mac|iPhone|iPad/.test(navigator.platform||navigator.userAgent)?'⌥-':'Alt+';
// ---- Design decisions (docs/page-review, group b) ----
// H-16, ÖNERİ-254: ⇄ names the language reading moves to: the main language while the second one is read, else the second
function otherLang(){const x=ttsCur(),e=x&&x.el,s=e&&(e.closest('.v.side')||e.closest('.ilc'));return s?root.dataset.lang:(root.dataset.side||'');}
// ÖNERİ-254: "All texts" next to the language buttons (they change every text); every change of language says so in a note
document.querySelectorAll('article>.tabs,article>.tabs2').forEach(t=>{const x=document.createElement('span');x.className='tall';x.textContent=T('All texts');t.append(x);});RELANG.push(()=>document.querySelectorAll('.tall').forEach(x=>{x.textContent=T('All texts');}));
function sayLangs(){const nl=root.dataset.lang,ns=root.dataset.side||'';note(T('Main language: {l}',{l:langName(nl)})+(ns?' | '+T('Second language: {l}',{l:langName(ns)}):''));}
document.addEventListener('click',e=>{if(e.target.closest('.tabs button,.tabs2 button'))setTimeout(sayLangs,0);});
['lang','side'].forEach(id=>byId(id).addEventListener('change',()=>setTimeout(sayLangs,0)));
// ÖNERİ-285: one Reset All Settings… (General) instead of a Restore Defaults per tab; ÖNERİ-280: it and Clear This File's Browser Data…
// apply in place: the keys are removed, every setting is read again (RESET) and applied like a change by hand
const TABKEYS={lang:[FK('lang'),FK('side'),'lay','layLast','sideLast'],look:['rmode','rlight','rdark','fs','fsAr','ls','col','font',FK('palette'),'lastPalette'],
 audio:['tts','ttsCont','ttsBoth','ttsDocEnd','ttsGapOn','ttsGap','ttsRep','ttsRepX','ttsRepAll','ttsBroken','ttsFail'],gen:[FK('view'),'pin','marks','keys','uiLang','flagbox']};
function lsKeys(){const r=[];try{for(let i=0;i<localStorage.length;i++)r.push(localStorage.key(i));}catch(e){}return r;}
function lsDel(ks){ks.forEach(k=>{try{localStorage.removeItem(k)}catch(e){}});}
// settings read again from the store, in the order of the tabs
RESET.push(()=>{const l=store.get(FK('lang'));setLang(LANGS.includes(l)?l:LANGS[0]);const s=store.get(FK('side'));setSide(s===null?defSide():LANGS.includes(s)&&s!==root.dataset.lang?s:'');
 setLay(store.get('lay')||'sbs');laySync();setCol(store.get('col')??'p');byId('col').value=col;
 if(store.get('fs'))fontSet(+store.get('fs'));else fsReset();
 const fa=store.get('fsAr');if(fsArEl){if(fa)fsArSet(+fa);else{root.style.removeProperty('--fs-ar');fsArEl.value=fsArCur();}}
 const f=parseFloat(store.get('ls'));if(f>0)lsSet(f);else{keep(topAnchor(),()=>{root.style.removeProperty('--ls');document.querySelectorAll('article.sbs').forEach(align);});byId('lsin').value='1.0';}
 setTts(store.get('tts')!=='0');byId('pContin').checked=contOn();byId('pBoth').checked=store.get('ttsBoth')==='1';byId('pDocEnd').checked=store.get('ttsDocEnd')==='1';
 byId('pGapOn').checked=store.get('ttsGapOn')==='1';const g=Math.max(0.3,parseFloat(store.get('ttsGap'))||1);byId('pGapR').value=Math.min(5,g);byId('pGapN').value=g;
 byId('pRepOn').checked=store.get('ttsRep')==='1';byId('pRepAll').checked=store.get('ttsRepAll')==='1';byId('pRepN').value=repX();byId('pRepU').hidden=!(byId('pRepOn').checked&&byId('pContin').checked);byId('pGapC').hidden=!byId('pGapOn').checked;byId('pRepC').hidden=!byId('pRepOn').checked;
 TS.skip.clear();fillVoices(true);if(typeof SLEEP!=='undefined'){SLEEP.m='0';SLEEP.until=0;sleepUi();}ui();
 setView(store.get(FK('view'))==='single'&&TEXTS.length>1?'single':'seamless');pinned=store.get('pin')==='1';swSet('pin',pinned);
 const k=byId('keys');if(k)k.checked=store.get('keys')!=='0';
 const u=store.get('uiLang'),n=(navigator.language||'').slice(0,2).toLowerCase(),ul=byId('uilang');if(ul)ul.value=u==='en'||u==='tr'||u==='de'?u:'';setUIL(u==='en'||u==='tr'||u==='de'?u:n==='tr'||n==='de'?n:'en');});
// the file's reading data: read marks, folded modules, flags
RESET.push(()=>{const r=new Set(jget(FK('readMarks'))||[]);TEXTS.concat([...document.querySelectorAll('main article')]).forEach(a=>{if(a.id)markRead(a.id,r.has(a.id));});
 const fo=new Set(jget(FK('folded'))||[]);folded.clear();fo.forEach(x=>folded.add(x));MODS.forEach(x=>x.set(folded.has(x.id)));foldUi();
 const fl=new Set(jget(FK('flags'))||[]);flags.forEach(k=>{if(!fl.has(k))flagEls(k).forEach(e=>e.classList.remove('flagged'));});flags.clear();fl.forEach(k=>{flags.add(k);flagEls(k).forEach(e=>e.classList.add('flagged'));});showFlags();});
// the keys are removed again afterwards: applying a default stores it (the same value), the store stays as after a fresh start
function resetDone(ks,t){lsDel(ks());RESET.forEach(f=>{try{f()}catch(e){console.error(e)}});lsDel(ks());note(t);}
byId('resetall').addEventListener('click',()=>{if(!confirm(T('Reset every setting of the reading files in this browser, also the palette chosen? Your palettes, read marks, flags and the reading position stay.')))return;
 resetDone(()=>[].concat(...Object.values(TABKEYS),lsKeys().filter(k=>/^ttsRate:|^ttsVoice:/.test(k)||/^f:.*:(lang|side|palette|view)$/.test(k)||/^f:.*:voice:/.test(k))),T('All settings are back to their defaults.'));});
byId('resetfile').addEventListener('click',()=>{if(!confirm(T('Remove everything this browser keeps for this reading file: settings, palette choice, read marks, reading position, flags, word cards, text edits and list changes? The file itself does not change.')))return;
 resetDone(()=>lsKeys().filter(k=>k.startsWith(FK(''))),T('This browser no longer keeps any data for this reading file.'));});
// ÖNERİ-252: the keys of this page in ⚙ Settings > General (Name (Key): what it does), only the keys that work in this file;
// ? opens it. A short "How this page works" for what cannot be guessed.
function buildKeys(){const two=LANGS.length>1,many=TEXTS.length>1,kb=s=>'<kbd>'+s+'</kbd>',G=[];
 const L1=LANGS.map((l,i)=>kb(KEY_OF[l]||String(i+1))).join(' ');
 if(two)G.push([T('Languages'),[[T('Main language'),L1+' '+T('or')+' '+LANGS.map((l,i)=>kb(i+1)).join(' '),T('shows that language in the left column of all texts')],
  [T('Second language'),'⇧ + '+L1,T('shows that language next to or under all texts')],[T('Side by Side'),kb('S'),T('turns the second language next to the text on or off')],
  [T('Under Each Paragraph'),kb('A'),T('turns the second language under each paragraph on or off')]]]);
 G.push([T('Reading'),[...(many?[[T('Next / Previous Text'),kb('N')+' '+kb('P'),T('goes to the next or previous text')],[T('Single Page'),kb('←')+' '+kb('→'),T('previous or next text while not reading aloud')]]:[]),
  [T('Search'),kb('/'),T('opens the search bar; Enter and ⇧ Enter go to the next and previous match')],[T('Text size'),kb('+')+' '+kb('−'),T('larger or smaller text')],[T('Speed'),kb('<')+' '+kb('>'),T('slower or faster reading aloud')],
  ...(WORDS&&WORDS.items?[[T('Word window'),wShow()==='hover'?T('rest the pointer on a word in bolder type'):wShow()==='alt'?T('⌥ + point at a word in bolder type'):T('double-click'),T('the meaning of a word and Add to Word Cards')]]:[]),
  [T('Contents'),kb('C'),T('shows or hides the list of texts')],[T('Always show toolbar'),kb('H'),T('shows or hides the toolbar')],[T('Flag Translation'),kb('F'),T('marks the paragraph at the reading line as badly translated')],
  [T('Keyboard Shortcuts'),kb('?'),T('opens this list')]]]);
 G.push([T('Read aloud'),[[T('Read aloud'),kb('R'),T('reads from the reading line to the end; with text selected, the selection')],[T('Read from here'),ALTK+T('click'),T('reads from the clicked sentence to the end')],
  [T('Play / Pause'),kb(T('Space bar')),T('while reading; otherwise the page scrolls')],[T('Sentence'),kb('←')+' '+kb('→'),T('previous or next sentence while reading')],[T('Paragraph'),kb('↑')+' '+kb('↓'),T('previous or next paragraph while playing')],
  ...(two?[[T('Other column'),kb('X'),T('goes on reading in the other language')]]:[]),[T('Stop'),kb('Esc'),T('stops reading (first closes an open panel)')]]]);
 byId('keylist').innerHTML=G.map(([h,R])=>'<h3>'+h+'</h3><ul>'+R.map(([n,k,d])=>'<li><b>'+n+'</b> ('+k+'): '+d+'</li>').join('')+'</ul>').join('');
 const H=[...(two?[T('The language buttons above a text and the language keys change all texts, not only that one.'),T('A language\\'s letter key sets the main language; ⇧ + the letter sets the second language.')]:[]),
  T('A click on a sentence reads it aloud (Read aloud on); {alt}click reads from there to the end.',{alt:ALTK}),
  T('A change to a palette is saved at once and applies to every reading file that uses it; File Colors and Original are locked, so a change to them goes into a copy.'),
  T('Drag a color number in Edit Colors to change the order; a switched-off color keeps its place and is skipped.'),
  T('The palette chosen, flags, read marks, the reading position and the languages shown apply only to this reading file; the palettes themselves, the theme, the text size and the read-aloud settings apply to every reading file opened in this browser.'),
  T("Settings and reading data are kept only in this browser; with an online voice the text read goes to that voice's service."),
  ...(mainLine()?[mainLine().replace(/&/g,'&amp;').replace(/</g,'&lt;')]:[]),...(levelLine()?[levelLine()]:[]),
  ...(WORDS&&WORDS.items?[...(wShow()==='dblclick'?[]:[T(wShow()==='alt'?'Holding ⌥ while pointing at a word in bolder type shows its meaning.':'Resting the pointer on a word in bolder type shows its meaning.')]),T('A double-click (a double tap on a phone) on a word shows its meaning, its sentence and Add to Word Cards; ⋯ More > Word Cards > Look up words switches this off.')]:[])];
 byId('howlist').innerHTML='<ul>'+H.map(x=>'<li>'+x+'</li>').join('')+'</ul>';}
buildKeys();RELANG.push(buildKeys);
// ⓘ in the Settings title bar (ui-template.md 10.8): where the settings of the open tab apply; a click or Enter opens it and the
// focus goes to its title; ✕, Esc and a click outside close it and the focus goes back to ⓘ; another tab closes it
{const b=byId('setinfo'),x=byId('setibox'),nm=s=>'<b>'+T(s)+'</b>',one=n=>T('{n} applies only to this reading file.',{n:nm(n)});
 const fill=()=>{const all=T('Settings on this tab apply to every reading file opened in this browser.'),mk=all;
  const two=LANGS.length>1,C={gen:['General',[all]],look:['Appearance',[mk,one('View'),T('The palette chosen in {n} applies only to this reading file; a change to a palette\\'s colors applies to every reading file that uses it.',{n:nm('Color Palettes')})]],
  audio:['Audio',[all,T('{n} is chosen separately for each language, and for a reading file with recorded audio separately for that file.',{n:nm('Voice')}),T('{n} in the player is kept separately for each language.',{n:nm('Speed')})]],
  lang:['Languages',[mk,two?T('{a}, {b} and {c} apply only to this reading file: each reading file keeps the languages it shows.',{a:nm('Language'),b:nm('Two languages'),c:nm('Second language')}):one('Language')]]}[TAB]||['General',[all]];
  byId('setiboxT').textContent=T(C[0]);byId('setiboxB').innerHTML=C[1].map(p=>'<p>'+p+'</p>').join('');};
 // the box opens under the title bar and the tab strip, which stay visible and usable (a tab closes the box)
 window.setInfo=o=>{if(o===!x.hidden)return;if(o){fill();const tl=byId('tools'),hd=tl.querySelector('.phd');x.style.top=Math.round(tl.scrollTop+hd.getBoundingClientRect().bottom-tl.getBoundingClientRect().top+4)+'px';}x.hidden=!o;b.setAttribute('aria-expanded',String(o));if(o)byId('setiboxT').focus();else if(byId('tools').contains(document.activeElement)||document.activeElement===document.body)b.focus();};
 b.addEventListener('click',e=>{e.stopPropagation();setInfo(x.hidden);});byId('setiboxx').addEventListener('click',()=>setInfo(false));
 addEventListener('keydown',e=>{if(e.key==='Escape'&&!x.hidden){e.preventDefault();e.stopImmediatePropagation();setInfo(false);}},true);
 document.addEventListener('pointerdown',e=>{if(!x.hidden&&!x.contains(e.target)&&!b.contains(e.target)){x.hidden=true;b.setAttribute('aria-expanded','false');}},true);
 document.querySelector('#tools .ttabs').addEventListener('click',()=>{x.hidden=true;b.setAttribute('aria-expanded','false');});RELANG.push(()=>{if(!x.hidden)fill();});}
// texts the page makes itself, again in the new display language
RELANG.push(()=>{langLabels();laySync();foldUi();if(SP.on)spMark();fillVoices(true);ui();showFlags();hitsText();palShow();hiShow();
 if(typeof sleepUi==='function')sleepUi();dispatchEvent(new Event('scroll'));});
function showKeys(){sideView('keys');}
// ÖNERİ-255: under each other, the first line of the second language in a text says which language it is (TR)
{const so=sideOf;sideOf=function(a){so(a);a.querySelectorAll('.ilc[data-lab]').forEach(x=>x.removeAttribute('data-lab'));const f=a.querySelector('.v.on .ilc');if(f)f.dataset.lab=(f.lang||'').toUpperCase();};
 document.querySelectorAll('article').forEach(a=>{const f=a.querySelector('.v.on .ilc');if(f)f.dataset.lab=(f.lang||'').toUpperCase();});}
// ÖNERİ-256/300: the position under the file name: "2 / 5 · 38 %" (Single Page: "2 / 5"); the bar at the top is a progressbar for screen readers
{let t=0;const pos=()=>{t=0;const max=document.documentElement.scrollHeight-innerHeight-innerHeight,pc=Math.round(Math.min(100,Math.max(0,scrollY/Math.max(1,max)*100)));
  const a=SP.on?SP.cur:textAt(),i=TEXTS.indexOf(a),h=byId('hpos'),P=[];if(TEXTS.length>1&&i>=0)P.push((i+1)+' / '+TEXTS.length);if(!SP.on||!P.length)P.push(pc+' %');const txt=P.join(' · ');
  if(h.textContent!==txt)h.textContent=txt;const g=byId('prog');g.setAttribute('aria-valuenow',pc);g.setAttribute('aria-valuetext',txt);};
 addEventListener('scroll',()=>{if(!t)t=requestAnimationFrame(pos);},{passive:true});addEventListener('resize',()=>{if(!t)t=requestAnimationFrame(pos);});pos();}
// ÖNERİ-257: the player shows where reading is in the text being read: "12 / 38 · −3:40" (time left only with recorded audio)
// and a thin line along its top edge; a click or tap on the line goes to that sentence.
const PU={v:null,n:-1,U:null};
function textUnits(v){if(PU.v===v&&PU.U&&PU.sd===sentDone)return PU.U;const U=[];blocksOf(v).forEach(b=>{if(b.tagName==='PRE')return;unitsOf(b).forEach((u,k)=>U.push({b,k,u}));});PU.v=v;PU.U=U;PU.sd=sentDone;return U;}
function progNow(){const x=ttsCur(),s=TS.src;if(!x||!s||s.L||!s.b||!s.b.isConnected)return null;const v=s.b.closest('.v');if(!v)return null;const U=textUnits(v);
 const i=U.findIndex(o=>o.b===s.b&&o.k===s.k);if(i<0)return null;let left=null;const A=AUD[x.lang];
 if(A&&vSel(x.lang)==='rec'){left=0;for(let j=i;j<U.length;j++){const c=A.t[U[j].u.text];if(!c){left=null;break;}left+=c[1]-c[0];}if(left!=null)left/=rateOf(x.lang);}
 return {i,n:U.length,left,v,U};}
const mmss=t=>{t=Math.round(t);return Math.floor(t/60)+':'+String(t%60).padStart(2,'0');};
{const u0=ui;ui=function(){u0();const c=byId('pCount'),f=byId('pprogf'),g=byId('pprog');if(!c)return;const q=TS.st!=='idle'&&progNow();
  document.body.classList.toggle('pmini',TS.st==='idle');                       // ÖNERİ-268: one row until reading starts
  if(!q){c.textContent='';f.style.width='0';g.hidden=true;return;}g.hidden=false;c.textContent=(q.i+1)+' / '+q.n+(q.left!=null?' · −'+mmss(q.left):'');
  f.style.width=((q.i+1)/q.n*100)+'%';g.setAttribute('aria-valuemax',q.n);g.setAttribute('aria-valuenow',q.i+1);g.setAttribute('aria-valuetext',c.textContent);};
 const progGo=(q,j)=>{j=Math.max(0,Math.min(q.n-1,j));
  const o=q.U[j],s=TS.src;s.alt=0;s.P=null;s.b=o.b;s.U=null;s.k=o.k;if(s.unit!=='all')s.rep=0;if(TS.st==='play')ttsPlay();else{if(TS.u){TS.gen++;TS.u=null;audStop();}ttsHi(ttsCur());savePos(ttsCur());ui();}};
 byId('pprog').addEventListener('click',e=>{const q=progNow();if(!q)return;const r=byId('pprog').getBoundingClientRect();progGo(q,Math.floor((e.clientX-r.left)/r.width*q.n));});
 byId('pprog').addEventListener('keydown',e=>{const q=progNow();if(!q)return;const d={ArrowLeft:-1,ArrowDown:-1,ArrowRight:1,ArrowUp:1}[e.key];
  if(d==null&&e.key!=='Home'&&e.key!=='End')return;e.preventDefault();e.stopPropagation();progGo(q,e.key==='Home'?0:e.key==='End'?q.n-1:q.i+d);});
 ui();}
// ÖNERİ-259: sleep timer (not kept: every reading starts with Off). 15 / 30 min: reading pauses at the end of the sentence read when the
// time is up; When Text Ends: it pauses when reading would go on into the next text. ▶ goes on from there.
const SLEEP={m:'0',until:0};
function sleepUi(){byId('pSleep').querySelectorAll('button').forEach(b=>b.setAttribute('aria-checked',b.dataset.m===SLEEP.m));
 byId('pSleepT').textContent=SLEEP.until?T('Pauses at {t}',{t:new Date(SLEEP.until).toLocaleTimeString(UIL,{hour:'2-digit',minute:'2-digit'})}):'';}
byId('pSleep').querySelectorAll('button').forEach(b=>b.addEventListener('click',()=>{SLEEP.m=b.dataset.m;SLEEP.until=/^\\d+$/.test(SLEEP.m)&&SLEEP.m!=='0'?Date.now()+SLEEP.m*60000:0;sleepUi();}));sleepUi();
{const a0=adv;adv=function(){const x0=ttsCur(),a=x0&&x0.el&&x0.el.closest('article');a0();if(TS.st!=='play'||SLEEP.m==='0')return;const x1=ttsCur(),b=x1&&x1.el&&x1.el.closest('article');
  if((SLEEP.until&&Date.now()>=SLEEP.until)||(SLEEP.m==='end'&&a&&b&&a!==b)){pauseSpeak();note(T('Sleep timer: reading paused.'));SLEEP.m='0';SLEEP.until=0;sleepUi();}};}
// ÖNERİ-260: the lock screen shows the app icon with the recorded audio (artwork)
{const art=byId('artwork')?.textContent.trim();if(art){const m0=audMeta;audMeta=function(x){m0(x);const ms=navigator.mediaSession;try{if(ms&&ms.metadata&&!(ms.metadata.artwork||[]).length)ms.metadata.artwork=[{src:art,sizes:'256x256',type:'image/png'}];}catch(e){}};}}
// ÖNERİ-262: body text font System or Serif (no font is embedded: New York / Iowan / Charter / Georgia of the device)
{const fs=byId('fontseg'),set=f=>{document.body.classList.toggle('serif',f==='serif');fs.querySelectorAll('button').forEach(b=>b.setAttribute('aria-checked',b.dataset.f===f));};
 fs.querySelectorAll('button').forEach(b=>b.addEventListener('click',()=>{store.set('font',b.dataset.f);keep(topAnchor(),()=>{set(b.dataset.f);document.querySelectorAll('article.sbs').forEach(align);});}));set(store.get('font')==='serif'?'serif':'sans');
 RESET.push(()=>set(store.get('font')==='serif'?'serif':'sans'));}
// ÖNERİ-269: Single Page: a clear horizontal swipe (more than 60 px across, less than 30 px up or down, no text selected) changes the text
{let x0=null,y0=0;const m=document.querySelector('main');
 m.addEventListener('touchstart',e=>{x0=e.touches.length===1?e.touches[0].clientX:null;y0=e.touches.length===1?e.touches[0].clientY:0;},{passive:true});
 m.addEventListener('touchend',e=>{if(x0==null||!SP.on)return;const t=e.changedTouches[0],dx=t.clientX-x0,dy=t.clientY-y0;x0=null;
  if(Math.abs(dx)>60&&Math.abs(dy)<30&&!String(getSelection()).trim()){const rtl=getComputedStyle(SP.cur).direction==='rtl';goText((dx<0)!==rtl?1:-1);sayText();}},{passive:true});}
onScroll();
"""
LOCALE = {x["code"]: x["locale"] for x in LANG_TABLE}
# the voices a language's list shows: its locale (English: British and American); Arabic: every Arabic voice
VLOC = {c: ([l.lower()] + (["en-us"] if c == "en" else [])) for c, l in LOCALE.items() if c != "ar"}
JS = (JS.replace("__NOVELTY__", json.dumps(sorted(NOVELTY))).replace("__KEY_OF__", json.dumps(KEY_OF))
      .replace("__LOCALE__", json.dumps(LOCALE)).replace("__VLOC__", json.dumps(VLOC)).replace("__RTL__", json.dumps(RTL))
      .replace("__ABBR__", json.dumps({x["code"]: sorted({a.lower() for a in x.get("abbr", [])}) for x in LANG_TABLE if x.get("abbr")}, ensure_ascii=False)))
CSS = CSS.replace('[lang="ar"]', RTL_SEL)               # Persian, Urdu and Pashto read right to left like Arabic
# The comments stay in this file, not in every page: they were about 44 of the 204 KB of a page without audio
CSS = re.sub(r"/\*.*?\*/", "", CSS, flags=re.S)
JS = "\n".join(l for l in JS.split("\n") if not l.lstrip().startswith("//"))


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

# the shared theme set of every tool (arayuz-tasarimi skill, web-uygulama-standartlari.md §7): 8 light and 8 dark themes; their colours
# are in the module's themes.css (theme_head)
THEME_TILES = (("original", "light", "Original"), ("ivory", "light", "Ivory"), ("paper", "light", "Paper"), ("sepia", "light", "Sepia"),
               ("parchment", "light", "Parchment"), ("green", "light", "Green"), ("fresh", "light", "Fresh"), ("blue", "light", "Blue"),
               ("night", "dark", "Night"), ("quiet", "dark", "Quiet"), ("gray", "dark", "Gray"), ("slate", "dark", "Slate"),
               ("calm", "dark", "Calm"), ("focus", "dark", "Focus"), ("ocean", "dark", "Ocean"), ("forest", "dark", "Forest"))
# The theme module (arayuz-tasarimi skill, assets/theme-editor): beside this folder as in ~/.agent-skills, in vendor/ and in the app
THEME_DIR = HERE.parent.parent / "arayuz-tasarimi" / "assets" / "theme-editor"


def theme_files():
    """themes.css, theme-editor.js and theme-editor.css of the shared theme module."""
    try:
        return {n: (THEME_DIR / n).read_text(encoding="utf-8") for n in ("themes.css", "theme-editor.js", "theme-editor.css")}
    except OSError as e:
        raise SystemExit(f"The theme module is missing: {THEME_DIR} ({e.strerror}). It comes from the arayuz-tasarimi skill.")


def theme_tokens():
    """{theme: {token: value}} of themes.css."""
    return {k: dict(re.findall(r"--([\w-]+)\s*:\s*([^;]+);", b)) for k, b in re.findall(r'\[data-theme-name="([\w-]+)"\]\s*\{([^}]*)\}', theme_files()["themes.css"])}


def theme_head():
    """The module inlined: its CSS, themes.css with this page's selector (:root[data-theme="id"]; Ivory and, on a dark device, Night
    when no theme is chosen yet) and the editor script."""
    f = theme_files()
    blocks = re.findall(r'\[data-theme-name="([\w-]+)"\]\s*\{([^}]*)\}', f["themes.css"])
    body = {k: re.sub(r"/\*.*?\*/", "", b, flags=re.S).strip() for k, b in blocks}
    css = ("".join(':root[data-theme="%s"]{%s}' % (k, body[k]) for k, _ in blocks)
           + ":root:not([data-theme]){%s}@media (prefers-color-scheme:dark){:root:not([data-theme]){%s}}" % (body["ivory"], body["night"]))
    js = re.sub(r"</(script)", r"<\\/\1", f["theme-editor.js"], flags=re.I)
    js = "\n".join(l for l in js.split("\n") if not l.lstrip().startswith("//"))     # no code comments in a page (as JS below)
    # the module's CSS in the last layer (te, after base, sizes and touch): the page's control rules do not reach into the editor;
    # the tile picture's size for this page's tiles is set in the same layer
    tile = ("#themebox .tl .te-sw{width:100%;height:22px}#themebox .tl .te-sw-c{inset:3px 5px;font-size:var(--fs-callout);padding:0 4px}"
            "#themebox .tl .te-sw-b{flex-basis:8px;height:10px}#themebox .tl .te-sw .aa{font-size:var(--fs-title3);font-weight:700;line-height:1}")
    # before the first paint: the chosen theme (the body script's rules, Ivory and Night by default) and its stored edit, so an
    # edited theme never shows its preset colours first
    first = ("<script>(function(){try{var r=document.documentElement,g=function(k){return localStorage.getItem(k)},"
             "L=['original','ivory','paper','sepia','parchment','green','fresh','blue'],D=['night','quiet','gray','slate','calm','focus','ocean','forest'],"
             "m=g('rmode')||'system',lt={classic:'ivory',light:'fresh'}[g('rlight')]||g('rlight'),dt={dark:'slate',paper:'gray'}[g('rdark')]||g('rdark');"
             "if(L.indexOf(lt)<0)lt='ivory';if(D.indexOf(dt)<0)dt='night';"
             "var d=m==='dark'||(m!=='light'&&matchMedia('(prefers-color-scheme: dark)').matches);r.dataset.theme=d?dt:lt;"
             "ThemeEditor.applyStored(r,'reading-page.themes',r.dataset.theme);}catch(e){}})();</script>")
    return "<style>@layer te{" + f["theme-editor.css"] + tile + '}</style><style id="te-themes">' + css + "</style><script>" + js + "</script>" + first


# Turkish and German theme names (web-uygulama-standartlari.md §7; Apple Books' own strings where Apple uses the name)
THEME_NAMES = {"original": ("Özgün", "Original"), "ivory": ("Fildişi", "Elfenbein"), "paper": ("Kâğıt", "Papier"), "sepia": ("Sepya", "Sepia"),
               "parchment": ("Parşömen", "Pergament"), "green": ("Yeşil", "Grün"), "fresh": ("Ferah", "Frisch"), "blue": ("Mavi", "Blau"),
               "night": ("Gece", "Nacht"), "quiet": ("Sessiz", "Leise"), "gray": ("Gri", "Grau"), "slate": ("Arduvaz", "Schiefer"),
               "calm": ("Sakin", "Ruhig"), "focus": ("Odak", "Fokus"), "ocean": ("Okyanus", "Ozean"), "forest": ("Orman", "Wald")}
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
    for en, tr, de in UI_TEXT:
        m[fill(en, "en")] = {"tr": fill(tr, "tr"), "de": fill(de, "de")}
        if en.startswith("Keys: "):
            cut = lambda s: re.sub(r"^(\S+: ).*?· S · A · ", r"\1", s)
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
    light = re.search(r"^:root\{(--c0:[^}]*)", CSS, re.M).group(1)
    dark = re.search(r"prefers-color-scheme:dark\)\{:root:not\(\[data-theme\]\)\{(--c0:[^}]*)", CSS).group(1)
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
        dark_sel = re.search(r'(:root:is\(\[data-theme="night"\][^{]*)\{', CSS).group(1)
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


def page(title, heading, toc, main, footer="", lang="en", langs=DEFAULT_LANGS, audio=""):
    """The whole page: top bar (side panel, file name and position, search, ⚙ settings), contents, text. toc and main are ready HTML.
    audio: output of reader_audio.html_of() (recorded audio and time table), else empty.
    langs: the page's languages in menu order (language keys 1, 2, 3 ... follow this order)."""
    opts = "".join(f'<option value="{l}">{LANG_NAME[l]}</option>' for l in langs)
    letters = " · ".join(key_of(l, i) for i, l in enumerate(langs))
    has_ar = any(l in RTL for l in langs) or any(f'lang="{c}"' in main for c in RTL)   # an Arabic-script tab, block or run
    ar_font = arabic_fonts(main) if has_ar else ""
    ar_row = ('<div class="row2">Arabic text size <span class="ctl"><button id="fsam" type="button" aria-label="Smaller Arabic text">A−</button>'
              '<span class="val"><input id="fsain" type="number" min="6" step="1" aria-label="Arabic text size in pixels" title="Arabic text size in px; type a value"><span class="unit">px</span></span>'
              '<button id="fsap" type="button" aria-label="Larger Arabic text">A+</button></span></div>') if has_ar else ""
    # lock-screen picture of recorded audio (Media Session artwork, ÖNERİ-260): the app icon, only in a file with audio
    art = ""
    if audio and ARTWORK.exists():
        art = '<script id="artwork" type="text/plain">data:image/png;base64,' + base64.b64encode(ARTWORK.read_bytes()).decode() + "</script>"
    # theme names have their own table (THEME_NAMES), not the interface dictionary: the theme Original is "Özgün" in Turkish while
    # the colour palette Original keeps its own name; the page writes the name of the display language (translate="no")
    # the tile picture is the theme module's swatch: page colour as the field, the panel inset with "Aa" in the text colour, a group-box stripe
    tt = theme_tokens()
    sw = lambda t: (f'<span class="te-sw" style="background:{t["paper"]}"><span class="te-sw-c" style="background:{t["side"]};color:{t["ink"]}"><span class="aa">Aa</span>'
                    f'<span class="te-sw-b" style="background:{t["code"]}"></span></span></span>')
    tiles = "".join(f'<button type="button" class="tl" role="radio" aria-checked="false" data-t="{t}" data-g="{g}">{sw(tt[t])}'
                    f'<span class="tn" translate="no" data-en="{n}" data-tr="{THEME_NAMES[t][0]}" data-de="{THEME_NAMES[t][1]}">{n}</span></button>'
                    for t, g, n in THEME_TILES)
    head = ('<!doctype html>\n<html lang="' + lang + '" data-langs="' + " ".join(langs) + '"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">\n'
            '<title>' + html.escape(title) + '</title><style>' + CSS + '</style>' + theme_head() + colors_css()
            + '<script id="colorDefaults" type="application/json">' + json.dumps(color_defaults()) + '</script><script id="colorFactory" type="application/json">' + json.dumps(color_defaults({})) + '</script>'
            + palettes_json()
            + ar_font + '<script id="ui18n" type="application/json">' + ui_json(langs) + '</script></head>\n')
    bar = ('<body>' + SPRITE + '<div id="prog" role="progressbar" aria-label="Position in the file" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"></div><header>'
           '<button id="navbtn" type="button" aria-label="Contents" aria-controls="navpanel" aria-expanded="false" title="Keeps the contents beside the text, or hides them (⌃ ⌘ S)"><svg width="20" height="16" viewBox="0 0 20 16" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><rect x="1" y="1" width="18" height="14" rx="2"/><line x1="7" y1="1" x2="7" y2="15"/></svg></button><button id="navpeek" type="button" aria-label="Peek at contents" aria-controls="navpanel" title="Shows the contents over the text (C); they close when you choose a text, click the text or move the pointer away"><svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M2.5 4.5 6 8l3.5-3.5"/></svg></button>\n'
           '<div class="ttl"><strong>' + html.escape(heading) + '</strong><span id="hpos" class="muted" aria-live="off"></span></div>\n'
           '<button id="findbtn" type="button" aria-label="Find" aria-controls="findbar" aria-expanded="false" title="Finds a word in every language of the file (/)">' + ic("search") + '</button>'
           '<button id="menubtn" type="button" aria-label="Settings" aria-expanded="false" aria-controls="tools" title="Opens general, appearance, audio and language settings">' + ic("gear") + '</button>'
           '<button id="morebtn" type="button" aria-label="More" aria-haspopup="menu" aria-expanded="false" aria-controls="moremenu" title="Opens Save as PDF, Translation Issues, Word Cards, Keyboard Shortcuts, How This Page Works and Clear This File\'s Browser Data">' + ic("ellipsis") + '</button>'
           '<div id="findbar" role="search" hidden><input id="q" type="search" placeholder="Find…" aria-label="Find" enterkeyhint="search"><span id="hits" class="muted" role="status"></span>'
           '<button id="qprev" type="button" aria-label="Previous match" title="Goes to the previous match (⇧ Enter)">' + ic("up") + '</button><button id="qnext" type="button" aria-label="Next match" title="Goes to the next match (Enter)">' + ic("down") + '</button>'
           '<button id="qx" type="button" aria-label="Close search" title="Closes the search and removes the marks (Esc)">' + ic("close") + '</button></div>\n')
    # ⋯ More (ÖNERİ-283): the commands; Save as PDF… opens its own small dialog, Translation Issues, Keyboard Shortcuts and
    # How This Page Works open in the side panel (where Contents opens)
    more = ('<div id="moremenu" role="menu" aria-label="More" hidden>'
            '<button id="mApp" type="button" role="menuitem" title="Opens this reading file in Bilingual Reader to change its languages, engines or audio; needs the app on this Mac" hidden>Open in Bilingual Reader</button>'
            '<button id="mPdf" type="button" role="menuitem" title="Sets orientation, paper size and range, then saves the PDF">Save as PDF…</button>'
            '<button id="mFlags" type="button" role="menuitem" title="Paragraphs flagged as badly translated, to copy for the AI (F flags a paragraph)"><span><span>Translation Issues</span> (<span id="flagn">0</span>)</span></button>'
            '<button id="mCards" type="button" role="menuitem" title="Look up words on the page and collect them for your word cards"><span><span>Word Cards</span> (<span id="cardn">0</span>)</span></button>'
            '<button id="empty" type="button" role="menuitem" title="Hides or shows items whose text was not collected, e.g. quizzes, exercises, discussions">Hide Empty Items</button>'
            '<button id="mKeys" type="button" role="menuitem" title="Every key of this page and what it does (?)">Keyboard Shortcuts</button>'
            '<button id="mHow" type="button" role="menuitem">How This Page Works</button><div class="msep" role="separator"></div>'
            '<button id="resetfile" type="button" role="menuitem" title="Removes everything this browser keeps for this reading file: settings, palette choice, read marks, reading position, flags, word cards, text edits and list changes. The file itself does not change">Clear This File\'s Browser Data…</button></div>\n'
            '<div id="pdf" role="dialog" aria-modal="true" aria-labelledby="pdfT" hidden><div class="phd"><h2 id="pdfT">Save as PDF</h2><button id="pdfx" class="xbtn" type="button" title="Closes (Esc)">' + ic("close") + ' <span>Close</span></button></div><div class="menu"><label>Orientation <select id="pdforient"><option value="portrait">Portrait</option><option value="landscape">Landscape</option></select></label>\n'
            '<label>Paper size <select id="pdfsize"><option value="A4">A4</option><option value="A5">A5</option></select></label>\n'
            '<label id="pdfwhatrow" title="This text: only the text you are reading (View Single Page: the text shown; Continuous Scroll: the text at the reading line), with its module and lesson headings. All texts: the whole file. Until you choose, it follows the View setting; your choice then stays for this file, also after printing and when View changes. Also used by the browser\'s own Print.">Range <select id="pdfwhat"><option value="this">This Text</option><option value="all">All Texts</option></select></label><button id="savepdf" type="button" title="Saves what you see: one language, or two. Choose “Save as PDF” in the dialog.">Save</button><button id="savenoaud" type="button" hidden title="Downloads a copy of this file without the recorded audio (much smaller). The copy reads aloud with the voices of the device. On iPad: choose “Save to Files”.">Save Copy Without Audio</button></div></div>\n')
    tabs = ('<div class="ttabs" role="tablist" aria-label="Settings">'
            + "".join(f'<button type="button" role="tab" id="tab-{k}" data-tab="{k}" aria-controls="tp-{k}" aria-selected="false">{n}</button>'
                      for k, n in (("gen", "General"), ("look", "Appearance"), ("audio", "Audio"), ("lang", "Languages"))) + '</div>\n')
    p_lang = ('<div class="tpan" id="tp-lang" role="tabpanel" aria-labelledby="tab-lang" hidden>'
              '<label class="sel" id="uirow"><span>' + ic("globe") + ' <span>Display language</span></span> <select id="uilang" title="Language of menus, buttons and messages"><option value="">Browser Language</option><option value="en">English</option><option value="tr">Türkçe</option><option value="de">Deutsch</option></select></label>'
              '<label class="sel"><span id="langlbl">Language</span> <select id="lang" title="Main language: the left column of all texts. Its letter key ({letters}) changes it; ⇧ + the letter changes the second language.">' + opts + '</select></label>\n'
              '<div class="box" id="twobox"><button id="two" class="sw" type="button" role="switch" aria-checked="false" title="Shows a second language next to or under the text (S side by side, A under each paragraph)">Two languages</button>\n'
              '<label class="sel twoon"><span id="sidelbl">Second language</span> <select id="side" title="Second language of all texts: right column, or under each paragraph on narrow screens. Keys ⇧ + {letters}; choosing the main language swaps the two.">' + opts + '<option value="">None</option></select></label>\n'
              '<label class="sel twoon">Layout <select id="lay" title="Where the second language goes (key A). Below 700 px side by side becomes \'under each paragraph\'."><option value="sbs">Side by Side</option><option value="p">Under Each Paragraph</option><option value="s">Under Each Sentence</option></select></label></div>'
              '<p class="hint gnote">The language, two-language and second-language choices are saved for this reading file; another file opens with its own language choices.</p>'
                + '</div>\n').replace("{letters}", letters)
    p_look = ('<div class="tpan" id="tp-look" role="tabpanel" aria-labelledby="tab-look" hidden>'
              '<div class="grp" id="themebox"><div class="segrow"><div class="seg" role="radiogroup" aria-label="Appearance"><button type="button" role="radio" data-mode="light">Light</button><button type="button" role="radio" data-mode="dark">Dark</button><button type="button" role="radio" data-mode="system" title="Follows the device: light by day, dark at night">System</button></div><button id="tedit" type="button" class="tedit" aria-expanded="false" aria-controls="teditor" aria-label="Edit Theme" title="Changes the page, panel and text colours of the selected theme">' + ic("pencil") + '</button></div><div class="tiles" role="radiogroup" aria-label="Theme">' + tiles + '</div></div><div id="teditor" class="grp" role="group" aria-label="Edit Theme" hidden></div>\n'
              '<label class="sel" id="viewrow">View <select id="view" title="Continuous Scroll: all texts on one page. Single Page: one text at a time; the ← → buttons and keys, swiping, the contents and N / P change the text."><option value="seamless">Continuous Scroll</option><option value="single">Single Page</option></select></label><p class="hint gnote" id="viewnote">The Continuous Scroll or Single Page choice is saved for this reading file.</p>'
              '<button id="pin" class="sw" type="button" role="switch" aria-checked="false" title="Stops the toolbar from hiding while you scroll down (H)">' + ic("pin") + ' <span>Always show toolbar</span></button>'
              '<div class="row2">Font <span class="seg3" id="fontseg" role="radiogroup" aria-label="Font"><button type="button" role="radio" data-f="sans">System</button><button type="button" role="radio" data-f="serif" style="font-family:ui-serif,\'Iowan Old Style\',Charter,Georgia,serif">Serif</button></span></div>\n'
              '<div class="row2">Text size <span class="ctl"><button id="fsm" type="button" aria-label="Smaller text">A−</button><span class="val"><input id="fsin" type="number" inputmode="numeric" min="6" step="1" aria-label="Text size in pixels" title="Text size in px; type a value"><span class="unit">px</span></span><button id="fsp" type="button" aria-label="Larger text">A+</button></span><button id="fsr" class="rst" type="button" aria-label="Reset text size" title="Back to the standard text size (17 px)" hidden>' + ic("repeat") + '</button></div>' + ar_row + '\n'
              '<div class="row2">Line spacing <span class="ctl"><button id="lsm" type="button" aria-label="Less line spacing">−</button><span class="val"><input id="lsin" type="number" inputmode="decimal" min="0.5" step="0.1" aria-label="Line spacing factor" title="Line, paragraph and list spacing together; 1 = normal"><span class="unit">×</span></span><button id="lsp" type="button" aria-label="More line spacing">+</button></span></div>\n'
              '<label class="sel swrow" title="Besides color: ✓ on chosen items, on/off on switches, item types in the contents, the matching sentence framed on click"><span>Differentiate without color</span> <input id="marks" type="checkbox" role="switch"></label>'
              '<label class="sel">Coloring <select id="col" title="Colors the same paragraph or sentence alike in every language (pastel background)"><option value="">Off</option><option value="p">Paragraphs</option><option value="s">Sentences</option></select></label>'
              '<div class="grp" id="palgrp"><span class="pgt" id="palL">Color Palettes</span><div id="palList" role="radiogroup" aria-labelledby="palL" title="A change to the selected palette is saved at once and applies to every reading file that uses it"></div><div class="palbar"><button id="palAdd" type="button" aria-label="Add palette" title="Adds a copy of the selected palette: change only what you want">' + ic("plus") + '</button><button id="palDel" type="button" aria-label="Remove palette" title="Removes the selected palette after asking">' + ic("minus") + '</button><button id="palMore" type="button" aria-label="More" aria-haspopup="menu" aria-expanded="false" aria-controls="palMenu" title="Duplicates or renames the selected palette">' + ic("ellipsis") + '</button><div id="palMenu" role="menu" aria-label="More" hidden><button id="palDup" type="button" role="menuitem">Duplicate Palette</button><button id="palRen" type="button" role="menuitem">Rename…</button></div></div></div>'
              '<details id="palbox" class="box"><summary title="Changes the sentence and paragraph colors and the read-aloud highlight of the selected palette; a change is saved in it at once">Edit Colors</summary><div class="palin"><div class="seg2" id="palmode" role="radiogroup" aria-label="Palette"><button type="button" role="radio" data-k="light">Light Appearance</button><button type="button" role="radio" data-k="dark">Dark Appearance</button></div><div class="sws" id="sws" title="Drag a number to change the order (Alt+← → on a color). A switched-off color keeps its place and is skipped."></div>'
                            '<div id="pHi"><span class="pgt">Read-Aloud Highlight</span><label class="sel">Background color <input id="hiFill" type="color"></label><label class="sel">Opacity <span class="opr"><input id="hiOp" type="range" min="10" max="100" step="5" aria-label="Background opacity in percent"><output id="hiOpV" for="hiOp"></output></span></label><label class="sel">Border color <input id="hiFrame" type="color"></label><label class="sel">Border width <select id="hiW"><option value="1">1 px</option><option value="2">2 px</option><option value="3">3 px</option><option value="4">4 px</option></select></label><label class="sel">Border style <select id="hiS"><option value="solid">Solid</option><option value="dashed">Dashed</option><option value="dotted">Dotted</option><option value="none">None</option></select></label><label class="sel" title="Automatic: dark text on a light highlight, light text on a dark one (contrast at least 7:1)">Text color <select id="hiT"><option value="auto">Automatic</option><option value="custom">Custom</option></select></label><input id="hiTc" type="color" aria-label="Custom text color" hidden><label class="sel" title="How the highlight appears on the next sentence; only the sentence read moves, never when the device asks for reduced motion">Animation <select id="hiAn"><option value="fade">Fade In</option><option value="pulse">Pulse Once</option><option value="sweep">Underline Sweep</option><option value="wipe">Wipe</option><option value="glow">Glow</option><option value="none">None</option></select></label>'
              '</div></div></details><p class="hint gnote">The palette you choose is saved for this reading file; changing a palette\'s colors applies to every reading file.</p>'
                + '</div>\n')
    p_audio = ('<div class="tpan" id="tp-audio" role="tabpanel" aria-labelledby="tab-audio" hidden>'
               '<button id="tts" class="sw" type="button" role="switch" aria-checked="false" title="Reads a clicked sentence aloud and shows a player at the bottom. ▶ goes on after a pause; after Stop it starts at the reading line. R reads from the reading line to the end (with text selected: the selection), Alt+click from that sentence, Space bar plays / pauses while reading, Esc stops. Uses the voices of this device.">' + ic("speaker") + ' <span>Read aloud</span></button>'
               '<div class="pset" id="pset"><div class="pgrp pgv"><label><span id="pVoiceL">Voice</span> <select id="pVoice" aria-label="Voice"></select></label><button id="pVreset" class="sb" type="button" aria-label="Reload the voice list" title="Reloads the voice list and brings back voices hidden after failing twice">↺</button></div>'
               '<div class="pgrp"><label class="swrow" title="On: reading goes on to the end of the text. Off: a click reads only that sentence or paragraph."><span>Continuous reading</span> <input id="pContin" type="checkbox" role="switch"></label><label class="swrow" title="Each sentence is read in the column where reading started, then in the other column (needs a second language). X swaps the order."><span>Both languages</span> <input id="pBoth" type="checkbox" role="switch"></label><label class="swrow" id="pDocRow" title="View Single Page: reading goes on into the next sections up to the end of the document. Off: it stops at the end of the section shown."><span>Read to the end of the document</span> <input id="pDocEnd" type="checkbox" role="switch"></label></div>'
               '<div class="pgrp"><label class="swrow" title="Silence after each sentence, also between repeats (off: no pause)"><span>Pause between sentences</span> <input id="pGapOn" type="checkbox" role="switch"></label><span class="pg" id="pGapC"><button id="pGapM" class="sb" type="button" aria-label="Shorter pause" title="Shortens the pause by 0.1 s">−</button><input id="pGapR" type="range" min="0.3" max="5" step="0.1" aria-label="Pause in seconds" title="Silence between sentences in total, 0.3–5 s (type a longer pause in the box)"><button id="pGapP" class="sb" type="button" aria-label="Longer pause" title="Lengthens the pause by 0.1 s">+</button><span class="val"><input id="pGapN" class="num" type="number" min="0.3" step="any" aria-label="Pause value in seconds" title="Silence between sentences in seconds, at least 0.3"><span class="unit">s</span></span></span></div>'
               '<div class="pgrp"><label class="swrow" title="Read again: a clicked sentence or paragraph, a selection; with Continuous reading each sentence (or paragraph) before moving on. The number is how many extra times (1 = read twice)."><span>Repeat</span> <input id="pRepOn" type="checkbox" role="switch"></label><span class="pg" id="pRepC"><button id="pRepM" class="sb" type="button" aria-label="Fewer repeats" title="Reads each part one time less">−</button><span class="val"><input id="pRepN" class="num" type="number" min="1" step="1" aria-label="Extra times" title="How many extra times (at least 1; 1 = read twice)"><span class="unit">×</span></span><button id="pRepP" class="sb" type="button" aria-label="More repeats" title="Reads each part one time more">+</button></span><label hidden><input id="pRepAll" type="checkbox"> Whole reading</label><div class="seg2" id="pRepU" role="radiogroup" aria-label="What is repeated" hidden><button type="button" role="radio" data-u="0" title="Each sentence is read again before moving on">Each Sentence</button><button type="button" role="radio" data-u="1" title="Reads to the end, then starts again from the same point">Start to End</button></div></div>'
               '<div class="pgrp"><span class="pgt">Sleep Timer</span><div class="seg2 seg4" id="pSleep" role="radiogroup" aria-label="Sleep timer"><button type="button" role="radio" data-m="0" title="Reading does not stop by itself">Off</button><button type="button" role="radio" data-m="15" title="Reading pauses after 15 minutes, at the end of a sentence; ▶ goes on from there">15 min</button><button type="button" role="radio" data-m="30" title="Reading pauses after 30 minutes, at the end of a sentence; ▶ goes on from there">30 min</button><button type="button" role="radio" data-m="end" title="Reading pauses at the end of the text being read; ▶ goes on with the next text">End of Text</button></div><span id="pSleepT" class="muted" role="status"></span></div></div>'
                + '</div>\n')
    p_gen = ('<div class="tpan" id="tp-gen" role="tabpanel" aria-labelledby="tab-gen" hidden>'
             '<div class="kbox" role="group" aria-labelledby="keysL"><label class="sel swrow" title="Letters and number keys as shortcuts (S, A, N, P, R, F, C, H, language keys). Off: only keys with Ctrl, ⌘ or arrows work; a screen reader or speech input then never triggers them."><span id="keysL">Single-key shortcuts</span> <input id="keys" type="checkbox" role="switch" aria-describedby="keyshint"></label><p class="hint" id="keyshint">Turn off single-key shortcuts so that speech input and screen readers do not trigger them by accident</p></div>'
             '<label class="sel" id="wshowrow" hidden><span>Show meaning</span> <select id="wshow" title="How the meaning of a word in bolder type opens: when the pointer rests on it, when it rests on it with ⌥ (Alt) held, or with a double-click. On a touch screen: a double tap. Kept in this browser; the file brings the app\'s choice as the default."><option value="hover">Hover</option><option value="alt">Hover with ⌥</option><option value="dblclick">Double-Click</option></select></label>'
             '<label class="sel"><span>Notices</span> <select id="notices" title="How long the short notices at the bottom stay: Standard (4 seconds and a little more for each word, at most 10), Longer (twice as long) or Until Closed (until you click ✕)"><option value="standard">Standard</option><option value="longer">Longer</option><option value="closed">Until Closed</option></select></label>'
             '<label class="sel" id="wposrow" hidden><span>Word box position</span> <select id="wpos" title="Where the box with a word\'s meaning opens. Auto: under the sentence (above it when there is no room), so the sentence stays readable. Kept in this browser; the file brings the app\'s choice as the default."><option value="auto">Auto</option><option value="below">Below the Word</option><option value="above">Above the Word</option></select></label>'
             '<button id="resetall" type="button" title="Every setting of the reading files in this browser back to its default, also the palette chosen. Your palettes, read marks, flags and the reading position stay">Reset All Settings…</button></div>\n')
    tools = ('<div id="tools" role="dialog" aria-labelledby="toolsT"><div class="phd"><h2 id="toolsT">Settings</h2><button id="setinfo" type="button" aria-haspopup="dialog" aria-expanded="false" aria-controls="setibox" aria-label="About this tab" title="Where the settings on this tab apply">' + ic("info") + '</button><button id="toolsx" class="xbtn" type="button" title="Closes the settings (Esc)">' + ic("close") + ' <span>Close</span></button>' + tabs + '</div>'
             + p_gen + p_look + p_audio + p_lang + '<div id="setibox" role="dialog" aria-labelledby="setiboxT" hidden><div class="ibhd"><h3 id="setiboxT" tabindex="-1"></h3>'
             '<button id="setiboxx" type="button" aria-label="Close" title="Closes (Esc)">' + ic("close") + '</button></div><div id="setiboxB"></div></div></div>' + more + '</header>\n')
    player = ('<div id="player" role="region" aria-label="Read aloud player"><div id="pprog" role="slider" tabindex="0" aria-label="Position in the text" aria-valuemin="1" title="Goes to a sentence: click or tap on the line"><span id="pprogf"></span></div><div class="pr"><span class="tp">'
              '<button id="pPrev" class="tb" type="button" aria-label="Previous sentence" title="Goes back one sentence (←); ↑ goes back one paragraph">' + ic("prev") + '</button>'
              '<button id="pPlay" class="tb" type="button" aria-label="Play" title="Play / pause (Space bar while reading). After a pause, play goes on where it stopped, even after scrolling (a device voice repeats that sentence from its start). After Stop, or nothing read yet: from the sentence at the reading line. Key R reads from the reading line, Alt+click from a sentence.">' + ic("play") + '</button>'
              '<span id="pEnd" class="pend" hidden><span id="pEndT"></span> <button id="pAgain" type="button">' + ic("repeat") + ' <span>Read Again</span></button></span>'
              '<button id="pOther" class="tb" type="button" aria-label="Read the other column" title="Goes on reading in the other column (the other language) from the same sentence; while stopped, moves the reading place (X)">' + ic("swap") + '<span class="pol"></span></button>'
              '<button id="pNext" class="tb" type="button" aria-label="Next sentence" title="Goes forward one sentence (→); ↓ goes forward one paragraph">' + ic("next") + '</button>'
              '<button id="pStop" class="tb" type="button" aria-label="Stop" title="Stops reading; the next ▶ starts at the reading line (Esc)">' + ic("stop") + '</button>'
              '<button id="pFlag" class="tb" type="button" aria-label="Flag translation" title="Flags the sentence being read as badly translated; again to remove">⚑\uFE0E</button>'
              '<button id="pRep" type="button" hidden title="Repeat is on: repeats done / repeats set. Click for the repeat settings">' + ic("repeat") + '<span class="prn"></span></button>'
              '<button id="pFollow" type="button" hidden title="Scrolls the page along with the sentence being read again">Follow</button><button id="pSel" type="button" hidden title="Reads the selected text aloud (R)">Speak Selection</button><button id="pErr" type="button" hidden title="Last read-aloud error (click to clear)"></button>'
              '<span id="pCount" class="pcount" aria-live="off"></span></span>'
              '<span class="rtg"><span class="rate"><span>Speed</span><button id="pRateM" class="sb" type="button" aria-label="Slower" title="Lowers the speed by 0.1 (key <)">−</button><input id="pRate" type="range" min="0.1" max="4" step="0.05" aria-label="Speed" title="Speech speed for this language, 0.1–4 (type a larger value in the box; keys < / >)"><button id="pRateP" class="sb" type="button" aria-label="Faster" title="Raises the speed by 0.1 (key >)">+</button><span class="val"><input id="pRateN" type="number" inputmode="decimal" min="0.01" step="any" aria-label="Speed value" title="Speech speed for this language; any value above 0 (browsers read at most about ×10)"><span class="unit">×</span></span></span>'
              '<button id="pSet" class="tb" type="button" aria-expanded="false" aria-controls="tools" aria-label="Audio settings" title="Opens voice, continuous reading, pause, repeat and sleep timer settings">' + ic("gear") + '</button></span></div></div>')
    body = ('<a id="skip" class="skip" href="#main">Skip to Text</a><div id="scrim" aria-hidden="true"></div><div class="wrap"><nav id="navpanel" aria-labelledby="navT"><div class="phd"><h2 id="navT">Contents</h2><button id="foldall" type="button" hidden title="Collapses or expands every section">Collapse All</button><span class="phb"><button id="navback" type="button" hidden title="Back to the contents">‹ <span>Contents</span></button><button id="navkeep" type="button" aria-pressed="false" aria-label="Keep sidebar open" title="Keep Sidebar Open: the contents stay beside the text (⌃ ⌘ S)">' + ic("pin") + '</button><button id="navx" class="xbtn" type="button" title="Closes the contents panel (key C)">' + ic("close") + ' <span>Close</span></button></span></div><ol id="toc">' + toc + '</ol>'
            '<section id="sv-flags" class="sv" hidden><p class="muted">Paragraphs flagged as badly translated in this file. Copy them and paste them to the AI to fix; a flag clears itself when the text changes.</p>'
            '<div class="lv"><button id="review" class="sw" type="button" role="switch" aria-checked="false" title="On: a click or tap on a sentence flags it instead of reading it aloud; ⚑ in the player flags the sentence being read">Check translations</button>'
            '<button id="flagtext" type="button" title="Flags every paragraph of the text on screen">Flag This Text</button><button id="flagall" type="button" title="Flags every paragraph of the document">Flag All</button></div>'
            '<div class="lv"><button id="flag" type="button" title="Marks the selected paragraph, or the one at the reading line, as badly translated; again to remove (F)">Flag Translation</button>'
            '<button id="flagcopy" type="button" title="Copies every flagged paragraph in all languages; paste it to the AI to fix">Copy Flagged (0)</button><button id="flagclear" type="button">Remove All Flags</button></div>'
            '<div class="lv"><button id="flagapp" type="button" title="Opens Bilingual Reader on this Mac with the flagged paragraphs to translate them again; needs the app on this Mac">Retranslate in Bilingual Reader</button>'
            '<button id="flagsave" type="button" title="Saves a copy of this file with its flags inside; open it in Bilingual Reader on any Mac to translate them again">Save Copy with Flags…</button>'
            '<button id="checkapp" type="button" title="Opens Bilingual Reader on this Mac: a second engine checks the flagged paragraphs (nothing flagged: the whole file) and what it reports is translated again">Check in Bilingual Reader</button></div><ol id="flaglist"></ol>'
            '<details id="ckinfo" hidden><summary>Second-Engine Check</summary><p id="cksum" class="muted"></p><ol id="cklist"></ol></details>'
            '<h3 class="svh" data-ui>Edit Text</h3><p class="muted">Correct the original text: with Edit text on, a click on a sentence opens it; ⌘ click or ⇧ click (a tap on a touch screen) selects several to delete or merge at once. Bilingual Reader translates and voices only the changed sentences again.</p>'
            '<div class="lv"><button id="edit" class="sw" type="button" role="switch" aria-checked="false" title="On: a click on a sentence of the original language opens it for editing">Edit text</button></div><p id="edcount" class="muted"></p>'
            '<div class="lv"><button id="edapp" type="button" title="Opens Bilingual Reader on this Mac with the changes; it makes a new reading file">Apply in Bilingual Reader</button>'
            '<button id="edsave" type="button" title="Saves a copy of this file with the changes inside; open it in Bilingual Reader on any Mac to apply them">Save Copy with Changes…</button><button id="edclear" type="button">Discard Changes</button></div></section>'
            '<section id="sv-cards" class="sv" hidden><p class="muted">With Look up words on, a double-click or double-tap on a word shows its meaning, its sentence and the translation of that sentence. Add it to your word cards: Bilingual Reader writes complete cards into your word list (the list Kelime Kartı opens); without the app, copy the list for an AI.</p>'
            '<div class="lv"><button id="lookup" class="sw" type="button" role="switch" aria-checked="false" title="On: a double-click or double-tap on a word shows its meaning in context; a single click still reads aloud">Look up words</button></div>'
            '<ol id="cardlist"></ol><div class="lv"><button id="cardapp" type="button" title="Opens Bilingual Reader on this Mac: an AI engine writes a card for each word into your word list">Add to Word Cards in Bilingual Reader</button>'
            '<button id="cardcopy" type="button" title="Copies the words with their sentences, to paste into an AI chat that writes the cards">Copy for an AI</button><button id="cardclear" type="button">Clear List</button></div></section>'
            '<section id="sv-keys" class="sv" hidden><div id="keylist"></div></section><section id="sv-how" class="sv" hidden><div id="howlist"></div></section></nav><main id="main" tabindex="-1">' + main + '\n'
            + footer + '\n</main></div><div id="note" role="status" aria-live="polite"><span id="notet"></span><button id="notex" type="button" aria-label="Close" title="Close"><svg width="10" height="10" viewBox="0 0 10 10" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M1 1l8 8M9 1l-8 8"/></svg></button></div>'
            '<dialog id="edbox" aria-labelledby="edT"><h2 id="edT">Edit Sentence</h2><textarea id="edtext" rows="4" aria-labelledby="edT"></textarea>'
            '<ol id="edlist"></ol><p class="muted edone">Split at Cursor makes two sentences where the cursor is (a period is added when the first part has no end mark).</p>'
            '<div class="lv edmany"><button id="eddelall" type="button">Delete Selected</button><button id="edmergeall" type="button" title="Joins the selected sentences of one paragraph that follow each other">Merge Selected</button><button id="edcancel2" type="button">Cancel</button></div>'
            '<div class="lv edone"><button id="edok" type="button">Save</button>'
            '<button id="edsplit" type="button">Split at Cursor</button><button id="edmerge" type="button">Merge with Next</button><button id="eddel" type="button">Delete Sentence</button>'
            '<button id="edcancel" type="button">Cancel</button></div></dialog>'
            '<div id="wtip" role="status" hidden><span></span> <button id="wtipx" type="button">OK</button></div>'
            '<div id="wpop" role="dialog" aria-labelledby="wpopW" tabindex="-1" hidden><button id="wclose" class="wx" type="button" aria-label="Close">×</button><div class="wpin">'
            '<p class="wph"><b id="wpopW"></b><span id="wpopM"></span></p><p id="wpopS"></p><p id="wpopT"></p><p id="wpopX" class="wex" hidden></p><div class="lv"><button id="wadd" type="button">Add to Word Cards</button></div></div></div>'
            '<div id="edsel" hidden role="status"><span id="edseln"></span><button id="edselgo" type="button">Edit Selected…</button><button id="edselx" type="button">Clear Selection</button></div>')
    return head + bar + tools + body + player + audio + art + '<script>' + JS + '</script></body></html>'
