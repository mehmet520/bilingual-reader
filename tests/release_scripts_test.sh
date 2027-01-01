#!/bin/bash
# release_scripts_test.sh - the release scripts stop before they build or sign anything when the version or its release notes are missing, and the update feed carries the notes.
# The feed is made with a key of its own and a small app in a temporary folder; nothing of dist/ or the keychain is used.
# Usage: bash tests/release_scripts_test.sh <repo> <temporary folder>   -> "ok" or what is wrong, exit code 1
set -u
K="$1"; T="$2"; mkdir -p "$T"; bad() { echo "$1"; exit 1; }
out="$(bash "$K/scripts/make_release.sh" 2>&1)" && bad "make_release.sh runs without a version"
[[ "$out" == *"name the version"* ]] || bad "make_release.sh without a version says: $out"
out="$(bash "$K/scripts/make_release.sh" 0.0.1 2>&1)" && bad "make_release.sh runs without release notes"
[[ "$out" == *"release-notes/0.0.1.html"* ]] || bad "make_release.sh without notes says: $out"
out="$(APPCAST_DIR="$T" bash "$K/scripts/make_appcast.sh" 0.0.1 2>&1)" && bad "make_appcast.sh runs without release notes"
[[ "$out" == *"release-notes/0.0.1.html"* ]] || bad "make_appcast.sh without notes says: $out"
grep -rn "Agent-Works" "$K/install.sh" "$K/scripts/make_release.sh" "$K/scripts/make_appcast.sh" && bad "a path of one Mac in a script that others run"
V="$(ls "$K/release-notes" | sed 's/\.html$//' | sort -V | tail -1)"
grep -qi "<body\|<!doctype" "$K/release-notes/$V.html" && bad "release-notes/$V.html has a body: Sparkle would link it instead of carrying it"
# a feed for a stand-in of the app: a folder with an Info.plist, in a disk image with the release's name
A="$T/image/Bilingual-Reader.app/Contents"; mkdir -p "$A/MacOS"; cp /usr/bin/true "$A/MacOS/Bilingual-Reader"
. "$K/scripts/sparkle.sh"; KEY="$(head -c 32 /dev/urandom | base64)"; printf '%s' "$KEY" > "$T/key"
# the app names the public key of that private one: only then is its entry signed
printf 'import CryptoKit\nimport Foundation\nlet k = try! Curve25519.Signing.PrivateKey(rawRepresentation: Data(base64Encoded: CommandLine.arguments[1])!)\nprint(k.publicKey.rawRepresentation.base64EncodedString())\n' > "$T/public.swift"
PUB="$(/usr/bin/swift "$T/public.swift" "$KEY" 2>/dev/null)"; [ -n "$PUB" ] || bad "no public key"
printf '<?xml version="1.0"?><plist version="1.0"><dict><key>CFBundleIdentifier</key><string>test.reader</string><key>CFBundleExecutable</key><string>Bilingual-Reader</string><key>CFBundlePackageType</key><string>APPL</string><key>CFBundleShortVersionString</key><string>%s</string><key>CFBundleVersion</key><string>999</string><key>SUPublicEDKey</key><string>%s</string><key>LSMinimumSystemVersion</key><string>26.0</string></dict></plist>' "$V" "$PUB" > "$A/Info.plist"
/usr/bin/codesign --force --deep --sign - "$T/image/Bilingual-Reader.app" 2>/dev/null
/usr/bin/hdiutil create -quiet -volname Test -srcfolder "$T/image" "$T/Bilingual-Reader-$V.dmg" || bad "no disk image"
out="$(APPCAST_DIR="$T" SPARKLE_KEY_FILE="$T/key" bash "$K/scripts/make_appcast.sh" "$V" 2>&1)" || bad "make_appcast.sh: $out"
grep -q "Files you made with an earlier version" "$T/appcast.xml" || bad "the feed has no release notes: $(head -c 900 "$T/appcast.xml")"
grep -q "<sparkle:shortVersionString>$V<" "$T/appcast.xml" || bad "the feed does not name version $V"
echo ok
