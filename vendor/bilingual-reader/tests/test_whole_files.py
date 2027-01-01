"""test_whole_files.py - what the page builder writes over stays as it was when it can not be written to its end (the system's limit for the size of a file, as on a
full disk) or the build is stopped: the page with its recordings, its meta.json, a collection and its blocks, a page losing its audio in place, the audio cache.
Nothing is left beside them. No browser, no voice and no network are needed. Usage: python3 test_whole_files.py   -> last line "N checks" """
import asyncio, json, os, pathlib, resource, shutil, signal, subprocess, sys, tempfile, time

S = pathlib.Path(__file__).resolve().parents[1] / "scripts"
sys.path[:0] = [str(S), str(S.parents[1] / "sesli-okuma-modulu" / "scripts")]
sys.dont_write_bytecode = True
from recording.cache import _index, _save_index, _whole  # noqa: E402
from recording import microsoft  # noqa: E402
from recording.microsoft import edge_fetch  # noqa: E402
import reader_audio  # noqa: E402

T = pathlib.Path(os.path.realpath(tempfile.mkdtemp(prefix="whole-page-")))
TMP = T / "tmp"
TMP.mkdir()
n, bad = 0, []
OLD = '<html>old page <script type="text/plain" id="aud-de">QUJD</script><script type="application/json" id="audmap">{}</script>' + "x" * 9000 + "</html>"


def check(what, ok, info=""):
    global n
    n += 1
    if not ok:
        bad.append("%s: %s" % (what, info))


def start(script, *args, limit=None, env=None):
    def small():
        resource.setrlimit(resource.RLIMIT_FSIZE, (limit, limit))
    return subprocess.Popen([sys.executable, "-B", str(S / script), *map(str, args)], stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True,
                            env=dict(os.environ, TMPDIR=str(TMP), **(env or {})), preexec_fn=small if limit else None)


def source(name, **meta):
    d = T / name
    d.mkdir()
    (d / "de.md").write_text("## Text\n\nEin Satz. Noch einer.\n")
    (d / "meta.json").write_text(json.dumps({"title": "Probe", "source_lang": "de", "name": "page", **meta}))
    return d


def unchanged(what, file, was, p):
    """the run failed, the file is the old one, and nothing stands beside it or in the temporary folder"""
    out = p.communicate(timeout=120)[0]
    beside = sorted(f.name for f in file.parent.iterdir() if f.name.startswith(".") or f.name.endswith((".part", ".tmp")))
    left = sorted(f.name for f in TMP.iterdir())
    now = file.read_text()
    check(what, p.returncode and now == was and not beside and not left, "exit %s, %s, beside it %s, temporary %s, %s" % (
        p.returncode, "unchanged" if now == was else "%d letters instead of %d" % (len(now), len(was)), beside, left, out[-200:]))


