"""cache.py - what was recorded once: a folder for each text, cleaned by itself"""
import datetime, json, os, pathlib, re, subprocess

from .messages import msg
from whole_file import whole, write_whole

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


def _whole(path, data):
    """Writes a cache file whole or not at all: a build stopped while it writes leaves no cut-off file that later builds would take for a good one"""
    with whole(path) as part:
        pathlib.Path(part).write_bytes(data)
