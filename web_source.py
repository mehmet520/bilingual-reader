# web_source.py - a web page as the source of a reading file: its main text, extracted with trafilatura (Apache-2.0;
# Settings > Components installs it into the app's tools folder like yt-dlp). Title, headings and lists stay; menus,
# adverts, footers and comments go. A list or topic page (headlines and teasers, no one article) gives its blocks in page
# order. Interface crumbs (a donation banner, slide and share controls) are removed before and after extraction
# (preclean, decrumb); a language model can remove more (ai_clean, optional). An MSN article (msn.com/.../ar-<id>, its
# page is built by JavaScript) is read from the JSON its page loads. A page
# that gives very little text (login, paywall, a page built by JavaScript) is an error that tells the user what to do.
# One request that names the app as its User-Agent (no personal data).
#   is_web(text) -> the URL or None          fetch(url) -> {"title", "author", "date", "site", "url", "markdown", "words"}
import json, os, re, unicodedata, urllib.error, urllib.parse, urllib.request

URL = re.compile(r"^\s*(https?://[^\s<>\"]+)\s*$", re.I)
def _version():
    """The app's version (Contents/Info.plist, two folders above Contents/Resources/scripts); "dev" outside the app"""
    import plistlib
    try:
        with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "Info.plist"), "rb") as f:
            return plistlib.load(f).get("CFBundleShortVersionString") or "dev"
    except (OSError, ValueError):
        return "dev"


# The app names itself (Wikimedia's User-Agent policy; RFC 9110 product token: no space, so "Bilingual-Reader")
UA = "Bilingual-Reader/%s (+https://github.com/mehmet520/bilingual-reader)" % _version()
MIN_WORDS = 80                                   # fewer: not the article (measured on login and JavaScript-only pages)
MAX_BYTES = 15 * 1024 * 1024
MSN = re.compile(r"^https?://(?:www\.)?msn\.com/([a-z]{2}-[a-z]{2})/.*?/ar-([A-Za-z0-9]+)", re.I)


def is_web(text):
    """A single http(s) link that is not YouTube (youtube_source handles those)"""
    if not text or len(text) > 2000:
        return None
    m = URL.match(text)
    if not m:
        return None
    import youtube_source
    return None if youtube_source.is_youtube(m.group(1)) else m.group(1)


def normalize(url):
    """A link as typed or copied (letters like ä, maybe decomposed: a + U+0308) -> one an HTTP request can carry"""
    u = unicodedata.normalize("NFC", url.strip())
    p = urllib.parse.urlsplit(u)
    host = p.netloc
    if not host.isascii():
        host = ".".join(x.encode("idna").decode() if not x.isascii() else x for x in host.split("."))
    q = lambda s, safe: urllib.parse.quote(s, safe=safe + "%")
    return urllib.parse.urlunsplit((p.scheme, host, q(p.path, "/:@!$&'()*+,;=~"), q(p.query, "=&/:?@!$'()*+,;~"),
                                    q(p.fragment, "=&/:?@!$'()*+,;~#")))


class TooShort(RuntimeError):
    pass


class Refused(RuntimeError):
    """The site answered 401/403/429/451: it lets only browsers in (bot protection, a rate limit, a login)"""


def _get(url, accept, timeout=30):
    req = urllib.request.Request(normalize(url), headers={"User-Agent": UA, "Accept": accept,
                                                          "Accept-Language": "de,tr;q=0.9,en;q=0.8"})
    try:
        r = urllib.request.urlopen(req, timeout=timeout)
    except urllib.error.HTTPError as e:
        if e.code in (401, 403, 429, 451):
            raise Refused(e.code)
        raise
    with r:
        return r.read(MAX_BYTES + 1)[:MAX_BYTES], r.headers.get("Content-Type", ""), r.geturl()


def download(url, timeout=30):
    data, ctype, final = _get(url, "text/html,application/xhtml+xml", timeout)
    if "html" not in ctype and not data.lstrip()[:200].lower().startswith((b"<!doctype html", b"<html")):
        raise RuntimeError("not a web page (%s)" % (ctype or "unknown type"))
    return data, final


def _markdown(html, url, precision=False):
    import trafilatura
    md = trafilatura.extract(html, url=url, output_format="markdown", include_comments=False, include_tables=True,
                             include_links=False, include_images=False, include_formatting=True, favor_recall=not precision,
                             favor_precision=precision, deduplicate=True) or ""
    return tidy(re.sub(r"\n{3,}", "\n\n", md).strip())


