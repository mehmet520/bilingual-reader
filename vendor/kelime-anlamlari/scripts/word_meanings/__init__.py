# word_meanings - word meanings, technical terms and abbreviations of a text, for a page that marks them and lists them
# (Bilingual Reader's reading files, the study pages of the calisma-sayfasi skill). Data format, rules and API: README.md of the
# kelime-anlamlari skill. The page part: assets/word-meanings.js and word-meanings.css.
from .rules import (ABBR_KNOWN, ABBR_RULE, ALL_FUNCTION_WORDS, EXAMPLE_WORDS, EXPLAIN_WORDS, FUNCTION_WORDS, KINDS, MARK, MEANING_WORDS, PER_SENTENCE, POSITIONS, RANGES,
                    TEXT_TYPES, TRIGGERS, WORD_LEVELS, abbr_entry_ok, abbr_ok, abbr_rule, cands_of, clean, kind_of, lemma, level_of, level_ok, limits, meaning_words,
                    norm, norm_ranges, select, stands_in)
from .data import (LANG_FIELDS, VERSION, drop_invalid, entry_problems, format_problems, hashes, kinds_on, langs_of, normalize, rebuild_plan, renews,
                   still_valid, validate)
from .engine import (BATCH, LANG_NAME, NEVER, REFERENCE, check_abbr, check_complete, check_terms, command_engine, is_technical, meanings, mock,
                     parse, prompt, split_sentences, technical_prompt)
from . import page  # noqa: E402,F401  (the page part: page.head(), page.lists_of())
from . import levels  # noqa: E402,F401  (the level lists and their filter)
from .levels import filter_levels  # noqa: E402,F401
