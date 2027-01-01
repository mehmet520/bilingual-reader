# app.sh - the app: build, bundle, alone on a Mac, its Swift tests, the command line, the disk image, the job list

# the app, built once for the tests that need it
A11="$MADE/Bilingual-Reader.app"; R11="$A11/Contents/Resources"
SDK11="$(macos_sdk)"

app_build() {
  bash "$K/build_app.sh" "$MADE" > "$T/build.log" 2>&1 && [ -x "$A11/Contents/MacOS/Bilingual-Reader" ] \
    && pass "app built (Command Line Tools, SDK $(basename "$SDK11"))" || fail "app not built: $(tail -c 700 "$T/build.log")"
  [ -s "$R11/THIRD_PARTY_LICENSES" ] && [ -s "$R11/scripts/bilingual-reader/scripts/fonts/amiri-arabic-400.woff2" ] \
    && ! ls "$R11/scripts/bilingual-reader/scripts/fonts" | grep -qi hamdullah \
    && [ -e "$R11/scripts/bilingual-reader/scripts/from_html.py" ] \
    && [ -s "$R11/scripts/tema-modulu/assets/themes.css" ] && [ -s "$R11/scripts/tema-modulu/assets/theme-editor.js" ] \
    && [ -s "$R11/scripts/tema-modulu/assets/language-colors.css" ] \
    && pass "the app carries THIRD_PARTY_LICENSES, from_html.py (rebuilding a reading file) and the theme module, not the Shaikh Hamdullah Mushaf font" \
    || fail "bundle contents"
  WM11="$R11/scripts/kelime-anlamlari-modulu"
  [ -s "$R11/scripts/kelime-verisi/scripts/word_entry/_vendor/simplemma/strategies/dictionaries/data/de.plzma" ] \
    && [ -s "$R11/scripts/kelime-verisi/VERSION" ] && [ -s "$WM11/assets/levels/en/cefrj.tsv" ] \
    && [ "$(find "$WM11/assets/levels" -name '*.tsv' | wc -l | tr -d ' ')" = 1 ] && grep -q "simplemma" "$R11/THIRD_PARTY_LICENSES" \
    && grep -q "CEFR-J" "$R11/THIRD_PARTY_LICENSES" \
    && pass "the app carries simplemma and the CEFR-J list with their licences, no Oxford or Goethe list" || fail "level lists in the bundle"
  r=$("$PY" "$K/tests/licenses_test.py" "$A11" 2>&1) \
    && pass "every part of the app that somebody else made has its license in THIRD_PARTY_LICENSES ($r)" || fail "a license is missing: $r"
  /usr/bin/codesign --verify --deep --strict "$A11" 2>/dev/null && [ -x "$R11/python/bin/python3" ] && [ -x "$R11/scripts/bin/ocr" ] \
    && [ -x "$R11/scripts/bin/apple-text" ] && [ -x "$R11/scripts/bin/apple-model" ] \
    && [ -s "$R11/scripts/bilingual-reader/scripts/build_reader.py" ] && [ -s "$R11/scripts/components.py" ] && [ -s "$R11/AppIcon.icns" ] \
    && [ "$(/usr/bin/plutil -extract CFBundleIconFile raw "$A11/Contents/Info.plist")" = AppIcon ] \
    && [ "$(/usr/bin/plutil -extract NSServices raw "$A11/Contents/Info.plist")" = 3 ] && [ -s "$R11/de.lproj/ServicesMenu.strings" ] \
    && [ ! -e "$R11/scripts/bilingual-reader/scripts/terms" ] \
    && pass "the app carries python, the scripts, the bilingual-reader skill, ocr, apple-text, apple-model, the icon and three services, and its signature is valid \
($(du -sh "$A11" | cut -f1))" \
    || fail "app contents or signature"
  r=$("$PY" "$K/tests/bundle_modules_test.py" "$K" "$R11/scripts") \
    && pass "the app carries every Python file the worker imports ($r)" || fail "a Python file of the worker is not in the app: $r"
}

