# pages1.sh - the reading page in a hidden Edge (test_all.sh runs g_pages1)

# The pages the page tests open (mock engine): three texts with a Turkish text of their own (colours by sentence), and one
# with the app's palettes; each group builds what it opens
pages_setup() {
  T10="$(mktemp -d)"; export OKUMA_CACHE=off
  C() { "$PY" "$K/make_reader.py" "$@" --events 2>/dev/null; }
  printf '# Lesetexte\n\n## Erster Text\n\nHeute lernen wir eine neue Sprache. Das braucht vor allem Geduld. Jeden Tag lesen wir ein wenig.\n\nWir spielen im Garten. Danach essen wir zusammen.\n\n## Zweiter Text\n\nDie Kinder malen Bilder. Sie zeigen sie den Eltern.\n\n## Dritter Text\n\nErste Zeile des Liedes\\\nzweite Zeile des Liedes\n\nAm Ende singen alle. Dann gehen wir nach Hause.\n' > "$T10/sg.md"
  OKUMA_LAYOUT=folder C "$T10/sg.md" --hedef "$T10/sg" --langs tr --engine mock --fallback none >/dev/null
  sgd=$(dirname "$(find "$T10/sg" -name '*.html' | head -1)")
  printf '# Okuma metinleri\n\n## Birinci metin\n\nBugün yeni bir dil öğreniyoruz. Bunun için her şeyden önce sabır gerekir. Her gün biraz okuyoruz.\n\nBahçede oynuyoruz. Sonra birlikte yemek yiyoruz.\n\n## İkinci metin\n\nÇocuklar resim yapıyor. Resimleri ailelerine gösteriyorlar.\n\n## Üçüncü metin\n\nŞarkının ilk satırı\\\nşarkının ikinci satırı\n\nSonunda herkes şarkı söylüyor. Sonra eve gidiyoruz.\n' > "$sgd/tr.md"
  "$PY" "$OKUMA_READER/build_reader.py" "$sgd" --out-dir "$sgd" >/dev/null 2>&1
  SG="$(find "$sgd" -maxdepth 1 -name '*.html' | head -1)"
}

