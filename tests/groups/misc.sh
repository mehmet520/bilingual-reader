# misc.sh - a failed build, YouTube transcripts and links, pictures as a source, the engines, the Arabic font

misc_failed_build() {
  echo "9) a failed build leaves no empty folder"
  mkdir -p "$T/k9/fake" "$T/k9/out"
  printf 'import sys\nif __name__ == "__main__":\n    sys.exit(1)\n' > "$T/k9/fake/build_reader.py"
  printf '# Baslik\n\nBir iki uc dort bes alti.\n' > "$T/k9/deneme.md"
  "$PY" "$K/tests/failed_build_test.py" "$K" "$T/k9" && pass "build_reader failed: the new empty folder was removed" || fail "empty folder left"
}

misc_transcript() {
  echo "9b) copied YouTube transcript"
  "$PY" "$K/tests/transcript_test.py" "$K" \
    && pass "transcript: times and their readings dropped, lines became sentences (joined, multi-line, Turkish); agenda unchanged" \
    || fail "YouTube transcript not cleaned"
}

misc_youtube() {
  echo "9c) YouTube link and punctuation"
  "$PY" "$K/tests/punctuation_test.py" "$K" \
    && pass "YouTube link recognized; punctuation moves only marks and capitals, changed words stay; punctuated captions skipped" \
    || fail "YouTube/punctuation unit test"
  online "YouTube info (title, caption type)" || return 0
  r=$("$PY" "$K/youtube_source.py" info "https://youtu.be/jNQXAC9IVRw" 2>"$T/youtube.err")
  # a skip only for what the program itself reports as the network's or YouTube's refusal; no JSON, or any other error, is a failure
  refused='"error": ".*(getaddrinfo|resolve host|timed out|[Nn]etwork is unreachable|Connection (reset|refused|aborted)|No route to host|SSL|HTTP Error (403|429|5[0-9][0-9])|Sign in to confirm)'
  if [[ "$r" == *'"captions": "manual"'* && "$r" == *'"title": "Me at the zoo"'* ]]; then pass "YouTube info read (title, caption type)"
  elif [[ "$r" == *'"missing": "yt-dlp"'* ]]; then skip "yt-dlp is not here" "YouTube info (title, caption type)"
  elif [[ "$r" == '{'* ]] && grep -qE "$refused" <<<"$r"; then skip "no answer from YouTube: ${r:0:200}" "YouTube info (title, caption type)"
  else fail "YouTube info: ${r:0:400} $(tail -c 300 "$T/youtube.err")"; fi
}

misc_slow_picture() {
  r=$("$PY" "$K/tests/ocr_wait_test.py" "$K" 2>&1) \
    && pass "a picture that takes long to read: one line while macOS prepares its text recognition, gone with the next step; Stop ends the job and the reading \
program ($r)" || fail "line and Stop while a picture is read: $r"
}

