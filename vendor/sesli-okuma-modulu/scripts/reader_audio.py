# Pre-made audio for a reading file: with the screen locked Web Speech stops, an <audio> element keeps playing.
# For each language the whole document is ONE audio file (AAC, .m4a) plus a sentence time table {sentence: [start, end]} in s,
# embedded in the page as base64. Why one file: switching sources at a text boundary needs JavaScript, which does not run
# with the screen locked; one file plays on by itself. The files cannot sit next to the page: a tablet reader keeps only the HTML.
# The sentences come from the page itself (audio_texts.mjs). Voice order (always a high-quality voice, a male voice preferred):
# 1) a Microsoft neural voice through edge-tts (online; the text goes to Microsoft); 2) else macOS `say`: the Premium/Enhanced
# voice chosen for that language on this Mac, else an installed Premium/Enhanced voice (male first); 3) else that language
# is not recorded and the page uses Web Speech. Compact (mechanical) and novelty voices are never used. Encoding: afconvert, Mac only.
# edge-tts is asked sentence by sentence (measured, 49 English sentences: 41 s one by one; the whole text in one request took 222 s
# and returned 48 SentenceBoundary for 49 sentences, so the timing broke). With 8 parallel requests 8 sentences got NoAudioReceived: 4 parallel + retry.
import array, asyncio, base64, datetime, hashlib, html, json, os, pathlib, re, shutil, statistics, subprocess, sys, tempfile, time, urllib.request, wave
from concurrent.futures import ThreadPoolExecutor

HERE = pathlib.Path(__file__).resolve().parent
_json = lambda p: json.loads((HERE / p).read_text(encoding="utf-8"))
RECORDING = _json("../assets/recording-voices.json")   # {language: [the Microsoft voice, the second one]}
_PAGE = _json("../assets/read-aloud-voices.json")      # the page's list: novelty voices are used in neither
NOVELTY = set(_PAGE["novelty"])
LOCALE = {c: (_PAGE["locales"].get(c) or ["-".join(v[0].split("-")[:2])])[0].replace("-", "_") for c, v in RECORDING.items()}
sys.path.insert(0, str(HERE.parent.parent / "sayfa-cekirdegi" / "scripts"))
from whole_file import whole, write_whole  # noqa: E402
_MSGS = None


def msg(text):
    """text in the language of READER_UI_LANG (de|tr|en; default English: agents read this output), German and Turkish in messages.json"""
    global _MSGS
    if _MSGS is None:
        _MSGS = _json("messages.json")
    return _MSGS.get(text, {}).get((os.environ.get("READER_UI_LANG") or "en")[:2].lower()) or text


# Microsoft neural male voices (edge-tts --list-voices); the Multilingual voices guess the language from the sentence, so
# single-language ones were chosen (German Florian/Killian or English en-GB-RyanNeural can be chosen with --voice)
EDGE_VOICE = {c: v[0] for c, v in RECORDING.items()}
# Last resort (when macOS has no high-quality voice either): the language's second neural voice. Measured: tr-TR-AhmetNeural
# returned NoAudioReceived on every request while EmelNeural worked; a service-side fault, maybe temporary. Measured again the
# same evening: 0 of 15 requests (1 of 2 one by one); Turkish recording stays with Cem (Enhanced).
# A female voice in English too (en-GB-RyanNeural, male, before).
EDGE_ALT = {c: v[1] for c, v in RECORDING.items()}
EDGE_LIB = pathlib.Path.home() / "Library/Caches/bilingual-reader/pylib"  # edge-tts is installed here (pip --target)
# male macOS voices (by name; `say` gives no gender)
MALE = {"Cem", "Yannick", "Evan", "Jamie", "Daniel", "Xander", "Alex", "Aaron", "Arthur", "Oliver", "Tom", "Nathan", "Jorge",
        "Diego", "Juan", "Markus", "Martin", "Viktor", "Lee", "Rishi", "Thomas", "Luca", "Felipe", "Tarik", "Majed"}
RATE = 22050      # output of say; enough for speech
# Silence around sentences: each sentence's own leading and trailing silence is trimmed (below TRIM_DB, leaving MARGIN)
# and a fixed pad is put instead. Measured: edge-tts voices left 0.8-1.5 s between sentences, macOS say 0.3 s;
# with Pause 0.1 s German waited 1.5 s. The leading pad keeps the first syllable when playback pauses and resumes. The page
# shortens its wait by the sum of the pads (audmap "pad").
# Gap between sentences: the voice's own gap (silence at the start + end of a sentence, the median of the sentences in that
# file) is kept when shorter than LIMIT; when longer it is shortened to a total of STD (LEAD at the start, the rest at the end).
# Measured (Microsoft MP3): en 0.13 + 0.35 = 0.48 (kept); de 0.19 + 0.90 and tr 0.39 + 1.07 (to 0.40). LEAD: the first
# syllable is not swallowed when playback pauses and resumes (at least 0.12 s). A longer gap comes from the player's Pause setting, which includes this gap.
LIMIT, STD, LEAD = 0.5, 0.40, 0.13
TRIM_DB = -50
MARGIN = 0.025
# Silence at the end of the file: during a Pause wait the <audio> plays on here instead of stopping; with the screen locked iOS
# froze the page of a stopped audio (audmap "sil")
SIL = 5.0
# HE-AAC 16k. Measured (55.7 s Turkish + verse + prayer): MB/min AAC 32k 0.238, 24k 0.181, HE-AAC 16k 0.125.
# Edge starts HE-AAC audio 44 ms late (AAC 0); this stays inside the LEAD silence (0.13 s) at the start of a sentence.
CODEC, BITRATE = "aach", 16000


