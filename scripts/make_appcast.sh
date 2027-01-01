#!/bin/bash
# make_appcast.sh - the update feed entry of a release: dist/appcast.xml for dist/Bilingual-Reader-<version>.dmg, signed
# with the private EdDSA key in the login keychain (run in Terminal; make_release.sh calls it). Upload appcast.xml with the
# .dmg to the GitHub release v<version>: the app reads .../releases/latest/download/appcast.xml.
# release-notes/<version>.html is what the update window shows (HTML without <body>, English): without it the script stops, because readers of an earlier version
# would not learn what has changed.
#   bash scripts/make_appcast.sh 1.3
# SPARKLE_KEY_FILE=<file>: another private key than the one in the keychain (tests/release_scripts_test.sh)
set -euo pipefail
K="$(cd "$(dirname "$0")/.." && pwd)"; V="${1:?version, such as 1.3}"; . "$K/scripts/sparkle.sh"
OUT="${APPCAST_DIR:-$K/dist}"; DMG="$OUT/Bilingual-Reader-$V.dmg"; NOTES="$K/release-notes/$V.html"
[ -s "$NOTES" ] || { echo "make_appcast.sh: no $NOTES: write what has changed for the readers of an earlier version" >&2; exit 1; }
[ -f "$DMG" ] || { echo "make_appcast.sh: no $DMG" >&2; exit 1; }
SP="$(sparkle_dir)"
# generate_appcast takes the notes from a file with the name of the archive and puts them into the entry
T="$(mktemp -d)"; cp "$DMG" "$T/"; cp "$NOTES" "$T/Bilingual-Reader-$V.html"
"$SP/bin/generate_appcast" ${SPARKLE_KEY_FILE:+--ed-key-file "$SPARKLE_KEY_FILE"} --embed-release-notes --download-url-prefix "https://github.com/mehmet520/bilingual-reader/releases/download/v$V/" \
  --link "https://github.com/mehmet520/bilingual-reader/releases/tag/v$V" -o "$OUT/appcast.xml" "$T"
/usr/bin/trash "$T"
grep -q "sparkle:edSignature" "$OUT/appcast.xml" || { echo "make_appcast.sh: appcast.xml has no signature" >&2; exit 1; }
grep -q "<description" "$OUT/appcast.xml" || { echo "make_appcast.sh: appcast.xml has no release notes" >&2; exit 1; }
echo "$OUT/appcast.xml"
