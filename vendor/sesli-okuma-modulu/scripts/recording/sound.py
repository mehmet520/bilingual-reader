"""sound.py - the sound of a sentence: read as PCM, its silence measured and trimmed"""
import array, statistics, subprocess, sys, wave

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
