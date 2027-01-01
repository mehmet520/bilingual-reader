# pages2.sh - the reading page in a hidden Edge (test_all.sh runs g_pages2)

g_pages2() {
echo "10d) reading page in a hidden Edge, part 2: design decisions, names and layout, colour palettes"
if [ -x "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge" ]; then
  pages_setup
  printf 'Bugün hava çok güzel. Yarın denize gideceğiz.\n' > "$T10/ses.txt"
PALJ=$("$PY" "$K/tests/app_palettes.py" all "$K/src/app/PageColors.swift")
PALC=$("$PY" "$K/tests/app_palettes.py" first "$PALJ")
C "$T10/ses.txt" --hedef "$T10/palf" --langs de --engine mock --fallback none --colors "$PALC" --palettes "$PALJ" >/dev/null
hpal=$(find "$T10/palf" -name '*.html' | head -1)
  # The second language in its three layouts and both orders: word box, sentence, card, request, Ask AI, flag and Edit Text give the same everywhere
  sl=$(node "$K/tests/second_language_test.mjs" "$K" 2>&1 | tail -1)
  grep -q '"ok":true' <<<"$sl" && pass "second language: a word, its sentence and translation, card, request, Ask AI, flag and Edit Text are the same side by side, under each paragraph and under each sentence, in both orders" || fail "second language: $sl"
  # What the reader keeps in the browser: a reader page's files apart, damaged data, Clear, arrow keys, bold text over a sentence end, no HTML from data, quotes
  rd=$(node "$K/tests/reading_data_test.mjs" "$K" 2>&1 | tail -1)
  grep -q '"ok":true' <<<"$rd" && pass "reading data: each file of a reader page on its own, damaged data does not stop the page, Clear puts edited text back, arrow keys choose once, quotes without the second language" || fail "reading data: $rd"
  # Small things of the look and housekeeping: ✓ and its space, the player's row on a phone, Mark as Read, the source line in print, names, no timer or watcher that runs all the time
  rl=$(node "$K/tests/reading_look_test.mjs" "$K" 2>&1 | tail -1)
  grep -q '"ok":true' <<<"$rl" && pass "reading look: ✓ and its space, the player's row on a phone, Mark as Read under the text, the source line last in print, template names and order, nothing runs or watches all the time" || fail "reading look: $rl"
  # Design decisions of the review, group b (ÖNERİ-243…273): Settings tabs, find bar, keys, colours on/off and their precedence,
  # player counter, sleep timer, swipe; the read-aloud frame is one shape and never on other text (1, 2, 4 px, both layouts)
  for c in "1280,900 light" "1280,900 dark" "390,844 light"; do set -- $c
    pd=$(THEME=$2 node "$K/tests/page_design_test.mjs" "$SG" "" "$1" 2>&1 | tail -1)
    grep -q '"ok":true' <<<"$pd" && pass "reading page design decisions @$1 $2" || fail "reading page design decisions @$1 $2: $pd"
  done
  # Round of 11.12.2026: standard names, switch rows, app-sized controls on a desktop and touch sizes on a touch screen,
  # the highlight animation is a choice, a colour's On/Off keeps Settings open, display language in place (no reload)
  for c in "1280,900 light 0" "1280,900 dark 0" "390,844 light 1"; do set -- $c
    nl=$(THEME=$2 TOUCH=$3 node "$K/tests/names_layout_test.mjs" "$SG" "" "$1" 2>&1 | tail -1)
    grep -q '"ok":true' <<<"$nl" && pass "reading page names, sizes, display language in place @$1 $2 touch=$3" || fail "reading page names and layout @$1 $2 touch=$3: $nl"
  done
  # Colour palettes in the page (ÖNERİ-290): File Colors and Original locked, the browser's palettes, each file's choice, + − ⋯, rename
  # in place, a change to a locked palette goes into a copy, older data become palettes, Reset All Settings keeps them
  for c in "1280,900 light 0" "1280,900 dark 0" "390,844 light 1"; do set -- $c
    pt=$(THEME=$2 TOUCH=$3 node "$K/tests/palette_test.mjs" "$SG" "$hpal" "" "$1" 2>&1 | tail -1)
    grep -q '"ok":true' <<<"$pt" && pass "reading page colour palettes @$1 $2 touch=$3" || fail "reading page colour palettes @$1 $2 touch=$3: $pt"
  done
  /usr/bin/trash "$T10"
else skip "no Microsoft Edge" "reading page tests in a hidden Edge (pages2)"; fi
}