app_sdk() {
  # a Mac that has only Xcode: no SDK 26 of the Command Line Tools, and the build goes on with the one xcode-select names
  r=$(CLT_SDKS="$T/none" /bin/bash -euo pipefail -c '. "$1/scripts/sdk.sh"; SDK="$(macos_sdk)"; echo "$SDK"' _ "$K" 2>&1)
  own=$(grep -rl "SDKs/MacOSX26" "$K/build_app.sh" "$K/install.sh" "$K/scripts" "$K/tests/render.sh" "$K/tests/groups" | grep -v "groups/app.sh")
  [ -n "$r" ] && [ -d "$r" ] && [ "$r" = "$(xcrun --show-sdk-path)" ] && [ -z "$own" ] \
    && pass "without the Command Line Tools' SDK 26 the build takes Xcode's; every script asks scripts/sdk.sh" || fail "SDK: '$r'; scripts with a search of their own: $own"
}

app_alone() {
  E11="$(tmp_folder)"
  # A Mac without ~/Agent-Works, ~/.agent-skills or Homebrew Python: empty HOME, narrow PATH, only the app's own python
  printf '# Test\n\nDas ist ein kurzer deutscher Text. Er hat zwei Saetze.\n' > "$E11/a.md"
  printf 'Bugün hava çok güzel ve parkta uzun bir yürüyüş yaptık.\n\nAkşam da birlikte kitap okuduk.\n' > "$E11/b.txt"
  swift "$K/tests/make_ocr_image.swift" "$E11/c.png" "Cómo escribir una carta" "La carta de presentación debe ser breve y clara." "Al final, revisa la \
ortografía." 2>/dev/null
  mkdir "$E11/home"; ok11=""
  snap() { /usr/bin/find "$A11" -print0 | /usr/bin/xargs -0 /usr/bin/stat -f '%m %z %N' | /usr/bin/sort; }
  snap > "$E11/before.txt"
  APPF="a.md b.txt c.png"; WANT11=" md:de txt:tr png:es"
  need_ocr "the app alone: the image" || { APPF="a.md b.txt"; WANT11=" md:de txt:tr"; }
  for f in $APPF; do
    extra=(); [ "$f" = a.md ] && extra=(--audio mac)     # recorded audio: node and the hidden browser run too
    r=$(env -i HOME="$E11/home" PATH=/usr/bin:/bin TMPDIR="$TMPDIR" OKUMA_SESSIZ=1 OKUMA_UI_LANG=en PYTHONDONTWRITEBYTECODE=1 "$R11/python/bin/python3" \
        "$R11/scripts/make_reader.py" "$E11/$f" --hedef "$E11/out" --json ${extra[@]+"${extra[@]}"} 2>&1)
    h=$(J "$r" html); [ -s "$h" ] && grep -q 'data-p="0"' "$h" && ok11="$ok11 ${f##*.}:$(J "$r" dil)" || ok11="$ok11 ${f##*.}:FAIL"
  done
  [ "$ok11" = "$WANT11" ] && [ ! -e "$E11/home/Agent-Works" ] && ! find "$R11" -name __pycache__ -newer "$A11/Contents/Info.plist" | grep -q . \
    && pass "the app alone (empty HOME, its own python) made reading files from .md, .txt and an image:$ok11" || fail "app alone:$ok11"
  snap > "$E11/after.txt"
  AUD11=1; need_browser "recorded audio in the app-alone job (the bundle check still runs)" || AUD11=0
  [ $AUD11 = 0 ] || need_voice de_DE "recorded audio in the app-alone job (the bundle check still runs)" || AUD11=0
  # a browser that open -a started late is removed by audio_texts.mjs's sweeper within 45 s: wait for it, then count
  for _ in $(seq 50); do [ "$(pgrep -f -- "$TMPDIR/reader-edge-audio" | wc -l | tr -d ' ')" = 0 ] && break; sleep 1; done
  cmp -s "$E11/before.txt" "$E11/after.txt" && [ "$(pgrep -f -- "$TMPDIR/reader-edge-audio" | wc -l | tr -d ' ')" = 0 ] \
    && { [ $AUD11 = 0 ] || grep -q 'id="aud-de"' "$E11"/out/a.html; } \
    && pass "a job with recorded audio leaves the app bundle unchanged (file list, sizes, times) and no hidden browser behind" \
    || fail "bundle changed or browser left: bundle $(cmp -s "$E11/before.txt" "$E11/after.txt" && echo same || diff "$E11/before.txt" "$E11/after.txt" | head \
        -3 | tr '\n' ' ')
        browsers left $(pgrep -f -- "$TMPDIR/reader-edge-audio" | wc -l | tr -d ' ')
        aud-de $(grep -c 'id="aud-de"' "$E11"/out/a.html 2>/dev/null)"
  drop "$E11"
}

