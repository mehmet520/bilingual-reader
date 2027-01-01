# formats.sh - every format of source becomes a reading file: samples, structure, output place, errors, missing components, selected text, services, five pages in the browser

# the samples, made once ($MADE/samples), and the reading files of all of them ($MADE/formats, piece converted). The two PDFs need typst and Ghostscript; without
# them their tests are skipped, the others run
SAMPLES="$MADE/samples"; O="$T/out"
list_samples() {
  PDFS="metin.pdf taranmis.pdf"; [ -s "$SAMPLES/metin.pdf" ] && [ -s "$SAMPLES/taranmis.pdf" ] || PDFS=""
  SRCS="kaynak.md notlar.md belge.docx mektup.txt dias.txt $PDFS"
}
list_samples
need_pdf() { [ -n "$PDFS" ] && return 0; skip "no sample PDFs (typst, Ghostscript)" "$1"; return 1; }

formats_samples() {
  bash "$K/make_samples.sh" "$SAMPLES" > "$T/samples.log" 2>&1
  list_samples
  if [ -z "$PDFS" ]; then
    if command -v typst >/dev/null && command -v gs >/dev/null; then fail "typst and Ghostscript are here, but the sample PDFs were not made: $(tail -c 400 "$T/samples.log")"
    else info "typst or Ghostscript missing: no sample PDFs, their tests are skipped"; fi
  fi
  n=$(ls "$SAMPLES" | grep -cE '\.(md|txt|docx|pdf)$'); [ "$n" = $(echo $SRCS | wc -w | tr -d ' ') ] && pass "$n sample files made" || fail "number of samples $n"
  (cd "$SAMPLES" && /sbin/md5 -q $SRCS | /sbin/md5 -q) > "$MADE/samples.md5"
}

formats_texts() {
  r=$("$PY" "$K/tests/page_links_test.py" "$OKUMA_READER")
  [ "$r" = ok ] && pass "links: a quote can't leave the href, javascript: becomes plain text; http, mailto, # and relative stay" || fail "links: $r"
  r=$("$PY" -c 'import sys; sys.path.insert(0, sys.argv[1]); import punctuate as P; print(P.transfer("o yıl once geldi", "O yil önce geldi.", "tr")[0])' "$K")
  [ "$r" = "O yıl once geldi." ] && pass "punctuation keeps the caption's letters (yıl, once), takes the capital and the full stop" || fail "punctuation: $r"
  r=$("$PY" "$K/tests/homebrew_installer_test.py" "$K")
  [ "$r" = ok ] && pass "Homebrew installer: no checksum or no Homebrew signature, not opened" || fail "Homebrew installer: $r"
  r=$(READER_UI_LANG=de "$PY" -c 'import sys; sys.path.insert(0, sys.argv[1]); import youtube_source as Y; print(Y._("this video has no %s captions") % "tr")' \
      "$K")
  [ "$r" = "dieses Video hat keine Untertitel auf tr" ] && pass "YouTube: the no-captions message in the interface language" || fail "captions message: $r"
}

formats_every_format() {
  echo "1) every format: reading file, source text, language"
  # bash 3.2: no associative arrays
  expected_lang() { case "$1" in kaynak.md|belge.docx) echo de;; notlar.md) echo tr;; mektup.txt) echo en;; dias.txt) echo es;; *.pdf) echo nl;; esac; }
  for f in $SRCS; do
    [ "$f" = taranmis.pdf ] && ! need_ocr "taranmis.pdf → taranmis.html" && continue
    out=$(B --json "$SAMPLES/$f"); h=$(J "$out" html); d=$(J "$out" dil); k=$(J "$out" klasor)
    [ -s "$h" ] && [ -s "$k/meta.json" ] && [ -s "$k/$d.md" ] && [ "$d" = "$(expected_lang "$f")" ] \
      && pass "$f → $(basename "$h") ($d)" || fail "$f: $out"
  done
}

