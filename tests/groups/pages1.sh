# pages1.sh - the reading page in a hidden Edge, part 1: its tools, settings, print, dialogs, the word's box and lists, check and edit, Ask AI, the highlight

# one test of the page: page <file without _test.mjs> <what it shows> [THEME=… SIZE=… TOUCH=…]. ENGINE=webkit: in the engine of Safari
page() {
  local file=$1 shows=$2; shift 2
  if [ "${ENGINE:-}" = webkit ]; then need_webkit "$shows" || return; else have_edge || { skip "no Microsoft Edge" "$shows"; return; }; fi
  [ ! -s "$MADE/lesson.html" ] || export PAGE="$MADE/lesson.html"
  [ ! -s "$MADE/palettes.html" ] || export PALETTE_PAGE="$MADE/palettes.html"
  page_test "$shows" "$file${*:+ ($*)}" env "$@" node "$K/tests/${file}_test.mjs" "$K"
}
# the pages several tests open are made once for all of them (tests/page_test.mjs lesson, palettePage); without one a test makes its own
make_fixture() { node "$K/tests/page_fixture.mjs" "$K" "$1"; }

group pages1 "10c) reading page in a hidden Edge, part 1: colours by sentence, contents panel, tools, settings, Look Up Words, check and edit, read-aloud highlight"
piece pages1 lesson 5 - make_fixture lesson
piece pages1 palettes 3 - make_fixture palettes
piece pages1 german 5 - make_fixture german
piece pages1 two_words 5 - make_fixture two_words
piece pages1 sentence_groups 3 lesson page sentence_groups "colours by sentence: every text of the page has its sentence groups, light and dark"
piece pages1 contents_panel 5 - page contents_panel "page contents panel (the contents module): one ☰, Keep open and Peek, 📌 Keep Sidebar Open, ⌃ ⌘ S, C, a narrow window only Peek; notices; \
Keep Open carried over"
piece pages1 reading_view 20 - page reading_view "reading view: the line read last after a reload, a new visit and Back, in both views; the toolbar goes and rests; Mark as Read in both views; \
Skip to Text, Tab in ⋯; the line stays when the text, its layout or the language changes; what earlier versions kept is taken over"
piece pages1 page_tools 6 german page page_tools "page tools (the shared modules): Find opens a closed word list, S and ⇧ S, the single keys are those of the plan and no other, the views of the \
side panel, a % in the file's name"
piece pages1 page_settings 7 german page page_settings "page settings: old settings carried over once, rows without an effect hidden, Reset All Settings, the language level, the page's own controls \
in the panel's look"
piece pages1 page_print 9 german page page_print "page print: Print… from ⋯ and ⌘ P with the choice applied in print, a dark page printed light, This Text, All Texts and Selected Texts"
piece pages1 page_contrast 8 german page page_contrast "page contrast: text on the paragraph colours and on the mark of a jump at least 7.2:1, a still frame with Reduce Motion"
piece pages1 page_dialogs 7 german page page_dialogs "page dialogs: what removes something asks, the Word Cards list, where the page keeps its files, a copy saved in Downloads or a folder"
piece pages1 word_box_modes 7 german page word_box_modes "word box, Show Meaning: ⌥ opens one box only, a word without a meaning only with a double-click, a repeated word with its own sentence"
piece pages1 word_box_open 7 two_words page word_box_open "word box: a double-click or double tap, hover and ⌥ open it, Esc and a click outside close it; where it stands; the first click outside only \
closes"
piece pages1 word_box_text 5 two_words page word_box_text "page Look Up Words: the word, its sentence and the translated sentence; the list; cards written by the app's worker; the level only in How \
This Page Works"
piece pages1 word_lists 7 two_words page word_lists "word lists: move, reorder, remove and Undo, the rows, the jump to the sentence, printing; a repeated word is one entry"
piece pages1 page_check_edit 7 - page page_check_edit "corrections end to end: flags with a note, sentences changed, split, merged and deleted, a translation by hand, made again by the app's worker, \
the check's info below the list"
piece pages1 ai_questions 6 - page ai_questions "Ask AI on the reading page: six ready questions at every place, the fitting ones recommended, texts in five languages with and without a level, \
the page and the level told on every way, My turn in the chat"
for size in 1280,900 390,844; do piece pages1 page_review_${size%,*} 3 lesson page page_review "reading page review fixes @$size" SIZE=$size; done
piece pages1 highlight 22 - page highlight "read-aloud highlight: one opaque colour on all 12 sentence colours, light and dark, text >= 7:1 (also on a light fill in dark and a dark fill in \
light); the frame (1, 2, 4 px; dashed, dotted, solid, none) lies in the sentence's own line box, the text does not move; the page's own colour settings work and \
are kept (both palettes, Save as Default, Restore Original); text >= 7:1 on the 12 colours in all 16 themes; marks switch and the matching sentence frame"
