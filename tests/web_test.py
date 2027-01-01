"""web_test.py - web pages as a source (web_source.py, trafilatura) from pages served on this computer, no internet: a news
article keeps its title, headings and list and loses menu, advert, footer and comments; a blog post keeps its author and
date; a list page without one article gives its blocks in page order; a topic page of headlines gives them in page order; an MSN
article comes from its JSON (a fake answer); a login page is too short and a 403 is refused, both with the hint to open
the page in the browser; a whole reading file is made from a link with the mock engine, the author, date and address
none (default), at the top or at the end; without trafilatura the window is asked to install it. Cleaning: a donation
banner and a cookie dialog removed before extraction, crumbs after; the optional cleaning by a language model (mock
engine; a malformed or greedy reply changes nothing). --tabs: the link's page from any open tab (fake osascript).
Usage: python3 web_test.py <repo>   (trafilatura importable: the app's tools folder or PYTHONPATH)"""
import http.server, json, os, re, shutil, subprocess, sys, tempfile, threading
os.environ["OKUMA_UI_LANG"] = "en"                  # the messages checked below are the English ones, whatever the Mac language
K = sys.argv[1]
sys.path.insert(0, K)
n = 0


def ok(cond, what):
    global n
    if not cond:
        print("FAIL: " + what); sys.exit(1)
    n += 1


import app_paths, web_source as W
from document_text import web_page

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
# --tabs: the link's page from any open tab of a running browser (browser_page.find), with a fake osascript that answers
# from a JSON file like the browsers would; the user's browsers are never asked
_ft = tempfile.mkdtemp(prefix="web-test-tabs-")
try:
    FAKE_TABS = os.path.join(_ft, "tabs.json")
    fake_osa = os.path.join(_ft, "osa")
    open(fake_osa, "w").write("""#!%s
import json, os, re, sys
s = sys.argv[2]
open(os.environ["FAKE_TABS"] + ".log", "a").write(s + "\\n----\\n")
c = json.load(open(os.environ["FAKE_TABS"])).get(re.search(r'application id "([^"]+)"', s).group(1))
if not c:
    print("not running"); sys.exit(0)
if c.get("error"):
    sys.stderr.write(c["error"]); sys.exit(1)
m = re.search(r"set w to window (\\d+)\\nset t to tab (\\d+)", s)
if m:
    k = "%%s,%%s" %% m.groups()
    u = next(u for w, t, u in c["tabs"] if "%%d,%%d" %% (w, t) == k)
    sys.stdout.write(u + "\\x1e" + "A tab" + "\\x1e" + c.get("pages", {}).get(k, "missing value") + "\\n")
else:
    print("".join("%%d\\t%%d\\t%%s\\n" %% (w, t, u) for w, t, u in c["tabs"]))
""" % sys.executable)
    os.chmod(fake_osa, 0o755)
    os.environ.update(OKUMA_OSASCRIPT=fake_osa, FAKE_TABS=FAKE_TABS)
    def tabs(cfg):
        json.dump(cfg, open(FAKE_TABS, "w"))
    ok(B.same_page("https://WWW.Example.org/a/#teil") == B.same_page("https://example.org/a") and
       B.same_page("https://de.wikipedia.org/wiki/Fu%c3%9Fball") == B.same_page("https://de.wikipedia.org/wiki/Fußball") and
       B.same_page("https://example.org/a?x=1") != B.same_page("https://example.org/a?x=2"),
       "same page: case, www, fragment, trailing slash and %%xx ignored, query kept: %r" % B.same_page("https://WWW.Example.org/a/#teil"))
    tabs({"com.microsoft.edgemac": {"tabs": [[1, 1, "https://example.org/other"], [2, 1, "https://example.org/x"],
                                             [2, 3, "https://www.example.org/a/#top"]], "pages": {"2,3": "<html><body><p>tab page</p></body></html>"}}})
    r = B.find("https://example.org/a", os.path.join(_ft, "p.html"))
    ok(r.get("browser") == "Microsoft Edge" and open(r["file"]).read().startswith("<html><body><p>tab page") and
       "Safari: not running" not in str(r), "found in a background tab of the second window: %r" % r)
    scripts = open(FAKE_TABS + ".log").read().split("\n----\n")[:-1]
    ok(all(x.startswith('if application id "') and " is running then" in x.split("\n")[0] for x in scripts) and
       not any(w in x for x in scripts for w in ("activate", "set active tab", "set current tab", "set index")),
       "only running browsers are asked, no tab is switched: %r" % scripts[:2])
    tabs({"com.apple.Safari": {"tabs": [[1, 1, "https://example.org/a"]]}})
    r = B.find("https://example.org/a", os.path.join(_ft, "q.html"))
    ok(r.get("error") == "not_found" and any("no page" in x for x in r["reasons"]), "a tab without a page (asleep): not found: %r" % r)
    tabs({"com.apple.Safari": {"error": "execution error: Not authorized to send Apple events to Safari. (-1743)"},
          "com.microsoft.edgemac": {"error": "Executing JavaScript through AppleScript is turned off. (12)"}})
    r = B.find("https://example.org/a", os.path.join(_ft, "q.html"))
    ok(r.get("error") == "not_found" and "Safari: no Automation permission" in r["reasons"] and
       "Google Chrome: not running" in r["reasons"] and any("JavaScript" in x for x in r["reasons"]), "permission errors: not found: %r" % r)
    tabs({})
    r = subprocess.run([sys.executable, os.path.join(K, "browser_page.py"), "--find", "https://example.org/a", os.path.join(_ft, "q.html")],
                       capture_output=True, text=True, timeout=60)
    ok(json.loads(r.stdout).get("reasons") == ["Safari: not running", "Microsoft Edge: not running", "Google Chrome: not running"],
       "browser_page.py --find: %r" % r.stdout)
