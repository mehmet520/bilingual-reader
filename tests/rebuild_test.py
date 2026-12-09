"""rebuild_test.py - Settings > Output "Reading file only": the .html alone in the target folder, name-2 for the same name;
an existing reading file given again: its languages come back (pandoc), a new one is added, the kept ones are not
translated again; a text fixed by hand that changes the structure has the kept languages translated again.
Usage: python3 rebuild_test.py <project folder>"""
import glob, json, os, re, subprocess, sys, tempfile
K = sys.argv[1]; T = tempfile.mkdtemp(); bad = []
env = dict(os.environ, OKUMA_SESSIZ="1", OKUMA_NO_LOG="1", OKUMA_SETTINGS=T + "/s.json")
env.pop("OKUMA_LAYOUT", None); env.pop("OKUMA_HEDEF", None)


def mr(*a):
    return subprocess.run([sys.executable, os.path.join(K, "make_reader.py"), *a, "--engine", "mock", "--fallback", "none", "--json"],
                          capture_output=True, text=True, env=env, timeout=300)


open(T + "/brief.md", "w").write("Erster Satz hier ist lang genug. Zweiter Satz ist auch lang genug.\n\nDritter Satz ist hier.\n")
os.makedirs(T + "/o")
r1, r2 = mr(T + "/brief.md", "--hedef", T + "/o", "--langs", "tr"), mr(T + "/brief.md", "--hedef", T + "/o", "--langs", "tr")
files = sorted(os.listdir(T + "/o"))
if files != ["brief-2.html", "brief.html"]:
    bad.append("file only: %s %s" % (files, (r1.stderr or r1.stdout)[-200:]))
page = T + "/o/brief.html"
tr_before = re.search(r'<div class="v" data-v="tr"[^>]*>(.*?)</div>', open(page).read(), re.S).group(1)
r3 = mr(page, "--langs", "tr,en")
new = T + "/o/brief-3.html"
h = open(new).read() if os.path.exists(new) else ""
tabs = re.findall(r'<div class="v" data-v="([a-z]+)"', h)
tr_after = (re.search(r'<div class="v" data-v="tr"[^>]*>(.*?)</div>', h, re.S) or [None, ""])[1] if h else ""
r3b = mr(page, "--langs", "en")                     # TR not chosen: left out (the settings decide)
tabs_b = re.findall(r'<div class="v" data-v="([a-z]+)"', open(T + "/o/brief-4.html").read()) if os.path.exists(T + "/o/brief-4.html") else []
if sorted(tabs_b) != ["de", "en"]:
    bad.append("rebuild without tr: %s" % tabs_b)
if sorted(tabs) != ["de", "en", "tr"] or "[en]" not in h or tr_after != tr_before:
    bad.append("rebuild: tabs %s, kept tr %s; %s" % (tabs, tr_after == tr_before, (r3.stderr or r3.stdout)[-300:]))
# the text fixed by hand: a paragraph more in the source; Turkish is translated again
sys.path.insert(0, os.path.join(os.environ.get("OKUMA_READER") or os.path.join(K, "vendor/bilingual-reader/scripts")))
import from_html
os.environ["READER_PANDOC"] = next(p for p in ("/opt/homebrew/bin/pandoc", "/usr/local/bin/pandoc") if os.path.exists(p))
langs, meta = from_html.extract(page, T + "/edit")
with open(T + "/edit/de.md", "a") as f:
    f.write("\nEin neuer Absatz ist dazugekommen und braucht eine Übersetzung.\n")
os.makedirs(T + "/o2")
r4 = subprocess.run([sys.executable, os.path.join(K, "make_reader.py"), T + "/edit/de.md", "--hedef", T + "/o2", "--langs", "tr", "--engine", "mock",
                     "--fallback", "none", "--events"], capture_output=True, text=True, env=env, timeout=300)
h4 = "".join(open(p).read() for p in glob.glob(T + "/o2/*.html"))
if '"code": "retranslated", "langs": ["tr"]' not in r4.stdout or "[tr] Ein neuer Absatz" not in h4:
    bad.append("fixed text: %s" % r4.stdout[-400:])
# the folder of the folder layout stands for its reading file; another folder and a missing file say what to do
os.makedirs(T + "/f")
mr(T + "/brief.md", "--hedef", T + "/f", "--langs", "tr", "--layout", "folder")
r5 = mr(T + "/f/brief", "--langs", "tr,en")
r6 = mr(T + "/o2", "--langs", "en"); r7 = mr(T + "/nope.md", "--langs", "en")
j5 = json.loads(r5.stdout.strip().splitlines()[-1]) if r5.stdout.strip() else {}
if not str(j5.get("html", "")).endswith("brief-2.html") or "is a folder; choose a file in it" not in r6.stdout or "moved or deleted; choose it again" not in r7.stdout:
    bad.append("folder: %s | %s | %s" % (r5.stdout[-200:], r6.stdout[-200:], r7.stdout[-200:]))
subprocess.run(["/usr/bin/trash", T])
print("file only (name-2), rebuild keeps tr and adds en, a language not chosen is left out, a fixed text re-translates tr, a reading file's folder is rebuilt, other folders and missing files say what to do" if not bad else "; ".join(bad))
sys.exit(1 if bad else 0)
