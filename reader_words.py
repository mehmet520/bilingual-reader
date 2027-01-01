# reader_words.py - word meanings, technical terms and abbreviations of a reading file (Settings > Words, --word-meanings): the
# shared module word_meanings (the kelime-anlamlari-modulu skill, with its core kelime-verisi; beside the bilingual-reader skill in ~/.agent-skills, vendor/ and
# the app) run with Bilingual Reader's engines, sentence splitter and Markdown blocks. The module holds the rules, the request,
# the checks and the data format; this file only connects them.
# A text language other than the source (Settings > Words > Mark words in) has its own segment keys: "<paragraph key>@<lang>".
#   meanings(folder, text_lang, langs, engines, keys, emit, claude_host, level, text_type, ranges, have, technical, exclude,
#            candidates, kinds, src) -> ({key: [entry]} marked, {key: [entry]} more, report)
#   requested(reqs, segments, langs, engines, items, more, removed, kinds, src, emit, claude_host, term_expl)
#            -> (items, more, failed, report)   the words the reader asked a meaning for on the page (Add Meaning)
import os, sys

import app_paths

sys.path.insert(0, os.path.normpath(os.path.join(app_paths.READER, "..", "..", "kelime-anlamlari-modulu", "scripts")))
import word_meanings as W                                          # noqa: E402
from word_meanings import (KINDS, WORD_LEVELS, abbr_ok, cands_of, check_abbr, check_terms, drop_invalid,  # noqa: E402,F401
                           filter_levels, format_problems, kind_of, kinds_on, langs_of, levels, mock, norm_ranges, normalize, parse,
                           rebuild_plan, stands_in, validate)

import translate_engines as E                                      # noqa: E402
from translate_engines import ask as _ask                          # noqa: E402
from translation_check import _blocks, _sentences                  # noqa: E402


def key_of(key, text_lang, src):
    """The segment key of a paragraph in a text language: the source keeps the paragraph key, another language adds "@<lang>\""""
    return key if text_lang == src else "%s@%s" % (key, text_lang)


def blocks(md, text_lang=None, src=None):
    """[(segment key, text)] of a language's Markdown"""
    return [(key_of(k, text_lang, src), t) for k, t in _blocks(md)]


def sentences(texts, lang):
    """Bilingual Reader's sentence splitter for the module's checks (an example is none of the text's sentences)"""
    return _sentences(texts, lang)


def segments(md, text_lang, src):
    return [{"key": k, "text": t, "lang": text_lang} for k, t in blocks(md, text_lang, src)]


def hashes(md, text_lang=None, src=None):
    return W.hashes(blocks(md, text_lang, src))


def still_valid(md, words, old_hashes=None, text_lang=None, src=None):
    return W.still_valid(blocks(md, text_lang, src), words, old_hashes)


def prompt(src, tgt, items, level="B1", technical=False, aim=(3, 0), avoid=(), more=False, abbr=False, **k):
    k.setdefault("structure", E.structure()); k.setdefault("lang_name", E.LANG_NAME)
    return W.prompt(src, tgt, items, level, technical, aim, avoid, more, abbr, **k)


def technical_prompt(src, sample):
    return W.technical_prompt(src, sample, E.LANG_NAME)


def is_technical(names, src, text, claude_host=None):
    return W.is_technical(names, src, text, lambda name, p: _ask(name, p, claude_host), (E.EngineError,), E.LANG_NAME)


def meanings(folder, text_lang, langs, engines, keys=None, emit=lambda e: None, claude_host=None, level=None, text_type="auto",
             ranges=None, have=None, technical=None, exclude=(), candidates=None, kinds=("term", "word"), src=None, term_expl=False):
    """The word meanings of <folder>/<text_lang>.md, explained in langs (a list or one code); term_expl: a term's explanation in
    every explanation language too ("d", not in the text's own language)"""
    with open(os.path.join(folder, text_lang + ".md"), encoding="utf-8") as f:
        bl = blocks(f.read(), text_lang, src or text_lang)
    return W.meanings(bl, text_lang, langs, lambda name, p: _ask(name, p, claude_host), [e for e in engines if e != "apple"],
                      sentences=_sentences, emit=emit, keys=keys, level=level, text_type=text_type, ranges=ranges, have=have,
                      technical=technical, exclude=exclude, candidates=candidates, kinds=kinds, structure=E.structure(),
                      prune=E.prune_twins, lang_name=E.LANG_NAME, errors=(E.EngineError,), term_expl=term_expl)


def requested(reqs, segments, langs, engines, items, more, removed, kinds, src, emit=lambda e: None, claude_host=None, term_expl=False):
    """The words the reader asked a meaning for on the page (Add Meaning, sent with the list edits): the module's requested_meanings
    with Bilingual Reader's engines (an AI engine; Apple translates only) and sentence splitter; each filed by its kind, the ones that
    cannot get a meaning come back with the reason"""
    return W.requested_meanings(reqs, segments, langs, lambda name, p: _ask(name, p, claude_host), [e for e in engines if e != "apple"],
                                items=items, more=more, removed=removed, kinds=kinds, src=src, sentences=_sentences, term_expl=term_expl,
                                structure=E.structure(), prune=E.prune_twins, lang_name=E.LANG_NAME, errors=(E.EngineError,), emit=emit)