try:
    page = T / "o" / "page.html"
    page.parent.mkdir()
    page.write_text(OLD)
    s = source("s", page_id="p1")
    unchanged("the page on a full disk", page, OLD, start("build_reader.py", s, "--out-dir", page.parent, limit=50000))

    # the sentences to record are asked from the page (node): a node that says it was called and then waits
    called = T / "called"
    (T / "bin").mkdir()
    (T / "bin/node").write_text('#!/bin/sh\necho "$2" > "%s.new"; mv "%s.new" "%s"; exec sleep 60\n' % (called, called, called))
    (T / "bin/node").chmod(0o755)
    p = start("build_reader.py", s, "--out-dir", page.parent, "--audio", "local", env={"PATH": "%s:%s" % (T / "bin", os.environ["PATH"])})
    end = time.time() + 60
    while not called.exists() and p.poll() is None and time.time() < end:
        time.sleep(0.02)
    asked = called.exists() and called.read_text().strip()
    check("the sentences are asked from the new page", asked and asked.endswith("/page.html"), asked)
    p.send_signal(signal.SIGTERM)
    unchanged("the page with its recordings, stopped while the new audio is made", page, OLD, p)

    s = source("s2", footer="y" * 3000)                 # no lasting id yet: it is written into meta.json
    was = (s / "meta.json").read_text()
    unchanged("meta.json on a full disk", s / "meta.json", was, start("build_reader.py", s, "--out-dir", T / "o2", limit=1000))

    unchanged("a page losing its audio in place", page, OLD, start("strip_audio.py", page, "--in-place", limit=5000))

    c = T / "course"
    (c / "pages/blocks").mkdir(parents=True)
    (c / "pages/a.md").write_text("# A\n\n" + "Ein Satz. " * 500 + "\n")
    (c / "materials.json").write_text(json.dumps({"title": "Kurs", "lang": "de", "items": [{"title": "A", "status": "ok", "file": "pages/a.md"}]}))
    blocks = c / "pages/blocks/a.json"
    blocks.write_text('{"blocks": ["old"]}')
    unchanged("the blocks of a collection on a full disk", blocks, '{"blocks": ["old"]}', start("collection/build_collection.py", c, "--export", limit=1000))
    unchanged("a collection on a full disk", page, OLD, start("collection/build_collection.py", c, "--out-dir", page.parent, "--name", "page", limit=50000))

    # the audio cache: its list, and a recording that breaks off while it comes from the net
    cache = T / "cache"
    cache.mkdir()
    _save_index(cache, {"a": 1})
    was = resource.getrlimit(resource.RLIMIT_FSIZE)
    resource.setrlimit(resource.RLIMIT_FSIZE, (1000, was[1]))
    try:
        for job in (lambda: _save_index(cache, {"a": "x" * 5000}), lambda: _whole(cache / "b.mp3", b"x" * 5000)):
            try:
                job()
                check("the cache on a full disk is an error", False)
            except OSError:
                pass
    finally:
        resource.setrlimit(resource.RLIMIT_FSIZE, was)
    check("the cache on a full disk", _index(cache) == {"a": 1} and os.listdir(cache) == ["index.json"], os.listdir(cache))

    class Net:              # Microsoft: the sound in two pieces, a word between them; Net.breaks: the connection is lost after the first piece
        breaks, sent = True, 0

        class Communicate:
            def __init__(self, text, voice, boundary=None):
                self.text = text

            async def stream(self):
                Net.sent += 1
                yield {"type": "audio", "data": b"half a recording"}
                if Net.breaks:
                    raise OSError("the connection broke off")
                for w in ("Hallo", "Welt"):
                    yield {"type": "WordBoundary", "text": w, "offset": 10000000}
                yield {"type": "audio", "data": b", the other half"}

    def pcm(src, path):     # the sound of a recording that is whole
        b = pathlib.Path(src).read_bytes()
        if b != b"half a recording, the other half":
            raise ValueError("not a recording")
        return b"\1\0" * 100

    EMOJI = "😀😀 Hallo Welt."
    files = lambda: sorted(str(f.relative_to(cache)) for f in cache.rglob("*") if f.is_file())
    fetch = lambda items, net=True: edge_fetch(Net, "de-DE-X", items, cache, T, {"cache": 0, "net": 0}, net)
    decode, microsoft.to_pcm = microsoft.to_pcm, pcm
    sleep, asyncio.sleep = asyncio.sleep, lambda s, *a: sleep(0)     # the pauses before it is asked again
    try:
        got = fetch(["Ein Satz."])
        check("a recording that broke off leaves nothing in the cache", Net.sent == 4 and not got and files() == ["index.json"], (Net.sent, got, files()))
        Net.breaks = False
        got = fetch(["Ein Satz.", EMOJI])
        check("one that came to its end is kept", set(got) == {"Ein Satz.", EMOJI} and len(files()) == 5, files())
        # the page counts UTF-16 units: an emoji is two
        want = [[1.0, 5], [1.0, 11]]
        check("the places of the words are the page's, from Microsoft", got[EMOJI][2] == want, got[EMOJI][2])
        check("and from the cache", fetch([EMOJI], False)[EMOJI][2] == want, fetch([EMOJI], False)[EMOJI][2])
        # a recording in the cache that cannot be read
        got["Ein Satz."][1].write_bytes(b"damaged")
        sent, some = Net.sent, fetch(["Ein Satz.", EMOJI], False)
        check("a damaged one counts as missing, the others are used", set(some) == {EMOJI} and Net.sent == sent, set(some))
        check("and is asked for again", set(fetch(["Ein Satz.", EMOJI])) == {"Ein Satz.", EMOJI} and Net.sent == sent + 1 and got["Ein Satz."][1].read_bytes() != b"damaged")
    finally:
        asyncio.sleep, microsoft.to_pcm = sleep, decode
    # the table in a page of an earlier version: its places are counted anew, once
    reader_audio.to_pcm, decode = (lambda src, path: b"\1\0" * 50000), reader_audio.to_pcm
    for more, want in (({}, 5), ({"wu": 16}, 3)):
        table = {"de": {"voice": "X", "t": {EMOJI: [0, 1]}, "w": {EMOJI: [[0.1, 3]]}, **more}}
        rec = reader_audio.old_clips('<script type="application/json" id="audmap">%s</script><script type="text/plain" id="aud-de">QUJD</script>' % json.dumps(table), T)["de"][2]
        check("the words of an earlier page", rec["w"] == {EMOJI: [[0.1, want]]} and rec["wu"] == 16, rec["w"])
    reader_audio.to_pcm = decode
finally:
    shutil.rmtree(T, ignore_errors=True)
print("\n".join(bad) if bad else "%d checks" % n)
sys.exit(1 if bad or not n else 0)