formats_structure() {
  echo "2) structure"
  grep -q '"title": "Bewerbung und Alltag"' "$O/belge/meta.json" && pass "docx: Title style became the document title" || fail "docx title"
  grep -q '^## Erstes Kapitel' "$O/belge/de.md" && grep -q '^### Unterabschnitt' "$O/belge/de.md" \
    && pass "docx: Heading 1 → text (##), Heading 2 → subheading (###)" || fail "docx heading levels"
  grep -q '^- Alpha · 1' "$O/belge/de.md" && ! grep -q '|' "$O/belge/de.md" && pass "docx: table rows became list lines" || fail "docx table"
  grep -q '^```' "$O/belge/de.md" && grep -q '^code bleibt so' "$O/belge/de.md" && pass "docx: code block kept" || fail "docx code block"
  grep -q 'und kursive Wörter' "$O/kaynak/de.md" && ! grep -q '^title:' "$O/kaynak/de.md" \
    && pass "md: YAML front matter became the title, *italic* became plain" || fail "md front matter / italic"
  grep -q '"title": "Toplantı notları"' "$O/notlar/meta.json" && grep -q '^## Kararlar' "$O/notlar/tr.md" && ! grep -q '^# ' "$O/notlar/tr.md" \
    && pass "md: a single # became the document title, ## kept" || fail "md single heading"
  grep -q 'çğıöşü ÇĞİÖŞÜ' "$O/notlar/notlar.html" && pass "Turkish letters on the page" || fail "Turkish letters"
  p=$(grep -c . "$O/dias/es.md"); [ "$p" = 3 ] && pass "txt without blank lines: every line a paragraph (3)" || fail "txt line paragraphs: $p"
  grep -c '<p data-p' "$O/mektup/mektup.html" | grep -qx 4 \
    && pass "txt with line breaks: 4 paragraphs (lines joined)" || fail "txt paragraphs: $(grep -c '<p data-p' "$O/mektup/mektup.html")"
  if need_pdf "pdf structure (text layer, OCR)"; then
    grep -q '^## Tweede deel' "$O/metin/nl.md" && [ "$(grep -c . "$O/metin/nl.md")" = 6 ] \
      && pass "pdf text layer: 2 headings + 4 paragraphs, no merge at the page break" || fail "pdf paragraphs: $(grep -c . "$O/metin/nl.md")"
    if need_ocr "scanned pdf: word count, blocks, pages"; then
      w1=$(wc -w < "$O/metin/nl.md"); w2=$(wc -w < "$O/taranmis/nl.md")
      [ "$w1" -gt 50 ] && [ $((w2 * 100 / w1)) -ge 95 ] && [ $((w2 * 100 / w1)) -le 105 ] \
        && pass "scanned pdf (OCR): word count 95–105% of the text PDF ($w2 / $w1)" || fail "OCR word count $w2 / $w1"
      [ "$(grep -c . "$O/taranmis/nl.md")" = 6 ] \
        && pass "scanned pdf: 6 blocks (OCR lines joined into paragraphs)" || fail "scanned pdf blocks: $(grep -c . "$O/taranmis/nl.md")"
      out=$(B --json "$SAMPLES/taranmis.pdf"); [ "$(J "$out" ocr_sayfa)" = 2 ] && pass "scanned pdf: 2 pages by OCR" || fail "OCR page count: $out"
    fi; fi
  grep -Eq '(<span>)?Source file:(</span>)? notlar\.md' "$O/notlar/notlar.html" && pass "source file name in the footer" || fail "footer"
  # in the text only: the page's scripts hold {{…}} placeholders of their own (the AI bridge's answer file template)
  text=$(sed -n '/<main /,/<\/main>/p' "$O/kaynak/kaynak.html")
  grep -q 'data-p=' <<<"$text" && ! grep -q '{{' <<<"$text" && ! grep -q 'class="gl"' <<<"$text" \
    && pass "no term equivalents added (text as is)" || fail "term equivalents added"
}

