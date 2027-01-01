# py.sh - the Python tests of tests/, each a piece of its own

py_rebuild() {
  r=$("$PY" "$K/tests/rebuild_test.py" "$K" 2>&1) && pass "$r" || fail "reading file only / rebuild: $r"
}
py_old_audio() {
  if need_browser "recorded audio of a rebuilt reading file"; then
    r=$("$PY" "$K/tests/old_audio_test.py" "$K" 2>&1); c=$?
    could_not_run $c "$r" "recorded audio of a rebuilt reading file" || { [ $c = 0 ] && pass "$r" || fail "old audio: $r"; }
  fi
}
py_slow_engine() {
  r=$("$PY" "$K/tests/slow_engine_test.py" "$K" 2>&1) \
    && pass "a translation part slower than 90 s hands the rest to the next engine of the fallback order ($r)" || fail "slow engine: $r"
}
py_ytdlp_path() {
  r=$("$PY" "$K/tests/ytdlp_path_test.py" "$K" 2>&1) \
    && pass "yt-dlp in the app's tools folder or \$TMPDIR: the child process (python -m yt_dlp) imports it too" || fail "yt-dlp path: $r"
}
py_components_order() {
  r=$("$PY" "$K/tests/components_order_test.py" "$K" 2>&1) \
    && pass "components: Homebrew and system copies before the app's own download; status shows version and path; Check for Updates compares only the app's \
copies (3.1.2 < 3.15)" || fail "components order: $r"
}
py_claude_code() {
  r=$("$PY" "$K/tests/claude_code_test.py" "$K" 2>&1) \
    && pass "Claude Code in Components: an existing copy (native, npm) is used and kept; Anthropic.s install.sh runs saved, without input or API key, with a \
time limit; the result is read from the installed program, its signature checked after; the engine then names the login command" || fail "Claude Code: $r"
}
py_own_lang() {
  if need_browser "own-language sentences (read in parts in the page)"; then
    r=$("$PY" "$K/tests/own_lang_test.py" "$K" 2>&1) \
    && pass "an English sentence in a Turkish paragraph is marked for its own voice (plain, bold, code, list item); an English run of 4+ words set off by \
quotes or bold too, and the page reads that sentence in parts (tr, en, tr); a plain or short run is not ($r)" || fail "own-language sentences: $r"
  fi
}
py_breaks() {
  r=$("$PY" "$K/tests/breaks_test.py" "$K" 2>&1) \
    && pass "PDF paragraphs from the layout keep sentences whole; the paragraph break check joins only suspicious breaks, never changes the text; glossary \
\"!\" forms; buildinfo terms ($r)" || fail "paragraph breaks: $r"
}
py_web() {
  r=$(OKUMA_LAYOUT=file "$PY" -W ignore "$K/tests/web_test.py" "$K" 2>&1); c=$?
  case "$c:$r" in
    77:*) could_not_run $c "$r" "web pages as a source";;
    0:*checks) pass "web pages as a source (local pages): main text with title, headings and lists; menu, advert, footer, comments removed; blocks of a \
list or topic page in order; MSN from its JSON; author, date and address none, at the top or the end; a login page and a 403 say to open the page in the \
browser; a missing trafilatura asks to install it ($r)";;
    *) fail "web pages: $r";;
  esac
}
py_temp_folders() {
  r=$("$PY" "$K/tests/temp_folders_test.py" "$K" 2>&1) \
    && pass "temporary folders: a job deletes only the ones it opened, follows no link, and puts nothing into the Trash unless it fails with a page made ($r)" \
    || fail "temporary folders: $r"
}
py_retranslate() {
  r=$("$PY" "$K/tests/retranslate_test.py" "$K" 2>&1) \
    && pass "flagged paragraphs translated again: only the flagged one changes, a copy's flags do not reach the rebuilt page ($r)" || fail "retranslate: $r"
}
py_level() {
  r=$("$PY" "$K/tests/level_test.py" "$K" 2>&1) \
    && pass "language levels with the mock engine: translation at a level, simplified source as one sentence unit, malformed answers keep the source, rebuild \
keeps the level ($r)" || fail "levels: $r"
}
py_word_cards() {
  r=$("$PY" "$K/tests/word_cards_test.py" "$K" 2>&1) \
    && pass "word cards from the page with the mock engine into the card file beside the reading file: entries in the Kelime Kartı format, appended under a \
dated heading, duplicates skipped, malformed answers change nothing ($r)" || fail "word cards: $r"
}
py_check_edit() {
  r=$("$PY" "$K/tests/check_edit_test.py" "$K" 2>&1) \
    && pass "second-engine check and page edits with the mock engine: reported translations fixed, bad replies change nothing, only changed sentences \
translated ($r)" || fail "check/edit: $r"
}
py_page_edits() {
  r=$("$PY" "$K/tests/page_edits_test.py" "$K" 2>&1) \
    && pass "page edits, flagged paragraphs and the second engine's corrections change only what changed, in every kind of block and mark, and only in their own \
paragraph ($r)" || fail "page edits: $r"
}
py_whole_files_page() {
  r=$("$PY" "$OKUMA_READER/../tests/test_whole_files.py" 2>&1) \
    && pass "a full disk and a Stop leave the page of the last run with its recordings, its settings, the blocks of a collection and the audio cache as they were ($(tail -1 <<<"$r"))" \
    || fail "page files written whole: $r"
}
py_whole_files() {
  r=$("$PY" "$K/tests/whole_files_test.py" "$K" 2>&1) \
    && pass "the same for the Codex login, the remembered models and the Arabic font in use ($(tail -1 <<<"$r"))" || fail "app files written whole: $r"
}
py_verse_marks() {
  r=$("$PY" "$OKUMA_READER/../tests/test_verse_marks.py" 2>&1); c=$?
  could_not_run $c "$r" "verse marks of a page made again" \
    || { [ $c = 0 ] && pass "each verse keeps its own recording when a page is made again" || fail "verse marks: $r"; }
}
py_sentence_split() {
  r=$("$PY" "$K/tests/sentence_split_test.py" "$K" 2>&1) \
    && pass "sentences: the page and the translation cut them alike ($r: z. B., Fr., d. h., usw., S. 12, 16. Dezember, no-break space, Arabic د. ص. ؟ ، ؛; bold, \
links and numbers; line breaks stay in the translation)" || fail "sentences: $r"
}
py_ui_text() {
  # The interface texts of the page and of the app: every text the page asks for has its row, three languages, the same placeholders; German says du
  r=$("$PY" "$K/tests/ui_text_test.py" "$K" 2>&1) \
    && pass "interface texts: every key of the page translated, German says du to the reader, no Turkish ending on a placeholder ($r)" \
    || fail "interface texts: $r"
}
py_page_review_py() {
  r=$("$PY" "$K/tests/page_review_py_test.py" "$OKUMA_READER" 2>&1) \
    && pass "reading page review (Python): a fresh audio cache without its page is kept, German Tag (day) is not glossed" \
    || fail "reading page review (Python): $r"
}
py_stop() {
  r=$("$PY" "$K/tests/stop_test.py" "$K/make_reader.py" 2>&1) \
    && pass "Stop at each of the first steps, while the page is built, its audio recorded and the file put in its place: nothing left, or a whole file" \
    || fail "Stop at each step: $r"
}
py_voice_catalog() {
  r=$("$PY" "$K/voice_catalog.py" list | "$PY" "$K/tests/voice_catalog_test.py" "$OKUMA_READER/languages.json") \
    && pass "voice list: $(cut -d" " -f3 <<<"$r") languages of languages.json, Mac $(cut -d" " -f1 <<<"$r"), Microsoft $(cut -d" " -f2 <<<"$r") voices; Auto \
set in every language" || fail "voice list"
}
py_several_sources() {
  r=$("$PY" "$K/tests/several_sources_test.py" "$K" "$1" 2>&1) \
    && pass "a job with several sources: word lists, check, history, level and structure of one do not reach the next one's page ($r)" || fail "several sources: $r"
}
py_pieces() {
  r=$("$PY" "$K/tests/pieces_test.py" "$K" 2>&1) \
    && pass "test_all.sh: a piece without a check, a misspelt command and a failed preparation are failures, a skip is not ($r)" || fail "test_all.sh itself: $r"
}
# word meanings: word_meanings <file without _test.py> <what it shows>
py_word_meanings() {
  r=$("$PY" "$K/tests/$1_test.py" "$K" 2>&1) && pass "$2 ($r)" || fail "$1: $r"
}