misc_pictures() {
  echo "9d) image source (Apple Vision; images drawn by tests/make_ocr_image.swift)"
  if need_ocr "image sources: PNG, Arabic/HEIC, clipboard image, PDF picture text"; then
    T9="$(tmp_folder)"; export OKUMA_CACHE=off
    swift "$K/tests/make_ocr_image.swift" "$T9/es.png" "Cómo escribir una carta" "La carta de presentación debe ser breve y clara. Menciona el puesto en la \
primera frase y explica por qué te interesa la empresa." "Al final, revisa la ortografía. Un error pequeño puede causar una mala impresión en el \
lector." 2>/dev/null
    swift "$K/tests/make_ocr_image.swift" "$T9/ar.png" "دعاء" "اللهم إنا نستعينك ونستغفرك ونستهديك ونؤمن بك ونتوب إليك" "Allah'ım! Senden yardım dileriz, \
bağışlanma dileriz." 2>/dev/null
    sips -s format heic "$T9/es.png" --out "$T9/es-kopya.heic" >/dev/null 2>&1
    "$PY" "$K/make_reader.py" "$T9/es.png" --hedef "$T9/o1" --langs de --engine mock --fallback none --events >/dev/null 2>&1
    d=$(ls -d "$T9"/o1/*/ 2>/dev/null | head -1)
    [ -s "$d/es.md" ] && [ "$(awk 'BEGIN{RS=""}END{print NR}' "$d/es.md")" = 3 ] && grep -q '^Cómo escribir una carta$' "$d/es.md" \
      && pass "PNG: Spanish detected, a heading and two paragraphs" || fail "PNG: $(ls "$d" 2>&1 | head -3)"
    "$PY" "$K/tests/image_text_test.py" "$K" "$T9" \
      && pass "Arabic and Turkish lines in one image: both in the right script, separate paragraphs; HEIC read" || fail "Arabic/HEIC OCR"
    cp "$T9/es.png" "$T9/pano.png"
    "$PY" "$K/make_reader.py" --pano-resim "$T9/pano.png" --hedef "$T9/o2" --langs de --engine mock --fallback none --events >/dev/null 2>&1
    [ -d "$T9/o2/como-escribir-una-carta" ] && [ ! -e "$T9/pano.png" ] \
      && pass "clipboard image: name from the first line, temporary file deleted" || fail "clipboard image: $(ls "$T9/o2" 2>&1)"
    swift "$K/tests/make_pdf_with_image.swift" "$T9/afis.pdf" "$T9/ar.png" "Allah'ım! Senden yardım dileriz." "Sana inanır, sana döneriz." 2>/dev/null
    "$PY" "$K/make_reader.py" "$T9/afis.pdf" --hedef "$T9/o3" --langs de --engine mock --fallback none --events >/dev/null 2>&1
    d=$(ls -d "$T9"/o3/*/ 2>/dev/null | head -1); m="$d/$(J "$(cat "$d/meta.json" 2>/dev/null)" source_lang).md"
    o=$(awk 'BEGIN{RS=""} /نستعينك/{a=NR} /Senden yardım/{b=NR} /Sana inanır/{c=NR} END{print (a&&b&&c&&a<b&&b<c)?"ok":a" "b" "c}' "$m" 2>/dev/null)
    [ "$o" = ok ] \
      && pass "PDF: Arabic text in a picture read and placed between the text layer lines" || fail "PDF picture text: $o $(head -c 300 "$m" 2>/dev/null)"
    drop "$T9"
  fi
}

misc_documents() {
  echo "9e) documents that became a wrong reading file without a word"
  need_ocr "two columns with Arabic, wrong letters, a scanned page between others, Turkish from Windows, a password" || return 0
  r=$("$PY" "$K/tests/document_source_test.py" "$K" 2>&1); c=$?
  could_not_run $c "$r" "two columns with Arabic, wrong letters, a scanned page between others, Turkish from Windows, a password" && return 0
  [ $c = 0 ] && pass "two columns with an Arabic line stay apart; a PDF with wrong letters and a scanned page between others are read from their pictures; \
Turkish from Windows is right; a password is called so ($r)" || fail "documents that went wrong without a word: $r"
}

misc_more_documents() {
  echo "9f) a book, a presentation, an OpenDocument and an RTF text"
  r=$("$PY" "$K/tests/more_documents_test.py" "$K" 2>&1) \
    && pass "EPUB, PowerPoint, OpenDocument and RTF become reading files: chapters by the book's contents, slide titles, lists, tables, notes, bold words and links; what is left \
out, can't be read or is copy-protected is said ($r)" || fail "book, presentation, OpenDocument, RTF: $r"
}

misc_engines() {
  echo "10a) engines: OpenAI-compatible against a mock server, Claude and Codex with fake programs (no internet, no quota)"
  local eo erc l
  eo=$("$PY" "$K/tests/$1.py" "$K" 2>"$T/engines.err"); erc=$?
  while IFS= read -r l; do case "$l" in "ok "*) pass "${l#ok }";; "FAIL "*) fail "${l#FAIL }";; esac; done <<<"$eo"
  # a checker that ended early (crash, exception) is a failure, not fewer passes
  [ $erc = 0 ] && grep -q '^ok ' <<<"$eo" \
    && pass "$1.py ran to its end ($(grep -c '^ok ' <<<"$eo") checks)" || fail "$1.py ended early (exit $erc): $(tail -3 <<<"$eo") $(tail -c 500 "$T/engines.err")"
}