def voices():
    """`say -v ?` -> [(name, locale)]. Eloquence voices ("Eddy (German (Germany))") and novelty voices are left out."""
    out = subprocess.run(["say", "-v", "?"], capture_output=True, text=True).stdout
    vs = []
    for line in out.splitlines():
        m = re.match(r"^(.+?)\s+([a-z]{2,3}_[A-Z0-9]{2,3})\s+#", line)
        if m and m.group(1).strip() not in NOVELTY and not re.search(r"\(.*\(", m.group(1)):
            vs.append((m.group(1).strip(), m.group(2)))
    return vs


def user_voices():
    """The voices chosen per language on this Mac (System Settings > Accessibility > Spoken Content): {lang: voiceId}.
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
    for helper in (os.environ.get("READER_APPLE_TEXT"), str(HERE.parents[1] / "bin" / "apple-text")):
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

def edge_mod(log=print):
    """The edge_tts module; installed into EDGE_LIB if missing. None if that fails (offline, no pip)."""
    for attempt in range(2):
        try:
            if str(EDGE_LIB) not in sys.path:
                sys.path.insert(0, str(EDGE_LIB))
            import edge_tts
            return edge_tts
        except ImportError:
            if attempt:
                break
            EDGE_LIB.mkdir(parents=True, exist_ok=True)
            r = subprocess.run([sys.executable, "-m", "pip", "install", "-q", "--target", str(EDGE_LIB), "edge-tts"],
                               capture_output=True, text=True)
            if r.returncode:
                log(msg("edge-tts could not be installed: %s") % (r.stderr.strip().splitlines() or ["?"])[-1])
                break
    return None


def _edges(p):
    """(samples, first sample of speech, sample after the last one) or, if all is silence, (samples, None, None)."""
    a = array.array("h")
    a.frombytes(p)
    if sys.byteorder == "big":
        a.byteswap()
    thr = int(32768 * 10 ** (TRIM_DB / 20))
    i = next((k for k, v in enumerate(a) if abs(v) > thr), None)
    if i is None:
        return a, None, None
    return a, i, len(a) - next(k for k, v in enumerate(reversed(a)) if abs(v) > thr)


def natural(p):
    """The raw sentence's own leading and trailing silence (s), or None."""
    a, i, j = _edges(p)
    return None if i is None else (i / RATE, (len(a) - j) / RATE)


def pad_for(nat):
    """nat: [(start, end), ...] own silence of the raw sentences -> (leading pad, trailing pad); the MARGIN left by trimming is included."""
    if nat:
        lead, tail = statistics.median(x[0] for x in nat), statistics.median(x[1] for x in nat)
        if lead + tail < LIMIT:
            return round(max(0.0, lead - MARGIN), 3), round(max(0.0, tail - MARGIN), 3)
    return round(LEAD - MARGIN, 3), round(STD - LEAD - MARGIN, 3)


def trim(p):
    """Trims the sentence's leading and trailing silence (below TRIM_DB), leaving MARGIN. Unchanged if it is all silence."""
    a, i, j = _edges(p)
    if i is None:
        return p
    m = int(MARGIN * RATE)
    out = a[max(0, i - m):min(len(a), j + m)]
    if sys.byteorder == "big":
        out.byteswap()
    return out.tobytes()


def clip(p, voice, f=None, words=None):
    """What make keeps of a sentence: (trimmed PCM, voice, mp3 path or None, (speech start, end) s or None, words from the start of the trimmed PCM or None)"""
    n = natural(p)
    cut = max(0.0, n[0] - MARGIN) if n else 0.0
    return (trim(p), voice, f, (n[0], len(p) / 2 / RATE - n[1]) if f and n else None, [[t - cut, k] for t, k in words] if words else None)


def to_pcm(src, path):
    """Any audio file -> 16-bit mono RATE Hz PCM (afconvert)."""
    subprocess.run(["afconvert", "-f", "WAVE", "-d", f"LEI16@{RATE}", "-c", "1", str(src), str(path)], check=True, capture_output=True)
    with wave.open(str(path)) as w:
        return w.readframes(w.getnframes())


# Quran verses: a recording per verse, by EveryAyah folder name (--reciter); default Minshawy, Alafasy with
# Alafasy_128kbps.
# The same file is at three addresses (measured: 013028.mp3 is 296878 bytes at each). A downloaded verse is written to the text's cache.
RECITER = "Minshawy_Murattal_128kbps"
QURAN_URLS = ["https://everyayah.com/data/{r}/{f}.mp3", "https://mirrors.quranicaudio.com/everyayah/{r}/{f}.mp3"]
QURAN_ALT = {"Alafasy_128kbps": "https://verses.quran.com/Alafasy/mp3/{f}.mp3"}
# Part of a verse: [2:125:10-14] is words 10 to 14 of the verse ("10-" to the end). Word times are in quran.com's
# surah recording (qdc, ms); EveryAyah's verse file is another cut of the same recitation (2:125: 29.60 / 30.04 s), the times do not fit it.
# The part is fetched from the surah file with a range request: the file is a constant-bitrate MP3 (measured: Minshawy 2.mp3, 128 kbit/s, 131.5 MB).
QDC = {"Minshawy_Murattal_128kbps": 9, "Alafasy_128kbps": 7}
FADE = 0.03
QDC_API = "https://api.qurancdn.com/api/qdc/audio/reciters/{r}/audio_files?chapter={s}&segments=true"
WORDS_API = "https://api.quran.com/api/v4/verses/by_key/{k}?words=true&word_fields=text_uthmani"
_BR1 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320]
_SR1 = [44100, 48000, 32000]


def _url(u, rng=None, timeout=60):
    h = {"User-Agent": "Mozilla/5.0"}
    if rng:
        h["Range"] = "bytes=%d-%d" % rng
    return urllib.request.urlopen(urllib.request.Request(u, headers=h), timeout=timeout).read()


def ayah_words(key):
    """Words on quran.com (without the verse-end mark): [(position, text)]"""
    v = json.loads(_url(WORDS_API.format(k=key)))["verse"]["words"]
    return [(w["position"], w["text_uthmani"]) for w in v if w.get("char_type_name") == "word"]


