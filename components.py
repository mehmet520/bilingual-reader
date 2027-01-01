#!/usr/bin/env python3
"""components.py - status and installation of the external components the worker needs (the Components window uses it).

  components.py status            -> JSON {component: path or null, "homebrew": path or null,
                                     "versions": {component: version}, "app_copies": [components the app downloaded]}
  components.py check-updates     -> JSON {component: {"installed": v, "latest": v, "update": bool}} for the app's own
                                     copies (pandoc, Node.js, yt-dlp, edge-tts): the latest official release (pandoc on
                                     GitHub, the latest Node.js LTS, PyPI); the update is the same checked download as install
  components.py fetch-font        -> the Arabic font from its publisher into a temporary file: {"event": "license", ...}
  components.py add-font FILE [--confirm]   -> copies a font into the app's fonts folder ({"event": "confirm"} asks first)
  components.py install NAME      -> NDJSON lines: {"event": "progress", "detail": ...}, then {"event": "done", "path": ...}
                                     or {"event": "opened", "url": ...} (Homebrew's installer) or {"event": "error", ...}
  components.py levels download | add FILE ... | remove
                                  -> the level lists of the word meanings module (Level Lists): fetched from their publishers
                                     (Oxford, Goethe-Institut) and converted with Poppler, or converted from files the user
                                     downloaded, or moved to the Trash; NDJSON lines as with install, "error" with the
                                     publisher's "page". status has them under "levels" (the module's levels.status())

pandoc and Node.js go into the app's tools folder (no admin password), checked against the checksum their release gives
(GitHub's asset digest for pandoc, SHASUMS256.txt for Node.js). yt-dlp and edge-tts: pip --target into tools/python.
Poppler: `brew install poppler`; without Homebrew its official .pkg installer is downloaded and opened (the user enters the
admin password there), then Install again runs brew. Claude Code: Anthropic's own installer, install.sh (install_claude). Chrome, Edge
and the Codex CLI can't be installed by the app.
OKUMA_COMPONENTS_DRY=1 (tests): brew and the .pkg are not run or opened; the command is printed instead."""
import hashlib, json, os, re, shutil, subprocess, sys, tarfile, tempfile, urllib.parse, urllib.request

import app_paths as P
sys.path.insert(0, P.CORE)
from whole_file import whole  # noqa: E402

DRY = os.environ.get("OKUMA_COMPONENTS_DRY") == "1"
UA = {"User-Agent": "BilingualReader-components"}


def say(event, **kw):
    print(json.dumps(dict(event=event, **kw), ensure_ascii=False), flush=True)


def get(url):
    """GitHub's API allows 60 requests an hour per address without a token (a shared CI runner reached it: HTTP 403 rate
    limit exceeded); a token in the environment (GITHUB_TOKEN, GH_TOKEN) is sent to api.github.com only."""
    h = dict(UA)
    tok = os.environ.get("GITHUB_TOKEN") or os.environ.get("GH_TOKEN")
    if tok and urllib.parse.urlsplit(url).hostname == "api.github.com":
        h["Authorization"] = f"Bearer {tok}"
    with urllib.request.urlopen(urllib.request.Request(url, headers=h), timeout=60) as r:
        return r.read()


def download(url, dest, sha256):
    """Downloads url to dest and checks its sha256 when the release gives one; raises on a mismatch (nothing is installed)."""
    h = hashlib.sha256()
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=120) as r, open(dest, "wb") as f:
        total, done, step = int(r.headers.get("Content-Length") or 0), 0, 0
        while chunk := r.read(1 << 18):
            f.write(chunk); h.update(chunk); done += len(chunk)
            if total and done * 50 // total > step:             # every 2 %: the window's progress bar
                step = done * 50 // total
                say("progress", detail="%d%% of %.0f MB" % (step * 2, total / 1e6), fraction=round(done / total, 3))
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
    """yt-dlp and edge-tts into the app's tools folder, the newest release (YouTube and Microsoft's voice service change, so
    these follow them; Components offers an update once a week). pip checks every file against the SHA-256 PyPI publishes
    for it (the #sha256= of the index link)."""
    os.makedirs(P.PYLIB, exist_ok=True)
    say("progress", detail="pip install %s" % package)
    r = subprocess.run([sys.executable, "-m", "pip", "install", "-q", "--upgrade", "--only-binary=:all:", "--target", P.PYLIB, package],
                       capture_output=True, text=True)
    if r.returncode:
        raise RuntimeError((r.stderr.strip().splitlines() or ["pip failed"])[-1])


