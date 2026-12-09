"""ytdlp_path_test.py - yt-dlp in a folder outside the default import path (the app's tools/python):
the child process `python -m yt_dlp` must import it too (it failed with "No module named yt_dlp" on a Mac without
Homebrew's yt-dlp). A stand-in yt_dlp package answers --version. Usage: python3 ytdlp_path_test.py <project folder>"""
import importlib, os, subprocess, sys, tempfile
K = sys.argv[1]
T = tempfile.mkdtemp()
os.makedirs(os.path.join(T, "yt_dlp"))
open(os.path.join(T, "yt_dlp", "__init__.py"), "w").write("")
open(os.path.join(T, "yt_dlp", "__main__.py"), "w").write("print('stand-in 9999.1')\n")
bad = []
# 1. the skill's fetch_youtube: found through sys.path only -> the child gets PYTHONPATH
sys.path.insert(0, T)
os.environ.pop("PYTHONPATH", None)
sys.path.insert(1, os.path.join(K, "vendor", "bilingual-reader", "scripts") if not os.environ.get("OKUMA_READER") else os.environ["OKUMA_READER"])
import fetch_youtube as F
try:
    out = F.ytdlp("--version")
except SystemExit as e:
    out = "exit: %s" % e
if "stand-in 9999.1" not in str(out):
    bad.append("fetch_youtube child: %s" % str(out)[-200:])
# 2. the app: use_module puts the folder into PYTHONPATH for every child
os.environ["OKUMA_TOOLS"] = os.path.join(T, "tools"); os.makedirs(os.path.join(T, "tools", "python"))
os.rename(os.path.join(T, "yt_dlp"), os.path.join(T, "tools", "python", "yt_dlp"))
sys.path.remove(T); sys.modules.pop("yt_dlp", None)
sys.path.insert(0, K)
import app_paths
importlib.reload(app_paths)
d = app_paths.use_module("yt_dlp")
r = subprocess.run([sys.executable, "-m", "yt_dlp", "--version"], capture_output=True, text=True)
if d != os.path.join(T, "tools", "python") or "stand-in 9999.1" not in r.stdout:
    bad.append("use_module: %s %s %s" % (d, r.stdout.strip(), r.stderr.strip()[-200:]))
subprocess.run(["/usr/bin/trash", T])
print("yt-dlp outside the default path: the child process imports it" if not bad else "; ".join(bad))
sys.exit(1 if bad else 0)
