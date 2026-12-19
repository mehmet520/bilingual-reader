# web_source.py - a web page as the source of a reading file: its main text, extracted with trafilatura (Apache-2.0;
# Settings > Components installs it into the app's tools folder like yt-dlp). Title, headings and lists stay; menus,
# adverts, footers and comments go. A list or topic page (headlines and teasers, no one article) gives its blocks in page
# order. An MSN article (msn.com/.../ar-<id>, its page is built by JavaScript) is read from the JSON its page loads. A page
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


def _markdown(html, url):
    import trafilatura
    md = trafilatura.extract(html, url=url, output_format="markdown", include_comments=False, include_tables=True,
                             include_links=False, include_images=False, include_formatting=True, favor_recall=True,
                             deduplicate=True) or ""
    return re.sub(r"\n{3,}", "\n\n", md).strip()


def count(md):
    return len(re.findall(r"\w+", md))


BOILER = ('//script|//style|//noscript|//template|//nav|//header|//footer|//aside|//form|//button|//select|//dialog'
          '|//video|//audio|//iframe|//object|//a[starts-with(@href, "#")]'
          '|//*[@role="navigation" or @role="banner" or @role="contentinfo" or @role="dialog" or @aria-hidden="true" or @hidden]')
BLOCK = ("h1", "h2", "h3", "h4", "h5", "h6", "p", "li")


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
        if not t or t in seen or (not head and len(t.split()) < 4):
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
    """-> dict as fetch(); raises TooShort when the main text is too short. A page that is not an article (og:type) and
    gives too little main text: its blocks in page order (a list or topic page)."""
    import trafilatura
    if isinstance(html, str):
        html = html.encode("utf-8")
    md = _markdown(html, url)
    meta = trafilatura.extract_metadata(html, default_url=url)
    get = lambda k: (getattr(meta, k, None) or "") if meta else ""
    words = count(md)
    if not _is_article(html) and (words < MIN_WORDS or _is_list(html)):
        b = blocks(html)
        if count(b) >= MIN_WORDS:
            md, words = b, count(b)
    info = {"title": (get("title") or "").strip(), "author": get("author"), "date": get("date"), "site": get("sitename"),
            "url": url, "markdown": md, "words": words}
    if words < MIN_WORDS:
        raise TooShort(words)
    return info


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
    md = _markdown(page.encode("utf-8"), url)
    words = count(md)
    if words < MIN_WORDS:
        raise TooShort(words)
    return {"title": title, "author": ", ".join(a.get("name", "") for a in j.get("authors") or [] if a.get("name")),
            "date": (j.get("publishedDateTime") or "")[:10], "site": (j.get("provider") or {}).get("name", ""), "url": url,
            "markdown": md, "words": words}


def fetch(url):
    v = msn(url)
    if v:
        return v
    data, final = download(url)
    return extract(data, final)