def tidy(md):
    """trafilatura's Markdown as the reading file's blocks expect it: a list item whose text stands on the next, indented
    lines (a gallery's captions: "- " then tab-indented text) gets its text on its own line, and tab indentation outside code
    goes; otherwise the translation has other blocks than the source (measured: Klexikon pages, 20.12.2026)."""
    out, code, lines = [], False, md.split("\n")
    i = 0
    while i < len(lines):
        line = lines[i]
        if line.strip().startswith("```"):
            code = not code
        if not code:
            m = re.match(r"^(\s*(?:[-*+]|\d{1,3}[.)]))\s*$", line)
            if m:                                           # an empty list marker: its text is on the next lines
                j = i + 1
                while j < len(lines) and not lines[j].strip():
                    j += 1
                if j < len(lines) and re.match(r"^[ \t]+\S", lines[j]):
                    out.append(m.group(1).strip() + " " + lines[j].strip()); i = j + 1; continue
                i += 1; continue                            # a marker with nothing after it: dropped
            if line.startswith("\t"):
                line = line.lstrip("\t")
            line = re.sub(r"^(\s*[-*+]\s+)#{1,6}\s+", r"\1", line)   # "- ### Term …" (a glossary's heading in a list item): no raw marks
        if not code:
            # Wikipedia's [1], <sup>[2]</sup>: not part of the sentence (inline `code` keeps its brackets)
            line = "`".join(FOOTNOTE.sub("", p) if n % 2 == 0 else p for n, p in enumerate(line.split("`")))
        out.append(line); i += 1
    return re.sub(r"\n{3,}", "\n\n", "\n".join(out)).strip()


# A footnote marker after a word or sentence (Wikipedia: "<sup>[1]</sup>", "[12]", "[A 3]", "[Anm. 2]"); it would be read
# aloud, translated and shown as raw HTML (measured: de.wikipedia.org Quantenverschränkung, 24.12.2026)
FOOTNOTE = re.compile(r"\s*<sup>\s*\\?\[[^\]<]{1,12}\\?\]\s*</sup>|(?<=[\w.,;:!?)\"»“])\\?\[(?:\d{1,3}|[a-zA-Z]|[A-Z][a-z]{0,5}\.? ?\d{1,3})\\?\]")


def count(md):
    return len(re.findall(r"\w+", md))


# Cleaning. Crumbs are bits of a page's interface that trafilatura can take for text: a donation banner ("Spende",
# "PayPal", "5 €10 €20 €"), slide controls ("previous-slide next-slide", "Slide 3 of 8"), share and newsletter buttons.
# (1) Before extraction, containers whose id or class names them as not the article (NOISE, a whole word of the id or
# class) are removed, unless they hold the h1, an <article> or the <main>, or most of the page's text. Measured on the
# Wikipedia donation banner (div#wmde-banner-app, div#centralNotice.cn-fundraising) and 18 sites of 12 kinds.
# (2) After extraction, the Markdown loses crumbs (decrumb): a paragraph without letters or digits, a paragraph of one or
# two words without sentence punctuation, a list of such items that repeat, a run of three or more short paragraphs
# (five words or fewer) without sentence punctuation. Headings, tables, quotes and code are kept. A list or topic page
# (blocks()) is not filtered: its headlines are short paragraphs without a full stop.
NOISE = {"centralnotice", "sitenotice", "fundraising", "donation", "donations", "donate", "cookie", "cookies", "consent",
         "gdpr"}                                   # never the article: removed even when they hold an h1 (a cookie dialog's title)
NOISE_WEAK = {"newsletter", "share", "sharing", "shariff", "social", "carousel", "slider", "slideshow", "banner"}
KEEP = './/article|.//main|.//*[@role="main"]'


def preclean(html):
    """-> (html, [description of each removed container]); html unchanged (the same bytes) when nothing is removed"""
    from lxml import html as LH
    try:
        import trafilatura.utils
        text = trafilatura.utils.decode_file(html) if isinstance(html, bytes) else html
        doc = LH.document_fromstring(re.sub(r"^\s*<\?xml[^>]*\?>", "", text))
    except Exception:
        return html, []
    body = doc.find("body")
    total = len(body.text_content().split()) if body is not None else 0
    removed, gone = [], set()
    for el in list(doc.iter()):
        if not isinstance(el.tag, str) or el.tag in ("html", "head", "body", "main", "article"):
            continue
        if any(id(a) in gone for a in el.iterancestors()):          # inside a container removed already
            continue
        names = (el.get("id") or "") + " " + (el.get("class") or "")
        tokens = set(re.split(r"[\s_-]+", names.lower()))
        hit = (NOISE | NOISE_WEAK) & tokens
        if not hit or el.xpath(KEEP) or (not NOISE & tokens and el.xpath(".//h1")):
            continue
        words = len(el.text_content().split())
        if total and words > total / 2:
            continue
        removed.append("%s#%s.%s [%s] %d words" % (el.tag, el.get("id") or "", ".".join((el.get("class") or "").split())[:60],
                                                   ",".join(sorted(hit)), words))
        gone.add(id(el))
        el.drop_tree()
    if not removed:
        return html, []
    return LH.tostring(doc, encoding="unicode"), removed


