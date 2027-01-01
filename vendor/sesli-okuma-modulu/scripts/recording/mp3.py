"""mp3.py - Microsoft's MP3 cut and joined at its frames, without encoding it again"""
import os, pathlib, shutil, subprocess

from .sound import MARGIN, SIL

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
