# word_entry - the word entry shared by the word modules (kelime-anlamlari-modulu: word meanings; kelime-karti-modulu: word
# cards): the entry's format and version, the check of one entry, the abbreviation rule, languages and dictionary forms
# (simplemma, vendored). README.md of the kelime-verisi skill.
from .text import MARK, clean, norm, stands_in
from .abbr import (ABBR_KNOWN, ABBR_RULE, ALL_FUNCTION_WORDS, FUNCTION_WORDS, SI_PREFIX, SI_UNIT, abbr_entry_ok, abbr_ok, abbr_rule,
                   unit_ok)
from .entry import (EXAMPLE_WORDS, EXPLAIN_WORDS, KINDS, LANG_FIELDS, MEANING_WORDS, VERSION, WORD_LEVELS, entry_problems, kind_of,
                    kinds_on, langs_of, lemma, level_of, level_ok, meaning_words, normalize)
from .lang import ARTICLES, HEAD_PREFIXES, HEAD_WORDS, LANG_NAME, forms, lemmatize

__version__ = open(__import__("os").path.join(__import__("os").path.dirname(__file__), "..", "..", "VERSION")).read().strip()
