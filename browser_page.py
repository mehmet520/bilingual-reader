# browser_page.py - the front tab of the browser in front, read with the user's own session (⌃⌥⌘R or ⌃⌥⇧T with nothing
# selected): Safari through AppleScript (the front document's URL, name and source), Edge and Chrome through AppleScript
# "execute javascript" in the active tab of the front window (the page as shown, also behind a login). read() reads the
# front tab only, find() (below) looks through every tab; nothing is changed in the browser. Needs the Automation permission (macOS asks once) and, for Edge and Chrome,
# View > Developer > Allow JavaScript from Apple Events. Firefox and other browsers: the selection only.
#   python3 browser_page.py --find <url> <out.html>: the link's page from any open tab (find() below)
#   python3 browser_page.py <bundle id> <out.html>  -> JSON {"url", "title", "file"} or {"error": code, "detail"}
#   codes: unsupported, permission (Automation denied), javascript (Allow JavaScript from Apple Events is off), empty, failed
# OKUMA_OSASCRIPT: another osascript (tests: a fake that prints what the browser would)
import json, os, subprocess, sys

BROWSERS = {"com.apple.Safari": "Safari", "com.microsoft.edgemac": "Microsoft Edge", "com.google.Chrome": "Google Chrome"}
SEP = "\u001e"                                     # record separator between URL, title and page


def script(bundle):
    app = BROWSERS[bundle]
    if bundle == "com.apple.Safari":
        return ('tell application "Safari"\nset d to front document\nreturn (URL of d) & (ASCII character 30) & (name of d) & '
                '(ASCII character 30) & (source of d)\nend tell')
    return ('tell application "%s"\nset t to active tab of front window\nset h to execute t javascript '
            '"document.documentElement.outerHTML"\nreturn (URL of t) & (ASCII character 30) & (title of t) & (ASCII character 30) & h\n'
            'end tell' % app)


def read(bundle, out):
    if bundle not in BROWSERS:
        return {"error": "unsupported"}
    osa = os.environ.get("OKUMA_OSASCRIPT") or "/usr/bin/osascript"
    try:
        r = subprocess.run([osa, "-e", script(bundle)], capture_output=True, text=True, timeout=30)
    except (OSError, subprocess.SubprocessError) as e:
        return {"error": "failed", "detail": str(e)[:200]}
    err = (r.stderr or "").strip()
    if r.returncode:
        if "-1743" in err or "Not authorized" in err or "not allowed to send" in err.lower():
            return {"error": "permission", "detail": err[-200:]}
        if "JavaScript" in err or "javascript" in err:
            return {"error": "javascript", "detail": err[-200:]}
        return {"error": "failed", "detail": err[-200:]}
    parts = r.stdout.rstrip("\n").split(SEP, 2)
    if len(parts) < 3 or not parts[2].strip() or parts[2].strip() == "missing value":
        return {"error": "empty"}
    with open(out, "w", encoding="utf-8") as f:
        f.write(parts[2])
    return {"url": parts[0], "title": parts[1], "file": out}


# --find: the link given (pasted, dragged, typed) may be open in a tab of a running browser; its page is then read from
# that tab (the user's session, the page as JavaScript built it). All windows and tabs of Safari, Edge and Chrome; only
# browsers that are already running are asked (none is started), no tab is activated or switched. Any problem (not
# running, no Automation permission, JavaScript from Apple Events off, a sleeping tab without page) means "not found"
# and the caller downloads the page as before.
#   python3 browser_page.py --find <url> <out.html> -> JSON {"url", "title", "file", "browser"} or {"error": "not_found", "reasons"}
def same_page(url):
    """A link compared with a tab's address: scheme and host in lower case, "www." dropped, the fragment and a trailing
    slash dropped, %xx in upper case, letters like ä as %C3%A4; the query is kept."""
    import re, unicodedata, urllib.parse
    p = urllib.parse.urlsplit(unicodedata.normalize("NFC", (url or "").strip()))
    host = (p.hostname or "").lower()
    if not host.isascii():
        host = ".".join(x.encode("idna").decode() if not x.isascii() else x for x in host.split("."))
    host = host[4:] if host.startswith("www.") else host
    if p.port and p.port not in (80, 443):
        host += ":%d" % p.port
    q = lambda s, safe: re.sub(r"%[0-9a-fA-F]{2}", lambda m: m.group(0).upper(), urllib.parse.quote(s, safe=safe + "%"))
    return urllib.parse.urlunsplit((p.scheme.lower(), host, q(p.path, "/:@!$&'()*+,;=~").rstrip("/"),
                                    q(p.query, "=&/:?@!$'()*+,;~"), ""))


