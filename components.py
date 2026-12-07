#!/usr/bin/env python3
"""components.py - status and installation of the external components the worker needs (the Components window uses it).

  components.py status            -> JSON {component: path or null, "homebrew": path or null}
  components.py fetch-font        -> the Arabic font from its publisher into a temporary file: {"event": "license", ...}
  components.py add-font FILE [--confirm]   -> copies a font into the app's fonts folder ({"event": "confirm"} asks first)
  components.py install NAME      -> NDJSON lines: {"event": "progress", "detail": ...}, then {"event": "done", "path": ...}
                                     or {"event": "opened", "url": ...} (Homebrew's installer) or {"event": "error", ...}

pandoc and Node.js go into the app's tools folder (no admin password), checked against the checksum their release gives
(GitHub's asset digest for pandoc, SHASUMS256.txt for Node.js). yt-dlp and edge-tts: pip --target into tools/python.
Poppler: `brew install poppler`; without Homebrew its official .pkg installer is downloaded and opened (the user enters the
admin password there), then Install again runs brew. Chrome and Edge can't be installed by the app.
OKUMA_COMPONENTS_DRY=1 (tests): brew and the .pkg are not run or opened; the command is printed instead."""
import hashlib, json, os, shutil, subprocess, sys, tarfile, tempfile, urllib.request

import app_paths as P

DRY = os.environ.get("OKUMA_COMPONENTS_DRY") == "1"
UA = {"User-Agent": "BilingualReader-components"}


def say(event, **kw):
    print(json.dumps(dict(event=event, **kw), ensure_ascii=False), flush=True)


def get(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60) as r:
        return r.read()


def download(url, dest, sha256):
    """Downloads url to dest and checks its sha256 when the release gives one; raises on a mismatch (nothing is installed)."""
    h = hashlib.sha256()
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=120) as r, open(dest, "wb") as f:
        total, done, step = int(r.headers.get("Content-Length") or 0), 0, 0
        while chunk := r.read(1 << 20):
            f.write(chunk); h.update(chunk); done += len(chunk)
            if total and done * 10 // total > step:
                step = done * 10 // total; say("progress", detail="%d%%" % (step * 10))
    if sha256 and h.hexdigest() != sha256.lower():
        raise RuntimeError("checksum differs for %s" % url.rsplit("/", 1)[-1])


def replace_dir(src, dest):
    """Moves a finished folder into place; the old one goes to the Trash."""
    if os.path.exists(dest):
        subprocess.run(["/usr/bin/trash", dest], capture_output=True)
    os.makedirs(os.path.dirname(dest), exist_ok=True)
    shutil.move(src, dest)


def install_pandoc(tmp):
    rel = json.loads(get("https://api.github.com/repos/jgm/pandoc/releases/latest"))
    a = next(x for x in rel["assets"] if x["name"].endswith("-arm64-macOS.zip"))
    if not (a.get("digest") or "").startswith("sha256:"):
        raise RuntimeError("the pandoc release gives no checksum")
    z = os.path.join(tmp, a["name"])
    say("progress", detail=a["name"])
    download(a["browser_download_url"], z, a["digest"][7:])
    subprocess.run(["/usr/bin/ditto", "-x", "-k", z, os.path.join(tmp, "x")], check=True)   # keeps the executable bits
    top = os.path.join(tmp, "x", os.listdir(os.path.join(tmp, "x"))[0])
    replace_dir(top, os.path.join(P.TOOLS, "pandoc"))


def install_node(tmp):
    rel = next(r for r in json.loads(get("https://nodejs.org/dist/index.json")) if r.get("lts"))
    v = rel["version"]; name = "node-%s-darwin-arm64.tar.gz" % v; base = "https://nodejs.org/dist/%s/" % v
    sums = dict(reversed(line.split()) for line in get(base + "SHASUMS256.txt").decode().splitlines() if line.strip())
    say("progress", detail=name)
    t = os.path.join(tmp, name)
    download(base + name, t, sums[name])
    with tarfile.open(t) as tf:
        tf.extractall(os.path.join(tmp, "x"), filter="tar")
    replace_dir(os.path.join(tmp, "x", name[:-7]), os.path.join(P.TOOLS, "node"))


def install_pip(package):
    os.makedirs(P.PYLIB, exist_ok=True)
    say("progress", detail="pip install %s" % package)
    r = subprocess.run([sys.executable, "-m", "pip", "install", "-q", "--upgrade", "--target", P.PYLIB, package],
                       capture_output=True, text=True)
    if r.returncode:
        raise RuntimeError((r.stderr.strip().splitlines() or ["pip failed"])[-1])


def check_pkg(pkg, publisher="Homebrew"):
    """An installer package is opened only when Apple's pkgutil says it is signed by the expected publisher."""
    r = subprocess.run(["/usr/sbin/pkgutil", "--check-signature", pkg], capture_output=True, text=True)
    if r.returncode != 0 or publisher not in r.stdout:
        raise RuntimeError("the installer %s is not signed by %s" % (os.path.basename(pkg), publisher))


