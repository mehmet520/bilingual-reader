"""job_options.py - the command line of make_reader.py (the window, the Quick Actions and agents call it): parse(argv) -> Job.

An option with a value it does not take (--layout x) is no option: it stands among the files, as an unknown one does."""
import os, re

from output_place import fixed_target
from worker_base import OPTIONS, set_ui_lang

LANG = re.compile(r"[a-z]{2,3}")


class Job:
    """What the command line asks for. tl: the translation options every part of the worker gets (reading_file.py, word_lists.py, rebuild_file.py)."""

    def __init__(self):
        self.files = []
        self.target = fixed_target()
        self.as_json = self.events = self.help = False
        self.text_mode = False                            # --metin: True; --pano-resim: "image"
        self.page_html = None                             # --page-html: the browser's front tab (browser_page.py) for the link given
        self.punctuation = True
        self.layout = os.environ.get("OKUMA_LAYOUT") or "file"   # file: only the .html; folder: the .html with its Markdown and settings
        self.tl = {"langs": [], "engine": "groq", "fallback": "apple", "audio": "none", "voices": [], "terms": False, "audio_langs": [],
                   "claude_host": os.environ.get("OKUMA_CLAUDE_HOST"), "source_lang": None}


def words_of(value):
    return [x.strip() for x in value.split(",") if x.strip()]


def translation(key, read=lambda value: value):
    """an option kept in job.tl[key]"""
    def use(job, value):
        job.tl[key] = read(value)
    return use


def environment(name):
    """an option the engines or the page builder read from the environment"""
    def use(job, value):
        os.environ[name] = value
    return use


def of_job(name, read=lambda value: value):
    def use(job, value):
        setattr(job, name, read(value))
    return use


def one_of(*values):
    return lambda value: value in values


def known(*values):
    """the value, or None when it is none of these"""
    return lambda value: value if value in values else None


def per_kind(key, kind, read):
    """a number or range for words or for terms, kept together in job.tl[key]"""
    def use(job, value):
        got = read(value)
        if got is not None:
            job.tl.setdefault(key, {})[kind] = got
    return use


def count_range(value):
    m = re.fullmatch(r"(\d{1,4})-(\d{1,4})", value)
    return [int(m.group(1)), int(m.group(2))] if m else None


def any_value(value):
    return True


