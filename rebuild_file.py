"""rebuild_file.py - an existing reading file again (a page, or its folder, given as the source): its languages come back as Markdown and the page is built
with the chosen languages and audio, after the changes asked for (the page's Corrections: flagged paragraphs, corrected sentences)."""
import json, os, sys

import app_paths
from page_history import history_of
from reading_file import make_reading_file
from worker_base import OPTIONS, MissingComponent, log, own_folder, remove_own, tool_path


def is_reading_page(path):
    """A page made by build_reader.py (its language blocks): given to the app, it is rebuilt, not read as a web page"""
    sys.path.insert(0, app_paths.READER)
    import from_html
    return from_html.is_reading_file(path)


def reading_page_in(folder):
    """The reading file of a folder made with the folder layout (meta.json with <name>.html), else None"""
    try:
        with open(os.path.join(folder, "meta.json"), encoding="utf-8") as f:
            name = json.load(f).get("name")
    except (OSError, ValueError):
        return None
    pages = sorted(p for p in os.listdir(folder) if p.lower().endswith(".html"))
    page = name + ".html" if name and name + ".html" in pages else (pages[0] if len(pages) == 1 else None)
    return os.path.join(folder, page) if page and is_reading_page(os.path.join(folder, page)) else None


def keep_voices(tr, settings):
    """the same audio type as the page: a language without a chosen voice keeps the page's voice (its recording is reused)"""
    if tr.get("audio") in ("mac", "microsoft") and tr.get("audio") == settings.get("audio"):
        given = {v.split("=", 1)[0] for v in tr.get("voices", [])}
        tr["voices"] = list(tr.get("voices", [])) + ["%s=%s" % (l, v) for l, v in (settings.get("voices") or {}).items() if v and l not in given]


def retranslate_flagged(folder, lang, tr, emit):
    """flagged paragraphs (the page's Corrections): translated again into the chosen languages the page has;
    the rest of the page, and the recorded audio of unchanged sentences, stay. -> their keys"""
    import page_edits, retranslate
    keys = retranslate.keys_of(tr["retranslate"])
    notes = page_edits.notes(tr["edits"]) if tr.get("edits") else None
    emit({"event": "progress", "stage": "translate", "retranslate": len(keys)})
    n = retranslate.splice(folder, keys, lang, tr.get("langs", []), tr.get("engines") or OPTIONS["engines"] or [], emit, tr.get("claude_host"), notes)
    log("retranslate", json.dumps({"keys": keys, "replaced": n}))
    tr["done_retranslate"] = {"paragraphs": len(keys)}
    return keys


def apply_edits(folder, lang, tr, emit, hand=None):
    """the page's Corrections: changed sentences into the Markdown; only they are translated (page_edits.py). -> the edits"""
    import page_edits
    edits = page_edits.load(tr["edits"])
    tr["word_edits"] = page_edits.word_changes(tr["edits"])   # the word lists: removed entries and the order
    report = {"paragraphs": 0, "translated": 0, "removed": 0, "moved": 0, "skipped": 0} if hand else None
    if edits:
        report = page_edits.apply(folder, edits, lang, tr.get("langs", []), tr.get("engines") or OPTIONS["engines"] or [], emit, tr.get("claude_host"), hand)
    if hand:
        report["translations"] = len(hand)
    log("edits", json.dumps(report))
    tr["done_edits"] = report
    return edits


def changed_keys(retranslated, edits):
    """the paragraphs a retranslation and edits changed, for a check asked together with them (keys after removed ones move up)"""
    import retranslate
    parts = lambda k: tuple(map(int, retranslate.KEY.match(k).groups()[:3]))
    gone = [parts(e["k"]) for e in edits if not e["new"]]

    def moved(k):
        a, b, p = parts(k)
        return "a%d-%d:%d" % (a, b, p - sum(1 for x in gone if x[:2] == (a, b) and x[2] < p))
    return sorted(moved(k) for k in set(retranslated) | {e["k"] for e in edits if e["new"]})


