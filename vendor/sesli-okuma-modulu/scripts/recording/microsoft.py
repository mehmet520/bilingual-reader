"""microsoft.py - sentences said by Microsoft's voices through edge-tts (online: the text goes to Microsoft), with the place of each word"""
import asyncio, hashlib, html, json, os, pathlib, subprocess, sys

from . import cache
from .cache import _whole
from .messages import msg
from .sound import to_pcm
from whole_file import whole, write_whole

EDGE_LIB = pathlib.Path.home() / "Library/Caches/bilingual-reader/pylib"  # edge-tts is installed here (pip --target)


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


# Requests sent to Microsoft at once (measured, tr-TR-AhmetNeural, 600 sentences, 0 errors): 4 -> ~176 sentences/min,
# 16 -> ~720, 32 -> ~1420, 64 -> ~1620. 32 was chosen: 64 is only 14 % faster and loads Microsoft more. No parallel processes needed.
NET_JOBS = 32
# Refusal under load: sentences the main voice did not get are asked once more after RETRY_WAIT s with RETRY_JOBS requests,
# before the fallback voice (only if some came back; if none did, there is no network and nothing waits).
RETRY_WAIT, RETRY_JOBS = 30, 4


def page_places(text, words):
    """Where the words begin, counted as the page counts (JavaScript: UTF-16 units), from places counted in Python's characters: an emoji is one here and two there"""
    return [[t, len(text[:k].encode("utf-16-le", "surrogatepass")) // 2] for t, k in words] if words else words


def edge_fetch(mod, voice, items, adir, td, stat, net=True, jobs=None):
    """{sentence: (raw PCM, mp3 path, words)}: the cache first (adir/<voice>/<hash>.mp3, its words in .json, their places in Python's characters), else Microsoft (4 parallel, 4 tries). A sentence
    not received is missing from the result (the next voice tries). net=False: cache only. stat["cache"] and stat["net"] count.
    Shared cache: a sentence not in its own folder is looked for in the other texts' folders with the same voice and text (same
    file name); when found it becomes a hard link here: no extra space, and it stays when the other folder is cleaned. The whole
    of a large file made in parallel parts uses the parts' audio (4349 sentences had been asked again).
    words: [[seconds, place], ...], the places as the page counts them (page_places). A recording in the cache that cannot be read counts as not received."""
    d = adir / voice
    d.mkdir(parents=True, exist_ok=True)
    shared = {}
    try:
        if cache.CACHE in d.resolve().parents:
            for p in cache.CACHE.glob(f"*/audio/*/{voice}/*.mp3"):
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
            try:
                pcm = await asyncio.to_thread(to_pcm, mp3, td / f"c{i}.wav")
            except Exception:
                pcm = b""       # damaged: Microsoft is asked below and writes over it, else the next source of this one sentence
            if pcm:
                stat["cache"] += 1
                return t, (pcm, mp3, page_places(t, words_of(mp3)))
        if not net:
            return t, None
        async with sem:
            for k in range(4):
                try:
                    with whole(mp3) as part:
                        w = await say(t, part)
                    write_whole(mp3.with_suffix(".json"), json.dumps(w))
                    stat["net"] += 1
                    return t, (await asyncio.to_thread(to_pcm, mp3, td / f"e{i}.wav"), mp3, page_places(t, w))
                except Exception:
                    if k == 3:
                        return t, None
                    await asyncio.sleep(1.5 * 2 ** k)

    async def run():
        sem = asyncio.Semaphore(jobs or NET_JOBS)
        return await asyncio.gather(*(one(i, t, sem) for i, t in enumerate(items)))
    return {t: p for t, p in asyncio.run(run()) if p}