formats_ocr_failure() {
  if need_pdf "text recognition without an answer" && need_ocr "text recognition without an answer"; then
    r=$("$PY" "$K/tests/ocr_failure_test.py" "$K" "$SAMPLES/taranmis.pdf" 2>&1) \
      && pass "text recognition without an answer: tried again in a new process; a page it cannot read, incomplete lines and a whole file are told, an empty \
page is not ($r)" || fail "text recognition without an answer: $r"
  fi
}

formats_no_overwriting() {
  echo "3) no overwriting, source untouched"
  out=$(B --json "$SAMPLES/notlar.md")
  [ "$(basename "$(J "$out" klasor)")" = "notlar-2" ] && [ -s "$O/notlar/notlar.html" ] && pass "second run goes to notlar-2/" || fail "name clash: $out"
  [ "$(cat "$MADE/samples.md5")" = "$(cd "$SAMPLES" && /sbin/md5 -q $SRCS | /sbin/md5 -q)" ] && pass "source files unchanged (md5)" || fail "a source file changed"
}

formats_output_place() {
  echo "3b) default output place: the source folder, Downloads if not writable (user decision 31.10.2026)"
  mkdir -p "$T/src" "$T/ro" "$T/home/Downloads"; cp "$SAMPLES/kaynak.md" "$T/src/"; cp "$SAMPLES/notlar.md" "$T/ro/"; chmod 555 "$T/ro"
  env -u OKUMA_HEDEF OKUMA_YEDEK="$T/home/Downloads" "$PY" "$K/make_reader.py" "$T/src/kaynak.md" >/dev/null 2>&1
  [ -s "$T/src/kaynak/kaynak.html" ] && [ -s "$T/src/kaynak/meta.json" ] \
    && pass "output in the source file's folder (src/kaynak/)" || fail "not written to the source folder"
  env -u OKUMA_HEDEF OKUMA_YEDEK="$T/home/Downloads" "$PY" "$K/make_reader.py" "$T/ro/notlar.md" >/dev/null 2>&1
  [ -s "$T/home/Downloads/notlar/notlar.html" ] && [ ! -e "$T/ro/notlar" ] \
    && pass "unwritable folder: fell back to Downloads" || fail "read-only folder: no fallback to Downloads"
  chmod 755 "$T/ro"
  # A language file of an earlier reading file (src/kaynak/de.md next to its meta.json): named after that reading file
  env -u OKUMA_HEDEF "$PY" "$K/make_reader.py" "$T/src/kaynak/de.md" >/dev/null 2>&1
  [ -s "$T/src/kaynak/kaynak/kaynak.html" ] && [ ! -e "$T/src/kaynak/de" ] \
    && pass "a language file (de.md) of a reading file is named after it (kaynak/kaynak.html, not de/de.html)" \
    || fail "language file named after itself: $(ls "$T/src/kaynak")"
}

