# py.sh - the Python tests of tests/
# (test_all.sh runs g_py)

g_py() {
  echo "12) the Python tests of tests/ (mock engine, fake programs)"
  # these make one reading file after another and take as long as all the others together
  beside word_meanings "$PY" "$K/tests/word_meanings_test.py" "$K"
  beside several_sources "$PY" "$K/tests/several_sources_test.py" "$K"
  r=$("$PY" "$K/tests/rebuild_test.py" "$K" 2>&1) && pass "$r" || fail "reading file only / rebuild: $r"
  if need_browser "recorded audio of a rebuilt reading file"; then
    r=$("$PY" "$K/tests/old_audio_test.py" "$K" 2>&1); c=$?
    could_not_run $c "$r" "recorded audio of a rebuilt reading file" || { [ $c = 0 ] && pass "$r" || fail "old audio: $r"; }
  fi
  r=$("$PY" "$K/tests/slow_engine_test.py" "$K" 2>&1) \
    && pass "a translation part slower than 90 s hands the rest to the next engine of the fallback order ($r)" || fail "slow engine: $r"
  r=$("$PY" "$K/tests/ytdlp_path_test.py" "$K" 2>&1) \
    && pass "yt-dlp in the app's tools folder or \$TMPDIR: the child process (python -m yt_dlp) imports it too" || fail "yt-dlp path: $r"
  r=$("$PY" "$K/tests/components_order_test.py" "$K" 2>&1) \
    && pass "components: Homebrew and system copies before the app's own download; status shows version and path; Check for Updates compares only the app's \
copies (3.1.2 < 3.15)" || fail "components order: $r"
  r=$("$PY" "$K/tests/claude_code_test.py" "$K" 2>&1) \
    && pass "Claude Code in Components: an existing copy (native, npm) is used and kept; Anthropic.s install.sh runs saved, without input or API key, with a \
time limit; the result is read from the installed program, its signature checked after; the engine then names the login command" || fail "Claude Code: $r"
  if need_browser "own-language sentences (read in parts in the page)"; then
    r=$("$PY" "$K/tests/own_lang_test.py" "$K" 2>&1) \
    && pass "an English sentence in a Turkish paragraph is marked for its own voice (plain, bold, code, list item); an English run of 4+ words set off by \
quotes or bold too, and the page reads that sentence in parts (tr, en, tr); a plain or short run is not ($r)" || fail "own-language sentences: $r"
  fi
  r=$("$PY" "$K/tests/breaks_test.py" "$K" 2>&1) \
    && pass "PDF paragraphs from the layout keep sentences whole; the paragraph break check joins only suspicious breaks, never changes the text; glossary \
\"!\" forms; buildinfo terms ($r)" || fail "paragraph breaks: $r"
  r=$(OKUMA_LAYOUT=file "$PY" -W ignore "$K/tests/web_test.py" "$K" 2>&1); c=$?
  case "$c:$r" in
    77:*) could_not_run $c "$r" "web pages as a source";;
    0:*checks) pass "web pages as a source (local pages): main text with title, headings and lists; menu, advert, footer, comments removed; blocks of a \
list or topic page in order; MSN from its JSON; author, date and address none, at the top or the end; a login page and a 403 say to open the page in the \
browser; a missing trafilatura asks to install it ($r)";;
    *) fail "web pages: $r";;
  esac
  r=$("$PY" "$K/tests/temp_folders_test.py" "$K" 2>&1) \
    && pass "temporary folders: a job deletes only the ones it opened, follows no link, and puts nothing into the Trash unless it fails with a page made ($r)" \
    || fail "temporary folders: $r"
  r=$("$PY" "$K/tests/retranslate_test.py" "$K" 2>&1) \
    && pass "flagged paragraphs translated again: only the flagged one changes, a copy's flags do not reach the rebuilt page ($r)" || fail "retranslate: $r"
  r=$("$PY" "$K/tests/level_test.py" "$K" 2>&1) \
    && pass "language levels with the mock engine: translation at a level, simplified source as one sentence unit, malformed answers keep the source, rebuild \
keeps the level ($r)" || fail "levels: $r"
  r=$("$PY" "$K/tests/word_cards_test.py" "$K" 2>&1) \
    && pass "word cards from the page with the mock engine into the card file beside the reading file: entries in the Kelime Kartı format, appended under a \
dated heading, duplicates skipped, malformed answers change nothing ($r)" || fail "word cards: $r"
  r=$("$PY" "$K/tests/check_edit_test.py" "$K" 2>&1) \
    && pass "second-engine check and page edits with the mock engine: reported translations fixed, bad replies change nothing, only changed sentences \
translated ($r)" || fail "check/edit: $r"
  r=$("$PY" "$K/tests/page_edits_test.py" "$K" 2>&1) \
    && pass "page edits, flagged paragraphs and the second engine's corrections change only what changed, in every kind of block and mark, and only in their own \
paragraph ($r)" || fail "page edits: $r"
  r=$("$PY" "$OKUMA_READER/../tests/test_whole_files.py" 2>&1) \
    && pass "a full disk and a Stop leave the page of the last run with its recordings, its settings, the blocks of a collection and the audio cache as they were ($(tail -1 <<<"$r"))" \
    || fail "page files written whole: $r"
  r=$("$PY" "$K/tests/whole_files_test.py" "$K" 2>&1) \
    && pass "the same for the Codex login, the remembered models and the Arabic font in use ($(tail -1 <<<"$r"))" || fail "app files written whole: $r"
  r=$("$PY" "$OKUMA_READER/../tests/test_verse_marks.py" 2>&1); c=$?
  could_not_run $c "$r" "verse marks of a page made again" \
    || { [ $c = 0 ] && pass "each verse keeps its own recording when a page is made again" || fail "verse marks: $r"; }
  r=$("$PY" "$K/tests/sentence_split_test.py" "$K" 2>&1) \
    && pass "sentences: the page and the translation cut them alike ($r: z. B., Fr., d. h., usw., S. 12, 16. Dezember, no-break space, Arabic د. ص. ؟ ، ؛; bold, \
links and numbers; line breaks stay in the translation)" || fail "sentences: $r"
  # The interface texts of the page and of the app: every text the page asks for has its row, three languages, the same placeholders; German says du
  r=$("$PY" "$K/tests/ui_text_test.py" "$K" 2>&1) \
    && pass "interface texts: every key of the page translated, German says du to the reader, no Turkish ending on a placeholder ($r)" \
    || fail "interface texts: $r"
  r=$("$PY" "$K/tests/page_review_py_test.py" "$OKUMA_READER" 2>&1) \
    && pass "reading page review (Python): a fresh audio cache without its page is kept, German Tag (day) is not glossed" \
    || fail "reading page review (Python): $r"
  r=$("$PY" "$K/tests/stop_test.py" "$K/make_reader.py" 2>&1) \
    && pass "Stop at each of the first steps, while the page is built, its audio recorded and the file put in its place: nothing left, or a whole file" \
    || fail "Stop at each step: $r"
  r=$("$PY" "$K/voice_catalog.py" list | "$PY" "$K/tests/voice_catalog_test.py" "$OKUMA_READER/languages.json") \
    && pass "voice list: $(cut -d" " -f3 <<<"$r") languages of languages.json, Mac $(cut -d" " -f1 <<<"$r"), Microsoft $(cut -d" " -f2 <<<"$r") voices; Auto \
set in every language" || fail "voice list"
  # the two that ran beside the others
  r=$(result_of word_meanings) \
    && pass "word meanings with the mock engine: per paragraph, only words that stand in it, kept on rebuild, new for an edited paragraph, the reader's \
requested meanings filed by kind ($r)" || fail "word meanings: $r"
  r=$(result_of several_sources) \
    && pass "a job with several sources: word lists, check, history, level and structure of one do not reach the next one's page ($r)" || fail "several sources: $r"
}
