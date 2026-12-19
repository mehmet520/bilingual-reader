"""web_test.py - web pages as a source (web_source.py, trafilatura) from pages served on this computer, no internet: a news
article keeps its title, headings and list and loses menu, advert, footer and comments; a blog post keeps its author and
date; a list page without one article gives its blocks in page order; a topic page of headlines gives them in page order; an MSN
article comes from its JSON (a fake answer); a login page is too short and a 403 is refused, both with the hint to open
the page in the browser; a whole reading file is made from a link with the mock engine, the author, date and address
none (default), at the top or at the end; without trafilatura the window is asked to install it.
Usage: python3 web_test.py <repo>   (trafilatura importable: the app's tools folder or PYTHONPATH)"""
import http.server, json, os, re, shutil, subprocess, sys, tempfile, threading
K = sys.argv[1]
sys.path.insert(0, K)
n = 0


def ok(cond, what):
    global n
    if not cond:
        print("FAIL: " + what); sys.exit(1)
    n += 1


import app_paths, web_source as W

# the browser's front tab (browser_page.py) with a fake osascript: the user's browser is never asked
import browser_page as B
_bt = tempfile.mkdtemp(prefix="web-test-osa-")
try:
    def fake(out, err="", rc=0):
        open(os.path.join(_bt, "out"), "w").write(out); open(os.path.join(_bt, "err"), "w").write(err)
        f = os.path.join(_bt, "osa"); open(f, "w").write("#!/bin/sh\ncat '%s/out'\ncat '%s/err' >&2\nexit %d\n" % (_bt, _bt, rc))
        os.chmod(f, 0o755); os.environ["OKUMA_OSASCRIPT"] = f
    fake("https://example.org/a\x1eA title\x1e<html><body><p>x</p></body></html>")
    r = B.read("com.microsoft.edgemac", os.path.join(_bt, "p.html"))
    ok(r.get("url") == "https://example.org/a" and r.get("title") == "A title" and open(r["file"]).read().startswith("<html>"), "front tab read: %r" % r)
    ok("execute" in B.script("com.google.Chrome") and "source of d" in B.script("com.apple.Safari"), "Edge/Chrome by JavaScript, Safari by source")
    fake("", "execution error: Not authorized to send Apple events to Microsoft Edge. (-1743)", 1)
    ok(B.read("com.microsoft.edgemac", os.path.join(_bt, "q.html")).get("error") == "permission", "Automation denied")
    fake("", "Executing JavaScript through AppleScript is turned off. (12)", 1)
    ok(B.read("com.google.Chrome", os.path.join(_bt, "q.html")).get("error") == "javascript", "Allow JavaScript from Apple Events off")
    ok(B.read("org.mozilla.firefox", os.path.join(_bt, "q.html")).get("error") == "unsupported", "Firefox: selection only")
    os.environ.pop("OKUMA_OSASCRIPT")
finally:
    shutil.rmtree(_bt, ignore_errors=True)
# trafilatura missing: the window gets a "missing" event (Install / Skip) and the message names Settings > Components
_mt = tempfile.mkdtemp(prefix="web-test-missing-")
try:
    r = subprocess.run([sys.executable, os.path.join(K, "make_reader.py"), "https://example.org/artikel", "--hedef", _mt, "--langs", "",
                        "--engine", "mock", "--fallback", "none", "--events"], env=dict(os.environ, OKUMA_HIDE_TOOLS="trafilatura", OKUMA_TOOLS=_mt),
                       capture_output=True, text=True, timeout=120)
    ok('"missing", "component": "trafilatura"' in r.stdout and "Settings > Components" in r.stdout and "needed for web pages" in r.stdout,
       "trafilatura missing: missing event and a message that says where to install it: %r" % r.stdout[-400:])
finally:
    shutil.rmtree(_mt, ignore_errors=True)
# a link copied with a decomposed letter (a + U+0308) or a space: one an HTTP request can carry
ok(W.normalize("https://www.msn.com/de-de/x/jetzt-erkla\u0308rt-er/ar-AA2jQXQs?q=a b") ==
   "https://www.msn.com/de-de/x/jetzt-erkl%C3%A4rt-er/ar-AA2jQXQs?q=a%20b", "normalize: %r" % W.normalize("https://www.msn.com/de-de/x/jetzt-erkla\u0308rt-er/ar-AA2jQXQs?q=a b"))
ok(W.normalize("https://de.wikipedia.org/wiki/Fu%C3%9Fball") == "https://de.wikipedia.org/wiki/Fu%C3%9Fball", "normalize keeps %XX")
d = app_paths.module_dir("trafilatura")
if d is None:
    print("skipped: trafilatura is not installed (Settings > Components)"); sys.exit(0)
if d:
    sys.path.insert(0, d)