group py "12) the Python tests of tests/ (mock engine, fake programs)"
piece py rebuild 12 - py_rebuild
piece py pieces 2 - py_pieces
piece py old_audio 23 probe_browser py_old_audio
piece py slow_engine 1 - py_slow_engine
piece py ytdlp_path 1 - py_ytdlp_path
piece py components_order 5 - py_components_order
piece py claude_code 3 - py_claude_code
piece py own_lang 6 probe_browser py_own_lang
piece py breaks 7 - py_breaks
piece py web 13 - py_web
piece py temp_folders 6 - py_temp_folders
piece py retranslate 3 - py_retranslate
piece py level 10 - py_level
piece py word_cards 2 - py_word_cards
piece py check_edit 17 - py_check_edit
piece py page_edits 1 - py_page_edits
piece py whole_files_page 5 - py_whole_files_page
piece py whole_files 3 - py_whole_files
piece py verse_marks 1 - py_verse_marks
piece py sentence_split 1 - py_sentence_split
piece py ui_text 1 - py_ui_text
piece py page_review_py 3 - py_page_review_py
piece py stop 27 - py_stop
piece py voice_catalog 3 - py_voice_catalog
piece py word_ranges 30 - py_word_meanings word_ranges "word meanings, mock engine: the most useful words up to the number wanted, the reader's order, removals and requests"
piece py word_rebuild 35 - py_word_meanings word_rebuild "word meanings of a page made again: kept, new for an edited paragraph, asked again after another level or more candidates"
piece py word_terms 30 - py_word_meanings word_terms "word meanings, technical texts: terms with an equivalent, text type, word level and level lists"
piece py word_answers 30 - py_word_meanings word_answers "word meanings: explanation languages, abbreviations, structure, and answers of an engine that break the rules"
piece py several_sources_1 16 - py_several_sources 1/2
piece py several_sources_2 16 - py_several_sources 2/2
