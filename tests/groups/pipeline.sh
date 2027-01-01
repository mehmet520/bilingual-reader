# pipeline.sh - the translation pipeline with the mock engine, and the colours that go into the page

pipeline_source_only() {
  T10s="$(tmp_folder)"; printf 'Mitarbeiter gesucht\n' > "$T10s/w.txt"
  r=$(AI_ENGINES_TEST=1 OKUMA_API_KEY= "$PY" "$K/make_reader.py" --metin "$T10s/w.txt" --hedef "$T10s/o" --langs "" --engine \
      openai --fallback none --audio none --events 2>/dev/null)
  h=$(html_of "$r")
  [ -s "$h" ] && ! echo "$r" | grep -q '"stage": "translate"' && ! grep -qE '^[[:space:]]*// ' "$h" \
    && pass "no target language: a source-only page, no engine call, no code comments in it ($(( $(wc -c < "$h") / 1024 )) KB)" || fail "source only: $r"
  drop "$T10s"
}

# what the parts of a piece share: its folder, a job with its events, the line of the finished file
pipeline_start() {
  T10="$(tmp_folder)"; export OKUMA_CACHE="$T10/cache.sqlite"
  C() { "$PY" "$K/make_reader.py" "$@" --events 2>/dev/null; }
  S() { echo "$1" | grep '"event": "file_done"' | tail -1; }
}

pipeline_translation() {
  printf '# Mein Weg\n\n## Anfang\n\nDr. Müller kam am 3. Oktober zu uns. Er sagte z.B. nichts. Siehe [Seite](https://example.com/a) und `code x`.\n\n- Erster **wichtiger** Punkt.\n- Zweiter Punkt.\n\n```\nbleibt so\n```\n\nDas ist alles. Danke!\n' > "$T10/weg.md"
  printf 'Erster Satz hier ist lang genug. Zweiter Satz ist auch lang genug. Dritter Satz kommt jetzt hier.\n\nVierter Satz steht allein da.\n' > "$T10/a.md"
  out=$(C "$T10/weg.md" --hedef "$T10/o1" --langs tr,en --engine mock --fallback none); s=$(S "$out")
  [ -n "$s" ] && [ -s "$T10/o1/weg/tr.md" ] && [ -s "$T10/o1/weg/en.md" ] && grep -q '"untranslated": 0' <<<"$s" \
    && pass "two target languages, structure passed build_reader --check" || fail "translation: $(echo "$out" | tail -2)"
  grep -q '^- \[tr\] Erster \*\*wichtiger\*\* Punkt\.$' "$T10/o1/weg/tr.md" && grep -q '^bleibt so$' "$T10/o1/weg/tr.md" \
    && grep -q '](https://example.com/a)' "$T10/o1/weg/tr.md" && grep -q '`code x`' "$T10/o1/weg/tr.md" \
    && pass "list, bold, code block, link address and inline code kept" || fail "structure/mask: $(head -c 400 "$T10/o1/weg/tr.md")"
  grep -q '\[tr\] Dr. Müller kam am 3. Oktober zu uns. \[tr\] Er sagte z.B. nichts.' "$T10/o1/weg/tr.md" \
    && pass "sentence split: Dr., 3. Oktober, z.B. not split" || fail "sentence split: $(sed -n 3p "$T10/o1/weg/tr.md")"
  "$PY" -c 'import json,sys; m=json.load(open(sys.argv[1])); s=m["settings"]; sys.exit(0 if s["langs"]==["de","tr","en"] and s["report"]["langs"]["tr"]["engines"]=={"mock":8} else 1)' "$T10/o1/weg/meta.json" && pass "meta.json: languages and engine report" || fail "meta.json settings"
  grep -q 'data-v="tr"' "$T10/o1/weg/weg.html" && grep -q 'data-v="en"' "$T10/o1/weg/weg.html" \
    && pass "three languages on the page" || fail "no language tabs on the page"
}

pipeline_mixed_source() {
  printf '## Dua\n\nBu dua her sabah okunur ve çok faydalıdır. Das ist ein ganz kurzer deutscher Satz hier. Sonra بسم الله deriz ve بسم الله الرحمن الرحيم yazarız.\n\nاللهم إني أسألك العفو والعافية في الدنيا والآخرة\n\nThis whole paragraph is written in English for testing purposes.\n' > "$T10/karisik.md"
  C "$T10/karisik.md" --hedef "$T10/o3" --source-lang tr >/dev/null
  "$PY" "$K/tests/mixed_source_test.py" "$T10/o3/karisik" \
    && pass "mixed source: block languages (ar, en), German sentence in a paragraph in italics, short Arabic inline, long Arabic on its own line" \
    || fail "mixed source marks"
}