finally:
    os.environ.pop("OKUMA_OSASCRIPT", None)
# trafilatura missing: the window gets a "missing" event (Install / Skip) and the message names Settings > Components
_mt = tempfile.mkdtemp(prefix="web-test-missing-")
try:
    r = subprocess.run([sys.executable, os.path.join(K, "make_reader.py"), "https://example.org/artikel", "--hedef", _mt, "--langs", "",
                        "--engine", "mock", "--fallback", "none", "--events"], env=dict(os.environ, OKUMA_HIDE_TOOLS="trafilatura", OKUMA_TOOLS=_mt, OKUMA_UI_LANG="en"),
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
    print("skipped: trafilatura is not installed (Settings > Components)"); sys.exit(77)   # 77: it could not run here (test_all.sh counts it as skipped)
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
 "donate.html": f'''<!doctype html><html lang="de"><head><title>Radwege</title><meta property="og:type" content="article"></head><body>
<article><h1>Radwege</h1><p>{P}</p><p>previous-slide next-slide</p><p>Bitte beachten Sie unseren Spendenaufruf. Wir freuen uns über jede Spende.</p><p>{P}</p></article></body></html>''',
 "login.html": f'''<!doctype html><html><head><title>Anmelden</title></head><body>{NAV}<form><h1>Bitte melden Sie sich an</h1>
<input name="u"><input type="password"><button>Anmelden</button></form><script>render()</script>{FOOT}</body></html>''',
}
# Cleaning: containers named as not the article (a donation banner, a cookie dialog) go before extraction; crumbs
# (slide controls, one or two words without punctuation, runs of short lines) after; Wikipedia's banner as measured
BANNER = ('<div id="wmde-banner-app"><div class="wmde-b-slider"><p>previous-slide next-slide</p></div>'
          '<p>Heute sind es nur noch 13 Tage bis zum Ende unserer Spendenkampagne. Bitte spenden Sie jetzt.</p>'
          '<p>Betrag wählen</p><p>5 €10 €20 €</p><p>PayPal Kreditkarte Lastschrift Überweisung</p></div>')
COOKIE = '<div class="cookie-dialog"><h1>Datenschutz</h1><p>Wir nutzen Cookies, um Besuche zu zählen und die Seite zu verbessern.</p></div>'
page = ('<html><body class="cookie-consent-given">' + BANNER + COOKIE + '<div class="share-box"><h1>Cell (Zeitschrift)</h1></div>'
        '<main><article><p>' + P + '</p><p>' + P + '</p></article></main></body></html>')
clean, gone = web_page.preclean(page.encode("utf-8"))
ok("Spendenkampagne" not in clean and "PayPal" not in clean and "Cookies" not in clean and "Cell (Zeitschrift)" in clean
   and "Radwege" in clean and len(gone) == 2, "preclean: banner and cookie dialog (also with an h1) removed, a share box with the h1 kept: %r" % gone)
