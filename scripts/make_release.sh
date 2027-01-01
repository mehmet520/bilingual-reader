#!/bin/bash
# make_release.sh - a release: builds the app with its version from the committed state, signs it with the identity of the
# distributed apps, "Mehmet Yilmaz (mehmet520)" (BR_RELEASE_IDENTITY for another; the user's own tools keep "Mehmet Yilmaz
# Araclar"), and packs Bilingual-Reader-<version>.dmg (drag-to-install window, LICENSE and THIRD_PARTY_LICENSES) with a
# .sha256 file and, when Sparkle's key is set up, the update feed entry (scripts/make_appcast.sh). Uploading to GitHub
# Releases is a separate step.
#   bash scripts/make_release.sh 1.3     -> dist/Bilingual-Reader-1.3.dmg, .sha256, dist/appcast.xml
# The version has to be named, and release-notes/<version>.html has to be there (what the update window shows).
# It stops on: uncommitted changes (the release must be a commit; vendor/ is refreshed with build_app.sh --sync-vendor and
# committed before), a missing identity (BR_RELEASE_IDENTITY names another code-signing
# identity of your keychain), signing that fails (the login keychain: run it in Terminal, not over SSH).
# The build number is the number of commits, so every release built from a newer commit has a higher one.
set -euo pipefail
K="$(cd "$(dirname "$0")/.." && pwd)"; VERSION="${1:-}"
[ -n "$VERSION" ] || { echo "make_release.sh: name the version: bash scripts/make_release.sh 1.3" >&2; exit 2; }
[ -s "$K/release-notes/$VERSION.html" ] || { echo "make_release.sh: no release-notes/$VERSION.html (what the update window shows)" >&2; exit 2; }
ID="${BR_RELEASE_IDENTITY:-Mehmet Yilmaz (mehmet520)}"
security find-identity -v -p codesigning 2>/dev/null | grep -qF "\"$ID\"" || {
  echo "make_release.sh: no code-signing identity \"$ID\" in your keychain. Set BR_RELEASE_IDENTITY to the name of one that is there (security find-identity -v -p codesigning)." >&2; exit 4; }
if [ -n "$(git -C "$K" status --porcelain)" ]; then
  echo "make_release.sh: uncommitted changes; commit them first (the release is built from a commit):" >&2
  git -C "$K" status --short >&2; exit 4
fi
COMMIT="$(git -C "$K" rev-parse --short HEAD)"
grep -q " committed$" "$K/vendor/SOURCES.txt" 2>/dev/null || {
  echo "make_release.sh: vendor/ does not come from a committed state of the skills ($(head -1 "$K/vendor/SOURCES.txt" 2>/dev/null || echo "no vendor/SOURCES.txt")); commit the skills, run build_app.sh --sync-vendor, commit vendor/" >&2; exit 4; }
BUILD="$(git -C "$K" rev-list --count HEAD 2>/dev/null || date +%Y%m%d)"
T="$(mktemp -d)"
APP_VERSION="$VERSION" APP_BUILD="$BUILD" bash "$K/build_app.sh" "$T" >/dev/null       # vendor/ as committed
MAKE_DMG_BACKGROUND="$K/assets/dmg-background.tiff" MAKE_DMG_ICON_Y=80 MAKE_DMG_IDENTITY="$ID" bash "$K/vendor/arac-gelistirme/make_dmg.sh" "$T/Bilingual-Reader.app" "$K/dist" "Bilingual-Reader-$VERSION.dmg" \
  "Bilingual Reader" "$K/LICENSE" "$K/THIRD_PARTY_LICENSES" || { /usr/bin/trash "$T"; exit 4; }
/usr/bin/codesign -dvv "$T/Bilingual-Reader.app" 2>&1 | grep -q "^Authority=$ID\$" \
  || { echo "make_release.sh: the app is not signed by \"$ID\"" >&2; /usr/bin/trash "$T" "$K/dist/Bilingual-Reader-$VERSION.dmg"*; exit 4; }
/usr/bin/trash "$T"
echo "commit $COMMIT, vendor: $(head -1 "$K/vendor/SOURCES.txt" 2>/dev/null || echo "no SOURCES.txt")" > "$K/dist/Bilingual-Reader-$VERSION.source.txt"
[ -f "$K/sparkle_public_key.txt" ] && bash "$K/scripts/make_appcast.sh" "$VERSION"
echo "version $VERSION, build $BUILD, commit $COMMIT, signed by \"$ID\""