def _frame(b, i):
    """(bitrate kbit/s, sample rate, frame length) if an MPEG-1 Layer III frame header is at i, else None."""
    if i + 4 > len(b) or b[i] != 0xFF or (b[i + 1] & 0xFE) != 0xFA:
        return None
    bri, sri, pad = b[i + 2] >> 4, (b[i + 2] >> 2) & 3, (b[i + 2] >> 1) & 1
    if not 0 < bri < 15 or sri == 3:
        return None
    br, sr = _BR1[bri], _SR1[sri]
    return br, sr, 144000 * br // sr + pad


def _whole(path, data):
    """Writes a cache file whole or not at all: a build stopped while it writes leaves no cut-off file that later builds would take for a good one"""
    with whole(path) as part:
        pathlib.Path(part).write_bytes(data)


def qdc_part(s, a, w0, w1, reciter, adir, td):
    """Words w0..w1 of the verse (w1 None: to the end) -> PCM or None."""
    rid = QDC.get(reciter)
    if not rid:
        return None
    d = adir / f"qdc-{rid}"
    d.mkdir(parents=True, exist_ok=True)
    j = d / f"{s}.json"
    if not j.exists():
        f = json.loads(_url(QDC_API.format(r=rid, s=s)))["audio_files"][0]
        b = _url(f["audio_url"], (0, 65535))
        i = 10 + ((b[6] & 127) << 21 | (b[7] & 127) << 14 | (b[8] & 127) << 7 | (b[9] & 127)) if b[:3] == b"ID3" else 0
        while i < len(b) and not (_frame(b, i) and _frame(b, i + _frame(b, i)[2])):
            i += 1
        if i >= len(b):
            return None
        _whole(j, json.dumps({"url": f["audio_url"], "start": i, "br": _frame(b, i)[0],
                              "v": {v["verse_key"]: [x[1:] for x in v["segments"]] for v in f["verse_timings"]}}).encode())
    info = json.loads(j.read_text())
    seg = info["v"].get(f"{s}:{a}")
    if not seg or w0 < 1 or w0 > len(seg) or (w1 or len(seg)) < w0:
        return None
    t0, t1 = seg[w0 - 1][0], seg[min(w1 or len(seg), len(seg)) - 1][1]
    bps = info["br"] * 1000 // 8   # bytes/s
    lo = info["start"] + max(0, int((t0 - 400) / 1000 * bps))
    b = _url(info["url"], (lo, info["start"] + int((t1 + 400) / 1000 * bps)))
    k = 0
    while k < len(b) and not (_frame(b, k) and _frame(b, k + _frame(b, k)[2])):
        k += 1
    p = td / f"qp{s}_{a}_{w0}.mp3"
    p.write_bytes(b[k:])
    pcm = to_pcm(p, td / f"qp{s}_{a}_{w0}.wav")
    z = (lo + k - info["start"]) / bps * 1000   # time of the part's first frame (ms)
    i0, i1 = int((t0 - z) / 1000 * RATE), int((t1 - z) / 1000 * RATE)
    a = array.array("h", pcm[max(0, i0) * 2:i1 * 2])
    n = min(int(FADE * RATE), len(a) // 2)   # words are read without a break; no click at the cut (measured: 2:125 start of word 7 at -12.9 dB)
    for k in range(n):
        a[k] = a[k] * k // n
        a[-1 - k] = a[-1 - k] * k // n
    return a.tobytes()


def quran_fetch(spec, reciter, adir, td):
    """spec "13:28", "103:1-3", "2:125:10-14" (words) or several separated by commas -> PCM one after another (the reciter's silence
    between verses stays, only the start and the end are trimmed) or None (a part could not be fetched)."""
    d = adir / ("quran-" + reciter)
    d.mkdir(parents=True, exist_ok=True)
    pcm = b""
    for item in spec.split(","):
        s, a, *w = item.split(":")
        if w:
            w0, _, w1 = w[0].partition("-")
            try:
                part = qdc_part(int(s), int(a), int(w0), int(w1) if w1 else None, reciter, adir, td)
            except Exception:
                part = None
            if not part:
                return None
            pcm += part
            continue
        got = _ayahs(s, a, reciter, d, td)
        if got is None:
            return None
        pcm += got
    return trim(pcm)


def _ayahs(s, a, reciter, d, td):
    a0, _, a1 = a.partition("-")
    pcm = b""
    for k in range(int(a0), int(a1 or a0) + 1):
        f = f"{int(s):03d}{k:03d}"
        p = d / (f + ".mp3")
        if not p.exists():
            for u in QURAN_URLS + [QURAN_ALT.get(reciter)]:
                if not u:
                    continue
                try:
                    req = urllib.request.Request(u.format(r=reciter, f=f), headers={"User-Agent": "Mozilla/5.0"})
                    b = urllib.request.urlopen(req, timeout=60).read()
                except Exception:
                    continue
                if len(b) > 1000 and (b[:3] == b"ID3" or b[0] == 0xFF):
                    _whole(p, b)
                    break
            else:
                return None
        pcm += to_pcm(p, td / f"q{f}.wav")
    return pcm


# Requests sent to Microsoft at once (measured, tr-TR-AhmetNeural, 600 sentences, 0 errors): 4 -> ~176 sentences/min,
# 16 -> ~720, 32 -> ~1420, 64 -> ~1620. 32 was chosen: 64 is only 14 % faster and loads Microsoft more. No parallel processes needed.
NET_JOBS = 32
# Refusal under load: sentences the main voice did not get are asked once more after RETRY_WAIT s with RETRY_JOBS requests,
# before the fallback voice (only if some came back; if none did, there is no network and nothing waits).
RETRY_WAIT, RETRY_JOBS = 30, 4


def edge_fetch(mod, voice, items, adir, td, stat, net=True, jobs=None):
    """{sentence: (raw PCM, mp3 path, words)}: the cache first (adir/<voice>/<hash>.mp3, its words in .json), else Microsoft (4 parallel, 4 tries). A sentence
    not received is missing from the result (the next voice tries). net=False: cache only. stat["cache"] and stat["net"] count.
    Shared cache: a sentence not in its own folder is looked for in the other texts' folders with the same voice and text (same
    file name); when found it becomes a hard link here: no extra space, and it stays when the other folder is cleaned. The whole
    of a large file made in parallel parts uses the parts' audio (4349 sentences had been asked again)."""
    d = adir / voice
    d.mkdir(parents=True, exist_ok=True)
    shared = {}
    try:
        if CACHE in d.resolve().parents:
            for p in CACHE.glob(f"*/audio/*/{voice}/*.mp3"):
                if p.parent != d:
                    shared.setdefault(p.name, p)
    except OSError:
        pass

    async def say(t, path):
        """One sentence from Microsoft into path -> where its words begin: [[seconds, the letter in the text], ...]"""
        try:
            c = mod.Communicate(t, voice, boundary="WordBoundary")
        except TypeError:       # an earlier edge-tts gives the words without being asked
            c = mod.Communicate(t, voice)
        words, pos = [], 0
        with open(path, "wb") as f:
            async for x in c.stream():
                if x["type"] == "audio":
                    f.write(x["data"])
                elif x["type"] == "WordBoundary":
                    w = html.unescape(x["text"])
                    k = t.find(w, pos)
                    if k >= 0:
                        words.append([round(x["offset"] / 1e7, 2), k])
                        pos = k + len(w)
        return words

    def words_of(mp3):
        try:
            return json.loads(mp3.with_suffix(".json").read_text())
        except (OSError, ValueError):
            return None         # a recording from before the words were kept: only its sentence is marked

    async def one(i, t, sem):
        mp3 = d / (hashlib.sha1(f"{voice}\n{t}".encode()).hexdigest()[:24] + ".mp3")
        o = shared.get(mp3.name)
        if not mp3.exists() and o is not None:
            try:
                os.link(o, mp3)
            except OSError:
                try:
                    _whole(mp3, o.read_bytes())
                except OSError:
                    pass
            w = words_of(o)
            if w is not None:
                write_whole(mp3.with_suffix(".json"), json.dumps(w))
        if mp3.exists() and mp3.stat().st_size:
            stat["cache"] += 1
            return t, (await asyncio.to_thread(to_pcm, mp3, td / f"c{i}.wav"), mp3, words_of(mp3))
        if not net:
            return t, None
        async with sem:
            for k in range(4):
                try:
                    with whole(mp3) as part:
                        w = await say(t, part)
                    write_whole(mp3.with_suffix(".json"), json.dumps(w))
                    stat["net"] += 1
                    return t, (await asyncio.to_thread(to_pcm, mp3, td / f"e{i}.wav"), mp3, w)
                except Exception:
                    if k == 3:
                        return t, None
                    await asyncio.sleep(1.5 * 2 ** k)

    async def run():
        sem = asyncio.Semaphore(jobs or NET_JOBS)
        return await asyncio.gather(*(one(i, t, sem) for i, t in enumerate(items)))
    return {t: p for t, p in asyncio.run(run()) if p}


# ---------- Audio cache ----------
# One folder per text: CACHE/<creation date>_<html name>/ ; index.json (html path, macOS bookmark, dates, natural gap),
# audio/<lang>/<voice>/<hash>.mp3 (the MP3 Microsoft sent, untouched). An unchanged sentence is not asked from Microsoft again.
# Cleaning on every build with audio: the folder of a text whose HTML is gone, a folder unused for a year, and when the total
# passes 2 GB the least recently used. Is the HTML there: first the saved path; else the bookmark is resolved (a moved or
# renamed file is found and the path updated); in the Trash or not found it is removed; on a disk that is not mounted (/Volumes/...) it stays. Removal with /usr/bin/trash.
CACHE = pathlib.Path.home() / "Library/Caches/bilingual-reader/texts"
MAX_BYTES = 2 * 1024 ** 3
MAX_DAYS = 365
_BM_MAKE = ("ObjC.import('Foundation');function run(a){const d=$.NSURL.fileURLWithPath(a[0])"
            ".bookmarkDataWithOptionsIncludingResourceValuesForKeysRelativeToURLError(0,$(),$(),null);"
            "return d.isNil()?'':d.base64EncodedStringWithOptions(0).js}")
_BM_RESOLVE = ("ObjC.import('Foundation');function run(a){const d=$.NSData.alloc.initWithBase64EncodedStringOptions(a[0],0);"
               "if(d.isNil())return '';const u=$.NSURL.URLByResolvingBookmarkDataOptionsRelativeToURLBookmarkDataIsStaleError("
               "d,768,$(),null,null);return u.isNil()?'':u.path.js}")  # 768: no UI, no mounting


def _jxa(code, arg):
    try:
        r = subprocess.run(["osascript", "-l", "JavaScript", "-e", code, arg], capture_output=True, text=True, timeout=20)
        return r.stdout.strip() if r.returncode == 0 else ""
    except Exception:
        return ""


def _index(d):
    try:
        return json.loads((d / "index.json").read_text())
    except Exception:
        return None


def _save_index(d, idx):
    write_whole(d / "index.json", json.dumps(idx, ensure_ascii=False, indent=1))


def _size(d):
    return sum(f.stat().st_size for f in d.rglob("*") if f.is_file())


def _trash(d, why, log):
    r = subprocess.run(["/usr/bin/trash", str(d)], capture_output=True, text=True)
    log(msg("audio cache: %s moved to the Trash (%s)") % (d.name, why) if r.returncode == 0 else msg("audio cache: %s could not be deleted: %s") % (d.name, r.stderr.strip()))


def _html_state(idx):
    """('var', path) | ('yok', None) | ('bilinmiyor', None): on a disk that is not mounted."""
    h = idx.get("html", "")
    if h and os.path.exists(h) and "/.Trash/" not in h:
        return "var", h
    if idx.get("bookmark"):
        r = _jxa(_BM_RESOLVE, idx["bookmark"])
        if r and os.path.exists(r) and "/.Trash/" not in r:
            return "var", r
    m = re.match(r"/Volumes/[^/]+", h)
    if m and not os.path.isdir(m.group(0)):
        return "bilinmiyor", None
    return "yok", None


def _idle_day(idx, d, now):
    """The cache was last used more than a day ago (index.json last_used, else the folder's time)."""
    try:
        last = datetime.datetime.fromisoformat(idx.get("last_used") or "").timestamp()
    except (TypeError, ValueError):
        last = d.stat().st_mtime
    return now.timestamp() - last > 86400


def cache_clean(keep=None, log=print):
    """Cleaning; the keep folder is not touched. Returns [(folder, index)] that remain."""
    if not CACHE.is_dir():
        return []
    now = datetime.datetime.now()
    left = []
    for d in sorted(x for x in CACHE.iterdir() if x.is_dir()):
        idx = _index(d)
        if d == keep:
            left.append((d, idx or {}))
            continue
        if idx is None:
            if now.timestamp() - d.stat().st_mtime > 86400:   # a build that did not finish
                _trash(d, msg("index.json missing"), log)
            continue
        st, path = _html_state(idx)
        # another build may be writing this cache right now (its HTML comes last): only a cache unused for a day goes
        if st == "yok" and _idle_day(idx, d, now):
            _trash(d, msg("HTML file missing"), log)
            continue
        if st == "yok":
            continue
        if st == "var" and path != idx.get("html"):
            idx["html"] = path
            _save_index(d, idx)
        used = datetime.datetime.fromisoformat(idx.get("last_used", "2000-01-01T00:00:00"))
        if (now - used).days > MAX_DAYS:
            _trash(d, msg("unused for %d days") % MAX_DAYS, log)
            continue
        left.append((d, idx))
    sizes = {d: _size(d) for d, _ in left}
    total = sum(sizes.values())
    for d, idx in sorted(left, key=lambda x: x[1].get("last_used", "")):
        if total <= MAX_BYTES:
            break
        if d != keep:
            _trash(d, msg("total size over 2 GB, least recently used"), log)
            total -= sizes[d]
            left = [x for x in left if x[0] != d]
    return left


def cache_for(html_path, log=print):
    """This HTML's cache folder (created if missing), index updated. None if that fails (audio is still made, without the cache)."""
    try:
        html_path = str(pathlib.Path(html_path).resolve())
        CACHE.mkdir(parents=True, exist_ok=True)
        left = cache_clean(log=log)
        d = next((d for d, idx in left if idx.get("html") == html_path), None)
        now = datetime.datetime.now()
        if d is None:
            base = f"{now:%Y-%m-%d}_{pathlib.Path(html_path).stem}"
            d, k = CACHE / base, 2
            while d.exists():
                d, k = CACHE / f"{base}-{k}", k + 1
            (d / "audio").mkdir(parents=True)
            idx = {"html": html_path, "created": f"{now:%Y-%m-%d}"}
        else:
            idx = _index(d)
        idx["last_used"] = now.isoformat(timespec="seconds")
        idx["bookmark"] = _jxa(_BM_MAKE, html_path) or idx.get("bookmark", "")
        _save_index(d, idx)
        return d
    except Exception as e:
        log(msg("audio cache unavailable (%s: %s); making audio without the cache.") % (type(e).__name__, e))
        return None


def old_clips(old_html, td):
    """Audio embedded in the previous HTML: {lang: (voice name, {sentence: trimmed PCM}, audmap entry + b64)}. When the language's
    sentences and voice are unchanged the recording is used as it is (no loss); in a changed language a sentence not in the cache
    is taken from here (decoded from AAC, that sentence is compressed once more). {} if that fails."""
    out = {}
    try:
        m = re.search(r'<script type="application/json" id="audmap">(.*?)</script>', old_html or "", re.S)
        if not m:
            return out
        meta = json.loads(m.group(1).replace("<\\/", "</"))
        for lang, r in meta.items():
            b = re.search(rf'<script type="text/plain" id="aud-{lang}">([^<]*)</script>', old_html)
            if not b or not r.get("t"):
                continue
            src = td / f"old-{lang}.m4a"
            src.write_bytes(base64.b64decode(b.group(1)))
            pcm = to_pcm(src, td / f"old-{lang}.wav")
            p0, p1 = (r.get("pad") or [0, 0])[:2]
            clips = {}
            for text, (t0, t1) in r["t"].items():
                s, e = int(round((t0 + p0) * RATE)) * 2, int(round((t1 - p1) * RATE)) * 2
                if 0 <= s < e <= len(pcm):
                    clips[text] = pcm[s:e]
            out[lang] = (r.get("voice", ""), clips, dict(r, b64=b.group(1)))
    except Exception:
        return {}
    return out


def cache_list():
    if not CACHE.is_dir():
        print(msg("audio cache empty"))
        return
    total = 0
    for d in sorted(x for x in CACHE.iterdir() if x.is_dir()):
        idx, s = _index(d) or {}, _size(d)
        total += s
        n = sum(1 for _ in d.rglob("*.mp3"))
        print(msg("%s\t%.1f MB\t%d sentences\tlast used %s\t%s") % (d.name, s / 1e6, n, idx.get("last_used", "?"), idx.get("html", "?")))
    print(msg("total %.1f MB (limit %.0f GB): %s") % (total / 1e6, MAX_BYTES / 1024 ** 3, CACHE))


# MP3 (measured): edge-tts MP3 is 24 kHz mono, 48 kbit/s, frames of 576 samples = 24 ms; no ID3 and
# no Xing. Frames are chosen without decoding and joined; in the first 150 ms SNR against the original is 106-111 dB. The silent part at the end (SIL) is encoded by ffmpeg
# (libmp3lame) in the same format; without ffmpeg the language becomes AAC.
MP3_SR, MP3_SPF = 24000, 576
_BR2 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160]