app_minimum() {
  m=$(vtool -show-build "$A11/Contents/MacOS/Bilingual-Reader" 2>/dev/null | awk '/minos/{print $2}')
  [ "$m" = "26.0" ] && pass "minimum macOS 26.0 (target written explicitly)" || fail "minos $m"
}

app_texts() {
  for l in de tr; do plutil -lint "$K/src/app/Resources/$l.lproj/Localizable.strings" >/dev/null && pass "$l interface texts valid" || fail "$l .strings"; done
  missing=$("$PY" "$K/tests/app_texts_test.py" "$K")
  [ "${missing%% *}" = checked ] && [ "${missing#checked }" -gt 100 ] 2>/dev/null \
    && pass "every interface text has German and Turkish, every row of the tables is used (${missing#checked } texts)" || fail "interface texts: $missing"
}

app_window_commands() {
  T11="$(tmp_folder)"
  mkdir "$T11/c"; for f in "$K"/src/app/*.swift; do sed 's/^@main$//' "$f" > "$T11/c/$(basename "$f")"; done; cp "$K/tests/command_test.swift" \
      "$T11/c/main.swift"
  swift_program "$T11/ct" "$T11"/c/*.swift
  r=$(OKUMA_DEV_SCRIPTS="$K" OKUMA_PYTHON="$PY" OKUMA_SETTINGS="$T11/s.json" OKUMA_BR_FOLDER="$T11/br" "$T11/ct" 2>/dev/null)
  [ "$r" = "de tr ui skip defaults keep notify migrate api hotkey sourceonly settingssize chain handoff shortcuts automodel languages recent round1 rebuild \
handtest chips colors audiolangs outweb firstuse" ] \
  && pass "the window passes the source language (detected de, chosen tr) and its interface language; a skipped component is remembered; a service uses the \
saved defaults; \"Use these settings for the shortcuts\" saves them without a job and its line goes with the next change; the notification payload (Open, Show \
in Finder, Open Log); the first version's folders move to the new bundle id; the API engine passes preset, URL and model, an older \"groq\" choice becomes it; \
the ⌃⌥⇧T option restores the pasteboard and takes the Services key away and back; no target means source only; Settings opens each tab at its measured content \
height, clamped to the screen's visible frame; the fallback chain follows the dragged order and switches, the result names the engines (Groq 40 · Claude 5 · \
Apple 1); a command-line result becomes a Ready row; each shortcut's state and a service on the same key; Auto's model order and names; audio languages: every \
language recorded unless switched off, source only records its language; a new user without a key and a language pack sees who will translate and what is missing; \
Ollama's cloud models and another computer's server are not called local; the permission has the name of this macOS" || fail "source language command: $r"
  # the preview of an image that takes long to read, with a stand-in for ocr where the app has its own (<resources>/scripts/bin/ocr)
  mkdir -p "$T11/scripts/bin" "$T11/pics"; touch "$T11/pics/slow.png" "$T11/pics/quick.png"
  printf '#!/bin/bash\ncase "$2" in *slow.png) sleep 4;; esac\necho %s\n' "'{\"pages\":[{\"lines\":[{\"t\":\"Ein kurzer Satz.\"}]}]}'" > "$T11/scripts/bin/ocr"
  chmod +x "$T11/scripts/bin/ocr"
  r=$(OKUMA_OCR_SLOW=1.5 OKUMA_DEV_SCRIPTS="$K" OKUMA_PYTHON="$PY" OKUMA_SETTINGS="$T11/s2.json" "$T11/ct" --ocr "$T11/pics" 2>/dev/null)
  [ "$r" = "preview ok" ] \
    && pass "preview of an image that takes long to read: the line after the limit, only for that image, gone when it is read" \
    || fail "preview of a slow image: $r"
  drop "$T11/scripts"
  "$PY" "$K/vendor/icerik-cikarma/make_documents.py" "$T11/docs"
  r=$(OKUMA_DEV_SCRIPTS="$K" OKUMA_PYTHON="$PY" OKUMA_SETTINGS="$T11/s2.json" "$T11/ct" --documents "$T11/docs" 2>/dev/null)
  [ "$r" = "documents ok" ] \
    && pass "a book, a presentation, an OpenDocument and an RTF text: the window shows their beginning, language and number of words and says at once that a book is copy-protected; \
a long job's time is told in minutes and hours" || fail "preview of a document: $r"
}

app_developer_mode() {
  # Developer mode: devScripts (here OKUMA_DEV_SCRIPTS, the test override) points to a copy of the repository
  D11="$T11/devcopy"; mkdir -p "$D11"; cp "$K"/*.py "$K/messages.json" "$D11/"; cp -R "$K/bin" "$D11/"
  s_dev=$(OKUMA_DEV_SCRIPTS="$D11" OKUMA_SETTINGS="$T11/s.json" "$T11/ct" --script 2>/dev/null)
  s_none=$(OKUMA_DEV_SCRIPTS="$T11/no-such-folder" OKUMA_SETTINGS="$T11/s.json" "$T11/ct" --script 2>/dev/null)
  printf 'Ein kurzer Satz für den Entwicklertest. Noch ein Satz.\n' > "$T11/dev.md"
  r_dev=$(OKUMA_SESSIZ=1 "$PY" "$s_dev" "$T11/dev.md" --hedef "$T11/devout" --json 2>&1)
  [ "$s_dev" = "$D11/make_reader.py" ] && [ -s "$(J "$r_dev" html)" ] && [ -z "$s_none" ] \
    && pass "developer mode: the command path runs the scripts of the given folder; a folder without make_reader.py is ignored" \
    || fail "developer mode: $s_dev | $s_none | $(echo "$r_dev" | tail -1)"
}

app_worker() {
  T11="$(tmp_folder)"
  cp "$K/tests/worker_test.swift" "$T11/main.swift"
  swift_program "$T11/wt" "$K/src/app/Worker.swift" "$K/src/app/Store.swift" "$K/src/app/PageColors.swift" "$T11/main.swift"
  printf 'Erster Satz hier ist lang genug. Zweiter Satz ist auch lang genug.\n\nDritter Satz ist hier.\n' > "$T11/a.md"; mkdir -p "$T11/o1" "$T11/o2"
  r=$(OKUMA_SETTINGS="$T11/s.json" "$T11/wt" "$PY" "$K/make_reader.py" "$T11/a.md" "$T11/o1") \
    && pass "the window ran the worker and read the result ($r)" || fail "worker link: $r"
  r=$(OKUMA_MOCK_DELAY=1.5 OKUMA_SETTINGS="$T11/s.json" "$T11/wt" "$PY" "$K/make_reader.py" "$T11/a.md" "$T11/o2" stop) \
    && pass "Stop: process group stopped, no folder left" || fail "Stop: $r"
  r=$(OKUMA_MOCK_DELAY=1.5 OKUMA_SETTINGS="$T11/s.json" "$T11/wt" "$PY" "$K/make_reader.py" "$T11/a.md" "$T11/o3" stop-next) \
    && pass "Stop, then a new job on the same worker: its own result, one end per job ($r)" || fail "stop then next: $r"
  r=$(OKUMA_SETTINGS="$T11/s.json" "$T11/wt" "$PY" "$K/make_reader.py" "$T11/a.md" "$T11/o8" stop-late) \
    && pass "Stop when the last file is already in its place: the window shows the result ($r)" || fail "late Stop: $r"
  r=$(OKUMA_SETTINGS="$T11/s.json" "$T11/wt" "$PY" "$K/make_reader.py" "$T11/a.md" "$T11/o4" multi) \
    && pass "two sources, one missing: done with one file and the error listed, one end ($r)" || fail "multi: $r"
  r=$(OKUMA_SETTINGS="$T11/s.json" "$T11/wt" "$PY" "$K/make_reader.py" "$T11/a.md" "$T11/o6" skipwait) \
    && pass "a limit wait shows Continue with the next engines; the choice reaches the worker ($r)" || fail "continue while waiting: $r"
  r=$(OKUMA_STOP_GRACE=3 OKUMA_SETTINGS="$T11/s.json" "$T11/wt" "$PY" "$K/make_reader.py" "$T11/a.md" "$T11/o9" stop-deaf) \
    && pass "Stop with a worker that does not answer: ended by force after the time it may take ($r)" || fail "Stop with a worker that does not answer: $r"
  r=$(OKUMA_SETTINGS="$T11/s.json" "$T11/wt" "$PY" "$K/make_reader.py" "$T11/a.md" "$T11/o7" ocrwait) \
    && pass "text recognition that takes long: the line without buttons, gone with the next progress ($r)" \
    || fail "line while macOS prepares its text recognition: $r"
  r=$(OKUMA_SETTINGS="$T11/s.json" "$T11/wt" "$PY" "$K/tests/first_use_worker.py" "$T11/a.md" "$T11/o10" firstuse) \
    && pass "an engine that can't translate: the window names it as the screen does, with the reason; the error has its kind for the button to the settings" \
    || fail "what the window says when an engine can't translate: $r"
  r=$(OKUMA_SETTINGS="$T11/s.json" "$T11/wt" "$PY" "$K/make_reader.py" "$T11/a.md" "$T11/o5" runfail) \
    && pass "a worker that can't start: failed with the reason, one end ($r)" || fail "run failure: $r"
}

app_command_line() {
  # The command line (~/.local/bin, agents) ends like a job of the app: the result goes to the app's job list, nothing opens
  TH="$(tmp_folder)"; printf 'Erster Satz hier ist lang genug. Zweiter Satz ist auch lang genug.\n' > "$TH/h.md"
  env -u OKUMA_SESSIZ OKUMA_HANDOFF_FILE="$TH/url" OKUMA_SETTINGS="$TH/s.json" "$PY" "$K/make_reader.py" "$TH/h.md" "$TH/missing.md" --hedef "$TH/o" --langs \
      "" --audio none >/dev/null 2>&1
  r=$("$PY" "$K/tests/handoff_test.py" "$TH/url" 2>&1)
  [ "$r" = "bilingual-reader://finished 1 1 True True" ] \
    && pass "command line: the result (1 ready, 1 failed) goes to the app's job list (bilingual-reader://finished), no folder is opened" \
    || fail "command line hand-over: $r"
  drop "$TH"
}

app_languages() {
  # Languages of languages.json beyond the first six: a French tab with its voice locale, a Persian tab right to left
  TL="$(tmp_folder)"; printf 'Heute gehen wir in den Park. Danach essen wir zusammen zu Abend.\n' > "$TL/l.md"
  "$PY" "$K/make_reader.py" "$TL/l.md" --hedef "$TL/o" --langs fr,fa --engine mock --fallback none >/dev/null 2>&1
  h=$(ls "$TL"/o/*/*.html 2>/dev/null | head -1)
  grep -q 'data-v="fr"' "$h" && grep -q 'data-v="fa"' "$h" && grep -q '"fr": \["fr-FR"\]' "$h" \
    && grep -q ':is(\[lang="ar"\],\[lang="ps"\],\[lang="fa"\],\[lang="ur"\])' "$h" \
    && pass "more languages: French and Persian tabs, French voice locale, Persian right to left like Arabic" || fail "languages: $(ls "$TL/o" 2>&1 | head -3)"
  drop "$TL"
}