formats_errors() {
  echo "4) errors"
  mkdir -p "$T/o"; echo x > "$T/o/z.xyz"
  out=$(B "$T/o/z.xyz")
  [ $? = 1 ] && echo "$out" | grep -q "is not supported" && pass "unsupported type: error, exit 1" || fail "unsupported type: $out"
  printf '\n\n  \n' > "$T/o/bos.txt"
  out=$(B "$T/o/bos.txt")
  echo "$out" | grep -q "no text to read in the file" && [ ! -e "$O/bos" ] && pass "empty file: 'no text to read', no folder created" || fail "empty file: $out"
  r_de=$(B --ui-lang de "$T/o/bos.txt"); r_tr=$(B --ui-lang tr "$T/o/bos.txt"); r_env=$(OKUMA_UI_LANG=de B "$T/o/bos.txt")
  grep -q "^FEHLER .*: in der Datei wurde kein lesbarer Text gefunden$" <<<"$r_de" && grep -q "^HATA .*: dosyada okunacak metin bulunamadı$" <<<"$r_tr" \
    && grep -q "^ERROR .*: no text to read in the file$" <<<"$out" && grep -q "^FEHLER " <<<"$r_env" \
    && pass "message language: --ui-lang de and tr, OKUMA_UI_LANG=de, English when forced" || fail "message language: $r_de | $r_tr | $out | $r_env"
  "$PY" "$K/tests/worker_messages_test.py" "$K" \
    && pass "every message of make_reader.py has German and Turkish in messages.json, with the same placeholders" || fail "messages.json incomplete"
  # the first half of a real PDF, as a download that broke off leaves it
  /usr/bin/sips -s format pdf "$K/src/app/Resources/MenuBarIcon@2x.png" --out "$T/o/whole.pdf" >/dev/null 2>&1
  head -c $(($(wc -c < "$T/o/whole.pdf") / 2)) "$T/o/whole.pdf" > "$T/o/x.pdf"
  out=$(B "$T/o/x.pdf"); c=$?
  [ "$(head -c 5 "$T/o/x.pdf")" = "%PDF-" ] && [ $c = 1 ] && grep -q "^ERROR .*x.pdf: the file can't be read; it may be damaged or not complete" <<<"$out" \
    && pass "broken PDF: the message says that it may be damaged, exit 1" || fail "broken PDF: exit $c, $(head -c 5 "$T/o/x.pdf"), $out"
  out=$(B "$SAMPLES/notlar.md" "$T/o/z.xyz")
  [ $? = 1 ] && [ -s "$O/notlar/notlar.html" ] && grep -q "is not supported" <<<"$out" && pass "several files: one fails, the other is still made" || fail "several files: $out"
  printf 'Merhaba d\xfcnya, bu bir Windows-1252 metnidir ve T\xfcrk\xe7e harfleri vard\xfdr.\n' > "$T/o/eski.txt"
  B "$T/o/eski.txt" >/dev/null && [ -s "$O/eski/eski.html" ] && pass "non-UTF-8 txt (cp1252) read" || fail "cp1252 txt"

  SK="$K/vendor/bilingual-reader/scripts"        # the repository's own copy: the tests run without ~/.agent-skills
  "$PY" "$K/tests/page_messages_test.py" "$SK" && "$PY" "$K/tests/page_messages_test.py" "$SK/../../sesli-okuma-modulu/scripts" \
    && pass "every message of the bilingual-reader skill and of the recording has German and Turkish in messages.json" || fail "skill messages.json incomplete"
  printf '<!doctype html><title>x</title><p>x</p>\n' > "$T/noaudio.html"
  r_de=$(READER_UI_LANG=de "$PY" "$SK/strip_audio.py" "$T/noaudio.html"); r_en=$(env -u READER_UI_LANG "$PY" "$SK/strip_audio.py" "$T/noaudio.html")
  [[ "$r_de" == *"keine aufgenommene Audiospur, Datei unverändert."* && "$r_en" == *"no recorded audio, file unchanged."* ]] \
    && pass "skill message: German with READER_UI_LANG=de, English by default" || fail "skill message language: $r_de | $r_en"
  mkdir -p "$T/k81/fake"
  printf 'import os, sys\nif __name__ == "__main__":\n    print(os.environ.get("READER_UI_LANG", "-"), file=sys.stderr); sys.exit(1)\n' > \
      "$T/k81/fake/build_reader.py"
  printf '# Baslik\n\nBir iki uc dort bes alti.\n' > "$T/k81/deneme.md"
  "$PY" "$K/tests/message_language_test.py" "$K" "$T/k81" \
    && pass "make_reader.py gives the skill its message language (READER_UI_LANG=tr)" || fail "READER_UI_LANG not passed"
}