pipeline_cache_and_faults() {
  out=$(C "$T10/weg.md" --hedef "$T10/o2" --langs tr,en --engine mock --fallback none)
  grep -q '"mock (cache)": 8' <<<"$(S "$out")" && pass "second build from the cache (no engine call)" || fail "cache: $(S "$out" | head -c 300)"
  export OKUMA_CACHE=off
  for f in drop merge badjson same; do
    s=$(S "$(OKUMA_MOCK_FAULT=$f C "$T10/a.md" --hedef "$T10/f-$f" --langs tr --engine mock --fallback none)")
    grep -q '"untranslated": 0' <<<"$s" && ! grep -q '\[tr\]' "$T10/a.md" && grep -c '\[tr\]' "$T10/f-$f/a/tr.md" | grep -qx 2 \
      && pass "broken answer ($f) asked again and fixed" || fail "$f: $s"
  done
  out=$(OKUMA_MOCK_FAULT=drop OKUMA_MOCK_FAULT_ALL=1 C "$T10/a.md" --hedef "$T10/f-x" --langs tr --engine mock --fallback none)
  grep -q '"code": "untranslated_sentences", "lang": "tr", "count": 1' <<<"$out" && grep -q 'Vierter Satz steht allein da.' "$T10/f-x/a/tr.md" \
    && pass "a sentence always missing stayed in the source language and was reported with its count" || fail "missing sentence: $out"
  out=$(OKUMA_MOCK_FAULT=fail OKUMA_MOCK_FAULT_ALL=1 C "$T10/a.md" --hedef "$T10/f-y" --langs tr --engine mock --fallback none)
  grep -q '"event": "file_error"' <<<"$out" && grep -q '"event": "finished", "ok": 0, "failed": 1' <<<"$out" && [ ! -e "$T10/f-y/a" ] \
    && pass "no engine can translate: error, no empty folder" || fail "no engine: $out"
  printf 'Heute gehen wir in den Park und spielen Fußball. The weather is really nice today, so we stay outside. Danach essen wir zusammen zu Abend.\n' > \
      "$T10/karisik.md"
  s=$(S "$(C "$T10/karisik.md" --hedef "$T10/k" --langs en,tr --engine mock --fallback none)")
  grep -q '"en": {"engines": {"kept": 1, "mock": 2}, "untranslated": 0}' <<<"$s" \
    && grep -q ' The weather is really nice today, so we stay outside. \[en\]' "$T10/k/karisik/en.md" && grep -q '\[tr\] The weather' "$T10/k/karisik/tr.md" \
    && pass "a sentence already in the target language stayed as is, not counted as untranslated" || fail "sentence in target language: $s"
}

