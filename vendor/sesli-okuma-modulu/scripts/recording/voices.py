"""voices.py - which voice reads a language: Microsoft's, or one of this Mac; a sentence said by one of the Mac"""
import json, os, pathlib, platform, re, shutil, subprocess, wave

from .messages import msg
from .sound import RATE

HERE = pathlib.Path(__file__).resolve().parent
_json = lambda p: json.loads((HERE.parents[1] / "assets" / p).read_text(encoding="utf-8"))

RECORDING = _json("recording-voices.json")   # {language: [the Microsoft voice, the second one]}
_PAGE = _json("read-aloud-voices.json")      # the page's list: novelty voices are used in neither
NOVELTY = set(_PAGE["novelty"])
LOCALE = {c: (_PAGE["locales"].get(c) or ["-".join(v[0].split("-")[:2])])[0].replace("-", "_") for c, v in RECORDING.items()}


# Microsoft neural male voices (edge-tts --list-voices); the Multilingual voices guess the language from the sentence, so
# single-language ones were chosen (German Florian/Killian or English en-GB-RyanNeural can be chosen with --voice)
EDGE_VOICE = {c: v[0] for c, v in RECORDING.items()}
# Last resort (when macOS has no high-quality voice either): the language's second neural voice. Measured: tr-TR-AhmetNeural
# returned NoAudioReceived on every request while EmelNeural worked; a service-side fault, maybe temporary. Measured again the
# same evening: 0 of 15 requests (1 of 2 one by one); Turkish recording stays with Cem (Enhanced).
# A female voice in English too (en-GB-RyanNeural, male, before).
EDGE_ALT = {c: v[1] for c, v in RECORDING.items()}


# male macOS voices (by name; `say` gives no gender)
MALE = {"Cem", "Yannick", "Evan", "Jamie", "Daniel", "Xander", "Alex", "Aaron", "Arthur", "Oliver", "Tom", "Nathan", "Jorge",
        "Diego", "Juan", "Markus", "Martin", "Viktor", "Lee", "Rishi", "Thomas", "Luca", "Felipe", "Tarik", "Majed"}


def voices():
    """`say -v ?` -> [(name, locale)]. Eloquence voices ("Eddy (German (Germany))") and novelty voices are left out."""
    out = subprocess.run(["say", "-v", "?"], capture_output=True, text=True).stdout
    vs = []
    for line in out.splitlines():
        m = re.match(r"^(.+?)\s+([a-z]{2,3}_[A-Z0-9]{2,3})\s+#", line)
        if m and m.group(1).strip() not in NOVELTY and not re.search(r"\(.*\(", m.group(1)):
            vs.append((m.group(1).strip(), m.group(2)))
    return vs


def voice_setting():
    """The part of System Settings > Accessibility with the system's voices: macOS 26 renamed it"""
    return msg("Spoken Content" if 11 <= int((platform.mac_ver()[0] or "0").split(".")[0]) < 26 else "Read & Speak")


def user_voices():
    """The voices chosen per language on this Mac (System Settings > Accessibility > Read & Speak): {lang: voiceId}.
    Where (measured, macOS 26): com.apple.Accessibility, SpokenContentDefaultVoiceSelectionsByLanguage; for example
    voiceId com.apple.voice.enhanced.de-DE.Yannick. com.apple.speech.voice.prefs holds only SystemTTSLanguage."""
    import plistlib
    try:
        raw = subprocess.run(["defaults", "export", "com.apple.Accessibility", "-"], capture_output=True).stdout
        sel = plistlib.loads(raw).get("SpokenContentDefaultVoiceSelectionsByLanguage") or []
    except Exception:
        return {}
    return {sel[i]: sel[i + 1].get("voiceId", "") for i in range(0, len(sel) - 1, 2) if isinstance(sel[i + 1], dict)}


HQ = re.compile(r"\((?:Enhanced|Premium)\)")


def genders():
    """{voice name: 'male' | 'female' | 'unspecified'} from AVSpeechSynthesisVoice.gender; `say -v ?` gives no gender. The name is
    the same as in `say` ("Cem (Enhanced)"). First the Bilingual Reader app's compiled helper `apple-text voices` (~0.1 s):
    READER_APPLE_TEXT, or bin/apple-text next to the skill inside the app; otherwise `swift -e` (~1.3 s, needs the Command Line
    Tools). Measured: both give the same gender for every voice they share; swift also lists 7 compact and Siri voices
    that `say` does not offer, so the choice is the same. {} if neither works (the MALE name list is used)."""
    for helper in (os.environ.get("READER_APPLE_TEXT"), str(HERE.parents[2] / "bin" / "apple-text")):
        if helper and os.access(helper, os.X_OK):
            try:
                out = subprocess.run([helper, "voices"], capture_output=True, text=True, timeout=30).stdout
            except Exception:
                continue
            g = dict(line.split("\t", 1) for line in out.splitlines() if "\t" in line)
            if g:
                return g
    if not shutil.which("swift"):
        return {}
    code = ('import AVFoundation\nfor v in AVSpeechSynthesisVoice.speechVoices() { let g = v.gender == .male ? "male" : '
            'v.gender == .female ? "female" : "unspecified"; print("\\(v.name)\\t\\(g)") }')
    try:
        out = subprocess.run(["swift", "-e", code], capture_output=True, text=True, timeout=120).stdout
    except Exception:
        return {}
    return dict(line.split("\t", 1) for line in out.splitlines() if "\t" in line)


def mac_candidates(lang, vs, want=None, chosen=None, gender=None):
    """([voice, ...], reason). Installed Premium/Enhanced voices in order: male first, then female; within a gender the voice
    chosen for this language on this Mac, Premium, the page's locale. With --voice only that one. Compact (mechanical) and
    novelty voices are never used."""
    c = [v for v in vs if v[1].startswith(lang + "_")]
    if want:
        v = next((v for v in c if v[0] == want or v[0].split(" (")[0] == want), None)
        return ([v], msg("requested with --voice")) if v else ([], msg("--voice %s is not on this Mac") % want)
    hq = [v for v in c if HQ.search(v[0])]
    if not hq:
        return [], msg("no Premium/Enhanced voice")
    gender = gender or {}
    vid = (chosen or {}).get(lang, "")
    m = re.match(r"com\.apple\.(?:voice|eloquence|speech\.synthesis\.voice)\.(?:(compact|enhanced|premium)\.)?([a-z]{2,3})-([A-Z]{2,3})\.(.+)$", vid)
    sel = (m.group(4) + {"enhanced": " (Enhanced)", "premium": " (Premium)"}.get(m.group(1), "")) if m else ""
    male = lambda v: gender.get(v[0], "male" if v[0].split(" (")[0] in MALE else "female") == "male"
    rank = lambda v: (not male(v), v[0] != sel, "(Premium)" not in v[0], v[1] != LOCALE.get(lang), v[0])
    return sorted(hq, key=rank), msg("macOS Premium/Enhanced, male first") + (msg(" (gender from AVSpeechSynthesisVoice)") if gender else msg(" (gender from the name list)"))


def synth(voice, text, path):
    t = path.with_suffix(".txt")
    t.write_text(text)
    subprocess.run(["say", "-v", voice, "-f", str(t), "-o", str(path), "--file-format=WAVE", f"--data-format=LEI16@{RATE}"],
                   check=True, capture_output=True)
    with wave.open(str(path)) as w:
        return w.readframes(w.getnframes())
