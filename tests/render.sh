#!/bin/bash
# render.sh - off-screen PNGs of the window (light and dark). Usage: bash render.sh <out dir>
set -euo pipefail
K="$(cd "$(dirname "$0")/.." && pwd)"; OUT="${1:-$(mktemp -d)}"; T="$(mktemp -d)"; mkdir -p "$OUT"
SDK="$(ls -d /Library/Developer/CommandLineTools/SDKs/MacOSX26.*.sdk 2>/dev/null | sort -V | tail -1)"; [ -n "$SDK" ] || SDK="$(xcrun --show-sdk-path)"
for f in "$K"/src/app/*.swift; do sed 's/^@main$//' "$f" > "$T/$(basename "$f")"; done
cp "$K/tests/render_main.swift" "$T/main.swift"
/usr/bin/swiftc -O -wmo -num-threads "$(sysctl -n hw.ncpu)" -target arm64-apple-macos26.0 -sdk "$SDK" -o "$T/render" "$T"/*.swift
mkdir -p "$T/R.app/Contents/MacOS" "$T/R.app/Contents/Resources"; mv "$T/render" "$T/R.app/Contents/MacOS/"
cp -R "$K"/src/app/Resources/*.lproj "$T/R.app/Contents/Resources/"
cp "$K"/src/app/Resources/MenuBarIcon*.png "$T/R.app/Contents/Resources/"
printf '<?xml version="1.0"?><plist version="1.0"><dict><key>CFBundleExecutable</key><string>render</string><key>CFBundleIdentifier</key><string>io.github.mehmet520.bilingual-reader.render</string><key>CFBundleDevelopmentRegion</key><string>en</string></dict></plist>' > "$T/R.app/Contents/Info.plist"
OKUMA_DEV_SCRIPTS="$K" OKUMA_PYTHON="${OKUMA_PYTHON:-$HOME/Agent-Works/00_Ortak/python3}" OKUMA_SETTINGS="$T/settings.json" "$T/R.app/Contents/MacOS/render" "$OUT" -AppleLanguages "(${LANG_UI:-en})"
rm -rf "$T"
