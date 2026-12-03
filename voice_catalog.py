#!/Users/myilm/Agent-Works/00_Ortak/python3
"""voice_catalog.py - voices for the window's Audio settings: what can be chosen and what Auto picks.

  voice_catalog.py list                 -> JSON {lang: {"mac": [...], "microsoft": [...], "auto_mac", "auto_microsoft",
                                           "auto_microsoft_alt", "mac_good"}}
  voice_catalog.py play de "Anna (Premium)"      plays a sample sentence (Mac voice, `say`)
  voice_catalog.py play de de-DE-ChristophNeural    plays a sample sentence (Microsoft, edge-tts, online)

Secim kurallari html-okuma-dosyasi skill'inin reader_audio.py'sindedir (kullanici karari 29.10.2026, ÖNERİ-230): Microsoft'ta
dilin erkek sesi (EDGE_VOICE), olmazsa kadin sesi (EDGE_ALT), olmazsa Mac; Mac'te yalniz Premium/Enhanced, once erkek. Burada
yalniz okunur, tekrarlanmaz: Auto'nun gosterdigi ses okuma dosyasini ureten kodun sectigi sestir.
"""
import asyncio, json, os, subprocess, sys, tempfile, time

HOME = os.path.expanduser("~")
WORK = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HOME, ".agent-skills", "html-okuma-dosyasi", "scripts"))
import reader_audio as ra  # noqa: E402

LANGS = ("de", "tr", "en", "es", "nl", "ar")
CACHE = os.path.join(HOME, "Library/Caches/com.myilm.okumadosyasi/microsoft_voices.json")
SAMPLE = {"de": "Guten Tag. So klingt diese Stimme beim Vorlesen.", "tr": "Merhaba. Bu ses okuma dosyasını böyle okur.",
          "en": "Hello. This is how this voice reads your text.", "es": "Hola. Así suena esta voz al leer el texto.",
          "nl": "Hallo. Zo klinkt deze stem bij het voorlezen.", "ar": "مرحبا. هكذا يبدو هذا الصوت عند القراءة."}


def quality(name):
    return "premium" if "(Premium)" in name else "enhanced" if "(Enhanced)" in name else "compact"


def mac_genders():
    """{ses adi: male|female|unspecified}: bin/apple-text voices (derlenmis, ~0,1 sn); yoksa reader_audio.genders (swift -e)."""
    try:
        out = subprocess.run([os.path.join(WORK, "bin", "apple-text"), "voices"], capture_output=True, text=True, timeout=20).stdout
        g = dict(l.split("\t", 1) for l in out.splitlines() if "\t" in l)
        if g:
            return g
    except Exception:
        pass
    return ra.genders()


def microsoft_voices():
    """[(ad, cinsiyet)] Microsoft'un listesinden (internet); 30 gun onbellekte. Olmazsa onbellek, o da yoksa yalniz varsayilanlar.
    Multilingual sesler disarida (reader_audio: dili cumleden tahmin ediyorlar)."""
    try:
        if time.time() - os.path.getmtime(CACHE) < 30 * 86400:
            return json.load(open(CACHE))
    except Exception:
        pass
    try:
        mod = ra.edge_mod(lambda *_: None)
        vs = asyncio.run(asyncio.wait_for(mod.list_voices(), 15))
        r = [(v["ShortName"], v["Gender"].lower()) for v in vs if "Multilingual" not in v["ShortName"]]
        os.makedirs(os.path.dirname(CACHE), exist_ok=True)
        json.dump(r, open(CACHE, "w"))
        return r
    except Exception:
        try:
            return json.load(open(CACHE))
        except Exception:
            return [(v, "male") for v in ra.EDGE_VOICE.values()] + [(v, "female") for v in ra.EDGE_ALT.values()]


def catalog():
    vs = ra.voices() if os.path.exists("/usr/bin/say") else []
    gender, chosen = mac_genders(), ra.user_voices()
    ms = microsoft_voices()
    out = {}
    for lang in LANGS:
        loc = ra.LOCALE.get(lang, "")
        mine = [v for v in vs if v[1].startswith(lang + "_")]
        order = {"premium": 0, "enhanced": 1, "compact": 2}
        mac = [{"name": n, "locale": l, "quality": quality(n), "gender": gender.get(n, "unspecified")} for n, l in mine]
        mac.sort(key=lambda v: (order[v["quality"]], v["gender"] != "male", v["locale"] != loc, v["name"]))
        best, _ = ra.mac_candidates(lang, vs, None, chosen, gender)
        auto, alt = ra.EDGE_VOICE.get(lang), ra.EDGE_ALT.get(lang)
        mloc = loc.replace("_", "-")
        m = [{"name": n, "gender": g} for n, g in ms if n.startswith(lang + "-")]
        m.sort(key=lambda v: (v["name"] != auto, v["name"] != alt, not v["name"].startswith(mloc + "-"), v["gender"] != "male", v["name"]))
        out[lang] = {"mac": mac, "microsoft": m, "auto_mac": best[0][0] if best else None, "auto_microsoft": auto,
                     "auto_microsoft_alt": alt, "mac_good": bool(best)}
    return out


def play(lang, voice):
    text = SAMPLE.get(lang, SAMPLE["en"])
    if "Neural" not in voice:
        return subprocess.run(["say", "-v", voice, text]).returncode
    mod = ra.edge_mod(lambda *_: None)
    if not mod:
        print("edge-tts yok"); return 1
    d = tempfile.mkdtemp()
    p = os.path.join(d, "sample.mp3")
    try:
        asyncio.run(asyncio.wait_for(mod.Communicate(text, voice).save(p), 20))
        return subprocess.run(["afplay", p]).returncode
    except Exception as e:
        print(type(e).__name__); return 1
    finally:
        subprocess.run(["/usr/bin/trash", d], capture_output=True)


if __name__ == "__main__":
    a = sys.argv[1:]
    if a[:1] == ["list"]:
        print(json.dumps(catalog(), ensure_ascii=False))
    elif len(a) == 3 and a[0] == "play":
        sys.exit(play(a[1], a[2]))
    else:
        print(__doc__); sys.exit(2)