def install_poppler():
    brew = P.program("brew")
    if brew:
        cmd = [brew, "install", "poppler"]
        if DRY:
            return say("dry", command=cmd)
        p = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True,
                             env=dict(os.environ, HOMEBREW_NO_AUTO_UPDATE="1", PATH=P.env_path()))
        for line in p.stdout:
            if line.strip():
                say("progress", detail=line.strip()[:160])
        if p.wait():
            raise RuntimeError("brew install poppler failed")
        return
    # No Homebrew: its official installer (.pkg) from its GitHub release; macOS Installer asks for the admin password
    rel = json.loads(get("https://api.github.com/repos/Homebrew/brew/releases/latest"))
    a = next(x for x in rel["assets"] if x["name"].endswith(".pkg"))
    digest = a.get("digest") or ""
    if not digest.startswith("sha256:"):                # no checksum from the release: the installer is not opened
        raise RuntimeError("the Homebrew release gives no checksum for its installer; install Homebrew from brew.sh")
    if DRY:
        return say("dry", command=["/usr/bin/open", a["browser_download_url"]])
    pkg = os.path.join(tempfile.mkdtemp(prefix="homebrew-pkg-"), a["name"])
    say("progress", detail=a["name"])
    download(a["browser_download_url"], pkg, digest[7:])
    check_pkg(pkg)
    subprocess.run(["/usr/bin/open", pkg])
    say("opened", url=a["browser_download_url"], path=pkg)
    sys.exit(0)


def font_check(path):
    """{"family", "arabic", "license", "format"} of a font file; raises ValueError when it is not a font"""
    sys.path.insert(0, P.READER)
    import font_info
    i = font_info.info(path)
    return {"family": i["family"], "arabic": font_info.arabic_count(i["chars"]), "license": i["license"], "format": i["format"]}


def fetch_font():
    """Downloads the Arabic font from the publisher's link (downloads.json) into a temporary file and checks it; the
    window shows the license line and saves it with add-font. On any failure: an error with the publisher's page."""
    d = json.load(open(os.path.join(P.HERE, "downloads.json"), encoding="utf-8"))["arabic-font"]
    tmp = os.path.join(tempfile.mkdtemp(prefix="arabic-font-"), d["file"])
    try:
        say("progress", detail=d["file"])
        with urllib.request.urlopen(urllib.request.Request(d["url"], headers=UA), timeout=60) as r, open(tmp, "wb") as f:
            f.write(r.read(5 << 20))
        c = font_check(tmp)
        if c["family"] != d["family"] or not c["arabic"]:
            raise ValueError("the file is not %s (%s)" % (d["family"], c["family"]))
    except Exception as e:
        say("error", detail=str(e)[:200], page=d["page"])
        return 1
    say("license", path=tmp, license=c["license"] or "", publisher=d["publisher"], url=d["url"])
    return 0


def add_font(path, confirmed):
    """Copies a font file into the app's fonts folder (the one in use is replaced). It must have Arabic letters; another
    family name, or a WOFF2 whose name can't be read, needs confirmed=True (the window asks)."""
    try:
        c = font_check(path)
    except (OSError, ValueError) as e:
        say("error", detail=str(e)[:200]); return 1
    if c["format"] != "woff2" and not c["arabic"]:
        say("error", detail="this font has no Arabic letters"); return 1
    if c["family"] != "Shaikh Hamdullah Mushaf" and not confirmed:
        say("confirm", family=c["family"] or "", arabic=c["arabic"]); return 0
    os.makedirs(P.FONTS, exist_ok=True)
    for f in os.listdir(P.FONTS):                         # one font in use
        if f.lower().endswith(P.FONT_EXTS) or f.endswith(".chars.txt"):
            subprocess.run(["/usr/bin/trash", os.path.join(P.FONTS, f)], capture_output=True)
    dest = os.path.join(P.FONTS, os.path.basename(path))
    shutil.copyfile(path, dest)                          # contents only: a system font carries flags copy2 may not set
    os.chmod(dest, 0o644)
    say("done", path=dest)
    return 0


def main(argv):
    if argv[:1] == ["fetch-font"]:
        return fetch_font()
    if len(argv) >= 2 and argv[0] == "add-font":
        return add_font(argv[1], "--confirm" in argv)
    if argv[:1] == ["status"]:
        out = {c: P.path_of(c) for c in P.COMPONENTS}
        out["homebrew"] = P.program("brew")
        print(json.dumps(out))
        return 0
    if len(argv) == 2 and argv[0] == "install" and argv[1] in P.COMPONENTS:
        c = argv[1]
        try:
            with tempfile.TemporaryDirectory() as tmp:
                if c == "pandoc":
                    install_pandoc(tmp)
                elif c == "node":
                    install_node(tmp)
                elif c in ("yt-dlp", "edge-tts"):
                    install_pip(c)
                elif c == "poppler":
                    install_poppler()
                else:
                    raise RuntimeError("Chrome, Edge and the Codex CLI can't be installed by the app")
        except Exception as e:
            say("error", detail=str(e)[:300])
            return 1
        if DRY and c == "poppler":
            return 0
        path = P.path_of(c)
        say("done", path=path) if path else say("error", detail="installed, but not found")
        return 0 if path else 1
    print(__doc__)
    return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