app_disk_image() {
  # The .dmg opens as the drag-to-install window: app left, Applications right (dmgbuild writes .DS_Store without Finder)
  if online "the .dmg window (dmgbuild comes from PyPI)"; then
    TD="$(tmp_folder)"; mkdir -p "$TD/X.app/Contents/MacOS"; cp /usr/bin/true "$TD/X.app/Contents/MacOS/X"
    printf '<?xml version="1.0"?><plist version="1.0"><dict><key>CFBundleExecutable</key><string>X</string><key>CFBundleIdentifier</key><string>x.test.dmg</string></dict></plist>' > "$TD/X.app/Contents/Info.plist"
    bash "$K/vendor/arac-gelistirme/make_dmg.sh" "$TD/X.app" "$TD/out" x.dmg "X Test" "$K/LICENSE" >/dev/null 2>&1
    hdiutil attach -quiet -nobrowse -mountpoint "$TD/m" "$TD/out/x.dmg" 2>/dev/null
    r=$(PYTHONPATH="$HOME/Library/Caches/make_dmg/dmgbuild-2.0.0" "$PY" "$K/tests/dmg_window_test.py" "$TD/m" 2>&1)
    lnk=$(readlink "$TD/m/Applications" 2>/dev/null); hdiutil detach -quiet "$TD/m" 2>/dev/null
    [ "$r" = "[('Applications', (480, 190)), ('LICENSE', (160, 330)), ('X.app', (160, 190))]" ] && [ "$lnk" = /Applications ] && [ -s "$TD/out/x.dmg.sha256" ] \
      && pass "dmg: drag-to-install window (app 160,190, Applications 480,190, arrow background), .sha256" || fail "dmg: $r $lnk"
    drop "$TD"
  fi
}

