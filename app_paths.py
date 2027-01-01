"""app_paths.py - where the worker's parts are, found from this file's own location.

Inside the app (Bilingual-Reader.app/Contents/Resources/scripts) everything is next to the scripts: bin/apple-text, bin/ocr,
bilingual-reader/scripts. On the development Mac the skills come from ~/.agent-skills. The first path that exists wins.

External components (pandoc, Poppler, yt-dlp, edge-tts, Node.js, Chrome or Edge, Claude Code, Codex CLI, the Arabic font) are looked up here too, every time they
are needed: Homebrew and the system first (kept up to date by their owner), the copy the app downloaded into its tools folder
(components.py) only when there is none. A component installed later is found by the next job. `python3 components.py status` gives the window the same answer."""
import glob, importlib.util, os, shutil, sys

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
# The page core beside it: its rule where a sentence ends (page_sentences.py), a file written whole or not at all (whole_file.py)
CORE = os.path.normpath(os.path.join(READER, "..", "..", "sayfa-cekirdegi", "scripts"))
# The recording of the page's audio (reader_audio.py, the read-aloud module)
AUDIO = os.path.normpath(os.path.join(READER, "..", "..", "sesli-okuma-modulu", "scripts"))
# A corrected text written into its source: the corrections module beside it (text_corrections)
CORRECTIONS = os.path.normpath(os.path.join(READER, "..", "..", "metin-duzeltme-modulu", "scripts"))
# How an AI engine is asked: the module ai_engines beside it (translate_engines.py), and its program for Apple's model on this Mac
ENGINES = _first(os.path.normpath(os.path.join(READER, "..", "..", "yapay-zeka-motorlari-modulu", "scripts")), os.path.join(HERE, "vendor", "yapay-zeka-motorlari-modulu", "scripts"))
APPLE_MODEL = _first(os.path.join(HERE, "bin", "apple-model"), os.path.join(ENGINES, "apple-model"))
OCR = _first(os.path.join(HERE, "bin", "ocr"), os.path.join(HOME, ".agent-skills", "icerik-cikarma", "scripts", "ocr"))
APPLE_TEXT = os.path.join(HERE, "bin", "apple-text")
# The folder of document_text, the package that reads PDF, pictures and Word files (icerik-cikarma skill): beside the page builder as CORE, in the app and in vendor/
# without scripts/, in the skill with it. Every part of the worker imports this file first, so the package can be imported everywhere
DOCUMENTS = os.path.dirname(_first(*(os.path.normpath(os.path.join(d, "icerik-cikarma", s, "document_text"))
                                     for d in (os.path.join(READER, "..", ".."), os.path.join(HERE, "vendor")) for s in ("", "scripts"))))
if DOCUMENTS not in sys.path:
    sys.path.append(DOCUMENTS)
# The log stays outside the app: writing into the bundle would break its signature
LOG = (os.path.join(HOME, "Library", "Logs", APP_ID, "gunluk.tsv") if BUNDLED
       else os.path.join(HERE, "gunluk.tsv"))

# External components ----------------------------------------------------------------------------------------------------
# OKUMA_TOOLS: another tools folder (tests); OKUMA_HIDE_TOOLS=pandoc,poppler,...: act as if these were not installed
# outside the tools folder (Homebrew, PATH, an agent's copy); a copy the app downloaded into the tools folder is still found
TOOLS = os.environ.get("OKUMA_TOOLS") or os.path.join(HOME, "Library", "Application Support", APP_ID, "tools")
PYLIB = os.path.join(TOOLS, "python")                  # pip --target for yt-dlp, edge-tts and trafilatura
HIDDEN = {x.strip() for x in os.environ.get("OKUMA_HIDE_TOOLS", "").split(",") if x.strip()}
COMPONENTS = ("pandoc", "poppler", "yt-dlp", "edge-tts", "trafilatura", "node", "browser", "claude", "codex", "arabic-font")
# The user's Arabic font (Shaikh Hamdullah Mushaf): downloaded or added in Components; the app carries only Amiri
FONTS = os.environ.get("OKUMA_FONTS") or os.path.join(HOME, "Library", "Application Support", APP_ID, "fonts")
FONT_EXTS = (".ttf", ".otf", ".woff2")
PROGRAMS = {"pandoc": "pandoc", "pdftotext": "poppler", "pdftohtml": "poppler", "pdfinfo": "poppler", "pdftoppm": "poppler", "pdfimages": "poppler",
            "node": "node", "brew": "homebrew"}
SYSTEM_DIRS = ["/opt/homebrew/bin", "/usr/local/bin"]
TOOL_DIRS = [os.path.join(TOOLS, "pandoc", "bin"), os.path.join(TOOLS, "node", "bin")]   # the app's own copies: last
BROWSERS = ["/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
            "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/Applications/Chromium.app/Contents/MacOS/Chromium"]



def program(name):
    """Path of an external program (pandoc, pdftotext, node, brew ...), or None: Homebrew, then the PATH, then the app's
    tools folder."""
    if PROGRAMS.get(name) not in HIDDEN:
        for d in SYSTEM_DIRS:
            p = os.path.join(d, name)
            if os.access(p, os.X_OK):
                return p
        p = shutil.which(name, path=os.pathsep.join(x for x in os.environ.get("PATH", "").split(os.pathsep)
                                                       if x and not x.startswith(TOOLS)))
        if p:
            return p
    for d in TOOL_DIRS:
        p = os.path.join(d, name)
        if os.access(p, os.X_OK):
            return p
    return None


