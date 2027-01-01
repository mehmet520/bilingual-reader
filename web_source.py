# web_source.py - a web page as the source of a reading file: getting it, and what belongs to this app. Its main text comes from document_text.web_page
# (trafilatura, Apache-2.0; Settings > Components installs it into the app's tools folder like yt-dlp). Interface crumbs go there by rules; a language model can
# remove more here (ai_clean, optional). An MSN article (msn.com/.../ar-<id>, its page is built by JavaScript) is read from the JSON its page loads. A page
# that gives very little text (login, paywall, a page built by JavaScript) is an error that tells the user what to do.
# One request that names the app as its User-Agent (no personal data).
#   is_web(text) -> the URL or None          fetch(url) -> {"title", "author", "date", "site", "url", "markdown", "words"}
import json, os, re, unicodedata, urllib.error, urllib.parse, urllib.request

import app_paths                                                               # noqa: F401  (it says where document_text is)
from document_text.web_page import MIN_WORDS, TooShort, count, decrumb, extract, page_markdown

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
            import translate_engines
            picked = ai_parse(translate_engines.ask(name, text, claude_host, lambda _: ai_mock(units)), len(units))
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
    md, dropped = decrumb(page_markdown(page.encode("utf-8"), url))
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
