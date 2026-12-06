#!/bin/bash
# build_app.sh - builds Bilingual-Reader.app (SwiftUI) with the Command Line Tools only (no Xcode).
# Usage: bash build_app.sh [output dir]   -> <dir>/Bilingual-Reader.app; without a folder a new temporary one.
#        The last line printed is the app's path. install.sh builds with it and installs the only copy into ~/Applications.
# Services (NSServices): the shortcuts ⌃⌥⇧R, ⌃⌥⇧T and ⌃⌥⌘R; menu names in ServicesMenu.strings, keys in Services.swift.
# The deployment target is explicit: an old swiftc computed macOS 28 on macOS 27 and the app did not open (03.12.2026).
# The app carries its worker, so it runs on a Mac without ~/Agent-Works, ~/.agent-skills or Homebrew Python:
#   Contents/Resources/python   Python from python-build-standalone (no IDLE, Tk, ensurepip; pip stays for edge-tts, yt-dlp)
#   Contents/Resources/scripts  make_reader.py and its modules, bin/apple-text, bin/ocr (icerik-cikarma skill),
#                               bilingual-reader/scripts (the skill's page scripts and the Amiri font)
# The two skills come from vendor/ (part of the repository, so it builds anywhere). On the development Mac vendor/ is
# refreshed from ~/.agent-skills first; elsewhere it is used as it is.
# pandoc, Poppler, yt-dlp, edge-tts, Node.js and the browser stay outside: components.py finds them or installs them into
# ~/Library/Application Support/io.github.mehmet520.bilingual-reader/tools when the user agrees (Components).
set -euo pipefail
K="$(cd "$(dirname "$0")" && pwd)"; OUT="${1:-$(mktemp -d -t bilingual-reader-build)}"; SRC="$K/src/app"
# SDK 27 (CLT 27.2): SwiftUI @State is a macro whose plugin ships only with Xcode; the 26.x SDK has the property wrapper
SDK="$(ls -d /Library/Developer/CommandLineTools/SDKs/MacOSX26.*.sdk 2>/dev/null | sort -V | tail -1)"
APP="$OUT/Bilingual-Reader.app"; T="$(mktemp -d)/Bilingual-Reader.app"
mkdir -p "$T/Contents/MacOS" "$T/Contents/Resources"
/usr/bin/swiftc -O -parse-as-library -target arm64-apple-macos26.0 -sdk "$SDK" -o "$T/Contents/MacOS/Bilingual-Reader" "$SRC"/*.swift
for l in "$SRC"/Resources/*.lproj; do cp -R "$l" "$T/Contents/Resources/"; done
[ -f "$SRC/Resources/AppIcon.icns" ] && cp "$SRC/Resources/AppIcon.icns" "$T/Contents/Resources/"

# Python: downloaded once into the cache, checked against the release's SHA256SUMS
PY_REL=20261201; PY_TAR="cpython-3.14.10+$PY_REL-aarch64-apple-darwin-install_only_stripped.tar.gz"
PY_URL="https://github.com/astral-sh/python-build-standalone/releases/download/$PY_REL"
CACHE="$HOME/Library/Caches/io.github.mehmet520.bilingual-reader"; mkdir -p "$CACHE"
[ -s "$CACHE/SHA256SUMS-$PY_REL" ] || /usr/bin/curl -sSfL -o "$CACHE/SHA256SUMS-$PY_REL" "$PY_URL/SHA256SUMS"
[ -s "$CACHE/$PY_TAR" ] || { /usr/bin/curl -sSfL -o "$CACHE/$PY_TAR.part" "$PY_URL/$PY_TAR" && mv "$CACHE/$PY_TAR.part" "$CACHE/$PY_TAR"; }
want="$(awk -v f="$PY_TAR" '$2 == f {print $1}' "$CACHE/SHA256SUMS-$PY_REL")"
got="$(/usr/bin/shasum -a 256 "$CACHE/$PY_TAR" | cut -d' ' -f1)"
[ -n "$want" ] && [ "$want" = "$got" ] || { echo "Python archive checksum differs: $CACHE/$PY_TAR" >&2; exit 1; }
R="$T/Contents/Resources"
/usr/bin/tar -xzf "$CACHE/$PY_TAR" -C "$R"
L="$R/python/lib"
for x in idlelib tkinter ensurepip turtledemo __phello__ pydoc_data; do /bin/rm -rf "$L/python3.14/$x"; done
/bin/rm -rf "$L"/itcl* "$L"/libtcl* "$L"/tcl9* "$L"/tk9* "$L"/thread* "$L"/python3.14/lib-dynload/_tkinter* \
  "$R/python/include" "$R/python/share" "$R/python/bin"/idle* "$R/python/bin"/pydoc*

# Worker scripts, helpers and the bilingual-reader skill
S="$R/scripts"; SK="$HOME/.agent-skills"; V="$K/vendor"; mkdir -p "$S/bin" "$K/bin"
# What the app takes from the bilingual-reader skill: not the term tools, tests, from_html.py (agents only) or the
# Shaikh Hamdullah Mushaf font (its license allows no redistribution; the user adds it in Components)
if [ -d "$SK/bilingual-reader/scripts" ] && [ -f "$SK/icerik-cikarma/scripts/ocr.swift" ]; then
  mkdir -p "$V/bilingual-reader/scripts" "$V/icerik-cikarma"
  /usr/bin/rsync -a --delete --exclude terms --exclude __pycache__ --exclude 'test_*' --exclude from_html.py \
    --exclude 'shaikh-hamdullah-mushaf*' --exclude 'Shaikh-Hamdullah-Mushaf*' "$SK/bilingual-reader/scripts/" "$V/bilingual-reader/scripts/"
  cp "$SK/icerik-cikarma/scripts/ocr.swift" "$V/icerik-cikarma/ocr.swift"
fi
cp "$K"/{make_reader,app_paths,components,translate_doc,translate_engines,punctuate,youtube_source,voice_catalog}.py \
  "$K/messages.json" "$K/api_presets.json" "$K/downloads.json" "$S/"
[ "$K/bin/apple-text" -nt "$K/apple_text.swift" ] || /usr/bin/swiftc -O -target arm64-apple-macos26.0 -sdk "$SDK" -o "$K/bin/apple-text" "$K/apple_text.swift"
[ "$K/bin/ocr" -nt "$V/icerik-cikarma/ocr.swift" ] || /usr/bin/swiftc -O -parse-as-library -target arm64-apple-macos26.0 -sdk "$SDK" -o "$K/bin/ocr" "$V/icerik-cikarma/ocr.swift"
cp "$K/bin/apple-text" "$K/bin/ocr" "$S/bin/"
cp "$K/THIRD_PARTY_LICENSES" "$R/"
/usr/bin/rsync -a --exclude __pycache__ "$V/bilingual-reader/scripts/" "$S/bilingual-reader/scripts/"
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
  <key>CFBundleShortVersionString</key><string>2.0</string>
  <key>CFBundleVersion</key><string>1</string>
  <key>CFBundleDevelopmentRegion</key><string>en</string>
  <key>CFBundleLocalizations</key><array><string>en</string><string>de</string><string>tr</string></array>
  <key>CFBundleIconFile</key><string>AppIcon</string>
  <key>LSMinimumSystemVersion</key><string>26.0</string>
  <key>NSHighResolutionCapable</key><true/>
  <key>NSAppleEventsUsageDescription</key><string>Reads the files selected in Finder when you press Control Option Command R.</string>
  <key>NSServices</key><array>
    <dict><key>NSMenuItem</key><dict><key>default</key><string>Make Bilingual Reading File</string></dict>
      <key>NSMessage</key><string>makeReadingFile</string><key>NSPortName</key><string>Bilingual Reader</string>
      <key>NSSendFileTypes</key><array><string>net.daringfireball.markdown</string><string>public.plain-text</string>
        <string>org.openxmlformats.wordprocessingml.document</string><string>com.adobe.pdf</string><string>public.image</string></array></dict>
    <dict><key>NSMenuItem</key><dict><key>default</key><string>Make Bilingual Reading File from Selection</string></dict>
      <key>NSMessage</key><string>makeReadingFileFromSelection</string><key>NSPortName</key><string>Bilingual Reader</string>
      <key>NSSendTypes</key><array><string>public.utf8-plain-text</string></array></dict>
    <dict><key>NSMenuItem</key><dict><key>default</key><string>Open Bilingual Reader</string></dict>
      <key>NSMessage</key><string>openBilingualReader</string><key>NSPortName</key><string>Bilingual Reader</string></dict>
  </array>
  <key>CFBundleDocumentTypes</key><array><dict>
    <key>CFBundleTypeRole</key><string>Viewer</string>
    <key>LSItemContentTypes</key><array><string>public.plain-text</string><string>net.daringfireball.markdown</string>
      <string>org.openxmlformats.wordprocessingml.document</string><string>com.adobe.pdf</string></array>
  </dict></array>
</dict></plist>
PL
/usr/bin/codesign --force --deep --sign - "$T" 2>&1 | grep -v "replacing existing signature" || true   # ad-hoc: Apple Silicon runs only signed code
/usr/bin/codesign --verify --deep --strict "$T"
[ -e "$APP" ] && /usr/bin/trash "$APP"; mv "$T" "$APP"; rmdir "$(dirname "$T")" 2>/dev/null || true
echo "$APP"