def is_app_copy(path):
    """True if a component's path is the copy the app downloaded (Check for Updates is for these)."""
    return bool(path) and os.path.abspath(path).startswith(os.path.abspath(TOOLS) + os.sep)


# The CLI engines. An app opened from Finder has a short PATH, so the usual places are listed: Anthropic's native installer
# (~/.local/bin), Homebrew, npm (its default folder is Homebrew's; a user prefix, nvm, the older local install)
CLI_PATHS = {"claude": ["~/.local/bin/claude", "/opt/homebrew/bin/claude", "/usr/local/bin/claude", "~/.npm-global/bin/claude",
                        "~/.claude/local/claude", "~/.nvm/versions/node/*/bin/claude"],
             "codex": ["/opt/homebrew/bin/codex", "/usr/local/bin/codex", "~/.local/bin/codex"]}


def cli(name):
    """Path of claude or codex on this Mac, or None: Components and the engines use this one answer
    (OKUMA_CLAUDE_PATH / OKUMA_CODEX_PATH first: tests)."""
    env = os.environ.get("OKUMA_%s_PATH" % name.upper())
    if env:
        return env if os.access(env, os.X_OK) else None
    if name in HIDDEN:
        return None
    for pattern in CLI_PATHS[name]:
        for p in sorted(glob.glob(os.path.expanduser(pattern)), reverse=True):
            if os.access(p, os.X_OK):
                return p
    return shutil.which(name)


def browser():
    """Edge, Chrome or Chromium for recorded audio (the same list as the skill's audio_texts.mjs), or None."""
    if "browser" in HIDDEN:
        return None
    for p in [os.environ.get("READER_BROWSER")] + BROWSERS:
        if p and os.access(p, os.X_OK):
            return p
    return None


def use_ytdlp():
    """Before running yt-dlp: Homebrew's or the system's program is used as it is (its folder is on PATH); else the app's
    own package copy is made importable for the child process (use_module)."""
    p = path_of("yt-dlp")
    if p and os.path.isfile(p) and os.access(p, os.X_OK) and not p.endswith("python3") and os.path.basename(p) == "yt-dlp":
        d = os.path.dirname(p)
        if d not in os.environ.get("PATH", "").split(os.pathsep):
            os.environ["PATH"] = d + os.pathsep + os.environ.get("PATH", "")
        return p
    return use_module("yt_dlp")


def use_module(module):
    """Makes a Python package found by module_dir importable here and in every child process (PYTHONPATH): yt-dlp runs as
    `python -m yt_dlp` in a child, which does not see this process's sys.path (measured: "No module named yt_dlp")."""
    d = module_dir(module)
    if d:
        if d not in sys.path:
            sys.path.insert(0, d)
        paths = os.environ.get("PYTHONPATH", "").split(os.pathsep)
        if d not in paths:
            os.environ["PYTHONPATH"] = os.pathsep.join([d] + [p for p in paths if p])
    return d


_LANGS = None


def languages():
    """Every language a reading file can have: the bilingual-reader skill's languages.json (code, locale, voices, names,
    sample sentence), in its order"""
    global _LANGS
    if _LANGS is None:
        import json
        with open(os.path.join(READER, "languages.json"), encoding="utf-8") as f:
            _LANGS = json.load(f)
    return _LANGS


def module_dir(module):
    """Folder that holds a Python package (yt_dlp, edge_tts): the app's own copy (tools/python), "" if importable as it is,
    None if missing. edge-tts (no Homebrew formula) may also come from the folder the bilingual-reader skill keeps in
    ~/Library/Caches. A yt-dlp the skill left in $TMPDIR is not used: macOS removes files there after a few days unused, and
    a half-removed package would break the job."""
    if os.path.isdir(os.path.join(PYLIB, module)):
        return PYLIB
    if {"yt_dlp": "yt-dlp", "edge_tts": "edge-tts", "trafilatura": "trafilatura"}[module] in HIDDEN:
        return None
    skill = os.path.join(HOME, "Library", "Caches", "bilingual-reader", "pylib")
    if module == "edge_tts" and os.path.isdir(os.path.join(skill, module)):
        return skill
    return "" if importlib.util.find_spec(module) else None


def path_of(component):
    """Where a component is, or None: the window's status and the worker's check use this one answer."""
    if component == "poppler":
        return program("pdfinfo") and program("pdftotext")
    if component == "yt-dlp":                          # Homebrew's or the system's program first, the app's copy last
        p = None if "yt-dlp" in HIDDEN else program("yt-dlp")
        if p and not p.startswith(TOOLS):
            return p
        d = module_dir("yt_dlp")
        return None if d is None else (os.path.join(d, "yt_dlp") if d else sys.executable)
    if component == "trafilatura":                     # web pages as a source (web_source.py)
        d = module_dir("trafilatura")
        return None if d is None else (os.path.join(d, "trafilatura") if d else sys.executable)
    if component == "edge-tts":
        d = module_dir("edge_tts")
        return None if d is None else (os.path.join(d, "edge_tts") if d else sys.executable)
    if component == "browser":
        return browser()
    if component == "arabic-font":
        return arabic_font()
    if component in CLI_PATHS:
        return cli(component)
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
    """PATH for the worker's child processes: Homebrew and the system folders, the app's tools folder last."""
    return ":".join(SYSTEM_DIRS + ["/usr/bin", "/bin", "/usr/sbin", "/sbin"] + TOOL_DIRS)
