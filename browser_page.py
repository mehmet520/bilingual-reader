# browser_page.py - the front tab of the browser in front, read with the user's own session (⌃⌥⌘R or ⌃⌥⇧T with nothing
# selected): Safari through AppleScript (the front document's URL, name and source), Edge and Chrome through AppleScript
# "execute javascript" in the active tab of the front window (the page as shown, also behind a login). Only the front tab
# is read; nothing is changed in the browser. Needs the Automation permission (macOS asks once) and, for Edge and Chrome,
# View > Developer > Allow JavaScript from Apple Events. Firefox and other browsers: the selection only.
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


if __name__ == "__main__":
    print(json.dumps(read(sys.argv[1], sys.argv[2]), ensure_ascii=False))
