"""web_test.py - web pages as a source (web_source.py, trafilatura) from pages served on this computer, no internet: a news
article keeps its title, headings and list and loses menu, advert, footer and comments; a blog post keeps its author and
date; a list page without one article gives its blocks in page order; a login page is too short and fails with the hint
to select the text and press ⌃ ⌥ ⇧ T; a whole reading file is made from a link with the mock engine.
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
    ok("Neue Radwege am Fluss" in s and "Anna Berg" in s and base + "news.html" in s, "header: title, author, URL")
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