def mp3_frames(b):
    """MPEG-2 Layer III frames (ID3 and Xing/Info dropped). None if the format differs from the expected one."""
    i, out = 0, []
    if b[:3] == b"ID3":
        i = 10 + ((b[6] & 127) << 21 | (b[7] & 127) << 14 | (b[8] & 127) << 7 | (b[9] & 127))
    while i + 4 <= len(b):
        h = int.from_bytes(b[i:i + 4], "big")
        if (h >> 21) & 0x7FF != 0x7FF:
            i += 1
            continue
        ver, layer, bri, sri, pad, mono = (h >> 19) & 3, (h >> 17) & 3, (h >> 12) & 15, (h >> 10) & 3, (h >> 9) & 1, (h >> 6) & 3 == 3
        if ver != 2 or layer != 1 or sri != 1 or not mono or not 0 < bri < 15:   # MPEG-2, Layer III, 24 kHz, mono
            return None
        n = 72 * _BR2[bri] * 1000 // MP3_SR + pad
        out.append(b[i:i + n])
        i += n
    return [f for k, f in enumerate(out) if not (k < 2 and (b"Xing" in f or b"Info" in f))] or None


def mp3_silence(sec, td):
    ff = shutil.which("ffmpeg") or next((p for p in ("/opt/homebrew/bin/ffmpeg", "/usr/local/bin/ffmpeg") if os.path.exists(p)), None)
    if not ff:
        return None
    o = td / "sil.mp3"
    r = subprocess.run([ff, "-v", "error", "-y", "-f", "lavfi", "-i", f"anullsrc=r={MP3_SR}:cl=mono", "-t", str(sec), "-c:a", "libmp3lame",
                        "-b:a", "48k", "-f", "mp3", str(o)], capture_output=True)
    return mp3_frames(o.read_bytes()) if r.returncode == 0 and o.exists() else None


