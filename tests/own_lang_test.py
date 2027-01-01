"""own_lang_test.py - an English sentence (4+ words) inside a Turkish paragraph gets its own language span, also with
Markdown bold, inline code and in a list item; an English phrase inside a Turkish sentence stays Turkish (it is not a
sentence of its own) unless it is set off by quotes, bold or code: then it gets its own span and the page reads the
sentence in parts, each with its own voice (checked with what the page reads, through audio_texts.mjs in Edge/Chrome,
the same texts the recorded audio takes). A paragraph in Arabic inside the Turkish text is recorded with that text (--audio-langs tr), under its own language. Usage: python3 own_lang_test.py <project folder>"""
import glob, json, os, shutil, subprocess, sys, tempfile
K = sys.argv[1]
sys.path.insert(0, K)
from app_paths import READER
from source_language import block_langs
sys.path.insert(0, READER)
from reader_page import render_blocks, blocks_of
TR1, TR2 = "Bu bir Türkçe cümledir ve oldukça uzundur.", "Sonra yine Türkçe devam ediyoruz burada."
cases = {"plain": (f"{TR1} This is a short English sentence in the middle. {TR2}", True),
         "bold": (f"{TR1} **This is an English sentence** with bold words inside. {TR2}", True),
         "code": (f"{TR1} Run the `build_app.sh` script before you install it. {TR2}", True),
         "list": (f"- {TR1} The window keeps its size between launches. {TR2}", True),
         "phrase": (f'{TR1} Öneri: Use these settings for the shortcuts ve ayrıca lisans dosyası. {TR2}', False),
         "quoted": (f'{TR1} Öneri: "All rights reserved, viewing only" ve ayrıca lisans dosyası. {TR2}', True),
         "bold run": (f"{TR1} **Use these settings for the shortcuts** düğmesi onay satırı gösterir. {TR2}", True),
         "short run": (f'{TR1} Öneri: "Set up later" ile geçilir ve sonra yapılır. {TR2}', False)}
bad = []
for name, (body, want) in cases.items():
    bl = block_langs("# Başlık\n\n## Bölüm\n\n" + body + "\n", "tr")
    e = next(iter(next(iter(bl.values())).values())) if bl else {}
    b = blocks_of(body)
    got = 'span lang="en" class="ol"' in render_blocks(b, [x["s"] for x in b], langs=e and {"0": e}, lang="tr")
    if got != want: bad.append(f"{name}: span={got}")
# The page reads a sentence with a run in parts: Turkish, English, Turkish (in a browser)
T = tempfile.mkdtemp()
open(T + "/a.md", "w").write("# Başlık\n\n## Bölüm\n\n" + cases["quoted"][0] + "\n")
env = dict(os.environ, OKUMA_SESSIZ="1", OKUMA_NO_LOG="1", OKUMA_SETTINGS=T + "/s.json")
subprocess.run([sys.executable, os.path.join(K, "make_reader.py"), T + "/a.md", "--hedef", T + "/o", "--langs", "", "--audio", "none"],
               env=env, capture_output=True)
page = (glob.glob(T + "/o/*.html") + glob.glob(T + "/o/*/*.html") or [""])[0]   # reading file only, or a folder
r = subprocess.run(["node", os.path.join(READER, "../../sesli-okuma-modulu/scripts/audio_texts.mjs"), page, "tr"], capture_output=True, text=True, timeout=120)
try:
    got = json.loads(r.stdout)
except ValueError:
    got = {}
want_en = ["All rights reserved, viewing only"]
if got.get("en") != want_en or not any(x == "Öneri:" for x in got.get("tr", [])) or not any(x == "ve ayrıca lisans dosyası." for x in got.get("tr", [])):
    bad.append("read in parts: %s %s" % (json.dumps(got, ensure_ascii=False)[:300], r.stderr[-200:]))
# Recorded audio of the Turkish text alone (--audio-langs tr): a paragraph in Arabic that stands in it is recorded too, for an Arabic voice; the German text is not
TR, AR = "Bugün hava çok güzel ve biz dışarıda kalıyoruz.", "اللهم إني أسألك العفو والعافية في الدنيا والآخرة"
open(T + "/b.md", "w").write(TR + "\n\n" + AR + "\n")
subprocess.run([sys.executable, os.path.join(K, "make_reader.py"), T + "/b.md", "--hedef", T + "/p", "--source-lang", "tr", "--langs", "de", "--engine", "mock", "--fallback", "none"],
               env=env, capture_output=True)
page = (glob.glob(T + "/p/*.html") + glob.glob(T + "/p/*/*.html") or [""])[0]
r = subprocess.run(["node", os.path.join(READER, "../../sesli-okuma-modulu/scripts/audio_texts.mjs"), page, "tr"], capture_output=True, text=True, timeout=120)
try:
    got = {k: v for k, v in json.loads(r.stdout).items() if k != "_ayah"}
except ValueError:
    got = {}
if sorted(got) != ["ar", "tr"] or AR not in got["ar"] or TR not in got["tr"]:
    bad.append("to record of the Turkish text: %s %s" % (json.dumps(got, ensure_ascii=False)[:300], r.stderr[-200:]))
shutil.rmtree(T)
print("own-language sentences and runs: %d cases, read in parts, a paragraph in another language recorded with its text" % len(cases) if not bad else "; ".join(bad))
sys.exit(1 if bad else 0)