def tabs_script(bundle):
    """Every tab of every window as lines "window<TAB>tab<TAB>URL"; "not running" when the browser is not running (the
    guard comes before the tell block, so a browser that is not running is not started)"""
    return ('if application id "%s" is running then\ntell application id "%s"\nset out to ""\n'
            'repeat with i from 1 to count of windows\ntry\nset w to window i\n'
            'repeat with j from 1 to count of tabs of w\ntry\n'
            'set out to out & i & (ASCII character 9) & j & (ASCII character 9) & ((URL of tab j of w) as text) & linefeed\nend try\nend repeat\n'
            'end try\nend repeat\nreturn out\nend tell\nend if\nreturn "not running"' % (bundle, bundle))


def tab_script(bundle, i, j):
    """One tab's URL, title and page (Safari: its source; Edge, Chrome: the page as built, by JavaScript)"""
    page = ("(source of t)" if bundle == "com.apple.Safari" else
            '(execute t javascript "document.documentElement.outerHTML")')
    title = "(name of t)" if bundle == "com.apple.Safari" else "(title of t)"
    return ('if application id "%s" is running then\ntell application id "%s"\nset w to window %d\nset t to tab %d of w\n'
            'set h to %s\nreturn ((URL of t) as text) & (ASCII character 30) & %s & (ASCII character 30) & h\nend tell\nend if\n'
            'return "not running"' % (bundle, bundle, i, j, page, title))


def _osa(script, timeout):
    osa = os.environ.get("OKUMA_OSASCRIPT") or "/usr/bin/osascript"
    r = subprocess.run([osa, "-e", script], capture_output=True, text=True, timeout=timeout)
    if r.returncode:
        err = (r.stderr or "").strip()
        if "-1743" in err or "Not authorized" in err or "not allowed to send" in err.lower():
            raise RuntimeError("no Automation permission")
        if "javascript" in err.lower():
            raise RuntimeError("Allow JavaScript from Apple Events is off")
        raise RuntimeError(err[-160:] or "osascript failed (%d)" % r.returncode)
    return r.stdout.rstrip("\n")


def find(url, out):
    want, reasons = same_page(url), []
    for bundle, app in BROWSERS.items():
        try:
            listing = _osa(tabs_script(bundle), 10)
            if listing.strip() == "not running":
                reasons.append("%s: not running" % app); continue
            hits = [x.split("\t", 2) for x in listing.splitlines() if x.count("\t") >= 2]
            hits = [(int(i), int(j)) for i, j, u in hits if same_page(u) == want]
            if not hits:
                reasons.append("%s: no tab with this page" % app); continue
            i, j = hits[0]
            parts = _osa(tab_script(bundle, i, j), 30).split(SEP, 2)
            if len(parts) < 3 or same_page(parts[0]) != want:
                reasons.append("%s: the tab changed" % app); continue
            if not parts[2].strip() or parts[2].strip() == "missing value":
                reasons.append("%s: the tab has no page (asleep or still loading)" % app); continue
            with open(out, "w", encoding="utf-8") as f:
                f.write(parts[2])
            return {"url": parts[0], "title": parts[1], "file": out, "browser": app}
        except (OSError, subprocess.SubprocessError, RuntimeError, ValueError) as e:
            reasons.append("%s: %s" % (app, str(e)[:160]))
    return {"error": "not_found", "reasons": reasons}


if __name__ == "__main__":
    if sys.argv[1] == "--find":
        print(json.dumps(find(sys.argv[2], sys.argv[3]), ensure_ascii=False))
    else:
        print(json.dumps(read(sys.argv[1], sys.argv[2]), ensure_ascii=False))
