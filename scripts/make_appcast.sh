#!/bin/bash
# make_appcast.sh - the update feed entry of a release: dist/appcast.xml for dist/Bilingual-Reader-<version>.dmg, signed
# with the private EdDSA key in the login keychain (run in Terminal; make_release.sh calls it). Upload appcast.xml with the
# .dmg to the GitHub release v<version>: the app reads .../releases/latest/download/appcast.xml.
#   bash scripts/make_appcast.sh 1.1
set -euo pipefail
K="$(cd "$(dirname "$0")/.." && pwd)"; V="${1:?version}"; . "$K/scripts/sparkle.sh"
SP="$(sparkle_dir)"; DMG="$K/dist/Bilingual-Reader-$V.dmg"
[ -f "$DMG" ] || { echo "make_appcast.sh: no $DMG" >&2; exit 1; }
T="$(mktemp -d)"; cp "$DMG" "$T/"
"$SP/bin/generate_appcast" --download-url-prefix "https://github.com/mehmet520/bilingual-reader/releases/download/v$V/" \
  --link "https://github.com/mehmet520/bilingual-reader/releases/tag/v$V" -o "$K/dist/appcast.xml" "$T"
/usr/bin/trash "$T"
grep -q "sparkle:edSignature" "$K/dist/appcast.xml" || { echo "make_appcast.sh: appcast.xml has no signature" >&2; exit 1; }
echo "$K/dist/appcast.xml"