misc_audio_report() {
  need_browser "recorded audio of a job, and its warning" || return 0
  T133="$(tmp_folder)"; printf 'Ein kurzer Satz.\n' > "$T133/w.txt"
  r=$("$PY" "$K/make_reader.py" --metin "$T133/w.txt" --hedef "$T133/o" --langs "" --audio mac --events 2>"$T/audio.err")
  h=$(html_of "$r"); has_voice de_DE; voice=$?
  # the page is there in both cases; with a German voice it has the recording and no warning is given, without one the warning names German
  if [ $voice = 0 ]; then
    [ -s "$h" ] && grep -q 'id="aud-de"' "$h" && grep -q 'id="audmap"' "$h" && ! grep -q '"code": "audio_skipped"' <<<"$r" \
      && pass "recorded audio: in the page, no warning" || fail "recorded audio: $r $(tail -c 400 "$T/audio.err")"
  elif [ $voice = 1 ]; then
    [ -s "$h" ] && ! grep -q 'id="aud-' "$h" && grep -q '"code": "audio_skipped", "langs": \["de"\]' <<<"$r" \
      && pass "recorded audio without a German voice: the page is made, the warning names German" || fail "recorded audio without a voice: $r $(tail -c 400 "$T/audio.err")"
  else fail "voice_catalog.py gave no list of voices"; fi
  drop "$T133"
}

misc_arabic_font() {
  echo "10b) Arabic font: the user's font or Amiri (no download)"
  F10="$(tmp_folder)"; FC() { OKUMA_FONTS="$F10/fonts" "$PY" "$K/components.py" "$@" 2>&1 | tail -1; }
  r=$(FC add-font /System/Library/Fonts/Supplemental/Times\ New\ Roman.ttf)
  grep -q '"confirm"' <<<"$r" && pass "another family with Arabic letters is asked first (add-font)" || fail "add-font, other family: $r"
  r=$(FC add-font /System/Library/Fonts/Supplemental/Courier\ New.ttf --confirm)
  grep -q '"done"' <<<"$r" \
    && [ "$(OKUMA_FONTS="$F10/fonts" PYTHONPATH="$K" "$PY" -c 'import app_paths; print(app_paths.arabic_font() or "")')" = "$F10/fonts/Courier New.ttf" ] \
    && pass "a confirmed font is copied into the fonts folder and found" || fail "add-font --confirm: $r"
  r=$(FC add-font "$K/README.md"); grep -q '"error"' <<<"$r" && pass "a file that is not a font is refused" || fail "add-font, not a font: $r"
  # a verse ([1:2]) gets the mushaf font (the user's), the prose next to it Amiri (ÖNERİ-263)
  printf '# دعاء\n\n[1:2] الحمد لله رب العالمين.\n\nهذا الكتاب في المسجد.\n' > "$F10/ar.md"
  OKUMA_SESSIZ=1 OKUMA_FONTS="$F10/none" "$PY" "$K/make_reader.py" "$F10/ar.md" --hedef "$F10/o1" >/dev/null 2>&1
  OKUMA_SESSIZ=1 OKUMA_FONTS="$F10/fonts" "$PY" "$K/make_reader.py" "$F10/ar.md" --hedef "$F10/o2" >/dev/null 2>&1
  # without a user font: Amiri, or on this Mac the skill's own copy of the font (a woff2); never the user's .ttf
  grep -q '@font-face' "$F10/o1/ar/ar.html" && ! grep -q 'src:url(data:font/ttf' "$F10/o1/ar/ar.html" \
    && grep -q 'font-family:"Shaikh Hamdullah Mushaf";font-weight:400;font-display:swap;src:url(data:font/ttf' "$F10/o2/ar/ar.html" \
    && grep -q 'font-family:"Amiri"' "$F10/o2/ar/ar.html" \
    && pass "the reading page embeds the user's font (a .ttf) for verses and Amiri for other Arabic" || fail "Arabic font in the page"
  drop "$F10"
}

misc_release_scripts() {
  r="$(bash "$K/tests/release_scripts_test.sh" "$K" "$T/release" 2>&1)"
  [ "${r##*$'\n'}" = ok ] && pass "the release scripts stop without a version or its release notes; the update feed carries the notes" || fail "release scripts: $r"
}

group misc "misc) a failed build, YouTube, pictures as a source, the engines, the Arabic font"
piece misc failed_build 1 - misc_failed_build
piece misc transcript 1 - misc_transcript
piece misc youtube 4 - misc_youtube
piece misc slow_picture 25 - misc_slow_picture
piece misc pictures 15 probe_ocr misc_pictures
piece misc documents 10 probe_ocr misc_documents
piece misc more_documents 25 - misc_more_documents
piece misc engines 15 - misc_engines engines_test
piece misc engine_faults 15 - misc_engines engine_faults_test
piece misc first_use 10 - misc_engines first_use_test
piece misc audio_report 8 probe_browser misc_audio_report
piece misc arabic_font 8 - misc_arabic_font
piece misc release_scripts 4 - misc_release_scripts
