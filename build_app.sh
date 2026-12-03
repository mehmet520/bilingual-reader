#!/bin/bash
# build_app.sh - builds Bilingual-Reader.app (SwiftUI) with the Command Line Tools only (no Xcode).
# Usage: bash build_app.sh [output dir]   -> <dir>/Bilingual-Reader.app (default: this folder)
# The deployment target is explicit: an old swiftc computed macOS 28 on macOS 27 and the app did not open (03.12.2026).
set -euo pipefail
K="$(cd "$(dirname "$0")" && pwd)"; OUT="${1:-$K}"; SRC="$K/src/app"
# SDK 27 (CLT 27.2): SwiftUI @State is a macro whose plugin ships only with Xcode; the 26.x SDK has the property wrapper
SDK="$(ls -d /Library/Developer/CommandLineTools/SDKs/MacOSX26.*.sdk 2>/dev/null | sort -V | tail -1)"
APP="$OUT/Bilingual-Reader.app"; T="$(mktemp -d)/Bilingual-Reader.app"
mkdir -p "$T/Contents/MacOS" "$T/Contents/Resources"
/usr/bin/swiftc -O -parse-as-library -target arm64-apple-macos26.0 -sdk "$SDK" -o "$T/Contents/MacOS/Bilingual-Reader" "$SRC"/*.swift
for l in "$SRC"/Resources/*.lproj; do cp -R "$l" "$T/Contents/Resources/"; done
[ -f "$SRC/Resources/AppIcon.icns" ] && cp "$SRC/Resources/AppIcon.icns" "$T/Contents/Resources/"
cat > "$T/Contents/Info.plist" <<PL
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>CFBundleName</key><string>Bilingual Reader</string>
  <key>CFBundleDisplayName</key><string>Bilingual Reader</string>
  <key>CFBundleExecutable</key><string>Bilingual-Reader</string>
  <key>CFBundleIdentifier</key><string>com.myilm.okumadosyasi</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>2.0</string>
  <key>CFBundleVersion</key><string>1</string>
  <key>CFBundleDevelopmentRegion</key><string>en</string>
  <key>CFBundleLocalizations</key><array><string>en</string><string>de</string><string>tr</string></array>
  <key>CFBundleIconFile</key><string>AppIcon</string>
  <key>LSMinimumSystemVersion</key><string>26.0</string>
  <key>NSHighResolutionCapable</key><true/>
  <key>NSAppleEventsUsageDescription</key><string>Reads the files selected in Finder when you press Control Option Command R.</string>
  <key>CFBundleDocumentTypes</key><array><dict>
    <key>CFBundleTypeRole</key><string>Viewer</string>
    <key>LSItemContentTypes</key><array><string>public.plain-text</string><string>net.daringfireball.markdown</string>
      <string>org.openxmlformats.wordprocessingml.document</string><string>com.adobe.pdf</string></array>
  </dict></array>
</dict></plist>
PL
/usr/bin/codesign --force --sign - "$T" >/dev/null 2>&1
[ -e "$APP" ] && /usr/bin/trash "$APP"; mv "$T" "$APP"; rmdir "$(dirname "$T")" 2>/dev/null || true
echo "$APP"