SENTENCE = re.compile(r"[.!?:;…]")
LIST_ITEM = re.compile(r"^\s*(?:[-*+]|\d{1,3}[.)])\s+")
EMPHASIS = re.compile(r"^(\*\*?|__?)[^*_]+\1$")           # a whole paragraph in bold or italics: a heading in disguise


def _crumb_words(t):
    """The paragraph's words if it has no sentence punctuation, else None"""
    t = re.sub(r"[*_`]", "", t).strip()
    return None if SENTENCE.search(t) else t.split()


def decrumb(md):
    """-> (md without crumbs, [dropped text])"""
    b = md.split("\n\n")
    kind, fence = [], False
    for x in b:
        s = x.strip()
        if fence or s.startswith(("```", "~~~")):
            kind.append("code")
            if (s.count("```") + s.count("~~~")) % 2:
                fence = not fence
        elif not s:
            kind.append("empty")
        elif s.startswith(("#", "|", ">", "<")):
            kind.append("keep")
        elif all(LIST_ITEM.match(l) for l in s.splitlines()):
            kind.append("list")
        else:
            kind.append("para")
    drop = set()
    short = []                                       # indexes of short paragraphs without sentence punctuation (runs)
    for i, (x, k) in enumerate(zip(b, kind)):
        s = x.strip()
        if k == "para":
            w = _crumb_words(s)
            if not re.search(r"\w", s):
                drop.add(i)
            elif w is not None and len(w) <= 2 and not EMPHASIS.match(s):
                drop.add(i)
            if w is not None and len(w) <= 5 and not EMPHASIS.match(s):
                short.append(i); continue
        elif k == "list":
            items = [LIST_ITEM.sub("", l).strip() for l in s.splitlines()]
            ws = [_crumb_words(t) for t in items]
            if all(w is not None and len(w) <= 2 for w in ws) and len(set(items)) <= len(items) / 2:
                drop.add(i)
        elif k == "empty":
            continue
        if len(short) >= 3:
            drop.update(short)
        short = []
    if len(short) >= 3:
        drop.update(short)
    if not drop:
        return md, []
    return "\n\n".join(x for i, x in enumerate(b) if i not in drop).strip(), [b[i].strip() for i in sorted(drop)]


BOILER = ('//script|//style|//noscript|//template|//nav|//header|//footer|//aside|//form|//button|//select|//dialog'
          '|//video|//audio|//iframe|//object|//a[starts-with(@href, "#")]'
          '|//*[@role="navigation" or @role="banner" or @role="contentinfo" or @role="dialog" or @aria-hidden="true" or @hidden]')
BLOCK = ("h1", "h2", "h3", "h4", "h5", "h6", "p", "li")
SHARE = re.compile(r"^(?:(?:per|via|auf|bei|mit) \S+(?: \S+)? teilen|share (?:on|via|by) \S+|teilen|share)\b", re.I)  # a share link


def blocks(html):
    """A list or topic page (no one article): its headings, teasers and list items in page order, each once, without
    menus, header, footer and forms. -> Markdown ("" when the page has no such blocks)"""
    from lxml import html as LH
    try:
        doc = LH.fromstring(html)
    except Exception:
        return ""
    for x in doc.xpath(BOILER):
        if x.getparent() is not None:
            x.drop_tree()
    root = (doc.xpath("//main") or doc.xpath("//body") or [doc])[0]
    items, seen = [], set()
    for el in root.iter(*BLOCK):
        if any(a.tag in BLOCK for a in el.iterancestors()):        # inside another block: its text is there already
            continue
        if el.tag == "li" and any(d.tag in BLOCK for d in el.iterdescendants()):
            continue                                                # a teaser in a list item: its heading and text come one by one
        t = " ".join(el.text_content().split())
        head = el.tag[0] == "h"
        if not t or t in seen or (not head and len(t.split()) < 4) or SHARE.match(t):
            continue
        seen.add(t)
        items.append((int(el.tag[1]) if head else 9, t))
    out = []
    for i, (lv, t) in enumerate(items):
        if lv <= 2:                                                 # a section heading: only with something under it
            if i + 1 < len(items) and items[i + 1][0] > 2:
                out.append("## " + t)
        else:
            out.append(t)                                           # a headline or teaser: a paragraph of its own
    return "\n\n".join(out)


