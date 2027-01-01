#!/bin/bash
# build_app.sh - builds Bilingual-Reader.app (SwiftUI) with swiftc: Xcode's toolchain, or the Command Line Tools while they
# have a macOS 26 SDK (the macOS 27 SDK's SwiftUI needs Xcode's macro plugin).
# Usage: bash build_app.sh [output dir]   -> <dir>/Bilingual-Reader.app; without a folder a new temporary one.
#        The last line printed is the app's path. install.sh builds with it and installs the only copy into /Applications.
# Services (NSServices): the shortcuts ⌃⌥⇧R, ⌃⌥⇧T and ⌃⌥⌘R; menu names in ServicesMenu.strings, keys in Services.swift.
# The deployment target is explicit: an old swiftc computed macOS 28 on macOS 27 and the app did not open (03.12.2026).
# The app carries its worker, so it runs on a Mac without ~/Agent-Works, ~/.agent-skills or Homebrew Python:
#   Contents/Resources/python   Python from python-build-standalone (no IDLE, Tk, ensurepip; pip stays for edge-tts, yt-dlp)
#   Contents/Resources/scripts  make_reader.py and its modules, bin/apple-text, bin/apple-model, bin/ocr (icerik-cikarma skill),
#                               bilingual-reader/scripts (the skill's page scripts and the Amiri font), bilingual-reader/assets (the page's style and JavaScript)
# The skills come from vendor/ (part of the repository, so it builds anywhere). --sync-vendor first refreshes vendor/ (scripts/sync_vendor.sh: which skills and
# what of each) from ~/.agent-skills (the development Mac: install.sh and scripts/make_release.sh pass it when that folder exists), as committed there: an edit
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
. "$K/scripts/sdk.sh"; SDK="$(macos_sdk)"
APP="$OUT/Bilingual-Reader.app"; T="$(mktemp -d)/Bilingual-Reader.app"
mkdir -p "$T/Contents/MacOS" "$T/Contents/Resources" "$T/Contents/Frameworks"
# Sparkle (in-app updates, scripts/sparkle.sh): the framework goes into Contents/Frameworks, the app links it there
. "$K/scripts/sparkle.sh"; SP="$(sparkle_dir)"
/usr/bin/ditto "$SP/Sparkle.framework" "$T/Contents/Frameworks/Sparkle.framework"
# the whole app as one module, as Xcode builds a release: half the time of file by file, and a smaller program
/usr/bin/swiftc -O -wmo -num-threads "$(sysctl -n hw.ncpu)" -parse-as-library -target arm64-apple-macos26.0 -sdk "$SDK" -F "$SP" -framework Sparkle \
  -Xlinker -rpath -Xlinker @executable_path/../Frameworks -o "$T/Contents/MacOS/Bilingual-Reader" "$SRC"/*.swift
EDKEY="$(cat "$K/sparkle_public_key.txt" 2>/dev/null || true)"    # sparkle_keys.sh; without it the app has no updater
for l in "$SRC"/Resources/*.lproj; do cp -R "$l" "$T/Contents/Resources/"; done
[ -f "$SRC/Resources/AppIcon.icns" ] && cp "$SRC/Resources/AppIcon.icns" "$T/Contents/Resources/"
cp "$SRC"/Resources/MenuBarIcon*.png "$T/Contents/Resources/"     # the menu-bar icon (make_menubar_icon.swift draws it)

# Shared build parts (arac-gelistirme skill): refreshed into vendor/ on the development Mac, used from vendor/ elsewhere
V="$K/vendor"
[ $SYNC = 0 ] || bash "$K/scripts/sync_vendor.sh" $([ $WORKTREE = 0 ] || echo --worktree)      # which skills, and what of each: the table in that file

# Python: downloaded once into the cache, checked against the release's SHA256SUMS, pruned (bundle_python.sh)
PY_REL=20261201; PY_VER=3.14.10
R="$T/Contents/Resources"
bash "$V/arac-gelistirme/bundle_python.sh" "$R" "$HOME/Library/Caches/io.github.mehmet520.bilingual-reader" "$PY_REL" "$PY_VER"

# Worker scripts, helpers and the bilingual-reader skill
S="$R/scripts"; mkdir -p "$S/bin" "$K/bin"
# the worker: make_reader.py and its parts (docs: each file's first lines), then the engines, sources and lists they use
cp "$K"/{make_reader,job_options,job_sources,reading_file,rebuild_file,word_lists,page_history,output_place,source_language,document_source,text_source,worker_base}.py \
  "$K"/{app_paths,components,translate_doc,translate_engines,engine_messages,punctuate,boundaries,retranslate,reading_stamps,translation_check,page_edits,level_source,reader_cards,reader_words,web_source,browser_page,youtube_source,voice_catalog}.py \
  "$K/messages.json" "$K/downloads.json" "$S/"
[ "$K/bin/apple-text" -nt "$K/apple_text.swift" ] || /usr/bin/swiftc -O -target arm64-apple-macos26.0 -sdk "$SDK" -o "$K/bin/apple-text" "$K/apple_text.swift"
bash "$K/scripts/build_ocr.sh"
AM="$V/yapay-zeka-motorlari-modulu/scripts/apple_model.swift"     # Apple's model on this Mac (ai_engines)
[ "$K/bin/apple-model" -nt "$AM" ] || /usr/bin/swiftc -O -target arm64-apple-macos26.0 -sdk "$SDK" -o "$K/bin/apple-model" "$AM"
cp "$K/bin/apple-text" "$K/bin/apple-model" "$K/bin/ocr" "$S/bin/"
cp "$K/LICENSE" "$K/THIRD_PARTY_LICENSES" "$R/"
# the skills beside one another as in ~/.agent-skills; not what only the tests and the build use
for m in "$V"/*/; do m="$(basename "$m")"; case "$m" in arac-gelistirme) continue;; esac
  /usr/bin/rsync -a --exclude __pycache__ --exclude tests --exclude address_check.py --exclude '*.swift' --exclude testing.py --exclude make_documents.py "$V/$m/" "$S/$m/"; done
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
        <string>org.openxmlformats.wordprocessingml.document</string><string>org.openxmlformats.presentationml.presentation</string>
        <string>org.oasis-open.opendocument.text</string><string>public.rtf</string><string>org.idpf.epub-container</string><string>org.idpf.epub-folder</string>
        <string>com.adobe.pdf</string><string>public.image</string><string>public.html</string></array></dict>
    <dict><key>NSMenuItem</key><dict><key>default</key><string>Make Bilingual Reading File from Selection</string></dict>
      <key>NSMessage</key><string>makeReadingFileFromSelection</string><key>NSPortName</key><string>Bilingual Reader</string>
      <key>NSSendTypes</key><array><string>public.utf8-plain-text</string></array></dict>
    <dict><key>NSMenuItem</key><dict><key>default</key><string>Open Bilingual Reader</string></dict>
      <key>NSMessage</key><string>openBilingualReader</string><key>NSPortName</key><string>Bilingual Reader</string></dict>
  </array>
  <key>CFBundleDocumentTypes</key><array><dict>
    <key>CFBundleTypeRole</key><string>Viewer</string>
    <key>LSItemContentTypes</key><array><string>public.plain-text</string><string>net.daringfireball.markdown</string>
      <string>org.openxmlformats.wordprocessingml.document</string><string>org.openxmlformats.presentationml.presentation</string>
      <string>org.oasis-open.opendocument.text</string><string>public.rtf</string><string>org.idpf.epub-container</string><string>org.idpf.epub-folder</string>
      <string>com.adobe.pdf</string><string>public.image</string><string>public.html</string></array>
  </dict></array>
</dict></plist>
PL
/usr/bin/codesign --force --deep --sign - "$T" 2>&1 | grep -v "replacing existing signature" || true   # ad-hoc: Apple Silicon runs only signed code
/usr/bin/codesign --verify --deep --strict "$T"
[ -e "$APP" ] && /usr/bin/trash "$APP"; mv "$T" "$APP"; rmdir "$(dirname "$T")" 2>/dev/null || true
echo "$APP"