def mp3_build(items, pad, td):
    """items: [(_, _, mp3 path, (speech start, end) s)] -> (mp3 bytes, [[start, end], ...], sil, [from a span's start to the start of
    the trimmed sound, ...]) or None."""
    fd = MP3_SPF / MP3_SR
    lead_n, tail_n = (int(-(-(x + MARGIN) // fd)) for x in pad)
    out, spans, starts, pos = [], [], [], 0
    for _, _, f, (s, e), _ in items:
        fr = mp3_frames(pathlib.Path(f).read_bytes())
        if not fr:
            return None
        k0, k1 = max(0, int(s / fd) - lead_n), min(len(fr), int(e / fd) + 1 + tail_n)
        out += fr[k0:k1]
        spans.append([round(pos * fd, 3), round((pos + k1 - k0) * fd, 3)])
        starts.append(max(0.0, s - MARGIN) - k0 * fd)
        pos += k1 - k0
    sil = mp3_silence(SIL, td)
    if not sil:
        return None
    out += sil
    return b"".join(out), spans, [round(pos * fd, 3), round((pos + len(sil)) * fd, 3)], starts


def synth(voice, text, path):
    t = path.with_suffix(".txt")
    t.write_text(text)
    subprocess.run(["say", "-v", voice, "-f", str(t), "-o", str(path), "--file-format=WAVE", f"--data-format=LEI16@{RATE}"],
                   check=True, capture_output=True)
    with wave.open(str(path)) as w:
        return w.readframes(w.getnframes())


def make(texts, want_voices=None, mode="online", log=print, html_path=None, old_html=None, fmt="aac", reciter=RECITER, lang_name=str.upper):
    """texts: {lang: [sentence, ...]} in page order. mode "online": edge-tts first, "local": macOS voices only.
    html_path: the cache folder is tied to this file; old_html: the previous HTML at the same path (its embedded audio is a backup source).
    lang_name: a language's name for the messages.
    Returns {lang: {"voice": name, "t": {sentence: [start, end]}, "w": {sentence: [[seconds from its start, letter], ...]}, "b64": m4a}}. Each sentence is recorded once. Sentence audio in order:
    the cache, the previous HTML (same voice), Microsoft (if a voice gives nothing, the language's second voice), macOS; voices in one language may mix.
    fmt "mp3": Microsoft's MP3 is cut and joined at frame level without re-encoding; if a sentence in the language did not come
    from Microsoft (a macOS voice), that language becomes AAC. texts["_ayah"] = {lang: {paragraph: "13:28"}} (audio_texts.mjs):
    that paragraph is read with the reciter's verse recordings (quran_fetch, reciter); if they cannot be fetched, with the language's voice."""
    ayah = texts.pop("_ayah", None) or {}
    if not shutil.which("afconvert"):
        log(msg("Audio skipped: afconvert missing (Mac only)."))
        return {}
    want_voices = want_voices or {}
    mod = edge_mod(log) if mode == "online" else None
    vs, res, chosen = (voices(), {}, user_voices()) if shutil.which("say") else ([], {}, {})
    gender = genders() if vs else {}
    with tempfile.TemporaryDirectory() as td:
        td = pathlib.Path(td)
        cdir = cache_for(html_path, log) if (html_path and mod) else None
        idx = _index(cdir) if cdir else None
        old = old_clips(old_html, td) if old_html else {}
        for lang, items in texts.items():
            uniq = list(dict.fromkeys(t for t in items if t.strip()))
            w = want_voices.get(lang, "")
            qa = {t: q for t, q in (ayah.get(lang) or {}).items() if t in uniq}
            qkey = (reciter + " " + " ".join(qa[t] for t in uniq if t in qa)) if qa else ""
            if lang in old:
                ov, _, rec = old[lang]
                if not rec.get("alt") and list(rec["t"]) == uniq and rec.get("fmt", "aac") == fmt and rec.get("q", "") == qkey and (ov == w if w else (mode == "online" or "Neural" not in ov)):
                    res[lang] = {k: rec[k] for k in ("voice", "t", "w", "pad", "sil", "fmt", "mime", "q", "alt", "b64") if k in rec}
                    log(msg("audio %s: %s, %d sentences, recording from the previous HTML kept (text and voice unchanged)") % (lang, ov, len(uniq)))
                    continue
            # Fallback voice: a sentence the main voice could not read and a verse that could not be fetched stay in "alt" ({sentence: voice});
            # a rebuild does not take them from the previous HTML but asks again. Running the same command again fills the gaps.
            primary = (w or EDGE_VOICE.get(lang)) if mod and (not w or "Neural" in w) else None
            oalt = (old.get(lang, (None, None, {}))[2] or {}).get("alt") or {}
            got, nat, why = {}, [], ""   # got: {sentence: clip()}
            stat = {"cache": 0, "net": 0, "old": 0}
            miss = lambda: [t for t in uniq if t not in got]
            tried = set()
            for t2, q in qa.items():
                p = quran_fetch(q, reciter, (cdir / "audio" / lang) if cdir else (td / "audio" / lang), td)
                if p:
                    got[t2] = (p, "quran:" + reciter, None, None, None)
                    stat["quran"] = stat.get("quran", 0) + 1
                else:
                    log(msg("WARNING: recording of %s not available (%s); this paragraph is read with the %s voice.") % (q, reciter, lang_name(lang)))
            if mod and (not w or "Neural" in w):
                # Order: the language's Microsoft Natural male voice; without audio the same language's Natural female voice
                # (EDGE_ALT); else macOS Premium/Enhanced. A voice given with --voice is tried alone, then macOS.
                adir = (cdir / "audio" / lang) if cdir else (td / "audio" / lang)
                for cand in [w] if w else [EDGE_VOICE.get(lang), EDGE_ALT.get(lang)]:
                    if not cand or not miss():
                        continue
                    tried.add(cand)
                    ov, oc, orec = old.get(lang, ("", {}, {}))
                    op, ow = (orec.get("pad") or [0])[0], orec.get("w") or {}
                    ow = {t2: [[t - op, k] for t, k in x] for t2, x in ow.items()}
                    if fmt == "mp3":
                        ov, oc = "", {}   # in MP3 a sentence that came from AAC is not used
                    # order: cache, previous HTML (same voice), Microsoft
                    for net in (False, True):
                        if net and ov == cand:
                            for t2 in miss():
                                if t2 in oc and t2 not in oalt:
                                    got[t2] = clip(oc[t2], cand, words=ow.get(t2))
                                    stat["old"] += 1
                        for t2, (p, f, ws) in edge_fetch(mod, cand, miss(), adir, td, stat, net).items():
                            n2 = natural(p)
                            got[t2] = clip(p, cand, f, ws)
                            if n2:
                                nat.append(n2)
                    left = [t2 for t2 in miss() if t2 not in qa]
                    if cand == primary and left and len(left) < len([t2 for t2 in uniq if t2 not in qa]):
                        log(msg("edge-tts %s %s: %d sentences not received; retrying in %s s with %s requests.") % (lang, cand, len(left), RETRY_WAIT, RETRY_JOBS))
                        time.sleep(RETRY_WAIT)
                        for t2, (p, f, ws) in edge_fetch(mod, cand, miss(), adir, td, stat, True, RETRY_JOBS).items():
                            n2 = natural(p)
                            got[t2] = clip(p, cand, f, ws)
                            if n2:
                                nat.append(n2)
                    if miss():
                        log(msg("edge-tts %s %s: %d sentences not received.") % (lang, cand, len(miss())))
                why = msg("Microsoft neural, online (edge-tts)") + (msg(" with --voice") if w else "")
            if miss():
                cands, why2 = mac_candidates(lang, vs, None if "Neural" in w else w or None, chosen, gender)
                for cv in cands:
                    rest = miss()
                    if not rest:
                        break
                    try:
                        with ThreadPoolExecutor(8) as ex:
                            out = list(ex.map(lambda it: synth(cv[0], it[1], td / f"{lang}-{it[0]}.wav"), enumerate(rest)))
                    except Exception as e:
                        log(msg("macOS %s %s failed (%s).") % (lang, cv[0], type(e).__name__))
                        continue
                    for t2, p in zip(rest, out):
                        if p:
                            got[t2] = clip(p, cv[0])
                            n2 = natural(p)
                            if n2:
                                nat.append(n2)
                why = msg("%s; the rest: %s") % (why, why2) if any("Neural" in g[1] for g in got.values()) else why2
                if mod and EDGE_ALT.get(lang) and EDGE_ALT[lang] not in tried and miss():
                    adir = (cdir / "audio" / lang) if cdir else (td / "audio" / lang)
                    for t2, (p, f, ws) in edge_fetch(mod, EDGE_ALT[lang], miss(), adir, td, stat).items():
                        n2 = natural(p)
                        got[t2] = clip(p, EDGE_ALT[lang], f, ws)
                        if n2:
                            nat.append(n2)
            if miss():
                log(msg("WARNING: no recording for %s (%d sentences without audio; %s). No mechanical voice is used. Download a high-quality "
                        "voice: System Settings › Accessibility › Spoken Content › System Voice › Manage Voices… › %s › Enhanced/Premium "
                        "voice; then build again. The page uses the device's voice for this language.")
                    % (lang_name(lang), len(miss()), why, lang_name(lang)))
                continue
            count = {}
            for g in got.values():
                if not g[1].startswith("quran:"):
                    count[g[1]] = count.get(g[1], 0) + 1
            name = max(count, key=count.get) if count else "quran:" + reciter
            qn = msg(", recording for %s paragraphs (verse %s)") % (stat["quran"], reciter) if stat.get("quran") else ""
            alt = {}
            if primary:
                alt = {t2: g[1] for t2, g in got.items() if (t2 in qa and not g[1].startswith("quran:")) or (t2 not in qa and g[1] != primary)}
            if alt:
                log(msg("WARNING: %s: %d sentences with a fallback voice (Microsoft %s gave none or the verse recording was not available); "
                        "running the same command again requests and completes only these.") % (lang_name(lang), len(alt), primary))
            if len(count) > 1:
                log(msg("WARNING: %s: mixed voices: %s") % (lang_name(lang), ", ".join(f"{v} {n}" for v, n in count.items())))
            # Natural gap: from this build's raw sentences; if all came from the previous HTML, the measurement saved in the cache
            if idx is not None:
                if nat:
                    idx.setdefault("nat", {})[lang] = [round(statistics.median(x[0] for x in nat), 3),
                                                       round(statistics.median(x[1] for x in nat), 3)]
                elif (idx.get("nat") or {}).get(lang):
                    nat = [tuple(idx["nat"][lang])]
            PAD = pad_for(nat)
            if fmt == "mp3":
                mp = mp3_build([got[t2] for t2 in uniq], PAD, td) if all(got[t2][2] and got[t2][3] for t2 in uniq) else None
                if mp:
                    data, spans, sil, starts = mp
                    wt = {t2: [[round(max(0.0, t + a), 2), k] for t, k in got[t2][4]] for t2, a in zip(uniq, starts) if got[t2][4]}
                    res[lang] = {"voice": name, "t": dict(zip(uniq, spans)), "w": wt, "pad": list(PAD), "sil": sil, "fmt": "mp3", "q": qkey, "alt": alt,
                                 "mime": "audio/mpeg", "b64": base64.b64encode(data).decode()}
                    log(msg("audio %s: %s (%s), %d sentences (cache %s, Microsoft %s), MP3 (no re-encoding), ~%.2f s between sentences, "
                            "%.1f min, %.2f MB") % (lang, name, why, len(uniq), stat["cache"], stat["net"], sum(PAD) + 2 * MARGIN,
                                                    spans[-1][1] / 60, len(data) / 1e6))
                    continue
                log(msg("%s: MP3 works only with Microsoft voices (this language has a macOS voice, a Quran recording or an undecodable "
                        "recording); this language is AAC.") % lang_name(lang))
            pcm = [got[t2][0] for t2 in uniq]
            lead, tail = (b"\0\0" * int(x * RATE) for x in PAD)
            buf, table, pos = bytearray(), {}, 0
            for text, p in zip(uniq, pcm):
                chunk = lead + p + tail
                n = len(chunk) // 2
                table[text] = [round(pos / RATE, 3), round((pos + n) / RATE, 3)]
                buf += chunk
                pos += n
            n = int(SIL * RATE)
            sil = [round(pos / RATE, 3), round((pos + n) / RATE, 3)]
            buf += b"\0\0" * n
            wav, m4a = td / f"{lang}.wav", td / f"{lang}.m4a"
            with wave.open(str(wav), "wb") as f:
                f.setnchannels(1); f.setsampwidth(2); f.setframerate(RATE); f.writeframes(bytes(buf))
            subprocess.run(["afconvert", "-f", "m4af", "-d", CODEC, "-b", str(BITRATE), str(wav), str(m4a)], check=True)
            data = m4a.read_bytes()
            res[lang] = {"voice": name, "t": table, "w": {t2: [[round(max(0.0, t) + PAD[0], 2), k] for t, k in got[t2][4]] for t2 in uniq if got[t2][4]}, "pad": list(PAD), "sil": sil, "fmt": "aac", "q": qkey, "alt": alt,
                         "b64": base64.b64encode(data).decode()}
            log(msg("audio %s: %s (%s), %d sentences (cache %s, previous HTML %s, Microsoft %s%s), %.2f s between sentences, %.1f min, "
                    "%.2f MB m4a") % (lang, name, why, len(uniq), stat["cache"], stat["old"], stat["net"], qn, sum(PAD) + 2 * MARGIN,
                                      pos / RATE / 60, len(data) / 1e6))
        if cdir and idx is not None:
            _save_index(cdir, idx)
    return res


def html_of(res):
    """<script> blocks for the page: the time table (JSON) and each language's audio (base64, in its own block: a big text does not go into the JSON)."""
    if not res:
        return ""
    meta = {l: {k: r[k] for k in ("voice", "t", "w", "pad", "sil", "fmt", "mime", "q", "alt") if k in r and r[k] not in ("", {})} for l, r in res.items()}
    js = json.dumps(meta, ensure_ascii=False).replace("</", "<\\/")
    return (f'<script type="application/json" id="audmap">{js}</script>'
            + "".join(f'<script type="text/plain" id="aud-{l}">{r["b64"]}</script>' for l, r in res.items()))


def texts_of(html_path, tabs=None):
    """Sentences the page will read (audio_texts.mjs, hidden browser: ReadAloud's script()), by the sentence's language. tabs: "tr,de" tabs to record,
    else all. None if that fails."""
    try:
        r = subprocess.run(["node", str(HERE / "audio_texts.mjs"), str(pathlib.Path(html_path).resolve())] + ([tabs] if tabs else []),
                           capture_output=True, text=True)
    except FileNotFoundError:
        print(msg("Audio skipped: node (Node.js) not found."))
        return None
    if r.returncode:
        print(r.stderr.strip())
        return None
    return json.loads(r.stdout)


if __name__ == "__main__":
    # python3 reader_audio.py cache-list | cache-clean
    cmd = sys.argv[1] if len(sys.argv) > 1 else ""
    if cmd == "cache-list":
        cache_list()
    elif cmd == "cache-clean":
        cache_clean()
        cache_list()
    elif cmd == "ayah-words" and len(sys.argv) > 2:
        for n, w in ayah_words(sys.argv[2]):
            print(n, w)
    else:
        print(msg("usage: reader_audio.py cache-list | cache-clean | ayah-words <surah:ayah>"))
