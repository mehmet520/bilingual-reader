# word_cards - word cards from the words and terms of a page, in the list format the Kelime Kartı tool reads (the dil-koclugu
# skill's references/kelime-listesi-bicimi.md): written by an AI engine or by an agent, checked field by field, read back with the
# Kelime Kartı reader when it is on this Mac, appended under "## <date> — <page title>", a card already in the file skipped.
# README.md of the kelime-karti-modulu skill. The word entry (kinds, language names) comes from the core, kelime-verisi, found
# beside this skill (~/.agent-skills, a tool's vendor/, an app); this module never uses the word meanings module.
import os as _os, sys as _sys

_CORE = _os.path.normpath(_os.path.join(_os.path.dirname(_os.path.abspath(__file__)), "..", "..", "..", "kelime-verisi", "scripts"))
_PAGE = _os.path.normpath(_os.path.join(_CORE, "..", "..", "sayfa-cekirdegi", "scripts"))   # whole_file.py: a file written whole or not at all
for _d in (_CORE, _PAGE):
    if _os.path.isdir(_d) and _d not in _sys.path:
        _sys.path.insert(0, _d)

from .cards import (FIELDS, TEST_KINDS, TERM_KINDS, add_blocks, append, entries, file_name, known, mock, problems, prompt,  # noqa: E402
                    reader_check, section, write)
from . import page  # noqa: E402,F401  (the page part: page.head(), page.text_rows())

__version__ = open(_os.path.join(_os.path.dirname(__file__), "..", "..", "VERSION"), encoding="utf-8").read().strip()
