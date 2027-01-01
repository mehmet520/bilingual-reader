"""worker_base.py - what every part of the worker (make_reader.py) uses: the messages in the interface language, the log, the notification,
running a program, a missing component, Stop, and the settings of the job that is running (OPTIONS)."""
import json, os, re, subprocess, time

import app_paths

HOME = os.path.expanduser("~")
LANGS = tuple(x["code"] for x in app_paths.languages())
QUIET = os.environ.get("OKUMA_SESSIZ") == "1"       # the app reports: no notification, no Finder window
NO_LOG = os.environ.get("OKUMA_NO_LOG") == "1"      # tests: no line in the job log
UI_LANGS = ("en", "de", "tr")
UI_LANG = None                                     # set by --ui-lang (set_ui_lang) or found on first use (ui_lang)
# The settings of the job, set by make_reader.py from the command line; the values here are for callers that import the modules.
#   layout: Settings > Output: "file" (the .html alone in the target folder) or "folder" (the .html with its Markdown and settings)
#   window: --events: the window runs the job and asks for missing components
#   engines: the chosen engines (also when no new language is translated)
#   picture_text: False with --no-picture-text: pictures on PDF pages that have text are not read (photo-heavy magazines)
#   tabs, clean_web, claude_host: web pages (job_sources.py)
OPTIONS = {"layout": "folder", "window": False, "engines": None, "picture_text": True}
# Stop (SIGTERM, make_reader.py): seen: it came; done: the current source's file is in its place, a Stop now comes too late for it and only keeps the next
# sources from starting
STOP = {"seen": False, "done": False}


class Stopped(BaseException):
    """Stop in the window (SIGTERM). Like KeyboardInterrupt no Exception: a step that goes on after an error ("except Exception") does not go on after Stop.
    The temporary files are removed by the cleanup of reading_file.make_reading_file; the user's folder has only finished files (output_place.put_in_place)."""


def trash(*paths):
    """Moves its own temporary files to the Trash. In a session of its own: a Stop (SIGTERM to the job's process group) does not end the clean-up.
    The Trash may not answer on a busy Mac: after 10 s the job goes on, and what is left stands in the temporary folder, which macOS clears itself"""
    try:
        subprocess.run(["/usr/bin/trash", *paths], capture_output=True, start_new_session=True, timeout=10)
    except subprocess.TimeoutExpired:
        log("trash_timeout", *[os.path.basename(p) for p in paths])


class MissingComponent(RuntimeError):
    """External components the job needs and does not find (app_paths.path_of). The window gets one "missing" event each and
    asks Download or Skip; without the window a notification points to Bilingual Reader > Components. Nothing is installed here."""
    def __init__(self, components):
        self.components = components
        super().__init__(" ".join(_("%s is missing (%s). Install it in Settings > Components.") % (component_name(c), component_use(c))
                                  for c in components))


def component_name(c):
    return {"pandoc": "pandoc", "poppler": "Poppler", "yt-dlp": "yt-dlp", "edge-tts": "edge-tts", "trafilatura": "trafilatura", "node": "Node.js",
            "browser": _("Chrome or Edge")}[c]


def component_use(c):
    return {"pandoc": _("needed for .docx files"), "poppler": _("needed for PDF files"), "yt-dlp": _("needed for YouTube links"),
            "edge-tts": _("needed for Microsoft voices"), "trafilatura": _("needed for web pages"), "node": _("needed for recorded audio"),
            "browser": _("needed for recorded audio")}[c]


def _defaults_lang(*args):
    """First entry of an AppleLanguages list (`defaults read ... AppleLanguages`), two letters; None if unset."""
    r = subprocess.run(["/usr/bin/defaults", "read"] + list(args) + ["AppleLanguages"], capture_output=True, text=True)
    m = re.search(r"[A-Za-z]{2}", r.stdout) if r.returncode == 0 else None
    return m.group().lower() if m else None


def set_ui_lang(value):
    """--ui-lang"""
    global UI_LANG
    UI_LANG = value[:2].lower() if value[:2].lower() in UI_LANGS else "en"


def ui_lang():
    """Message language: --ui-lang, OKUMA_UI_LANG, the app's own setting, the macOS language; English if not de/tr/en."""
    global UI_LANG
    if UI_LANG is None:
        lang = os.environ.get("OKUMA_UI_LANG") or _defaults_lang(app_paths.APP_ID) or _defaults_lang("-g") or "en"
        UI_LANG = lang[:2].lower() if lang[:2].lower() in UI_LANGS else "en"
    return UI_LANG


_MESSAGES = None


def _(text):
    """The message in the interface language (messages.json: {"English": {"de": ..., "tr": ...}}); English if missing."""
    global _MESSAGES
    lang = ui_lang()
    if lang == "en":
        return text
    if _MESSAGES is None:
        try:
            with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "messages.json"), encoding="utf-8") as f:
                _MESSAGES = json.load(f)
        except (OSError, ValueError):
            _MESSAGES = {}
    return _MESSAGES.get(text, {}).get(lang) or text


def lang_name(code):
    n = next((x["name"] for x in app_paths.languages() if x["code"] == code), {})
    return n.get(ui_lang()) or n.get("en") or code


def tool_path(name):
    """An external program: the app's tools folder, Homebrew, the PATH (app_paths.program); the Quick Action's PATH is narrow."""
    return app_paths.program(name)


def notify(text, title=None):
    if QUIET:
        return
    title = title or _("Make reading file")
    q = lambda s: s.replace("\\", "\\\\").replace('"', '\\"')
    subprocess.run(["/usr/bin/osascript", "-e", 'display notification "%s" with title "%s"' % (q(text), q(title))],
                   capture_output=True)


def log(*fields):
    if NO_LOG:
        return
    try:
        os.makedirs(os.path.dirname(app_paths.LOG), exist_ok=True)
        with open(app_paths.LOG, "a", encoding="utf-8") as f:
            f.write("\t".join([time.strftime("%Y-%m-%d %H:%M:%S")] + [str(a).replace("\t", " ") for a in fields]) + "\n")
    except OSError:
        pass


def run(cmd, timeout=600, stdin=None):
    r = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout, input=stdin)
    if r.returncode != 0:
        lines = (r.stderr or r.stdout or _("error")).strip().splitlines()
        raise RuntimeError("%s: %s" % (os.path.basename(cmd[0]), (lines[-1] if lines else _("error"))[:200]))
    return r.stdout
