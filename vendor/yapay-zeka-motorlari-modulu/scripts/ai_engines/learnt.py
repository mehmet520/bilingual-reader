"""learnt.py - what the runs of a day learnt about a provider's models, in one small file: which models answered (auto.py), which fields of a request a model
does not take (api.py). A day, because providers change both. Without the file, or when it can't be written, it is asked again."""
import json
import os
import threading
import time

from .files import write_whole

DAY = 86400
DEFAULT = os.path.join(os.path.expanduser("~"), "Library", "Caches", "ai-engines", "models.json")
_one = threading.Lock()                                      # Auto tries several models at once


def _read(file):
    try:
        with open(file, encoding="utf-8") as f:
            return {k: v for k, v in json.load(f).items() if isinstance(v, dict) and time.time() - v.get("t", 0) < DAY}
    except (OSError, ValueError, AttributeError, TypeError):
        return {}


def _place(file):
    """A test that names no file leaves nothing in the user's"""
    return file or (None if os.environ.get("AI_ENGINES_TEST") else DEFAULT)


def get(file, key):
    """The entry, {} when there is none of today"""
    file = _place(file)
    return _read(file).get(key, {}) if file else {}


def put(file, key, entry, t=None):
    """t: since when it holds (None: as the entry that is there, else now)"""
    file = _place(file)
    if not file:
        return
    try:
        with _one:
            os.makedirs(os.path.dirname(file), exist_ok=True)
            d = _read(file)
            d[key] = {"t": t or d.get(key, {}).get("t", time.time()), **entry}
            write_whole(file, json.dumps(d))
    except OSError:
        pass