def _is_article(html):
    return bool(re.search(rb'<meta[^>]+property=["\']og:type["\'][^>]+content=["\']article', html[:300000], re.I))


def _is_list(html):
    """A list or topic page: many headlines (8 or more h2-h6) and hardly any running text (fewer than 3 paragraphs of 20
    words or more). Measured: dw.com/de/themen/s-9077 (24 headlines, no such paragraph); articles, blogs and Wikipedia have many."""
    heads = len(re.findall(rb"<h[2-6][\s>]", html, re.I))
    if heads < 8:
        return False
    paras = re.findall(rb"<p[\s>](.*?)</p>", html, re.I | re.S)
    return sum(1 for x in paras if len(re.sub(rb"<[^>]+>", b" ", x).split()) >= 20) < 3


def extract(html, url):
    """-> dict as fetch() (also "dropped": the crumbs removed, "containers": the containers removed before extraction);
    raises TooShort when the main text is too short. A page that is not an article (og:type) and gives too little main
    text: its blocks in page order (a list or topic page) when they give at least half as many words as the main text
    (spiegel.de's front page: blocks 107 words, main text 592). trafilatura with favor_recall: favor_precision lost real text
    (a DW article's lead, the output examples between the code blocks of docs.python.org, all of a bundesregierung.de
    page); crumbs go by preclean() and decrumb() instead. favor_precision only tells whether there is an article: when it
    finds none (fewer than MIN_WORDS words) on a page that is not an article, the page's blocks are taken if they give
    more (a Hacker News thread: recall 581 words one per line, blocks 2423, the comments)."""
    import trafilatura
    if isinstance(html, str):
        html = html.encode("utf-8")
    clean, containers = preclean(html)
    md = _markdown(clean, url)
    article = _is_article(html)
    b = None
    if not article and count(_markdown(clean, url, precision=True)) < MIN_WORDS:
        b = blocks(html)                                  # precision finds no article: a thread or a list may be blocks
        md = b if count(b) >= MIN_WORDS and count(b) > count(md) else md
    if md == b:
        dropped = []
    else:
        md, dropped = decrumb(md)
    meta = trafilatura.extract_metadata(html, default_url=url)
    get = lambda k: (getattr(meta, k, None) or "") if meta else ""
    words = count(md)
    if md != b and not article and (words < MIN_WORDS or _is_list(html)):
        b = blocks(html)
        if count(b) >= MIN_WORDS and count(b) >= words / 2:
            md, words, dropped = b, count(b), []
    info = {"title": (get("title") or "").strip(), "author": get("author"), "date": get("date"), "site": get("sitename"),
            "url": url, "markdown": md, "words": words, "dropped": dropped, "containers": containers}
    if words < MIN_WORDS:
        raise TooShort(words)
    return info



# Optional cleaning by a language model (worker flag --clean-web): the model gets the page's title and its numbered
# paragraphs and answers only which ones do not belong to the article ({"drop": ["3", "7"]}): a donation or newsletter
# appeal, a cookie notice, slide or share controls. It cannot write text: the paragraphs it names are removed, nothing
# else changes. A reply without that JSON, an engine error, or a reply that would remove more than MAX_AI_DROP of the
# words or leave fewer than MIN_WORDS changes nothing (the next engine in the chain is asked; when none answers, a
# warning). Like boundaries.py: the engines in the chain's order, Apple (no free prompt) is skipped. MAX_AI_DROP is
# measured: the Wikipedia donation banner of de.wikipedia.org/wiki/Cell_(Zeitschrift) is 57% of the page's words.
#   ai_clean(md, title, engines, emit, claude_host=None) -> (md, [dropped text], report {"engine", "asked", "dropped", "failed"})
MAX_AI_DROP = 0.7
AI_UNIT_CHARS = 300                                # each paragraph is shown up to this length
AI_MAX_UNITS = 400


def ai_units(md):
    """[(block index, text)]: the blocks a model is asked about (code inside a fence is one block with its fence)"""
    out, fence = [], False
    for i, x in enumerate(md.split("\n\n")):
        s = x.strip()
        if fence or s.startswith(("```", "~~~")):
            if (s.count("```") + s.count("~~~")) % 2:
                fence = not fence
            continue
        if s:
            out.append((i, s))
    return out[:AI_MAX_UNITS]


