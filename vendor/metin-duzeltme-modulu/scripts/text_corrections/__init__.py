"""text_corrections - what a reader corrected and flagged on a page, for whoever makes the page again (metin-duzeltme-modulu): read() the file the page
wrote into the chosen folder, locate() each text in the page's sources, apply() a correction that stands in exactly one place, answer() what was applied
or declined and why. Nothing is changed by reading and locating. Command line: python3 -m text_corrections (see __main__.py). Standard library and
the page core beside this skill (whole_file.py: a file written whole or not at all)."""
import pathlib as _p, sys as _sys

_CORE = str(_p.Path(__file__).resolve().parents[3] / "sayfa-cekirdegi" / "scripts")
if _CORE not in _sys.path:
    _sys.path.insert(0, _CORE)

from .record import answer, answers, read  # noqa: E402,F401
from .sources import apply, locate  # noqa: E402,F401