same, none = web_page.preclean(PAGES["blog.html"].encode("utf-8"))
ok(same == PAGES["blog.html"].encode("utf-8") and none == [], "preclean: a page without such containers stays as it is")
big = '<html><body><div class="slider">' + "<p>%s</p>" % P * 3 + '</div><p>Kurz.</p></body></html>'
ok(web_page.preclean(big)[1] == [], "preclean: a container with most of the page's text stays")
md = "\n\n".join(["## Cell", "previous-slide next-slide", "- slide-page\n- slide-page\n- slide-page\n- slide-page", "Häufigkeit wählen",
                  "**", "**Fazit**", "Betrag wählen jetzt hier", "5 €10 €20 €", "Wahlbetrag bitte eingeben", "Ja.", P,
                  "1. Tulpenzwiebeln\n2. Knoblauch", "```\nx = 1\n\ny\n```", "| a | b |", "Kurz gesagt: ja", P])
out, dropped = web_page.decrumb(md)
ok(dropped == ["previous-slide next-slide", "- slide-page\n- slide-page\n- slide-page\n- slide-page", "Häufigkeit wählen", "**",
               "Betrag wählen jetzt hier", "5 €10 €20 €", "Wahlbetrag bitte eingeben"]
   and all(x in out for x in ("## Cell", "**Fazit**", "Ja.", "Tulpenzwiebeln", "x = 1\n\ny", "| a | b |", "Kurz gesagt: ja")),
   "decrumb: crumbs, a repeated list and a run of short lines go; headings, bold headings, a short real list, code, tables and sentences stay: %r" % dropped)
ok(web_page.decrumb(P + "\n\n" + P) == (P + "\n\n" + P, []), "decrumb: an article without crumbs stays as it is")
# the optional cleaning by a language model: it only names paragraphs; the mock drops donation paragraphs
art = "\n\n".join(["## Cell", "Bitte unterstützen Sie uns mit einer Spende über PayPal.", P, P])
ok(W.ai_parse('Sure: {"drop": ["2", 9, "x", "1"]}', 4) == [0, 1], "ai_parse: ids in range only")
for bad in ("no json", '{"keep": [1]}'):
    try:
        W.ai_parse(bad, 3); ok(False, "ai_parse should refuse %r" % bad)
    except ValueError:
        ok(True, "")
events = []
new, gone, rep = W.ai_clean(art, "Cell", ["apple", "mock"], events.append)
ok("Spende" not in new and P in new and gone == ["Bitte unterstützen Sie uns mit einer Spende über PayPal."] and rep["engine"] == "mock"
   and rep["failed"] and rep["failed"][0].startswith("apple"), "ai_clean: Apple skipped, the mock removes the donation paragraph: %r" % rep)
