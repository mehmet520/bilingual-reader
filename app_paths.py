"""app_paths.py - where the worker's parts are, found from this file's own location.

Inside the app (Bilingual-Reader.app/Contents/Resources/scripts) everything is next to the scripts: bin/apple-text, bin/ocr,
bilingual-reader/scripts. On the development Mac the skills come from ~/.agent-skills. The first path that exists wins.

External components (pandoc, Poppler, yt-dlp, edge-tts, Node.js, Chrome or Edge, Codex CLI, the Arabic font) are looked up here too, every time they
are needed: the app's tools folder first (components.py installs there), then Homebrew and the PATH. A component installed
later is found by the next job. `python3 components.py status` gives the window the same answer."""
import importlib.util, os, shutil, sys, tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
HOME = os.path.expanduser("~")
BUNDLED = ".app/Contents/Resources/" in HERE + os.sep
APP_ID = "io.github.mehmet520.bilingual-reader"          # bundle id; also the name of the app's folders in ~/Library


def _first(*paths):
    """The first path that exists; otherwise the last one, so an error message names the development path."""
    return next((p for p in paths if os.path.exists(p)), paths[-1])


# OKUMA_READER (tests: the repository's vendor/); inside the app; the skill on the development Mac; vendor/ (a clone)
READER = os.environ.get("OKUMA_READER") or _first(os.path.join(HERE, "bilingual-reader", "scripts"), os.path.join(HOME, ".agent-skills", "bilingual-reader", "scripts"),
                os.path.join(HERE, "vendor", "bilingual-reader", "scripts"))
OCR = _first(os.path.join(HERE, "bin", "ocr"), os.path.join(HOME, ".agent-skills", "icerik-cikarma", "scripts", "ocr"))
APPLE_TEXT = os.path.join(HERE, "bin", "apple-text")
# The log stays outside the app: writing into the bundle would break its signature
LOG = (os.path.join(HOME, "Library", "Logs", APP_ID, "gunluk.tsv") if BUNDLED
       else os.path.join(HERE, "gunluk.tsv"))

# External components ----------------------------------------------------------------------------------------------------
# OKUMA_TOOLS: another tools folder (tests); OKUMA_HIDE_TOOLS=pandoc,poppler,...: act as if these were not installed
# outside the tools folder (Homebrew, PATH, an agent's copy); a copy the app downloaded into the tools folder is still found
TOOLS = os.environ.get("OKUMA_TOOLS") or os.path.join(HOME, "Library", "Application Support", APP_ID, "tools")
PYLIB = os.path.join(TOOLS, "python")                  # pip --target for yt-dlp and edge-tts
HIDDEN = {x.strip() for x in os.environ.get("OKUMA_HIDE_TOOLS", "").split(",") if x.strip()}
COMPONENTS = ("pandoc", "poppler", "yt-dlp", "edge-tts", "node", "browser", "codex", "arabic-font")
# The user's Arabic font (Shaikh Hamdullah Mushaf): downloaded or added in Components; the app carries only Amiri
FONTS = os.environ.get("OKUMA_FONTS") or os.path.join(HOME, "Library", "Application Support", APP_ID, "fonts")
FONT_EXTS = (".ttf", ".otf", ".woff2")
PROGRAMS = {"pandoc": "pandoc", "pdftotext": "poppler", "pdfinfo": "poppler", "pdftoppm": "poppler", "pdfimages": "poppler",
            "node": "node", "brew": "homebrew"}
BIN_DIRS = [os.path.join(TOOLS, "pandoc", "bin"), os.path.join(TOOLS, "node", "bin"), "/opt/homebrew/bin", "/usr/local/bin"]
BROWSERS = ["/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
            "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/Applications/Chromium.app/Contents/MacOS/Chromium"]
# where the bilingual-reader skill installs these when an agent runs it without the app
MODULE_DIRS = {"yt_dlp": [PYLIB, os.path.join(tempfile.gettempdir(), "reader-yt-dlp")],
               "edge_tts": [PYLIB, os.path.join(HOME, "Library", "Caches", "bilingual-reader", "pylib")]}


def program(name):
    """Path of an external program (pandoc, pdftotext, node, brew ...), or None."""
    for i, d in enumerate(BIN_DIRS):
        if i >= 2 and PROGRAMS.get(name) in HIDDEN:       # the first two are the tools folder
            return None
        p = os.path.join(d, name)
        if os.access(p, os.X_OK):
            return p
    return None if PROGRAMS.get(name) in HIDDEN else shutil.which(name)


def browser():
    """Edge, Chrome or Chromium for recorded audio (the same list as the skill's audio_texts.mjs), or None."""
    if "browser" in HIDDEN:
        return None
    for p in [os.environ.get("READER_BROWSER")] + BROWSERS:
        if p and os.access(p, os.X_OK):
            return p
    return None


def module_dir(module):
    """Folder that holds a Python package (yt_dlp, edge_tts): "" if importable as it is, None if missing."""
    if os.path.isdir(os.path.join(PYLIB, module)):
        return PYLIB
    if {"yt_dlp": "yt-dlp", "edge_tts": "edge-tts"}[module] in HIDDEN:
        return None
    for d in MODULE_DIRS[module]:
        if os.path.isdir(os.path.join(d, module)):
            return d
    return "" if importlib.util.find_spec(module) else None


def path_of(component):
    """Where a component is, or None: the window's status and the worker's check use this one answer."""
    if component == "poppler":
        return program("pdfinfo") and program("pdftotext")
    if component == "yt-dlp":
        d = module_dir("yt_dlp")
        if d is None:
            return None if "yt-dlp" in HIDDEN else program("yt-dlp")
        return os.path.join(d, "yt_dlp") if d else sys.executable
    if component == "edge-tts":
        d = module_dir("edge_tts")
        return None if d is None else (os.path.join(d, "edge_tts") if d else sys.executable)
    if component == "browser":
        return browser()
    if component == "arabic-font":
        return arabic_font()
    if component == "codex":                           # the Codex CLI engine; installed by the user (npm or Homebrew)
        if "codex" in HIDDEN:
            return None
        for p in ("/opt/homebrew/bin/codex", "/usr/local/bin/codex", os.path.join(HOME, ".local", "bin", "codex")):
            if os.access(p, os.X_OK):
                return p
        return shutil.which("codex")
    return program(component)


def arabic_font():
    """Shaikh Hamdullah Mushaf: a file in the app's fonts folder, else one installed system-wide (Font Book) whose family
    name says so; None: the reading page uses Amiri."""
    if "arabic-font" in HIDDEN:
        return None
    if os.path.isdir(FONTS):
        for f in sorted(os.listdir(FONTS)):
            if f.lower().endswith(FONT_EXTS):
                return os.path.join(FONTS, f)
    sys.path.insert(0, READER)
    try:
        import font_info
    except ImportError:
        return None
    for d in (os.path.join(HOME, "Library", "Fonts"), "/Library/Fonts"):
        for f in sorted(os.listdir(d)) if os.path.isdir(d) else []:
            if "hamdullah" in f.lower() and f.lower().endswith((".ttf", ".otf")):
                try:
                    if font_info.info(os.path.join(d, f))["family"] == "Shaikh Hamdullah Mushaf":
                        return os.path.join(d, f)
                except (OSError, ValueError):
                    pass
    return None


def env_path():
    """PATH for the worker's child processes: the tools folder and Homebrew before the system folders."""
    return ":".join(BIN_DIRS + ["/usr/bin", "/bin", "/usr/sbin", "/sbin"])
