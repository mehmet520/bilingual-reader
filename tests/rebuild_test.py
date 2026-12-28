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
# A page with sections (#) and numbered lists, like the Kita reading files (12.12.2026): rebuilt with its own languages it
# is not translated again, keeps its texts and its name; the folder layout gives back its Markdown as it was
R = os.path.join(os.environ.get("OKUMA_READER") or os.path.join(K, "vendor/bilingual-reader/scripts"), "build_reader.py")
DE = "# Teil A\n\n## Text 1\n\n1.  Erster Punkt ist hier.\n2.  Zweiter Punkt ist hier.\n\nEin Absatz folgt hier.\n\n## Text 2\n\n### Fragen\n\nNoch ein Text hier.\n\n# Teil B\n\n## Text 3\n\nLetzter Text ist da.\n"
TR = DE.replace("Teil", "Bölüm").replace("hier", "burada").replace("da.", "orada.")
def page_of(d, tr, name):
    os.makedirs(d)
    open(d + "/de.md", "w").write(DE); open(d + "/tr.md", "w").write(tr)
    json.dump({"title": "Lesetexte", "source_lang": "de", "name": name}, open(d + "/meta.json", "w"))
    subprocess.run([sys.executable, R, d, "--out-dir", T + "/k", "--name", name], capture_output=True, text=True)
    return T + "/k/" + name + ".html"
# the articles of the text (<main>): the page's scripts hold the word "<article" too (the shared page modules)
arts = lambda p: re.search(r'<main id="main".*?</main>', open(p).read(), re.S).group(0).count("<article") if os.path.exists(p) else -1
kp = page_of(T + "/ks", TR, "Kapitel-4_Lesetexte")
r8 = subprocess.run([sys.executable, os.path.join(K, "make_reader.py"), kp, "--langs", "tr", "--engine", "mock", "--fallback", "none",
                     "--events"], capture_output=True, text=True, env=env, timeout=300)
k2 = T + "/k/Kapitel-4_Lesetexte-2.html"
if "retranslated" in r8.stdout or arts(k2) != arts(kp) or arts(kp) != 3 or "[tr]" in open(k2).read() if os.path.exists(k2) else True:
    bad.append("sections and lists: %s articles %d -> %d; %s" % (sorted(os.listdir(T + "/k")), arts(kp), arts(k2), r8.stdout[-300:]))
# the build settings go into the page (buildinfo) and come back with from_html.py
bi = re.search(r'<script type="application/json" id="buildinfo">(.*?)</script>', open(k2).read() if os.path.exists(k2) else "", re.S)
bi = json.loads(bi.group(1)) if bi else {}
_, m8 = from_html.extract(k2, T + "/k2md") if os.path.exists(k2) else (None, {})
if bi.get("langs") != ["de", "tr"] or bi.get("audio") != "none" or m8.get("settings", {}).get("langs") != ["de", "tr"]:
    bad.append("buildinfo: %s | %s" % (bi, m8.get("settings")))
os.makedirs(T + "/kf")
r9 = mr(kp, "--langs", "tr", "--hedef", T + "/kf", "--layout", "folder")
md9 = T + "/kf/Kapitel-4_Lesetexte/de.md"
if not os.path.exists(md9) or open(md9).read().count("\n# ") + open(md9).read().startswith("# ") != 2:
    bad.append("folder layout from a page: %s" % (os.listdir(T + "/kf"), ))
# languages that do not match (a page built without --check) and no fixed text: an error, nothing translated again
bp = page_of(T + "/kb", re.sub(r"Ein Absatz[^\n]*\n\n", "", TR), "kaputt")
r10 = subprocess.run([sys.executable, os.path.join(K, "make_reader.py"), bp, "--langs", "tr", "--engine", "mock", "--fallback", "none",
                      "--events"], capture_output=True, text=True, env=env, timeout=300)
if "retranslated" in r10.stdout or "do not match each other" not in r10.stdout or os.path.exists(T + "/k/kaputt-2.html"):
    bad.append("mismatch without a fixed text: %s" % r10.stdout[-300:])
subprocess.run(["/usr/bin/trash", T])
print("file only (name-2), rebuild keeps tr and adds en, a language not chosen is left out, a fixed text re-translates tr, a reading file's folder is rebuilt, other folders and missing files say what to do; a page with sections and numbered lists is rebuilt without re-translation (same texts, same name -2), its folder layout keeps the # sections, mismatching languages without a fixed text are an error" if not bad else "; ".join(bad))
sys.exit(1 if bad else 0)
