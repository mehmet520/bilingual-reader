"""quran.py - a verse in the recording of a reciter, or some of its words"""
import array, json, urllib.request

from .cache import _whole
from .sound import RATE, to_pcm, trim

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