g_pages1() {
echo "10c) reading page in a hidden Edge, part 1: colours by sentence, contents panel, Look Up Words, check and edit, review fixes, read-aloud highlight"
if [ -x "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge" ]; then
  pages_setup
# Colours by sentence on a page with three texts, side by side: a paragraph with line breaks in the third text wraps every
# sentence while that text is laid out; the texts laid out before it must get their sentence groups too (Kita file: 4 of 5 had none)
  sj=$(node "$K/tests/sentence_groups_test.mjs" "$SG" 2>&1 | tail -1)
  grep -q '"ok":true' <<<"$sj" && pass "colours by sentence: every text of the page has its sentence groups, light and dark ($sj)" || fail "colours by sentence: $sj"
  # Word Cards (Look Up Words, the small window, the list, reader_cards.py with the word cards module) and the level line in How This Page Works
  cp=$(OKUMA_LAYOUT=file OKUMA_PYTHON="$PY" node "$K/tests/contents_panel_test.mjs" "$K" 2>&1 | tail -1)
  grep -q '"ok":true' <<<"$cp" && pass "page contents panel (the contents module): one ☰, Keep open and Peek, 📌 Keep Sidebar Open, ⌃ ⌘ S, C, a narrow window only Peek; notices; Keep Open carried over" || fail "contents panel: $cp"
  # the shared page modules on the reading page: Find in a closed word list, Print… (⋯, ⌘ P, beforeprint), S / ⇧ S, the key registry, the timer's +, old settings carried over once
  pm=$(OKUMA_LAYOUT=file OKUMA_PYTHON="$PY" node "$K/tests/page_modules_test.mjs" "$K" 2>&1 | tail -1)
  grep -q '"ok":true' <<<"$pm" && pass "page modules: Find opens a closed word list, Print… from ⋯ and ⌘ P with the choice applied in print, S and ⇧ S, no key conflict, the timer's + stays in its panel, old settings carried over once" || fail "page modules: $pm"
  wl=$(OKUMA_LAYOUT=file OKUMA_PYTHON="$PY" node "$K/tests/word_lookup_test.mjs" "$K" 2>&1 | tail -1)
  grep -q '"ok":true' <<<"$wl" && pass "page Look Up Words: the word, its sentence and the translated sentence; the list; cards written by the app's worker; the level only in How This Page Works" || fail "word lookup: $wl"
  # Check Translations, the second engine's check (no mark on the text) and Edit Text, through make_reader --edits
  ce=$(OKUMA_LAYOUT=file OKUMA_PYTHON="$PY" node "$K/tests/page_check_edit_test.mjs" "$K" 2>&1 | tail -1)
  grep -q '"ok":true' <<<"$ce" && pass "page review mode, check info and Edit Text applied by the app's worker" || fail "page check/edit: $ce"
  # Ask AI on the reading page: the six ready questions for a language learner, their texts, what the AI is told on each of the three ways, the default question
  aq=$(OKUMA_PYTHON="$PY" node "$K/tests/ai_questions_test.mjs" "$K" 2>&1 | tail -1)
  grep -q '"ok":true' <<<"$aq" && pass "Ask AI on the reading page: six ready questions at every place, the fitting ones recommended, texts in five languages with and without a level, the page and the level told on every way, My turn in the chat" || fail "Ask AI ready questions: $aq"
  # Reading-page review, group a (docs/page-review): search both languages, Esc order, single-key shortcuts, history,
  # switches, interface language; on a phone the read-aloud options fit on the screen
  for wh in 1280,900 390,844; do
    pr=$(node "$K/tests/page_review_test.mjs" "$SG" "" "$wh" 2>&1 | tail -1)
    grep -q '"ok":true' <<<"$pr" && pass "reading page review fixes @$wh ($pr)" || fail "reading page review fixes @$wh: $pr"
  done
# The read-aloud highlight on the 12 sentence colours, light and dark (headless Edge): the same opaque colour on every one,
# the text readable on it (contrast >= 4.5); the page's own colour settings change, reorder, stay after a reload, Reset
  "$PY" -c "import sys; s=['Heute lernen wir eine neue Sprache.','Das braucht vor allem Geduld.','Jeden Tag lesen wir ein wenig.']; open(sys.argv[1],'w').write(chr(10).join([' '.join(s)]*14).replace(chr(10),chr(10)*2))" "$T10/hl.md"
  C "$T10/hl.md" --hedef "$T10/hl" --langs tr --engine mock --fallback none >/dev/null
  hj=$(node "$K/tests/highlight_test.mjs" "$(find "$T10/hl" -name '*.html' | head -1)" 2>&1 | tail -1)
  hv=$("$PY" -c "import json,sys
d=json.loads(sys.argv[1]); bad=[]
for m in ('light','dark'):
    x=d[m]; r=x['colours']; o=x['opposite']
    if not (len(r)==12 and len({v.get('rgb') for v in r})<=2 and all(v.get('contrast',0)>=7 for v in r)): bad.append(m+' fill')
    if not (all(f['ok'] for f in x['frames']) and not x['textMoved']): bad.append(m+' frame')
    if not (len(o)==12 and all(v.get('contrast',0)>=7 for v in o)): bad.append(m+' opposite fill')
bad+=[k for k in ('editor','marks','anim') if not d[k]['ok']]+[k for k,v in d['palette'].items() if k!='nightAll' and v<7]
print('failed: '+', '.join(bad) if bad else 'ok')" "$hj" 2>&1)
  [ "$hv" = ok ] && pass "read-aloud highlight: one opaque colour on all 12 sentence colours, light and dark, text >= 7:1 (also on a light fill in dark and a dark fill in light); the frame (1, 2, 4 px; dashed, dotted, solid, none) lies in the sentence's own line box, the text does not move; the page's own colour settings work and are kept (both palettes, Save as Default, Restore Original); text >= 7:1 on the 12 colours in all 16 themes; marks switch and the matching sentence frame" \
    || fail "read-aloud highlight: $(echo "$hv" | tail -1) $(echo "$hj" | head -c 600)"
  /usr/bin/trash "$T10"
else skip "no Microsoft Edge" "reading page tests in a hidden Edge (pages1)"; fi
}
