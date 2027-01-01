# word_meanings - word meanings, technical terms and abbreviations of a text, for a page that marks them and lists them
# (Bilingual Reader's reading files, the study pages of the calisma-sayfasi skill). Data format, rules and API: README.md of the
# kelime-anlamlari-modulu skill. The page part: assets/word-meanings.js and word-meanings.css. The entry itself (format, check,
# dictionary forms) is the word_entry package of the kelime-verisi skill, found beside this skill (~/.agent-skills, vendor/, the app).
import os as _os, sys as _sys

_CORE = _os.path.normpath(_os.path.join(_os.path.dirname(_os.path.abspath(__file__)), "..", "..", "..", "kelime-verisi", "scripts"))
_PAGE = _os.path.join(_os.path.dirname(_os.path.dirname(_os.path.dirname(_os.path.dirname(_os.path.abspath(__file__))))), "sayfa-cekirdegi", "scripts")
if _PAGE not in _sys.path:
    _sys.path.insert(0, _PAGE)                                   # page_sentences.py: where a sentence ends; whole_file.py: a file written whole or not at all
if _os.path.isdir(_CORE) and _CORE not in _sys.path:
    _sys.path.insert(0, _CORE)
from .rules import (ABBR_KNOWN, ABBR_RULE, ALL_FUNCTION_WORDS, EXAMPLE_WORDS, EXPLAIN_WORDS, FUNCTION_WORDS, KINDS, MARK, MEANING_WORDS, PER_SENTENCE, POSITIONS, RANGES,
                    TEXT_TYPES, TRIGGERS, WORD_LEVELS, abbr_entry_ok, abbr_ok, abbr_rule, cands_of, clean, kind_of, lemma, level_of, level_ok, limits, meaning_words,
                    norm, norm_ranges, select, stands_in)
from .data import (LANG_FIELDS, VERSION, drop_invalid, edits_kept, entry_problems, format_problems, hashes, kinds_on, langs_of, list_edits, normalize, own_entries, own_text, rebuild_plan, rejected, renews, word_changes,
                   still_valid, validate)
from .engine import (BATCH, LANG_NAME, NEVER, REFERENCE, REQ_WHY, check_abbr, check_complete, check_terms, command_engine, is_technical, meanings, mock,
                     parse, prompt, request_prompt, requested_meanings, split_sentences, technical_prompt)
from .forms import add_forms
from .sentences import check as check_sentences, kept as sentences_kept, needed as sentences_needed, read_texts, translate as translate_sentences
from . import page  # noqa: E402,F401  (the page part: page.head(), page.lists_of())
from . import levels  # noqa: E402,F401  (the level lists and their filter)
import word_entry  # noqa: E402,F401  (the entry: kelime-verisi)
from .levels import filter_levels  # noqa: E402,F401
