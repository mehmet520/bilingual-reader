#!/usr/bin/env python3
"""voice_catalog.py - voices for the window's Audio settings: what can be chosen and what Auto picks.

  voice_catalog.py list                 -> JSON {lang: {"mac": [...], "microsoft": [...], "auto_mac", "auto_microsoft",
                                           "auto_microsoft_alt", "mac_good"}}
  voice_catalog.py play de "Anna (Premium)"      plays a sample sentence (Mac voice, `say`)
  voice_catalog.py play de de-DE-ChristophNeural    plays a sample sentence (Microsoft, edge-tts, online)

The selection rules are in recording/voices.py of the read-aloud module: for Microsoft the language's male voice
(EDGE_VOICE), else the female voice (EDGE_ALT), else Mac; for Mac only Premium/Enhanced, male first. They are only read
here, not repeated: the voice Auto shows is the voice the code that builds the reading file picks.
"""
import asyncio, json, os, shutil, subprocess, sys, tempfile, time

HOME = os.path.expanduser("~")
WORK = os.path.dirname(os.path.abspath(__file__))
import app_paths  # noqa: E402
sys.path.insert(0, app_paths.AUDIO)
from recording import microsoft, voices  # noqa: E402

LANGS = tuple(x["code"] for x in app_paths.languages())
CACHE = os.path.join(HOME, "Library/Caches", app_paths.APP_ID, "microsoft_voices.json")
SAMPLE = {x["code"]: x["sample"] for x in app_paths.languages()}


def quality(name):
    return "premium" if "(Premium)" in name else "enhanced" if "(Enhanced)" in name else "compact"


def mac_genders():
    """{ses adi: male|female|unspecified}: bin/apple-text voices (derlenmis, ~0,1 sn); yoksa voices.genders (swift -e)."""
    try:
        out = subprocess.run([os.path.join(WORK, "bin", "apple-text"), "voices"], capture_output=True, text=True, timeout=20).stdout
        g = dict(l.split("\t", 1) for l in out.splitlines() if "\t" in l)
        if g:
            return g
    except Exception:
        pass
    return voices.genders()


def microsoft_voices():
    """[(ad, cinsiyet)] Microsoft'un listesinden (internet); 30 gun onbellekte. Olmazsa onbellek, o da yoksa yalniz varsayilanlar.
    Multilingual sesler disarida (recording/voices.py: dili cumleden tahmin ediyorlar)."""
    try:
        if time.time() - os.path.getmtime(CACHE) < 30 * 86400:
            return json.load(open(CACHE))
    except Exception:
        pass
    try:
        mod = microsoft.edge_mod(lambda *_: None)
        vs = asyncio.run(asyncio.wait_for(mod.list_voices(), 15))
        r = [(v["ShortName"], v["Gender"].lower()) for v in vs if "Multilingual" not in v["ShortName"]]
        os.makedirs(os.path.dirname(CACHE), exist_ok=True)
        json.dump(r, open(CACHE, "w"))
        return r
    except Exception:
        try:
            return json.load(open(CACHE))
        except Exception:
            return [(v, "male") for v in voices.EDGE_VOICE.values()] + [(v, "female") for v in voices.EDGE_ALT.values()]


def catalog():
    vs = voices.voices() if os.path.exists("/usr/bin/say") else []
    gender, chosen = mac_genders(), voices.user_voices()
    ms = microsoft_voices()
    out = {}
    for lang in LANGS:
        loc = voices.LOCALE.get(lang, "")
        mine = [v for v in vs if v[1].startswith(lang + "_")]
        order = {"premium": 0, "enhanced": 1, "compact": 2}
        mac = [{"name": n, "locale": l, "quality": quality(n), "gender": gender.get(n, "unspecified")} for n, l in mine]
        mac.sort(key=lambda v: (order[v["quality"]], v["gender"] != "male", v["locale"] != loc, v["name"]))
        best, _ = voices.mac_candidates(lang, vs, None, chosen, gender)
        auto, alt = voices.EDGE_VOICE.get(lang), voices.EDGE_ALT.get(lang)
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
    mod = microsoft.edge_mod(lambda *_: None)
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
        shutil.rmtree(d, ignore_errors=True)


if __name__ == "__main__":
    a = sys.argv[1:]
    if a[:1] == ["list"]:
        print(json.dumps(catalog(), ensure_ascii=False))
    elif len(a) == 3 and a[0] == "play":
        sys.exit(play(a[1], a[2]))
    else:
        print(__doc__); sys.exit(2)