P = " ".join(["Die Stadt plant neue Radwege entlang des Flusses, damit Kinder sicher zur Schule fahren können."] * 4)
NAV = '<nav><ul><li><a href="/">Startseite</a></li><li><a href="/politik">Politik</a></li><li><a href="/sport">Sport</a></li></ul></nav>'
AD = '<div class="advertisement ad-banner">Jetzt kaufen! Rabatt 50 Prozent auf alles!</div>'
FOOT = '<footer><p>Impressum · Datenschutz · Kontakt · © 2026 Stadtzeitung</p></footer>'
PAGES = {
 "news.html": f'''<!doctype html><html lang="de"><head><title>Neue Radwege am Fluss | Stadtzeitung</title>
<meta property="og:title" content="Neue Radwege am Fluss"><meta name="author" content="Anna Berg">
<meta property="article:published_time" content="2026-11-03"></head><body>{NAV}{AD}
<main><article><h1>Neue Radwege am Fluss</h1><p>{P}</p><h2>Was sich ändert</h2><p>{P}</p>
<ul><li>Breitere Wege an der Brücke</li><li>Neue Ampeln an der Schule</li><li>Mehr Abstellplätze am Bahnhof</li></ul>
<p>{P}</p></article></main>
<section class="comments" id="comments"><h3>Kommentare</h3><p>Leser42: Endlich! Das wurde Zeit, wirklich.</p></section>{FOOT}</body></html>''',
 "blog.html": f'''<!doctype html><html lang="de"><head><title>Mein Garten im Herbst</title><meta name="author" content="Jonas Keller">
<meta name="date" content="2026-10-12"></head><body>{NAV}<div class="post"><h1>Mein Garten im Herbst</h1>
<p class="byline">von Jonas Keller, 12. Oktober 2026</p><p>{P}</p><h2>Was ich pflanze</h2><ol><li>Tulpenzwiebeln</li><li>Knoblauch</li></ol><p>{P}</p></div>{FOOT}</body></html>''',
 "list.html": f'''<!doctype html><html lang="de"><head><title>Meldungen</title></head><body>{NAV}
<div class="teaser"><h2>Erste Meldung</h2><p>Auf dem Markt gibt es heute viele Neuigkeiten, die alle Familien der Stadt betreffen. Auf dem Markt gibt es heute viele Neuigkeiten, die alle Familien der Stadt betreffen. Auf dem Markt gibt es heute viele Neuigkeiten, die alle Familien der Stadt betreffen. Auf dem Markt gibt es heute viele Neuigkeiten, die alle Familien der Stadt betreffen.</p></div><div class="teaser"><h2>Zweite Meldung</h2><p>Auf dem Schulhof gibt es heute viele Neuigkeiten, die alle Familien der Stadt betreffen. Auf dem Schulhof gibt es heute viele Neuigkeiten, die alle Familien der Stadt betreffen. Auf dem Schulhof gibt es heute viele Neuigkeiten, die alle Familien der Stadt betreffen. Auf dem Schulhof gibt es heute viele Neuigkeiten, die alle Familien der Stadt betreffen.</p></div>
<div class="teaser"><h2>Dritte Meldung</h2><p>Auf dem Hafen gibt es heute viele Neuigkeiten, die alle Familien der Stadt betreffen. Auf dem Hafen gibt es heute viele Neuigkeiten, die alle Familien der Stadt betreffen. Auf dem Hafen gibt es heute viele Neuigkeiten, die alle Familien der Stadt betreffen. Auf dem Hafen gibt es heute viele Neuigkeiten, die alle Familien der Stadt betreffen.</p></div>{FOOT}</body></html>''',
 "topic.html": '<!doctype html><html lang="de"><head><title>Thema Klima</title><meta property="og:type" content="website"></head><body>'
   + NAV + '<a href="#main">Zum Inhalt springen</a><main id="main"><h2>Neueste Meldungen</h2>'
   + "".join('<div class="teaser"><a href="/a%d"><h3>Meldung %d: Neue Regeln für Heizungen und Solaranlagen ab nächstem Jahr</h3></a></div>' % (i, i) for i in range(12))
   + '<h2>Videos</h2><video src="v.mp4">To view this video please enable JavaScript</video><h2>Mehr</h2></main>' + FOOT + '</body></html>',
 "login.html": f'''<!doctype html><html><head><title>Anmelden</title></head><body>{NAV}<form><h1>Bitte melden Sie sich an</h1>
<input name="u"><input type="password"><button>Anmelden</button></form><script>render()</script>{FOOT}</body></html>''',
}
T = tempfile.mkdtemp(prefix="web-test-")
try:
    for k, v in PAGES.items():
        open(os.path.join(T, k), "w", encoding="utf-8").write(v)
    handler = lambda *a, **kw: http.server.SimpleHTTPRequestHandler(*a, directory=T, **kw)
    http.server.SimpleHTTPRequestHandler.log_message = lambda *a: None
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    base = "http://127.0.0.1:%d/" % srv.server_address[1]
    ok(W.is_web(base + "news.html") and not W.is_web("https://www.youtube.com/watch?v=dQw4w9WgXcQ") and not W.is_web("zwei Wörter"), "is_web")
    a = W.fetch(base + "news.html")
    md = a["markdown"]
    ok(a["title"] == "Neue Radwege am Fluss" and a["author"] == "Anna Berg" and a["date"] == "2026-11-03", "news metadata: %r" % {k: a[k] for k in ("title", "author", "date")})
    ok("Was sich ändert" in md and re.search(r"^#+ Was sich ändert", md, re.M), "news heading kept: %r" % md[:300])
    ok(re.search(r"^- Breitere Wege", md, re.M), "news list kept")
    ok(not any(x in md for x in ("Startseite", "Rabatt", "Impressum", "Leser42")), "menu, advert, footer and comments removed: %r" % md)
    b = W.fetch(base + "blog.html")
    ok(b["author"] == "Jonas Keller" and "Tulpenzwiebeln" in b["markdown"], "blog: %r" % {k: b[k] for k in ("author", "date")})
    c = W.fetch(base + "list.html")["markdown"]
    pos = [c.find(x) for x in ("dem Markt", "dem Schulhof", "dem Hafen")]
    ok(all(p >= 0 for p in pos) and pos == sorted(pos), "list page: every block, in page order: %r" % pos)
    t = W.fetch(base + "topic.html")["markdown"]
    ok(t.startswith("## Neueste Meldungen") and t.count("Meldung ") == 12 and t.find("Meldung 0:") < t.find("Meldung 11:")
       and not any(x in t for x in ("Startseite", "Impressum", "springen", "JavaScript", "## Videos", "## Mehr")),
       "topic page: headlines in page order, no menu, skip link, video text or empty heading: %r" % t[:400])
    # a site that lets only browsers in (403, 429): its own message
    class Refuse(http.server.BaseHTTPRequestHandler):
        def do_GET(self):
            self.send_response(403); self.end_headers()
        log_message = lambda *a: None
    rs = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Refuse)
    threading.Thread(target=rs.serve_forever, daemon=True).start()
    try:
        W.fetch("http://127.0.0.1:%d/x" % rs.server_address[1]); ok(False, "403 should be Refused")
    except W.Refused as e:
        ok(e.args[0] == 403, "")
    r = subprocess.run([sys.executable, os.path.join(K, "make_reader.py"), "http://127.0.0.1:%d/x" % rs.server_address[1], "--hedef", os.path.join(T, "r"),
                        "--langs", "", "--engine", "mock", "--fallback", "none", "--events"], env=dict(os.environ, OKUMA_SESSIZ="1"), capture_output=True, text=True, timeout=120)
    ok("lets only browsers in (HTTP 403)" in r.stdout, "403: open it in the browser: %r" % r.stdout[-300:])
    rs.shutdown()
    # MSN: the article from the JSON its page loads (a fake answer: no network in tests)
    real_get = W._get
    seen = []
    def fake_get(url, accept, timeout=30):
        seen.append(url)
        return json.dumps({"title": "Putin will mehr Soldaten", "authors": [{"name": "Kris Isaksen"}], "publishedDateTime": "2026-12-18T12:02:00Z",
                           "provider": {"name": "Heftig"}, "body": '<img data-reference="image"><p>%s</p><p>%s</p>' % (P, P.replace("Stadt", "Gemeinde"))}).encode(), "application/json", url
    W._get = fake_get
    try:
        v = W.msn("https://www.msn.com/de-de/nachrichten/other/putin-will-mehr/ar-AA2jQXQs?ocid=hpmsn")
    finally:
        W._get = real_get
    ok(seen == ["https://assets.msn.com/content/view/v2/Detail/de-de/AA2jQXQs"] and v["author"] == "Kris Isaksen" and v["date"] == "2026-12-18"
       and v["site"] == "Heftig" and "Radwege" in v["markdown"] and v["words"] > 50, "msn: %r %r" % (seen, {k: v[k] for k in ("author", "date", "site", "words")} if v else v))
    ok(W.msn("https://www.example.org/ar-AA2jQXQs") is None, "msn: other sites are not MSN")
    try:
        W.fetch(base + "login.html"); ok(False, "login page should be too short")
    except W.TooShort:
        ok(True, "")
    env = dict(os.environ, OKUMA_CACHE="off", OKUMA_SESSIZ="1")
    r = subprocess.run([sys.executable, os.path.join(K, "make_reader.py"), base + "news.html", "--hedef", os.path.join(T, "o"),
                        "--langs", "tr", "--engine", "mock", "--fallback", "none", "--json"], env=env, capture_output=True, text=True, timeout=300)
    page = next((os.path.join(T, "o", f) for f in os.listdir(os.path.join(T, "o"))) if os.path.isdir(os.path.join(T, "o")) else iter(()), None)
    ok(page and page.endswith(".html"), "reading file from a link: %s" % (r.stdout[-300:] + r.stderr[-300:]))
    s = open(page, encoding="utf-8").read()
    ok("Neue Radwege am Fluss" in s and "Anna Berg" in s and base + "news.html" in s, "without --source-info: author and URL at the end")
    r = subprocess.run([sys.executable, os.path.join(K, "make_reader.py"), base + "news.html", "--hedef", os.path.join(T, "none"),
                        "--langs", "tr", "--engine", "mock", "--fallback", "none", "--source-info", "none"], env=env, capture_output=True, text=True, timeout=300)
    f = os.path.join(T, "none", os.listdir(os.path.join(T, "none"))[0]); s = open(f, encoding="utf-8").read()
    ok("Anna Berg" not in s and base not in s and "Stadtzeitung" not in s.split('<main')[1], "Source details None: the page names no source")
    sys.path.insert(0, app_paths.READER)
    import from_html as fh
    ok(not fh.meta_of(s, "x").get("footer") and not fh.meta_of(s, "x").get("source_at"), "from_html: a page without a source line: %r %r" % ({k: v for k, v in fh.meta_of(s, "x").items() if k != "settings"}, re.findall(r"<p class=.muted[^>]*>[^<]*", s)))
    for where in ("top", "end"):
        r = subprocess.run([sys.executable, os.path.join(K, "make_reader.py"), base + "news.html", "--hedef", os.path.join(T, where),
                            "--langs", "tr", "--engine", "mock", "--fallback", "none", "--source-info", where], env=env, capture_output=True, text=True, timeout=300)
        f = os.path.join(T, where, os.listdir(os.path.join(T, where))[0]); s = open(f, encoding="utf-8").read()
        line = re.search(r'<p class="muted"( id="src-top")?>([^<]*Anna Berg[^<]*' + re.escape(base) + ')', s)
        ok(line and bool(line.group(1)) == (where == "top") and (s.find("Anna Berg") < s.find('class="item"')) == (where == "top"),
           "author, date and URL %s: %r" % (where, line and line.group(0)[:200]))
        if where == "top":                              # the reading file rebuilt keeps the line at the top
            ok(fh.meta_of(s, "x").get("source_at") == "top" and "Anna Berg" in fh.meta_of(s, "x").get("footer", ""), "from_html: source_at top")
            # rebuilt (a reading file given again) with another setting: the page keeps its own source line and place
            r = subprocess.run([sys.executable, os.path.join(K, "make_reader.py"), f, "--hedef", os.path.join(T, "rb"), "--langs", "tr",
                                "--engine", "mock", "--fallback", "none", "--source-info", "none"], env=env, capture_output=True, text=True, timeout=300)
            rb = [x for x in os.listdir(os.path.join(T, "rb")) if x.endswith(".html")] if os.path.isdir(os.path.join(T, "rb")) else []
            t2 = open(os.path.join(T, "rb", rb[0]), encoding="utf-8").read() if rb else ""
            ok('<p class="muted" id="src-top">' in t2 and "Anna Berg" in t2, "rebuild keeps the line at the top: %s" % (r.stdout[-300:] + r.stderr[-300:]))
    r = subprocess.run([sys.executable, os.path.join(K, "make_reader.py"), base + "login.html", "--hedef", os.path.join(T, "x"),
                        "--langs", "tr", "--engine", "mock", "--fallback", "none", "--events"], env=env, capture_output=True, text=True, timeout=300)
    ok("Safari, Edge or Chrome" in r.stdout, "too short: the hint says to open the page in the browser: %r" % r.stdout[-400:])
    h = os.path.join(T, "tab.html"); open(h, "w", encoding="utf-8").write(PAGES["news.html"])
    r = subprocess.run([sys.executable, os.path.join(K, "make_reader.py"), "http://127.0.0.1:9/behind-login", "--page-html", h,
                        "--hedef", os.path.join(T, "b"), "--langs", "tr", "--engine", "mock", "--fallback", "none"], env=env, capture_output=True, text=True, timeout=300)
    made = os.listdir(os.path.join(T, "b")) if os.path.isdir(os.path.join(T, "b")) else []
    ok(made and "Neue Radwege" in open(os.path.join(T, "b", made[0]), encoding="utf-8").read(), "the browser's page is used, nothing downloaded: %s" % (r.stdout[-200:] + r.stderr[-200:]))
    ok(not os.path.exists(h), "the browser's temporary page goes to the Trash")
    srv.shutdown()
finally:
    shutil.rmtree(T, ignore_errors=True)
print("%d checks" % n)