formats_missing_components() {
  echo "4b) missing components (OKUMA_HIDE_TOOLS acts as if they were missing)"
  export OKUMA_TOOLS="$T/no-tools"                # an empty tools folder: hidden components stay hidden
  r=$(OKUMA_HIDE_TOOLS=pandoc B "$SAMPLES/belge.docx" --events)
  grep -q '{"event": "missing", "component": "pandoc"}' <<<"$r" \
    && grep -q 'pandoc is missing (needed for .docx files). Install it in Settings > Components.' <<<"$r" \
    && pass "missing pandoc: a \"missing\" event for the window, the error names Components" || fail "missing pandoc: $r"
  if need_pdf "missing Poppler"; then
    r=$(OKUMA_HIDE_TOOLS=poppler B "$SAMPLES/metin.pdf" --events)
    grep -q '{"event": "missing", "component": "poppler"}' <<<"$r" && pass "missing Poppler: the same event" || fail "missing Poppler: $r"
  fi
  r=$(OKUMA_HIDE_TOOLS=node,browser B "$SAMPLES/mektup.txt" --hedef "$T/m1" --langs de --engine mock --fallback none --audio mac --events)
  grep -q '"component": "node"' <<<"$r" && grep -q '"component": "browser"' <<<"$r" && [ ! -e "$T/m1/mektup/mektup.html" ] \
    && pass "recorded audio without Node.js and a browser: the window is asked first (two events, no file yet)" || fail "audio missing: $r"
  r=$(OKUMA_HIDE_TOOLS=node B "$SAMPLES/mektup.txt" --hedef "$T/m2" --langs de --engine mock --fallback none --audio mac)
  [ -s "$T/m2/mektup/mektup.html" ] && ! grep -q 'id="aud-' "$T/m2/mektup/mektup.html" \
    && pass "without the window (Quick Action): the reading file is made without recorded audio" || fail "no-window fallback: $r"
  r=$(OKUMA_HIDE_TOOLS=yt-dlp "$PY" "$K/youtube_source.py" info "https://youtu.be/jNQXAC9IVRw")
  [ "$r" = '{"error": "yt-dlp is missing", "missing": "yt-dlp"}' ] && pass "YouTube without yt-dlp: no silent install, the window is told" || fail "yt-dlp: $r"
  r=$(OKUMA_HIDE_TOOLS=pandoc,poppler,node,yt-dlp,edge-tts,browser "$PY" "$K/components.py" status); r_all=$("$PY" "$K/components.py" status)
  "$PY" "$K/tests/components_status_test.py" shown "$r" "$r_all" \
    && pass "components.py status: all six found on this Mac, all null when hidden" || fail "status: $r | $r_all"
  # Level Lists (Components): the word meanings module's level lists; CEFR-J comes with the module, Oxford and Goethe are fetched
  "$PY" "$K/tests/components_status_test.py" levels "$r_all" "$WORD_LEVELS_DIR" \
    && pass "components.py status: the level lists (CEFR-J built in, Oxford and Goethe not fetched, the folder, Poppler)" || fail "level lists status: $r_all"
  r=$(OKUMA_HIDE_TOOLS=poppler "$PY" "$K/components.py" levels download | tail -1)
  grep -q '"missing": "poppler"' <<<"$r" && pass "Level Lists without Poppler: an error that names it, nothing fetched" || fail "levels without Poppler: $r"
  if online "Level Lists: fetched from the publishers"; then
    r=$("$PY" "$K/components.py" levels download); st=$("$PY" "$K/components.py" status)
    "$PY" "$K/tests/components_status_test.py" fetched "$r" "$st" \
      && pass "Level Lists > Download: Oxford 3000/5000 and Goethe A1–B1 fetched, converted and checked into the Mac's folder" || fail "levels download: $r"
    r=$("$PY" "$K/components.py" levels remove); [ ! -e "$WORD_LEVELS_DIR/en/oxford.tsv" ] && grep -q '"removed"' <<<"$r" \
      && pass "Level Lists > Remove: the fetched lists go to the Trash" || fail "levels remove: $r"
  fi
  r=$(OKUMA_COMPONENTS_DRY=1 "$PY" "$K/components.py" install poppler)
  r2=$(OKUMA_HIDE_TOOLS=homebrew OKUMA_COMPONENTS_DRY=1 "$PY" "$K/components.py" install poppler)
  [[ "$r" == '{"event": "dry", "command": ["/opt/homebrew/bin/brew", "install", "poppler"]}' \
    && "$r2" =~ \"/usr/bin/open\",\ \"https://github.com/Homebrew/brew/releases/download/[^\"]+\.pkg\" ]] \
    && pass "Poppler: brew install poppler; without Homebrew its .pkg from GitHub is opened (both only built, not run)" \
    || { [ $OFFLINE = 1 ] && [[ "$r2" == *"rate limit"* ]] \
    && skip "GitHub API rate limit on this runner (HTTP 403); set GITHUB_TOKEN" "Poppler without Homebrew: the .pkg from GitHub"; } \
    || fail "poppler install: $r | $r2"
  # GitHub API: a token in the environment (GITHUB_TOKEN / GH_TOKEN; the workflow passes the job's) goes to api.github.com only
  r=$("$PY" "$K/tests/github_token_test.py" "$K")
  [ "$r" = True ] && pass "GitHub API requests carry GITHUB_TOKEN / GH_TOKEN, other hosts never" || fail "GitHub token: $r"

  unset OKUMA_TOOLS
}

formats_narrow_path() {
  echo "5) narrow PATH (Finder environment)"
  if need_pdf "narrow PATH" && need_ocr "narrow PATH (the scanned PDF)"; then
    env -i HOME="$HOME" PATH=/usr/bin:/bin TMPDIR="$TMPDIR" OKUMA_SESSIZ=1 OKUMA_NO_LOG=1 OKUMA_LAYOUT=folder OKUMA_READER="$OKUMA_READER" OKUMA_HEDEF="$T/dar" "$PY" "$K/make_reader.py" \
        "$SAMPLES/belge.docx" "$SAMPLES/metin.pdf" "$SAMPLES/taranmis.pdf" >/dev/null \
      && [ -s "$T/dar/belge/belge.html" ] && [ -s "$T/dar/metin/metin.html" ] && [ -s "$T/dar/taranmis/taranmis.html" ] \
      && pass "docx, pdf and OCR work with a narrow PATH" || fail "narrow PATH"
  fi
}

formats_selected_text() {
  mkdir -p "$T/home/Downloads"
  echo "5b) selected text (--metin; the Quick Action writes a temporary file, the script reads and deletes it)"
  printf 'Ein Tag am See: kurze Notizen\n\nAm Morgen war das Wasser ganz ruhig, und nur wenige Boote fuhren hinaus. Später kamen viele Familien mit ihren Kindern.\n\nAm Abend wurde es kühl, und alle gingen langsam nach Hause.\n' > "$TMPDIR/sec.txt"
  out=$(B --json --metin "$TMPDIR/sec.txt"); h=$(J "$out" html); k=$(J "$out" klasor)
  [ -s "$h" ] && [ "$(J "$out" dil)" = de ] \
    && [ "$(basename "$k")" = "$(B_SLUG="Ein Tag am See kurze Notizen" "$PY" -c \
        'import os,sys; sys.path.insert(0, os.environ["OKUMA_READER"]); from prepare_source import slug; print(slug("Ein Tag am See kurze Notizen"))')" ] \
    && pass "selected text → $(basename "$k")/ (de), name from the first line" || fail "selected text: $out"
  grep -q '"title": "Ein Tag am See kurze Notizen"' "$k/meta.json" && ! grep -q 'Source: selected text' "$h" \
    && pass "title from the first line, no source line for selected text (Source details)" || fail "selected text title / footer"
  [ ! -e "$TMPDIR/sec.txt" ] && pass "temporary input file deleted" || fail "temporary input file left"
  printf 'Kurz.\n' > "$TMPDIR/sec2.txt"; env -u OKUMA_HEDEF OKUMA_YEDEK="$T/home/Downloads" "$PY" "$K/make_reader.py" --metin "$TMPDIR/sec2.txt" >/dev/null 2>&1
  [ -s "$T/home/Downloads/kurz/kurz.html" ] \
    && pass "default output place Downloads (no source folder)" || fail "selected text not written to Downloads: $(ls "$T/home/Downloads")"
  printf '  \n\n' > "$TMPDIR/okuma-empty.txt"
  out=$(B --metin "$TMPDIR/okuma-empty.txt")
  [ $? = 1 ] && echo "$out" | grep -q "the selected text is empty" && [ ! -e "$TMPDIR/okuma-empty.txt" ] \
    && pass "empty selection: error, exit 1, input deleted" || fail "empty selection: $out"
}

formats_services() {
  echo "6) services (the shortcuts are the app's own NSServices)"
  "$PY" "$K/tests/services_test.py" "$K" \
    && pass "three services: build_app.sh messages = Services.swift handlers, German and Turkish menu names" || fail "services declaration"
  r=$("$PY" "$K/tests/service_keys_test.py" 2>&1); c=$?
  could_not_run $c "$r" "the keys of the three services on this Mac" \
    || { [ $c = 0 ] && pass "this Mac: ⌃ ⌥ ⇧ R, ⌃ ⌥ ⇧ T and ⌃ ⌥ ⌘ R belong to no service but Bilingual Reader's ($r)" || fail "the keys of the services on this Mac: $r"; }
  [ ! -e "$HOME/Library/Services/Okuma-Dosyasi.workflow" ] && [ ! -e "$HOME/Library/Services/Okuma-Dosyasi-Metin.workflow" ] && bash -n "$K/install.sh" \
    && pass "the old Automator workflows are gone; install.sh is valid" || fail "old workflows still installed"
}

formats_pages_in_browser() {
  echo "7) reading page (hidden Edge)"
  if have_edge && command -v node >/dev/null; then
    for x in "kaynak 1280" "belge 1280" "taranmis 1280" "dias 1280" "notlar 414"; do
      set -- $x
      [ "$1" = taranmis ] && ! need_ocr "taranmis.html @1280" && continue
      r=$(PAGE="$MADE/formats/$1/$1.html" SIZE="$2,900" node "$K/tests/single_lang_test.mjs" "$K" 2>&1)
      ok=$(grep -o '"passed":.*' <<<"$r" | tr ',' '\n' | wc -l | tr -d ' ')
      grep -q '"ok":true' <<<"${r##*$'\n'}" && pass "$1.html @$2: $ok checks" || fail "$1.html @$2: $(head -c 700 <<<"$r")"
    done
    # 36_HTML-Okuma-Dosyasi/smoke_test.mjs expects two languages; it is expected to crash on a one-language page (info, not counted)
    S36="$HOME/Agent-Works/36_HTML-Okuma-Dosyasi/smoke_test.mjs"
    # It starts Edge itself: only when it keeps the browser out of the Keychain (--use-mock-keychain)
    if [ -f "$S36" ] && grep -q -- '--use-mock-keychain' "$S36"; then
      r=$(node "$S36" "$MADE/formats/kaynak/kaynak.html" 1280 2>&1 | tail -1); info "smoke_test.mjs (expects two languages): ${r:0:90}"
    elif [ -f "$S36" ]; then info "smoke_test.mjs skipped: it starts Edge without --use-mock-keychain"; fi
    sleep 1
    n=$(own_browsers); [ "$n" = 0 ] && pass "no hidden Edge left" || fail "Edge still running: $n"
  else
    skip "no Edge or node" "reading page tests"
  fi
}

# every sample converted once; what follows looks at these files, and converts one of them again
formats_converted() {
  export OKUMA_HEDEF="$MADE/formats"; O="$OKUMA_HEDEF"
  formats_every_format
  formats_structure
  formats_no_overwriting
}

group formats "formats) every format of source becomes a reading file"
piece formats samples 8 - formats_samples
piece formats texts 2 - formats_texts
piece formats converted 20 samples,probe_ocr formats_converted
piece formats ocr_failure 20 samples,probe_ocr formats_ocr_failure
piece formats output_place 3 samples formats_output_place
piece formats errors 8 samples formats_errors
piece formats missing_components 12 samples formats_missing_components
piece formats narrow_path 6 samples,probe_ocr formats_narrow_path
piece formats selected_text 3 - formats_selected_text
piece formats services 1 - formats_services
piece formats pages_in_browser 12 converted formats_pages_in_browser
piece formats probe_browser 4 - probe_browser
piece formats probe_ocr 3 - probe_ocr
piece formats parse_scripts 5 - parse_scripts
