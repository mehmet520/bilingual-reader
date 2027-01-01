"""old_audio_test.py - a reading file with recorded audio rebuilt with the same audio type: its recordings are reused as they
are (--old-audio; nothing recorded again when the text is unchanged); rebuilt with None: no audio; the copy without audio
(strip_audio.py) says so in its buildinfo. Usage: python3 old_audio_test.py <project folder>"""
import json, os, re, shutil, subprocess, sys, tempfile
K = sys.argv[1]; T = tempfile.mkdtemp(); bad = []
R = os.environ.get("OKUMA_READER") or os.path.join(K, "vendor/bilingual-reader/scripts")
env = dict(os.environ, OKUMA_SESSIZ="1", OKUMA_NO_LOG="1", OKUMA_SETTINGS=T + "/s.json")
env.pop("OKUMA_LAYOUT", None); env.pop("OKUMA_HEDEF", None)
os.makedirs(T + "/s")
open(T + "/s/de.md", "w").write("# Teil\n\n## Text\n\nGuten Morgen, wie geht es dir heute?\n\nDas Wetter ist schön.\n")
open(T + "/s/tr.md", "w").write("# Bölüm\n\n## Metin\n\nGünaydın, bugün nasılsın?\n\nHava güzel.\n")
json.dump({"title": "Probe", "source_lang": "de", "name": "probe", "settings": {"langs": ["de", "tr"]}}, open(T + "/s/meta.json", "w"))
r0 = subprocess.run([sys.executable, R + "/build_reader.py", T + "/s", "--out-dir", T + "/o", "--name", "probe", "--audio", "local",
                     "--audio-langs", "de"], capture_output=True, text=True, timeout=600)
page = T + "/o/probe.html"
aud = lambda p: dict(re.findall(r'<script type="text/plain" id="aud-([a-z]+)">([^<]*)</script>', open(p).read())) if os.path.exists(p) else {}
if "de" not in aud(page):
    # 77: it could not run here (test_all.sh counts it as skipped). With a voice that records, no recording is a failure
    shutil.rmtree(T)
    voices = json.loads(subprocess.run([sys.executable, os.path.join(K, "voice_catalog.py"), "list"], capture_output=True, text=True, check=True).stdout)
    if (voices.get("de") or {}).get("auto_mac"):
        print("a German voice is here, but nothing was recorded: %s" % (r0.stderr or r0.stdout)[-400:]); sys.exit(1)
    print("skipped: no Mac voice recorded German here"); sys.exit(77)
mr = lambda *a: subprocess.run([sys.executable, os.path.join(K, "make_reader.py"), page, "--langs", "tr", "--engine", "mock", "--fallback", "none",
                                "--json", *a], capture_output=True, text=True, env=env, timeout=600)
r1 = mr("--audio", "mac", "--audio-langs", "de"); r2 = mr()
a1, p2 = aud(T + "/o/probe-2.html"), T + "/o/probe-3.html"
if a1.get("de") != aud(page)["de"]:
    bad.append("same audio type: recording not reused %s" % (r1.stdout or r1.stderr)[-200:])
if not os.path.exists(p2) or 'id="audmap"' in open(p2).read():
    bad.append("None: audio left in the new version %s" % (r2.stdout or r2.stderr)[-200:])
subprocess.run([sys.executable, R + "/strip_audio.py", T + "/o/probe-2.html"], capture_output=True)
bi = re.search(r'id="buildinfo">(.*?)</script>', open(T + "/o/probe-2-no-audio.html").read()) if os.path.exists(T + "/o/probe-2-no-audio.html") else None
bi = json.loads(bi.group(1)) if bi else {}
if bi.get("audio") != "none" or bi.get("voices") or bi.get("audio_langs"):
    bad.append("copy without audio: buildinfo %s" % bi)
shutil.rmtree(T)
print("a rebuild with the same audio type reuses the recording as it is, with None the new version has no audio, the copy without audio says so in its buildinfo" if not bad else "; ".join(bad))
sys.exit(1 if bad else 0)