def _run(args, timeout=10):
    try:
        r = subprocess.run(args, capture_output=True, text=True, timeout=timeout)
        return (r.stdout or r.stderr).strip()
    except (OSError, subprocess.SubprocessError):
        return ""


def _module_version(path):
    """yt_dlp/version.py, edge_tts/version.py: __version__ = '...'"""
    for name in ("version.py", "__init__.py"):
        try:
            m = re.search(r"__version__\s*=\s*['\"]([^'\"]+)", open(os.path.join(path, name), encoding="utf-8").read())
            if m:
                return m.group(1)
        except OSError:
            pass
    return None


def version(c, path):
    """The version of a found component (Components shows it next to the path), or None."""
    if not path:
        return None
    if c == "pandoc":
        m = re.search(r"pandoc\S* ([\d.]+)", _run([path, "--version"]))
    elif c == "node":
        m = re.search(r"v?([\d.]+)", _run([path, "--version"]))
    elif c == "poppler":
        m = re.search(r"version ([\d.]+)", _run([os.path.join(os.path.dirname(path), "pdftotext"), "-v"]))
    elif c in ("claude", "codex"):
        m = re.search(r"([\d]+\.[\d.]+)", _run([path, "--version"]))
    elif c in ("yt-dlp", "edge-tts", "trafilatura"):
        if os.path.isdir(path):
            return _module_version(path)
        m = re.search(r"([\d.]{4,})", _run([path, "--version"]))
    elif c == "browser":
        try:
            import plistlib
            with open(os.path.join(path.split(".app/")[0] + ".app", "Contents", "Info.plist"), "rb") as f:
                return plistlib.load(f).get("CFBundleShortVersionString")
        except (OSError, ValueError):
            return None
    else:
        return None
    return m.group(1) if m else None


def latest(c):
    """The latest official release of an app-downloaded component (the same source install uses). OKUMA_LATEST (tests):
    {"pandoc": "3.15"} instead of asking the network."""
    if os.environ.get("OKUMA_LATEST"):
        return json.loads(os.environ["OKUMA_LATEST"]).get(c)
    if c == "pandoc":
        return json.loads(get("https://api.github.com/repos/jgm/pandoc/releases/latest"))["tag_name"].lstrip("v")
    if c == "node":
        return next(r for r in json.loads(get("https://nodejs.org/dist/index.json")) if r.get("lts"))["version"].lstrip("v")
    if c in ("yt-dlp", "edge-tts", "trafilatura"):    # the version PyPI lists as newest
        return json.loads(get("https://pypi.org/pypi/%s/json" % c))["info"]["version"]
    return None


def _newer(a, b):
    key = lambda v: [int(x) for x in re.findall(r"\d+", v or "")]
    return key(a) > key(b)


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


CLAUDE_INSTALLER = "https://claude.ai/install.sh"     # Anthropic's installer (code.claude.com/docs/en/setup, Native Install)
# Anthropic's Developer ID (team Q6L2SF6YDW), issued by Apple; the docs: "signed by Anthropic PBC", codesign --verify
CLAUDE_SIGNER = ('=identifier "com.anthropic.claude-code" and anchor apple generic and certificate 1[field.1.2.840.113635.100.6.2.6] exists '
                 'and certificate leaf[field.1.2.840.113635.100.6.1.13] exists and certificate leaf[subject.OU] = "Q6L2SF6YDW"')
ANSI = re.compile(r"\x1b\[[0-9;?]*[A-Za-z]")


def signed_by(program, requirement=CLAUDE_SIGNER):
    """True when the program carries its publisher's valid Developer ID signature"""
    r = subprocess.run(["/usr/bin/codesign", "--verify", "--strict", "-R", requirement, program], capture_output=True, text=True)
    return r.returncode == 0


