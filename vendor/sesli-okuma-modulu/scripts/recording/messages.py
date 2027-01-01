"""messages.py - the messages of the recording in the language of READER_UI_LANG"""
import json, os, pathlib

FILE = pathlib.Path(__file__).resolve().parents[1] / "messages.json"

_MSGS = None


def msg(text):
    """text in the language of READER_UI_LANG (de|tr|en; default English: agents read this output), German and Turkish in messages.json"""
    global _MSGS
    if _MSGS is None:
        _MSGS = json.loads(FILE.read_text(encoding="utf-8"))
    return _MSGS.get(text, {}).get((os.environ.get("READER_UI_LANG") or "en")[:2].lower()) or text