def carry_over(tr, old):
    """what the page keeps from before: its check, history, word meanings, level and structure (old: its buildinfo settings)"""
    # the page's earlier check and history stay with it (a new --check-with replaces the check; the history grows)
    if old.get("check") and not tr.get("check_with"):
        tr["check_info"] = old["check"]
    tr["check_prev"] = old.get("check")
    tr["history_prev"] = history_of(old)
    tr["words_prev"] = old.get("words")             # the page's word meanings (kept where the paragraph is unchanged)
    # the page's level: kept when the window gives none; a simplified source is not simplified again
    level = old.get("level") or {}
    if level and not tr.get("level"):
        tr["level"], tr["level_mode"] = level.get("level"), level.get("mode") or "translate"
    if level.get("mode") == "simplify" and tr.get("level_mode") == "simplify":
        tr["level_done"] = True
    if tr.get("level") and tr.get("level_mode") != "simplify":
        os.environ["OKUMA_LEVEL"] = tr["level"]
    if old.get("structure") and "structure" not in tr:   # a rebuild keeps the structure-revealing translation
        tr["structure"] = True
    if old.get("layout"):                                # a page that opens in a layout of its own (a chat page) keeps it
        tr["layout"] = old["layout"]
    # the kept languages were translated another way (structure on or off, another level): they are translated again
    if bool(tr.get("structure")) != bool(old.get("structure")) or (
            tr.get("level") and (tr.get("level"), tr.get("level_mode") or "translate") != (level.get("level"), level.get("mode") or "translate")):
        tr["fresh_langs"] = True
    if tr.get("structure"):
        os.environ["OKUMA_STRUCTURE"] = "1"


def rebuild(page, target, translation, emit):
    """An existing reading file again: its languages come back as Markdown (the skill's from_html.py, pandoc); the new file
    has the chosen languages (those the page has are reused, the others translated, the ones not chosen left out) and the
    chosen audio; a text fixed by hand is rebuilt as it is (Edit Text…). The page's Markdown is taken as it is (strict: a kept
    language that does not match is an error, not re-translated). It goes to the chosen output folder with the page's name
    (the old one stays: <name>-2)."""
    sys.path.insert(0, app_paths.READER)
    import from_html
    pandoc = tool_path("pandoc")
    if not pandoc:
        raise MissingComponent(["pandoc"])
    emit({"event": "progress", "stage": "read"})
    folder = own_folder("okuma-rebuild-")
    before = {k: os.environ.get(k) for k in ("OKUMA_LEVEL", "OKUMA_STRUCTURE")}   # carry_over sets the page's own for the engines
    try:
        os.environ["READER_PANDOC"] = pandoc
        _langs, meta = from_html.extract(page, folder)
        lang, old = meta["source_lang"], meta.get("settings") or {}
        tr = dict(translation or {})
        tr["source_lang"] = lang                     # the chosen languages decide; the page's ones are reused, not translated
        keep_voices(tr, old)
        # the translations corrected by hand first: they stay, whatever is translated again
        import page_edits
        mine = page_edits.translations(tr["edits"]) if tr.get("edits") else []
        hand = page_edits.by_hand(folder, mine, lang, emit) if mine else {}
        retranslated = []
        if tr.get("retranslate"):
            texts = page_edits.texts_by_hand(folder, hand)
            retranslated = retranslate_flagged(folder, lang, tr, emit)
            page_edits.put_back(folder, texts)
        edits = apply_edits(folder, lang, tr, emit, hand) if tr.get("edits") else []
        if tr.get("check_with") and not tr.get("check_keys") and (tr.get("retranslate") or tr.get("edits")):
            tr["check_keys"] = changed_keys(retranslated, edits)
        carry_over(tr, old)
        footer = meta.get("footer") or ""             # the page's own source line (none: the page named no source)
        r = make_reading_file(os.path.join(folder, lang + ".md"), target or os.path.dirname(page), footer=footer, translation=tr, emit=emit, strict=True,
                              old_audio=page, source_at=meta.get("source_at") or ("end" if footer else "none"))
        r["kaynak"] = page
        return r
    finally:
        for k, v in before.items():                  # the next source of the job has the job's again
            if v is None:
                os.environ.pop(k, None)
            else:
                os.environ[k] = v
        remove_own(folder)