def ai_prompt(title, units):
    items = [{"id": str(n + 1), "text": t[:AI_UNIT_CHARS]} for n, (_, t) in enumerate(units)]
    return ("This is not a translation task. Do not run commands or read files.\n"
            "These are the paragraphs taken from a web page whose title is %s. Some may not belong to the article: a "
            "donation or subscription appeal, payment choices, a cookie or newsletter notice, slide, share or menu "
            "controls, advertising, links to other articles. Reply with only a JSON object {\"drop\": [ids of the "
            "paragraphs that do not belong to the article]}; no other text. When unsure, keep the paragraph.\n"
            % json.dumps(title or "", ensure_ascii=False) + json.dumps({"paragraphs": items}, ensure_ascii=False))


def ai_parse(reply, n):
    m = re.search(r"\{.*\}", reply or "", re.S)
    if not m:
        raise ValueError("no JSON")
    ids = json.loads(m.group(0)).get("drop")
    if not isinstance(ids, list):
        raise ValueError("no drop list")
    return sorted({int(x) - 1 for x in ids if str(x).strip().isdigit() and 1 <= int(x) <= n})


def ai_mock(units):
    """The test engine: paragraphs about a donation, PayPal or slides (OKUMA_MOCK_FAULT=badjson: no JSON; =greedy: all)"""
    fault = os.environ.get("OKUMA_MOCK_FAULT")
    if fault == "badjson":
        return "no json here"
    if fault == "greedy":
        return json.dumps({"drop": [str(n + 1) for n in range(len(units))]})
    return json.dumps({"drop": [str(n + 1) for n, (_, t) in enumerate(units)
                                if re.search(r"spende|paypal|slide|betrag|zahlweise|zahlungs|häufigkeit|unterstützen", t, re.I)]})


def ai_clean(md, title, engines, emit=lambda e: None, claude_host=None):
    units = ai_units(md)
    report = {"engine": None, "asked": len(units), "dropped": 0, "failed": []}
    if not units:
        return md, [], report
    text = ai_prompt(title, units)
    total = count(md)
    for name in engines:
        try:
            if name == "mock":
                reply = ai_mock(units)
            else:
                import boundaries
                reply = boundaries.ask(name, text, [], claude_host)
            picked = ai_parse(reply, len(units))
        except Exception as e:                      # an engine's error, a malformed reply: this engine changes nothing
            report["failed"].append(("%s: %s" % (name, e))[:200])
            continue
        gone = {units[k][0] for k in picked}
        lost = sum(count(units[k][1]) for k in picked)
        if total and (lost > MAX_AI_DROP * total or total - lost < MIN_WORDS):
            report["failed"].append("%s: would remove %d of %d words" % (name, lost, total))
            continue
        b = md.split("\n\n")
        report.update(engine=name, dropped=len(gone))
        return "\n\n".join(x for i, x in enumerate(b) if i not in gone).strip(), [b[i].strip() for i in sorted(gone)], report
    emit({"event": "warning", "code": "web_clean_failed", "detail": "; ".join(report["failed"])[:300]})
    return md, [], report


def msn(url):
    """An MSN article: its page is built by JavaScript (the downloaded page and the browser's page source have no text);
    the article comes from the JSON the page loads (assets.msn.com, no login). -> dict as fetch() or None (not MSN)"""
    m = MSN.match(url)
    if not m:
        return None
    data, _, _ = _get("https://assets.msn.com/content/view/v2/Detail/%s/%s" % (m.group(1).lower(), m.group(2)), "application/json")
    j = json.loads(data)
    esc = lambda s: s.replace("&", "&amp;").replace("<", "&lt;")
    title = (j.get("title") or "").strip()
    page = "<!doctype html><html><head><meta charset=\"utf-8\"><title>%s</title></head><body><article><h1>%s</h1>%s</article></body></html>" % (
        esc(title), esc(title), j.get("body") or "")
    md, dropped = decrumb(_markdown(page.encode("utf-8"), url))
    words = count(md)
    if words < MIN_WORDS:
        raise TooShort(words)
    return {"title": title, "author": ", ".join(a.get("name", "") for a in j.get("authors") or [] if a.get("name")),
            "date": (j.get("publishedDateTime") or "")[:10], "site": (j.get("provider") or {}).get("name", ""), "url": url,
            "markdown": md, "words": words, "dropped": dropped, "containers": []}


def fetch(url):
    v = msn(url)
    if v:
        return v
    data, final = download(url)
    return extract(data, final)