app_microsoft_voices() {
  if online "Microsoft's voice list"; then
    r=$("$PY" "$K/tests/microsoft_voices_test.py" "$OKUMA_READER/../../sesli-okuma-modulu/assets/recording-voices.json")
    [[ "$r" == ok* ]] && pass "every voice recorded audio can ask for is in Microsoft's list (${r#ok } voices there)" || fail "voices: $r"
  fi
}

app_job_list() {
  T11="$(tmp_folder)"; printf 'Erster Satz hier ist lang genug. Zweiter Satz ist auch lang genug.\n\nDritter Satz ist hier.\n' > "$T11/a.md"
  mkdir "$T11/q"; cp "$K/tests/jobqueue_test.swift" "$T11/q/main.swift"
  swift_program "$T11/jq" "$K/src/app/JobQueue.swift" "$K/src/app/Worker.swift" "$K/src/app/Store.swift" "$K/src/app/PageColors.swift" "$T11/q/main.swift"
  r=$("$T11/jq" 2>&1) && pass "job list: every state change, Stop while queued, Stop all, Remove, a press while stopping is queued" || fail "job list: $r"
  r=$(OKUMA_MOCK_DELAY=1.5 OKUMA_SETTINGS="$T11/s.json" "$T11/jq" "$PY" "$K/make_reader.py" "$T11/a.md" "$T11/jqo" 2>&1) \
    && pass "job list with the real worker: Stop shows stopping until the process ended, the next press waits and runs ($r)" || fail "job list, real worker: $r"
  drop "$T11"
}

app_window() {
  app_window_commands
  app_developer_mode
}

group app "11) window app (build, worker link, Stop, texts in three languages)"
piece app app_build 55 - app_build
piece app app_alone 16 app_build,probe_browser,probe_ocr app_alone
piece app app_sdk 1 - app_sdk
piece app app_minimum 1 app_build app_minimum
piece app app_texts 1 - app_texts
piece app app_window 22 - app_window
piece app app_worker 28 - app_worker
piece app command_line 1 - app_command_line
piece app languages 1 - app_languages
piece app disk_image 1 - app_disk_image
piece app microsoft_voices 1 - app_microsoft_voices
piece app job_list 8 - app_job_list
