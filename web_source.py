# web_source.py - a web page as the source of a reading file: its main text, extracted with trafilatura (Apache-2.0;
# Settings > Components installs it into the app's tools folder like yt-dlp). Title, headings and lists stay; menus,
# adverts, footers and comments go. A page without one main article gives its content blocks in page order (trafilatura's
# fallback). A page that gives very little text (login, paywall, a page built by JavaScript) is an error that tells the
# user to select the text in the browser and press ⌃ ⌥ ⇧ T. One request with a browser-like User-Agent (no personal data).
#   is_web(text) -> the URL or None          fetch(url) -> {"title", "author", "date", "site", "url", "markdown", "words"}
import re, urllib.request

URL = re.compile(r"^\s*(https?://[^\s<>\"]+)\s*$", re.I)
UA = ("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) "
      "Version/18.0 Safari/605.1.15")
MIN_WORDS = 80                                   # fewer: not the article (measured on login and JavaScript-only pages)
MAX_BYTES = 15 * 1024 * 1024


def is_web(text):
    """A single http(s) link that is not YouTube (youtube_source handles those)"""
    if not text or len(text) > 2000:
        return None
    m = URL.match(text)
    if not m:
        return None
    import youtube_source
    return None if youtube_source.is_youtube(m.group(1)) else m.group(1)


class TooShort(RuntimeError):
    pass


def download(url, timeout=30):
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "text/html,application/xhtml+xml",
                                               "Accept-Language": "de,tr;q=0.9,en;q=0.8"})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        data = r.read(MAX_BYTES + 1)
        ctype = r.headers.get("Content-Type", "")
        final = r.geturl()
    if "html" not in ctype and not data.lstrip()[:200].lower().startswith((b"<!doctype html", b"<html")):
        raise RuntimeError("not a web page (%s)" % (ctype or "unknown type"))
    return data[:MAX_BYTES], final


def extract(html, url):
    """-> dict as fetch(); raises TooShort when the main text is too short"""
    import trafilatura
    md = trafilatura.extract(html, url=url, output_format="markdown", include_comments=False, include_tables=True,
                             include_links=False, include_images=False, include_formatting=True, favor_recall=True,
                             deduplicate=True) or ""
    meta = trafilatura.extract_metadata(html, default_url=url)
    get = lambda k: (getattr(meta, k, None) or "") if meta else ""
    md = re.sub(r"\n{3,}", "\n\n", md).strip()
    words = len(re.findall(r"\w+", md))
    info = {"title": (get("title") or "").strip(), "author": get("author"), "date": get("date"), "site": get("sitename"),
            "url": url, "markdown": md, "words": words}
    if words < MIN_WORDS:
        raise TooShort(words)
    return info


def fetch(url):
    data, final = download(url)
    return extract(data, final)
