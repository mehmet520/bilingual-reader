#!/bin/bash
# build_driver.sh - builds tests/driver/BR-Test-Driver.app (ad-hoc signed, no Dock icon).
# Rebuild only when driver.swift changed: macOS ties the Device Control and Data Access (Accessibility) and Screen Recording grants of an ad-hoc signed
# app to its exact binary, so every rebuild asks the user to grant them again.
set -euo pipefail
D="$(cd "$(dirname "$0")" && pwd)"; APP="$D/BR-Test-Driver.app"; BIN="$APP/Contents/MacOS/BR-Test-Driver"
SDK="$(ls -d /Library/Developer/CommandLineTools/SDKs/MacOSX26.*.sdk | sort -V | tail -1)"
if [ -x "$BIN" ] && [ "$BIN" -nt "$D/driver.swift" ] && [ "${1:-}" != "--force" ]; then echo "$APP (up to date)"; exit 0; fi
mkdir -p "$APP/Contents/MacOS"
/usr/bin/swiftc -O -target arm64-apple-macos26.0 -sdk "$SDK" -o "$BIN" "$D/driver.swift"
cat > "$APP/Contents/Info.plist" <<PL
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>CFBundleName</key><string>BR Test Driver</string>
  <key>CFBundleExecutable</key><string>BR-Test-Driver</string>
  <key>CFBundleIdentifier</key><string>io.github.mehmet520.bilingual-reader.test-driver</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>LSMinimumSystemVersion</key><string>26.0</string>
  <key>LSUIElement</key><true/>
</dict></plist>
PL
/usr/bin/codesign --force --sign - "$APP"
echo "$APP (built: grant Device Control and Data Access and Screen & System Audio Recording again)"
