# pages2.sh - the reading page in a hidden Edge, part 2: the second language, what the reader keeps, the look, the design in both themes and on a phone

group pages2 "10d) reading page in a hidden Edge, part 2: second language, the reader's data, design decisions, names and layout, colour palettes"
piece pages2 second_language 9 - page second_language "second language: a word, its sentence and translation, card, request, Ask AI, flag and Edit Text are the same side by side, under each \
paragraph and under each sentence, in both orders"
piece pages2 reading_data 17 lesson page reading_data "reading data: each file of a reader page on its own, damaged data does not stop the page, Clear puts edited text back, arrow keys choose once, \
quotes without the second language"
piece pages2 reading_two_tabs 6 - page reading_two_tabs "reading data in two tabs: read marks, corrections, flags and palettes of both stay and show at once; the same paragraph in both is offered back; a \
full storage is said and loses nothing"
piece pages2 old_version 7 - page old_version "a file of version 1.2 and a new one in one browser: every setting kept for all files, the layout, the palettes and the folder’s Scratchpad are the \
same in both and stay"
piece pages2 sentence_flags 8 - page sentence_flags "flags and edits of earlier versions are taken over once: found by the sentence's words when its number changed; copies with them inside, a full storage, \
the second engine's corrections"
piece pages2 take_over 14 - page take_over "a file made again goes on with what the reader made in the earlier one, of this version or 1.2, through a file nobody opened, renamed or moved, \
with a folder and without; Undo, Clear, a full storage, a reader page; the earlier file keeps its own"
piece pages2 collection 12 - page collection "a reading file of many pages (build_collection.py): contents, a transcript cut alike in every language, one text's language and all, Find \
in every text, items without text"
piece pages2 window_language 11 - page window_language "display language: ten open windows show after a change what they show when they are opened in that language"
piece pages2 source_line 6 - page source_line "source line: the file and the parts of a book that were left out stand in the display language, after a change and when the page is opened"
piece pages2 reading_look 7 - page reading_look "reading look: the player's row on a phone, Mark as Read under the text, the source line last in print, template names, the error text in 16 \
themes, nothing runs or watches all the time"
piece pages2 settings_touch 8 - page settings_touch "settings on a touch screen: ✓ and its space, ⓘ of the rows, areas of 44 px that do not meet, On / Off in its button"
piece pages2 page_saving 12 lesson page page_saving "what the reader makes on a reading page, in the folder he chose and in a backup: notes, read marks, words, corrections; another \
browser and a copy of the page have them too; Clear offers the backup first"
piece pages2 page_id 28 - page page_id "the lasting id of a reading file: one for each file, the same when it is made again, translated again, corrected or copied"
piece pages2 print_range 18 - page print_range "print range: 50 PDFs of This Text, Selected Texts and All Texts have their own texts and no other, in every layout"
for c in "1280,900 light" "1280,900 dark" "390,844 light"; do set -- $c
  piece pages2 page_design_${1%,*}_$2 5 lesson page page_design "reading page design decisions @$1 $2" SIZE=$1 THEME=$2
done
for c in "1280,900 light 0" "1280,900 dark 0" "390,844 light 1"; do set -- $c
  piece pages2 names_layout_${1%,*}_$2 6 lesson page names_layout "reading page names, sizes, display language in place @$1 $2 touch=$3" SIZE=$1 THEME=$2 TOUCH=$3
done
for c in "1280,900 light 0" "1280,900 dark 0" "390,844 light 1"; do set -- $c
  piece pages2 palette_${1%,*}_$2 5 lesson,palettes page palette "reading page colour palettes @$1 $2 touch=$3" SIZE=$1 THEME=$2 TOUCH=$3
done