for fault, why in (("badjson", "no JSON"), ("greedy", "would remove")):
    os.environ["OKUMA_MOCK_FAULT"] = fault
    events = []
    new, gone, rep = W.ai_clean(art, "Cell", ["mock"], events.append)
    os.environ.pop("OKUMA_MOCK_FAULT")
    ok(new == art and gone == [] and why in rep["failed"][0] and events and events[0]["code"] == "web_clean_failed",
       "ai_clean %s: nothing changes, a warning: %r" % (fault, rep))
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
            self.send_response(429 if self.path == "/busy" else 403); self.end_headers()
        log_message = lambda *a: None
    rs = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Refuse)
    threading.Thread(target=rs.serve_forever, daemon=True).start()
    try:
        W.fetch("http://127.0.0.1:%d/x" % rs.server_address[1]); ok(False, "403 should be Refused")
    except W.Refused as e:
        ok(e.args[0] == 403, "")
    r = subprocess.run([sys.executable, os.path.join(K, "make_reader.py"), "http://127.0.0.1:%d/x" % rs.server_address[1], "--hedef", os.path.join(T, "r"),
                        "--langs", "", "--engine", "mock", "--fallback", "none", "--events"], env=dict(os.environ, OKUMA_SESSIZ="1"), capture_output=True, text=True, timeout=120)
    ok("refuses apps and lets only browsers in (HTTP 403)" in r.stdout and "has your login" in r.stdout and "⌃ ⌥ ⇧ T" in r.stdout, "403: open it in the browser: %r" % r.stdout[-300:])
    r = subprocess.run([sys.executable, os.path.join(K, "make_reader.py"), "http://127.0.0.1:%d/busy" % rs.server_address[1], "--hedef", os.path.join(T, "r2"),
                        "--langs", "", "--engine", "mock", "--fallback", "none", "--events"], env=dict(os.environ, OKUMA_SESSIZ="1"), capture_output=True, text=True, timeout=120)
    ok("too many requests in a short time (HTTP 429)" in r.stdout, "429: its own message: %r" % r.stdout[-300:])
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
    # --tabs: the link's page from a browser tab (fake osascript); without --tabs the app only downloads (here: nothing there)
    _ft2 = tempfile.mkdtemp(prefix="web-test-tabs2-")
    try:
        osa = os.path.join(_ft2, "osa"); open(osa, "w").write(open(fake_osa).read()); os.chmod(osa, 0o755)
        json.dump({"com.apple.Safari": {"tabs": [[1, 2, "http://127.0.0.1:9/behind-login"]], "pages": {"1,2": PAGES["news.html"]}}},
                  open(os.path.join(_ft2, "tabs.json"), "w"))
        tenv = dict(env, OKUMA_OSASCRIPT=osa, FAKE_TABS=os.path.join(_ft2, "tabs.json"))
        for flag in (["--tabs"], []):
            out = os.path.join(T, "tabs%d" % len(flag))
            r = subprocess.run([sys.executable, os.path.join(K, "make_reader.py"), "http://127.0.0.1:9/behind-login", "--hedef", out, "--langs", "",
                                "--engine", "mock", "--fallback", "none"] + flag, env=tenv, capture_output=True, text=True, timeout=300)
            made = os.listdir(out) if os.path.isdir(out) else []
            ok(bool(made) == bool(flag) and (not made or "Neue Radwege" in open(os.path.join(out, made[0]), encoding="utf-8").read()),
               "%s: %s" % ("--tabs: the page of a Safari tab" if flag else "no --tabs: no tab is read", r.stdout[-300:] + r.stderr[-300:]))
        ok(os.path.getsize(os.path.join(_ft2, "tabs.json.log")) > 0 and open(os.path.join(_ft2, "tabs.json.log")).read().count("is running then") >= 2,
           "--tabs asked the browsers once (no --tabs: not at all)")
    finally:
        shutil.rmtree(_ft2, ignore_errors=True)
    # --clean-web: the mock engine removes the donation appeal; the window gets the counts
    r = subprocess.run([sys.executable, os.path.join(K, "make_reader.py"), base + "donate.html", "--hedef", os.path.join(T, "cw"), "--langs", "",
                        "--engine", "mock", "--fallback", "none", "--clean-web", "--events"], env=env, capture_output=True, text=True, timeout=300)
    ev = [json.loads(x) for x in r.stdout.splitlines() if x.startswith("{")]
    made = os.listdir(os.path.join(T, "cw")) if os.path.isdir(os.path.join(T, "cw")) else []
    s = open(os.path.join(T, "cw", made[0]), encoding="utf-8").read() if made else ""
    ok(any(e.get("ai_removed") == 1 and e.get("removed") == 1 for e in ev) and "Radwege" in s and "Spendenaufruf" not in s
       and "previous-slide" not in s, "--clean-web: crumbs and the appeal removed, counted in an event: %r" % [e for e in ev if "removed" in e or e.get("event") == "file_error"])
    srv.shutdown()
    # a gallery's captions (Klexikon): an empty list marker with the text on tab-indented lines becomes one list line
    md = web_page.tidy("Text davor.\n\n- \n\t\t\t\n\t\t\tDie Lava strömt vom Vulkan herab.\n- \n\t\t\tZweite Zeile.\n\n```\n\tcode\n```")
    ok(md.startswith("Text davor.\n\n- Die Lava strömt vom Vulkan herab.\n- Zweite Zeile.") and "\tcode" in md, "tidy: list text joined, code kept: %r" % md)
    fn = web_page.tidy("Sie sind nachgewiesen.<sup>[1]</sup> Der Satz[12] geht weiter. Eine Liste [1, 2] bleibt, `a[1]` auch.")
    ok(fn == "Sie sind nachgewiesen. Der Satz geht weiter. Eine Liste [1, 2] bleibt, `a[1]` auch.", "tidy: footnote markers removed: %r" % fn)
finally:
    shutil.rmtree(T, ignore_errors=True)
print("%d checks" % n)
