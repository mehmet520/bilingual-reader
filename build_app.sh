#!/bin/bash
# build_app.sh - builds Bilingual-Reader.app (SwiftUI) with swiftc: Xcode's toolchain, or the Command Line Tools while they
# have a macOS 26 SDK (the macOS 27 SDK's SwiftUI needs Xcode's macro plugin).
# Usage: bash build_app.sh [output dir]   -> <dir>/Bilingual-Reader.app; without a folder a new temporary one.
#        The last line printed is the app's path. install.sh builds with it and installs the only copy into /Applications.
# Services (NSServices): the shortcuts ⌃⌥⇧R, ⌃⌥⇧T and ⌃⌥⌘R; menu names in ServicesMenu.strings, keys in Services.swift.
# The deployment target is explicit: an old swiftc computed macOS 28 on macOS 27 and the app did not open (03.12.2026).
# The app carries its worker, so it runs on a Mac without ~/Agent-Works, ~/.agent-skills or Homebrew Python:
#   Contents/Resources/python   Python from python-build-standalone (no IDLE, Tk, ensurepip; pip stays for edge-tts, yt-dlp)
#   Contents/Resources/scripts  make_reader.py and its modules, bin/apple-text, bin/ocr (icerik-cikarma skill),
#                               bilingual-reader/scripts (the skill's page scripts and the Amiri font), bilingual-reader/assets (the page's style and JavaScript)
# The skills (bilingual-reader, icerik-cikarma, the tema-modulu theme module, the kelime-anlamlari-modulu word meanings module, the kelime-karti-modulu word cards module and their core kelime-verisi, the page core sayfa-cekirdegi and the reading page's shared page modules) come from vendor/ (part of the repository, so it builds anywhere). --sync-vendor first refreshes vendor/
# from ~/.agent-skills (the development Mac: install.sh and scripts/make_release.sh pass it when that folder exists), as committed there: an edit
# that is not finished never gets into the app. --sync-vendor-worktree takes the folder as it is, to try uncommitted edits.
# Usage: bash build_app.sh [--sync-vendor | --sync-vendor-worktree] [output dir]
# pandoc, Poppler, yt-dlp, edge-tts, Node.js and the browser stay outside: components.py finds them or installs them into
# ~/Library/Application Support/io.github.mehmet520.bilingual-reader/tools when the user agrees (Components).
set -euo pipefail
# APP_VERSION and APP_BUILD: the version and build number (scripts/make_release.sh sets them; a development build is 1.0 (0))
VERSION="${APP_VERSION:-1.0}"; BUILD="${APP_BUILD:-0}"
SYNC=0; WORKTREE=0
case "${1:-}" in --sync-vendor) SYNC=1; shift;; --sync-vendor-worktree) SYNC=1; WORKTREE=1; shift;; esac
K="$(cd "$(dirname "$0")" && pwd)"; OUT="${1:-$(mktemp -d -t bilingual-reader-build)}"; SRC="$K/src/app"
# SDK 27 (CLT 27.2): SwiftUI @State is a macro whose plugin ships only with Xcode; the 26.x SDK has the property wrapper
# (Xcode brings that plugin: without a 26.x SDK the build uses Xcode's SDK)
SDK="$(ls -d /Library/Developer/CommandLineTools/SDKs/MacOSX26.*.sdk 2>/dev/null | sort -V | tail -1)"
[ -n "$SDK" ] || SDK="$(xcrun --show-sdk-path)"
APP="$OUT/Bilingual-Reader.app"; T="$(mktemp -d)/Bilingual-Reader.app"
mkdir -p "$T/Contents/MacOS" "$T/Contents/Resources" "$T/Contents/Frameworks"
# Sparkle (in-app updates, scripts/sparkle.sh): the framework goes into Contents/Frameworks, the app links it there
. "$K/scripts/sparkle.sh"; SP="$(sparkle_dir)"
/usr/bin/ditto "$SP/Sparkle.framework" "$T/Contents/Frameworks/Sparkle.framework"
/usr/bin/swiftc -O -parse-as-library -target arm64-apple-macos26.0 -sdk "$SDK" -F "$SP" -framework Sparkle \
  -Xlinker -rpath -Xlinker @executable_path/../Frameworks -o "$T/Contents/MacOS/Bilingual-Reader" "$SRC"/*.swift
EDKEY="$(cat "$K/sparkle_public_key.txt" 2>/dev/null || true)"    # sparkle_keys.sh; without it the app has no updater
for l in "$SRC"/Resources/*.lproj; do cp -R "$l" "$T/Contents/Resources/"; done
[ -f "$SRC/Resources/AppIcon.icns" ] && cp "$SRC/Resources/AppIcon.icns" "$T/Contents/Resources/"
cp "$SRC"/Resources/MenuBarIcon*.png "$T/Contents/Resources/"     # the menu-bar icon (make_menubar_icon.swift draws it)

# Shared build parts (arac-gelistirme skill): refreshed into vendor/ on the development Mac, used from vendor/ elsewhere
V="$K/vendor"; SKLIVE="$HOME/.agent-skills"; SK="$SKLIVE"
if [ $SYNC = 1 ] && [ $WORKTREE = 0 ]; then   # the skills as committed, in a temporary folder
  git -C "$SKLIVE" rev-parse -q --verify HEAD >/dev/null 2>&1 || { echo "--sync-vendor: ~/.agent-skills is no git repository with a commit; use --sync-vendor-worktree" >&2; exit 1; }
  SK="$(mktemp -d -t bilingual-reader-skills)"; trap 'rm -rf "$SK"' EXIT
  git -C "$SKLIVE" archive HEAD | /usr/bin/tar -x -C "$SK"
fi
SKT="$SK/arac-gelistirme/scripts"
if [ $SYNC = 1 ]; then
  [ -f "$SKT/bundle_python.sh" ] || { echo "--sync-vendor: no ~/.agent-skills/arac-gelistirme/scripts" >&2; exit 1; }
  mkdir -p "$V/arac-gelistirme"; cp "$SKT/bundle_python.sh" "$SKT/make_dmg.sh" "$SKT/dmg-background.tiff" "$V/arac-gelistirme/"
fi

# Python: downloaded once into the cache, checked against the release's SHA256SUMS, pruned (bundle_python.sh)
PY_REL=20261201; PY_VER=3.14.10
R="$T/Contents/Resources"
bash "$V/arac-gelistirme/bundle_python.sh" "$R" "$HOME/Library/Caches/io.github.mehmet520.bilingual-reader" "$PY_REL" "$PY_VER"

# Worker scripts, helpers and the bilingual-reader skill
S="$R/scripts"; mkdir -p "$S/bin" "$K/bin"
# What the app takes from the bilingual-reader skill: not the term tools, tests or the
# Shaikh Hamdullah Mushaf font (its license allows no redistribution; the user adds it in Components)
if [ $SYNC = 1 ]; then
  [ -d "$SK/bilingual-reader/scripts" ] && [ -f "$SK/icerik-cikarma/scripts/ocr.swift" ] || { echo "--sync-vendor: skills missing in ~/.agent-skills" >&2; exit 1; }
  mkdir -p "$V/bilingual-reader/scripts" "$V/bilingual-reader/assets" "$V/icerik-cikarma"
  /usr/bin/rsync -a --delete --exclude terms --exclude __pycache__ --exclude 'test_*' \
    --exclude 'shaikh-hamdullah-mushaf*' --exclude 'Shaikh-Hamdullah-Mushaf*' "$SK/bilingual-reader/scripts/" "$V/bilingual-reader/scripts/"
  /usr/bin/rsync -a --delete "$SK/bilingual-reader/assets/" "$V/bilingual-reader/assets/"   # the page's own style and JavaScript, one file a topic (reader_page.py joins them)
  /usr/bin/rsync -a --delete --exclude __pycache__ "$SK/bilingual-reader/tests/" "$V/bilingual-reader/tests/"   # its own tests, run by test_all.sh
  cp "$SK/icerik-cikarma/scripts/ocr.swift" "$V/icerik-cikarma/ocr.swift"
  # the shared modules, each with its VERSION, beside bilingual-reader as in ~/.agent-skills (reader_page.py and reader_words.py find
  # them there): tema-modulu (themes, theme editor, language colours), kelime-anlamlari-modulu (word meanings) and its core
  # kelime-verisi (the word entry, simplemma); the page core sayfa-cekirdegi (the word popover is its popover; word_meanings/page.py
  # finds page_core.py beside the module)
  for m in tema-modulu kelime-anlamlari-modulu kelime-karti-modulu kelime-verisi sayfa-cekirdegi; do mkdir -p "$V/$m"; cp "$SK/$m/VERSION" "$V/$m/VERSION"; done
  mkdir -p "$V/sayfa-cekirdegi/scripts"; cp "$SK/sayfa-cekirdegi/scripts/page_core.py" "$SK/sayfa-cekirdegi/scripts/address_check.py" "$V/sayfa-cekirdegi/scripts/"   # address_check.py: for tests/ui_text_test.py
  /usr/bin/rsync -a --delete "$SK/sayfa-cekirdegi/assets/" "$V/sayfa-cekirdegi/assets/"
  /usr/bin/rsync -a --delete --exclude backups --exclude .gitignore "$SK/tema-modulu/assets/" "$V/tema-modulu/assets/"
  mkdir -p "$V/tema-modulu/scripts"; cp "$SK/tema-modulu/scripts/theme_head.py" "$V/tema-modulu/scripts/theme_head.py"
  mkdir -p "$V/kelime-anlamlari-modulu/scripts" "$V/kelime-verisi/scripts"
  /usr/bin/rsync -a --delete --exclude __pycache__ "$SK/kelime-anlamlari-modulu/scripts/word_meanings/" "$V/kelime-anlamlari-modulu/scripts/word_meanings/"
  /usr/bin/rsync -a --delete "$SK/kelime-anlamlari-modulu/assets/" "$V/kelime-anlamlari-modulu/assets/"
  /usr/bin/rsync -a --delete --exclude __pycache__ "$SK/kelime-verisi/scripts/word_entry/" "$V/kelime-verisi/scripts/word_entry/"
  # the word cards module (kelime-karti-modulu): reader_cards.py and reader_page.py find it beside bilingual-reader
  mkdir -p "$V/kelime-karti-modulu/scripts"
  /usr/bin/rsync -a --delete --exclude __pycache__ "$SK/kelime-karti-modulu/scripts/word_cards/" "$V/kelime-karti-modulu/scripts/word_cards/"
  /usr/bin/rsync -a --delete "$SK/kelime-karti-modulu/assets/" "$V/kelime-karti-modulu/assets/"
  # the shared page modules of the reading page (reader_page.py finds them beside bilingual-reader): settings and notices, Contents,
  # Find, Print…, sticky notes and the Scratchpad, the timer, the folder choice (each scripts/<name>.py, assets/, VERSION) and the AI
  # bridge (its package, assets without KaTeX: the page makes the answer file load KaTeX, templates/)
  for x in ayarlar-modulu:settings_panel icindekiler-modulu:contents_panel bul-modulu:page_find yazdirma-modulu:page_print \
           notlar-modulu:page_notes zamanlayici-modulu:page_timer klasor-secimi-modulu:folder_choice; do
    m="${x%%:*}"; mkdir -p "$V/$m/scripts"; cp "$SK/$m/VERSION" "$V/$m/VERSION"; cp "$SK/$m/scripts/${x##*:}.py" "$V/$m/scripts/"
    /usr/bin/rsync -a --delete "$SK/$m/assets/" "$V/$m/assets/"
  done
  m=yapay-zeka-koprusu-modulu; mkdir -p "$V/$m/scripts"; cp "$SK/$m/VERSION" "$V/$m/VERSION"
  /usr/bin/rsync -a --delete --exclude __pycache__ "$SK/$m/scripts/ai_bridge/" "$V/$m/scripts/ai_bridge/"
  /usr/bin/rsync -a --delete --exclude katex "$SK/$m/assets/" "$V/$m/assets/"
  /usr/bin/rsync -a --delete "$SK/$m/templates/" "$V/$m/templates/"
  # which commit of the skills vendor/ comes from; "with changes" when those folders had uncommitted edits (--sync-vendor-worktree; a release stops)
  P=(bilingual-reader/scripts bilingual-reader/tests bilingual-reader/assets tema-modulu/assets tema-modulu/scripts/theme_head.py tema-modulu/VERSION kelime-anlamlari-modulu/scripts/word_meanings kelime-anlamlari-modulu/assets kelime-anlamlari-modulu/VERSION kelime-verisi/scripts/word_entry kelime-verisi/VERSION kelime-karti-modulu/scripts/word_cards kelime-karti-modulu/assets kelime-karti-modulu/VERSION sayfa-cekirdegi/assets sayfa-cekirdegi/scripts/page_core.py sayfa-cekirdegi/scripts/address_check.py sayfa-cekirdegi/VERSION ayarlar-modulu/scripts/settings_panel.py ayarlar-modulu/assets ayarlar-modulu/VERSION icindekiler-modulu/scripts/contents_panel.py icindekiler-modulu/assets icindekiler-modulu/VERSION bul-modulu/scripts/page_find.py bul-modulu/assets bul-modulu/VERSION yazdirma-modulu/scripts/page_print.py yazdirma-modulu/assets yazdirma-modulu/VERSION notlar-modulu/scripts/page_notes.py notlar-modulu/assets notlar-modulu/VERSION zamanlayici-modulu/scripts/page_timer.py zamanlayici-modulu/assets zamanlayici-modulu/VERSION klasor-secimi-modulu/scripts/folder_choice.py klasor-secimi-modulu/assets klasor-secimi-modulu/VERSION yapay-zeka-koprusu-modulu/scripts/ai_bridge yapay-zeka-koprusu-modulu/assets yapay-zeka-koprusu-modulu/templates yapay-zeka-koprusu-modulu/VERSION icerik-cikarma/scripts/ocr.swift arac-gelistirme/scripts/bundle_python.sh arac-gelistirme/scripts/make_dmg.sh arac-gelistirme/scripts/dmg-background.tiff)
  st=""; [ $WORKTREE = 0 ] || st="$(git -C "$SKLIVE" status --porcelain -- "${P[@]}" 2>/dev/null)"
  printf '%s\n' "agent-skills $(git -C "$SKLIVE" rev-parse --short HEAD 2>/dev/null || echo unknown) $([ -z "$st" ] && echo committed || echo "with changes")" \
    "${P[@]}" > "$V/SOURCES.txt"
fi
# the worker: make_reader.py and its parts (docs: each file's first lines), then the engines, sources and lists they use
cp "$K"/{make_reader,job_options,job_sources,reading_file,rebuild_file,word_lists,page_history,output_place,source_language,pdf_source,image_source,text_source,worker_base}.py \
  "$K"/{app_paths,components,translate_doc,translate_engines,punctuate,boundaries,retranslate,translation_check,page_edits,text_patch,level_source,reader_cards,reader_words,web_source,browser_page,youtube_source,voice_catalog}.py \
  "$K/messages.json" "$K/api_presets.json" "$K/downloads.json" "$S/"
[ "$K/bin/apple-text" -nt "$K/apple_text.swift" ] || /usr/bin/swiftc -O -target arm64-apple-macos26.0 -sdk "$SDK" -o "$K/bin/apple-text" "$K/apple_text.swift"
[ "$K/bin/ocr" -nt "$V/icerik-cikarma/ocr.swift" ] || /usr/bin/swiftc -O -parse-as-library -target arm64-apple-macos26.0 -sdk "$SDK" -o "$K/bin/ocr" "$V/icerik-cikarma/ocr.swift"
cp "$K/bin/apple-text" "$K/bin/ocr" "$S/bin/"
cp "$K/LICENSE" "$K/THIRD_PARTY_LICENSES" "$R/"
/usr/bin/rsync -a --exclude __pycache__ "$V/bilingual-reader/scripts/" "$S/bilingual-reader/scripts/"; /usr/bin/rsync -a "$V/bilingual-reader/assets/" "$S/bilingual-reader/assets/"
for m in tema-modulu kelime-anlamlari-modulu kelime-karti-modulu kelime-verisi sayfa-cekirdegi ayarlar-modulu icindekiler-modulu bul-modulu yazdirma-modulu notlar-modulu \
         zamanlayici-modulu klasor-secimi-modulu yapay-zeka-koprusu-modulu; do /usr/bin/rsync -a --exclude __pycache__ --exclude address_check.py "$V/$m/" "$S/$m/"; done
# .pyc made now: the app never writes __pycache__ into itself (that would break its signature)
"$R/python/bin/python3" -m compileall -q "$S" >/dev/null
cat > "$T/Contents/Info.plist" <<PL
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>CFBundleName</key><string>Bilingual Reader</string>
  <key>CFBundleDisplayName</key><string>Bilingual Reader</string>
  <key>CFBundleExecutable</key><string>Bilingual-Reader</string>
  <key>CFBundleIdentifier</key><string>io.github.mehmet520.bilingual-reader</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>$VERSION</string>
  <key>CFBundleVersion</key><string>$BUILD</string>
  <key>CFBundleDevelopmentRegion</key><string>en</string>
  <key>CFBundleLocalizations</key><array><string>en</string><string>de</string><string>tr</string></array>
  <key>CFBundleIconFile</key><string>AppIcon</string>
  <key>LSMinimumSystemVersion</key><string>26.0</string>
  <key>SUFeedURL</key><string>$SPARKLE_FEED</string>
  <key>SUPublicEDKey</key><string>$EDKEY</string>
  <key>SUEnableAutomaticChecks</key><true/>
  <key>NSHighResolutionCapable</key><true/>
  <key>NSAppleEventsUsageDescription</key><string>Gets the files selected in Finder, or the page in the front tab of Safari, Edge or Chrome, when you press a Bilingual Reader shortcut, to make bilingual reading pages from them. Only the front tab is read; nothing is changed.</string>
  <key>CFBundleURLTypes</key><array><dict>
    <key>CFBundleURLName</key><string>io.github.mehmet520.bilingual-reader.finished</string>
    <key>CFBundleURLSchemes</key><array><string>bilingual-reader</string></array>
  </dict></array>
  <key>NSServices</key><array>
    <dict><key>NSMenuItem</key><dict><key>default</key><string>Make Bilingual Reading File</string></dict>
      <key>NSMessage</key><string>makeReadingFile</string><key>NSPortName</key><string>Bilingual Reader</string>
      <key>NSSendFileTypes</key><array><string>net.daringfireball.markdown</string><string>public.plain-text</string>
        <string>org.openxmlformats.wordprocessingml.document</string><string>com.adobe.pdf</string><string>public.image</string><string>public.html</string></array></dict>
    <dict><key>NSMenuItem</key><dict><key>default</key><string>Make Bilingual Reading File from Selection</string></dict>
      <key>NSMessage</key><string>makeReadingFileFromSelection</string><key>NSPortName</key><string>Bilingual Reader</string>
      <key>NSSendTypes</key><array><string>public.utf8-plain-text</string></array></dict>
    <dict><key>NSMenuItem</key><dict><key>default</key><string>Open Bilingual Reader</string></dict>
      <key>NSMessage</key><string>openBilingualReader</string><key>NSPortName</key><string>Bilingual Reader</string></dict>
  </array>
  <key>CFBundleDocumentTypes</key><array><dict>
    <key>CFBundleTypeRole</key><string>Viewer</string>
    <key>LSItemContentTypes</key><array><string>public.plain-text</string><string>net.daringfireball.markdown</string>
      <string>org.openxmlformats.wordprocessingml.document</string><string>com.adobe.pdf</string><string>public.image</string><string>public.html</string></array>
  </dict></array>
</dict></plist>
PL
/usr/bin/codesign --force --deep --sign - "$T" 2>&1 | grep -v "replacing existing signature" || true   # ad-hoc: Apple Silicon runs only signed code
/usr/bin/codesign --verify --deep --strict "$T"
[ -e "$APP" ] && /usr/bin/trash "$APP"; mv "$T" "$APP"; rmdir "$(dirname "$T")" 2>/dev/null || true
echo "$APP"
