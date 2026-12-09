"""Messages of the skill's scripts in the language of READER_UI_LANG (de|tr|en). Default English: agents read this output;
the Bilingual Reader app passes its interface language. English text is in the code, German and Turkish in messages.json."""
import json, os, pathlib

_TABLE = None


def msg(text):
    """text in the READER_UI_LANG language; English if the language or the message is not in messages.json."""
    global _TABLE
    lang = (os.environ.get("READER_UI_LANG") or "en")[:2].lower()
    if lang not in ("de", "tr"):
        return text
    if _TABLE is None:
        try:
            _TABLE = json.loads((pathlib.Path(__file__).parent / "messages.json").read_text(encoding="utf-8"))
        except (OSError, ValueError):
            _TABLE = {}
    return _TABLE.get(text, {}).get(lang) or text


_NAMES = None


def lang_name(code):
    """The language's name in the interface language (languages.json)"""
    global _NAMES
    if _NAMES is None:
        try:
            _NAMES = {x["code"]: x["name"] for x in json.loads((pathlib.Path(__file__).parent / "languages.json").read_text(encoding="utf-8"))}
        except (OSError, ValueError):
            _NAMES = {}
    ui = (os.environ.get("READER_UI_LANG") or "en")[:2].lower()
    n = _NAMES.get(code, {})
    return n.get(ui) or n.get("en") or code