# option: (the values it takes, what it does with one)
WITH_VALUE = {
    "--hedef": (any_value, of_job("target", os.path.expanduser)),
    "--ui-lang": (any_value, lambda job, value: set_ui_lang(value)),
    # translation: --langs tr,en --engine groq --fallback apple|none; --engine api:<provider> (several in --fallback too)
    "--langs": (any_value, translation("langs", words_of)),
    "--engine": (any_value, translation("engine")),
    "--fallback": (any_value, translation("fallback")),
    "--source-lang": (any_value, translation("source_lang")),
    "--claude-host": (any_value, translation("claude_host")),
    # recorded audio: --audio none|mac|microsoft, --audio-langs tr,de (only these languages), --voice de=Anna (repeatable)
    "--audio": (any_value, translation("audio")),
    "--audio-langs": (any_value, translation("audio_langs", words_of)),
    "--voice": (any_value, lambda job, value: job.tl["voices"].append(value)),
    # the engines: {"groq": {"url", "model"}, "gemini": {...}}, the providers in the chain; --engine openai: one preset, address, model; --engine codex: its host
    "--api-config": (any_value, environment("OKUMA_API_CONFIG")),
    "--api-preset": (any_value, environment("OKUMA_API_PRESET")),
    "--api-url": (any_value, environment("OKUMA_API_URL")),
    "--api-model": (any_value, environment("OKUMA_API_MODEL")),
    "--codex-host": (any_value, environment("OKUMA_CODEX_HOST")),
    # Settings > Reading Page: {"light": [12 colours], "dark": [...], "fill", "frame", "width", "style"} (reader_page.colors_css), and the app's palettes
    # [{"id", "name", "light", ...}], embedded: a browser without palettes takes them once (reader_page.palettes_json)
    "--colors": (any_value, environment("READER_COLORS")),
    "--palettes": (any_value, environment("READER_PALETTES")),
    "--layout": (one_of("file", "folder"), of_job("layout")),
    "--punctuate": (one_of("on", "off"), of_job("punctuation", lambda value: value == "on")),
    "--source-info": (one_of("none", "top", "end"), translation("source_info")),   # Source details (Settings > General); default end
    "--page-html": (any_value, of_job("page_html")),
    # a reading file: only these flagged paragraphs are translated again (a0-0:2,a0-1:5; retranslate.py); the page's Edit mode, a JSON file (page_edits.py)
    "--retranslate": (any_value, translation("retranslate")),
    "--edits": (any_value, translation("edits")),
    # a second engine checks the translations (translation_check.py), or only these paragraphs (a reading file's flags)
    "--check-with": (any_value, translation("check_with")),
    "--check-keys": (any_value, translation("check_keys", lambda value: [k for k in value.split(",") if k])),
    # the language level (translate_engines.LEVELS; "" none): the translation at the level, or the source simplified
    "--level": (any_value, translation("level", known("A1", "A2", "B1", "B2", "C1", "C2", "conv"))),
    "--level-mode": (one_of("translate", "simplify"), translation("level_mode")),
    # word meanings (Settings > Words, the window): the kinds marked ("" none), the text languages marked ("src" the source; "" the source),
    # the explanation languages ("" the first translation language), Text Type, the level of the words, how many per text ("10-15") and ranked candidates
    # per 1000 words; on the page: how a meaning opens (Show Meaning) and where its box stands
    "--word-kinds": (any_value, translation("word_kinds", lambda value: [k for k in ("abbr", "term", "word") if k in value.split(",")])),
    "--word-text-langs": (any_value, translation("word_text_langs", lambda value: [l for l in value.split(",") if LANG.fullmatch(l)])),
    "--word-lang": (any_value, translation("word_lang", lambda value: [l for l in value.split(",") if LANG.fullmatch(l)] or None)),
    "--text-type": (one_of("auto", "technical", "general"), translation("text_type")),
    "--word-level": (any_value, translation("word_level", known("A2", "B1", "B2", "C1", "C2"))),
    "--word-range": (any_value, per_kind("word_ranges", "words", count_range)),
    "--term-range": (any_value, per_kind("word_ranges", "terms", count_range)),
    "--word-candidates": (str.isdigit, per_kind("word_cands", "words", int)),
    "--term-candidates": (str.isdigit, per_kind("word_cands", "terms", int)),
    "--word-show": (one_of("hover", "alt", "dblclick"), translation("word_show")),
    "--word-pos": (one_of("auto", "below", "above", "right"), translation("word_pos")),
}


def switch(key, value=True):
    """a switch kept in job.tl[key]"""
    return lambda job: job.tl.__setitem__(key, value)


def option(key, value=True):
    """a switch of the job's settings (worker_base.OPTIONS)"""
    return lambda job: OPTIONS.__setitem__(key, value)


def events(job):
    """NDJSON events on stdout: the window runs the job"""
    job.events = OPTIONS["window"] = True


SWITCHES = {
    "--terms": switch("terms"),
    "--check-breaks": switch("check_breaks"),             # the engines are asked about paragraph breaks inside a sentence (boundaries.py)
    "--tabs": option("tabs"),                             # a web link's page is first looked for in the open tabs of Safari, Edge and Chrome, else downloaded
    "--clean-web": option("clean_web"),                   # the engines are asked which paragraphs of a web page are not the article (web_source.ai_clean)
    "--word-meanings": switch("word_meanings"),           # the meanings of the important words, for the page's word window
    "--abbreviations": switch("abbr"),                    # abbreviations with their full form (Settings > Words)
    "--no-abbreviations": switch("abbr", False),
    "--structure": switch("structure"),                   # Show the original's structure in the translation and the meanings
    "--no-structure": switch("structure", False),
    "--no-picture-text": option("picture_text", False),
    "--events": events,
    "--json": lambda job: setattr(job, "as_json", True),
    "--metin": lambda job: setattr(job, "text_mode", True),
    "--pano-resim": lambda job: setattr(job, "text_mode", "image"),
}


def parse(argv):
    job, i = Job(), 0
    while i < len(argv):
        name, value = argv[i], argv[i + 1] if i + 1 < len(argv) else None
        takes, use = WITH_VALUE.get(name, (None, None))
        if takes and value is not None and takes(value):
            use(job, value)
            i += 2
            continue
        if name in SWITCHES:
            SWITCHES[name](job)
        elif name in ("-h", "--help"):
            job.help = True
            break
        else:
            job.files.append(name)
        i += 1
    return job
