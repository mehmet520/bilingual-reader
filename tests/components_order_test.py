"""components_order_test.py - external tools: Homebrew and the system first, the app's own downloaded copy only when there
is none; status gives version and path; check-updates compares the app's own copies with the latest release.
Usage: python3 components_order_test.py <project folder>"""
import json, os, subprocess, sys, tempfile
K = sys.argv[1]
T = tempfile.mkdtemp()
pb = os.path.join(T, "tools", "pandoc", "bin"); os.makedirs(pb)
with open(os.path.join(pb, "pandoc"), "w") as f:
    f.write("#!/bin/sh\necho 'pandoc 3.1.2'\n")
os.chmod(os.path.join(pb, "pandoc"), 0o755)
bad = []


def run(*args, **env):
    e = dict(os.environ, OKUMA_TOOLS=os.path.join(T, "tools"), **env)
    r = subprocess.run([sys.executable, os.path.join(K, "components.py"), *args], capture_output=True, text=True, env=e, timeout=60)
    return json.loads(r.stdout or "{}")


s = run("status")
system = os.path.exists("/opt/homebrew/bin/pandoc") or os.path.exists("/usr/local/bin/pandoc")
if system and (s.get("pandoc", "").startswith(T) or "pandoc" in s.get("app_copies", [])):
    bad.append("a system pandoc exists, but the app's copy was chosen: %s" % s.get("pandoc"))
if not system:
    bad.append("no Homebrew pandoc on this Mac: the order can't be checked")
h = run("status", OKUMA_HIDE_TOOLS="pandoc")
if not (h.get("pandoc", "").startswith(T) and h.get("app_copies") == ["pandoc"] and h.get("versions", {}).get("pandoc") == "3.1.2"):
    bad.append("no system copy: the app's copy with its version: %s" % json.dumps(h)[:200])
u = run("check-updates", OKUMA_HIDE_TOOLS="pandoc", OKUMA_LATEST='{"pandoc": "3.15"}')
same = run("check-updates", OKUMA_HIDE_TOOLS="pandoc", OKUMA_LATEST='{"pandoc": "3.1.2"}')
if u.get("pandoc") != {"installed": "3.1.2", "latest": "3.15", "update": True} or same.get("pandoc", {}).get("update") is not False:
    bad.append("check-updates: %s %s" % (u, same))
os.makedirs(os.path.join(T, "tools", "python", "edge_tts")); open(os.path.join(T, "tools", "python", "edge_tts", "version.py"), "w").write("__version__ = '7.0.1'\n")
e = run("check-updates", OKUMA_HIDE_TOOLS="edge-tts", OKUMA_LATEST='{"edge-tts": "7.4.2"}')
if e.get("edge-tts") != {"installed": "7.0.1", "latest": "7.4.2", "update": True}:
    bad.append("edge-tts update check: %s" % e)
if run("check-updates").get("pandoc"):
    bad.append("check-updates listed a Homebrew copy")
# yt-dlp: Homebrew's program before the app's package copy; a copy a skill run left in $TMPDIR is not used
os.makedirs(os.path.join(T, "tools", "python", "yt_dlp")); open(os.path.join(T, "tools", "python", "yt_dlp", "__init__.py"), "w").close()
os.makedirs(os.path.join(T, "tmp", "reader-yt-dlp", "yt_dlp"))
y = run("status", TMPDIR=os.path.join(T, "tmp"))
yh = run("status", TMPDIR=os.path.join(T, "tmp"), OKUMA_HIDE_TOOLS="yt-dlp")
if os.path.exists("/opt/homebrew/bin/yt-dlp") and y.get("yt-dlp") != "/opt/homebrew/bin/yt-dlp":
    bad.append("yt-dlp: Homebrew's program not first: %s" % y.get("yt-dlp"))
if yh.get("yt-dlp") != os.path.join(T, "tools", "python", "yt_dlp"):
    bad.append("yt-dlp without Homebrew: not the app's copy: %s" % yh.get("yt-dlp"))
subprocess.run(["/usr/bin/trash", os.path.join(T, "tools", "python", "yt_dlp")])
if run("status", TMPDIR=os.path.join(T, "tmp"), OKUMA_HIDE_TOOLS="yt-dlp").get("yt-dlp"):
    bad.append("a $TMPDIR copy of yt-dlp was used")
subprocess.run(["/usr/bin/trash", T])
print("system first, app copy last (pandoc, yt-dlp), no $TMPDIR copy; version and path; update check (pandoc, edge-tts)" if not bad else "; ".join(bad))
sys.exit(1 if bad else 0)