pipeline_audio_langs() {
  printf 'Bugün hava çok güzel. Yarın denize gideceğiz.\n' > "$T10/ses.txt"
  if need_voice tr_TR "--audio-langs tr" && need_browser "--audio-langs tr"; then
    ao=$(C "$T10/ses.txt" --hedef "$T10/s1" --langs de --engine mock --fallback none --audio mac --audio-langs tr)
    h=$(ls "$T10"/s1/*/*.html 2>/dev/null | head -1); a=$(grep -o 'id="aud-[a-z]*"' "$h" 2>/dev/null | tr '\n' ' ')
    [ "$a" = 'id="aud-tr" ' ] \
      && pass "--audio-langs tr: only Turkish audio embedded" \
      || fail "--audio-langs: audio ids '$a'; $(grep -E '"warning"|"error"' <<<"$ao" | head -2 | cut -c1-200)"
  fi
}

pipeline_colors() {
  printf 'Bugün hava çok güzel. Yarın denize gideceğiz.\n' > "$T10/ses.txt"
  C "$T10/ses.txt" --hedef "$T10/s1" --langs de --engine mock --fallback none >/dev/null      # a page without colours of its own
  # Settings > Reading Page: --colors reaches the page (reader_page.color_head); without it the page has only its own colours;
  # the app's default colours are the page's own (PageColors.swift = reader_page.py)
  C "$T10/ses.txt" --hedef "$T10/col" --langs de --engine mock --fallback none --colors '{"light": ["#123456"], "style": "dotted", "width": 3}' >/dev/null
  h=$(find "$T10/col" -name '*.html' | head -1); h0=$(find "$T10/s1" -name '*.html' | head -1)
  pal=$("$PY" "$K/tests/page_colors_test.py" "$OKUMA_READER" "$K/src/app/PageColors.swift")
  grep -q '<style id="reader-colors">@layer base{:root{--c0:#123456}' "$h" && grep -q -- '--ra-frame-width:3px' "$h" && grep -q -- '--ra-frame-style:dotted' "$h" \
    && [ -s "$h0" ] && ! grep -q 'id="reader-colors"' "$h0" && [ "$pal" = same ] \
    && grep -q '<script id="colorDefaults" type="application/json">{"light": \["#123456", "#f5cba3"' "$h" \
    && pass "reading page colours: --colors goes into the page and is its default for the page's own colour settings, a page without it keeps its own; the \
app's defaults are the page's" \
    || fail "reading page colours: $pal $(grep -o '<style id="reader-colors">[^<]*' "$h" | head -c 300)"
  # Colour palettes (ÖNERİ-290): the palettes the app ships reach text 7:1 on every colour and on the read-aloud highlight, the
  # frame 4.5:1 on every colour and the page, in every light and dark theme (scripts/palette_contrast.py); --palettes goes into the page
  pc=$("$PY" "$K/scripts/palette_contrast.py" "$OKUMA_READER/reader_page.py" "$K/src/app/PageColors.swift" --json 2>&1 | "$PY" \
      "$K/tests/palette_contrast_test.py" 2>&1)
  [ "${pc%% *}" = ok ] \
    && pass "shipped palettes: text >= 7:1, highlight text >= 7:1, frame >= 4.5:1 in every theme (${pc#ok })" || fail "shipped palettes contrast: $pc"
  # Language colours (--g-en … --g-ar): >= 7:1 on every theme background and palette colour, light and dark (scripts/language_colors.py)
  lc=$("$PY" "$K/scripts/language_colors.py" "$OKUMA_READER/reader_page.py" "$K/src/app/PageColors.swift" --json 2>&1 | "$PY" \
      "$K/tests/language_colors_test.py" 2>&1)
  [ "${lc%% *}" = ok ] && pass "language colours: six languages >= 7:1 on every background, light and dark" || fail "language colours: $lc"
  PALJ=$("$PY" "$K/tests/app_palettes.py" all "$K/src/app/PageColors.swift")
  PALC=$("$PY" "$K/tests/app_palettes.py" first "$PALJ")
  C "$T10/ses.txt" --hedef "$T10/palf" --langs de --engine mock --fallback none --colors "$PALC" --palettes "$PALJ" >/dev/null
  hpal=$(find "$T10/palf" -name '*.html' | head -1)
  grep -q '<script id="palettes" type="application/json">\[{"id": "pastel", "name": "Pastel"' "$hpal" && grep -q '"id": "warm", "name": "Warm"' "$hpal" \
    && [ -s "$h0" ] && ! grep -q 'id="palettes"' "$h0" \
    && pass "--palettes: the app's palettes go into the reading file (a browser takes each of them once); a file without them has none" \
    || fail "--palettes: $(grep -o '<script id="palettes"[^<]*' "$hpal" | head -c 200)"
}

pipeline_recorded_tabs() {
  printf 'Bugün hava çok güzel ve biz dışarıda kalıyoruz.\n\nاللهم إني أسألك العفو والعافية في الدنيا والآخرة\n' > "$T10/ses2.txt"
  if online "recorded audio with Microsoft's voices"; then
    C "$T10/ses2.txt" --hedef "$T10/s1b" --source-lang tr --langs de --engine mock --fallback none --audio microsoft --audio-langs tr >/dev/null
    h=$(ls "$T10"/s1b/*/*.html 2>/dev/null | head -1); a=$(grep -o 'id="aud-[a-z]*"' "$h" 2>/dev/null | sort | tr '\n' ' ')
    [ "$a" = 'id="aud-ar" id="aud-tr" ' ] \
      && pass "recorded tab: an Arabic paragraph in the Turkish tab is recorded with an Arabic voice, German tab not recorded (online)" \
      || fail "audio by sentence language: $a"
  fi
}

pipeline_languages() {
  printf 'Bugün hava çok güzel. Yarın denize gideceğiz.\n' > "$T10/sira.txt"
  C "$T10/sira.txt" --hedef "$T10/s2" --langs ar,en,de --engine mock --fallback none >/dev/null
  s=$(grep -o 'data-v="[a-z]*"' "$T10"/s2/*/*.html 2>/dev/null | head -4 | cut -d'"' -f2 | tr '\n' ' ')
  [ "$s" = "tr de en ar " ] && pass "tab order: source first, then the order of languages.json (DE TR EN ES NL AR …)" || fail "tab order: $s"
  r=$("$PY" "$K/make_reader.py" "$T10/a.md" --hedef "$T10/f-z" --langs tr,xx 2>&1)
  [[ "$r" == *"unknown language: xx"* ]] && pass "a language that is not in languages.json is refused" || fail "xx: $r"
}

pipeline_sentences() {
  "$PY" "$K/tests/sentence_language_test.py" "$K" \
    && pass "every sentence translated from its own language (Turkish paragraph on an Arabic poster), target-language one kept" \
    || fail "source language per sentence"
  drop "$T10"
}

pipeline_all() {
  pipeline_source_only
  pipeline_start
  pipeline_translation
  pipeline_mixed_source
  pipeline_cache_and_faults
  pipeline_languages
  pipeline_sentences
}
pipeline_voices() {
  pipeline_start
  pipeline_audio_langs
  pipeline_recorded_tabs
}
pipeline_page_colors() {
  pipeline_start
  pipeline_colors
}

group pipeline "10) translation pipeline (mock engine; no internet, no quota)"
piece pipeline translation 15 - pipeline_all
piece pipeline voices 8 probe_browser pipeline_voices
piece pipeline page_colors 8 - pipeline_page_colors
