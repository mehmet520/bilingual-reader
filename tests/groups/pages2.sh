# pages2.sh - the reading page in a hidden Edge, part 2: the second language, what the reader keeps, the look, the design in both themes and on a phone
# (test_all.sh runs g_pages2; page and make_fixtures: pages1.sh)

g_pages2() {
  echo "10d) reading page in a hidden Edge, part 2: second language, the reader's data, design decisions, names and layout, colour palettes"
  have_edge || { skip "no Microsoft Edge" "reading page tests in a hidden Edge (pages2)"; return; }
  make_fixtures
  page second_language "second language: a word, its sentence and translation, card, request, Ask AI, flag and Edit Text are the same side by side, under each \
paragraph and under each sentence, in both orders"
  page reading_data "reading data: each file of a reader page on its own, damaged data does not stop the page, Clear puts edited text back, arrow keys choose once, \
quotes without the second language"
  page reading_two_tabs "reading data in two tabs: read marks, corrections, flags and palettes of both stay and show at once; the same paragraph in both is offered back; a \
full storage is said and loses nothing"
  page old_version "a file of version 1.2 and a new one in one browser: every setting kept for all files, the layout, the palettes and the folder’s Scratchpad are the \
same in both and stay"
  page sentence_flags "flags and edits of earlier versions are taken over once: found by the sentence's words when its number changed; copies with them inside, a full storage, \
the second engine's corrections"
  page collection "a reading file of many pages (build_collection.py): contents, a transcript cut alike in every language, one text's language and all, Find \
in every text, items without text"
  page window_language "display language: ten open windows show after a change what they show when they are opened in that language"
  page reading_look "reading look: the player's row on a phone, Mark as Read under the text, the source line last in print, template names, the error text in 16 \
themes, nothing runs or watches all the time"
  page settings_touch "settings on a touch screen: ✓ and its space, ⓘ of the rows, areas of 44 px that do not meet, On / Off in its button"
  page page_id "the lasting id of a reading file: one for each file, the same when it is made again, translated again, corrected or copied"
  page print_range "print range: 50 PDFs of This Text, Selected Texts and All Texts have their own texts and no other, in every layout"
  for c in "1280,900 light" "1280,900 dark" "390,844 light"; do set -- $c
    page page_design "reading page design decisions @$1 $2" SIZE=$1 THEME=$2
  done
  for c in "1280,900 light 0" "1280,900 dark 0" "390,844 light 1"; do set -- $c
    page names_layout "reading page names, sizes, display language in place @$1 $2 touch=$3" SIZE=$1 THEME=$2 TOUCH=$3
  done
  for c in "1280,900 light 0" "1280,900 dark 0" "390,844 light 1"; do set -- $c
    page palette "reading page colour palettes @$1 $2 touch=$3" SIZE=$1 THEME=$2 TOUCH=$3
  done
}