def install_claude(tmp):
    """Claude Code with Anthropic's own installer, so a change of its download address needs no update here. The documented
    way is `curl -fsSL https://claude.ai/install.sh | bash`; the script is the same, but it is saved first: an error page
    (a region without Claude Code) is told apart from a script, and it runs with a time limit and no input. It checks the
    binary against the release's SHA-256 itself and puts it into ~/.local (no sudo). The result is read from the installed
    program (--version), not from the script's text; Anthropic's signature on it is checked after and reported. It updates
    itself from then on, so check-updates leaves it out. An existing copy, wherever it came from, is left as it is."""
    if P.path_of("claude"):
        return
    script = os.path.join(tmp, "install.sh")
    with open(script, "wb") as f:
        f.write(get(CLAUDE_INSTALLER))
    if not open(script, "rb").read(2) == b"#!":
        raise RuntimeError("claude.ai gave no installer (Claude Code may not be offered in this region)")
    say("progress", detail="Downloading Claude Code (about 320 MB) with Anthropic's installer")
    env = {k: x for k, x in os.environ.items() if k != "ANTHROPIC_API_KEY"}
    p = subprocess.Popen(["/bin/bash", script], cwd=tmp, env=dict(env, PATH=P.env_path()), stdin=subprocess.DEVNULL,
                         stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, start_new_session=True)
    out = []
    try:
        out = p.communicate(timeout=CLAUDE_TIMEOUT)[0].splitlines()
    except BaseException:                       # time limit, or Cancel (SIGINT): the script and its downloads stop too
        os.killpg(p.pid, 9); p.wait()
        if isinstance(sys.exc_info()[1], subprocess.TimeoutExpired):
            raise RuntimeError("Anthropic's installer did not finish in %d minutes" % (CLAUDE_TIMEOUT // 60))
        raise
    path = os.path.join(P.HOME, ".local", "bin", "claude")
    if not version("claude", path):
        last = next((x for x in reversed([ANSI.sub("", x).strip() for x in out]) if x), "exit %d" % p.returncode)
        raise RuntimeError("Anthropic's installer: " + last[:200])
    if not signed_by(os.path.realpath(path)):
        say("warning", detail="installed, but %s is not signed by Anthropic; check it with codesign --verify" % path)


CLAUDE_TIMEOUT = 900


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
    dest = os.path.join(P.FONTS, os.path.basename(path))
    with whole(dest) as tmp:                              # the font in use goes only when the new one is there
        shutil.copyfile(path, tmp)                       # contents only: a system font carries flags copy2 may not set
        for f in os.listdir(P.FONTS):                     # one font in use
            if f.lower().endswith(P.FONT_EXTS) or f.endswith(".chars.txt"):
                subprocess.run(["/usr/bin/trash", os.path.join(P.FONTS, f)], capture_output=True)
    os.chmod(dest, 0o644)
    say("done", path=dest)
    return 0


def levels():
    """The word meanings module's level lists (reader_words finds the module beside the bilingual-reader skill)"""
    import reader_words
    return reader_words.levels


def poppler_tools():
    return {"pdftotext": P.program("pdftotext"), "pdftohtml": P.program("pdftohtml")}


def levels_cmd(args):
    """download / add FILE ... / remove: the lists are converted with Poppler's pdftotext and pdftohtml (Components installs it)"""
    L, emit = levels(), lambda e: say(e.pop("event"), **e)
    if args[:1] == ["remove"]:
        say("removed", paths=L.remove())
        return 0
    if not (P.path_of("poppler") and P.program("pdftohtml")):
        say("error", detail="Poppler is missing: install it above, then try again", missing="poppler")
        return 1
    if args[:1] == ["download"]:
        return 1 if L.download(None, emit, poppler_tools()) else 0
    if args[:1] == ["add"] and args[1:]:
        return 1 if L.add_files(args[1:], emit, poppler_tools()) else 0
    print(__doc__)
    return 2


def main(argv):
    if argv[:1] == ["levels"]:
        return levels_cmd(argv[1:])
    if argv[:1] == ["fetch-font"]:
        return fetch_font()
    if len(argv) >= 2 and argv[0] == "add-font":
        return add_font(argv[1], "--confirm" in argv)
    if argv[:1] == ["status"]:
        out = {c: P.path_of(c) for c in P.COMPONENTS}
        versions = {c: version(c, p) for c, p in out.items()}
        out["homebrew"] = P.program("brew")
        out["versions"] = {c: v for c, v in versions.items() if v}
        out["app_copies"] = [c for c in P.COMPONENTS if P.is_app_copy(out[c])]
        try:
            out["levels"] = levels().status(poppler_tools())
        except Exception as e:                      # the module missing (a broken copy): the row says so
            out["levels"] = {"error": str(e)[:200]}
        print(json.dumps(out))
        return 0
    if argv[:1] == ["check-updates"]:
        out = {}
        for c in ("pandoc", "node", "yt-dlp", "edge-tts", "trafilatura"):
            path = P.path_of(c)
            if not P.is_app_copy(path):
                continue
            try:
                new = latest(c)
            except Exception as e:                  # offline, rate limit: said, not hidden
                out[c] = {"installed": version(c, path), "error": str(e)[:200]}
                continue
            out[c] = {"installed": version(c, path), "latest": new, "update": _newer(new, version(c, path))}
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
                elif c in ("yt-dlp", "edge-tts", "trafilatura"):
                    install_pip(c)
                elif c == "poppler":
                    install_poppler()
                elif c == "claude":
                    install_claude(tmp)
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
