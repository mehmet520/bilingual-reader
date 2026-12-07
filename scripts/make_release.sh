#!/bin/bash
# make_release.sh - a release: builds the app with its version, signs it ad hoc and packs Bilingual-Reader-<version>.dmg
# (volume "Bilingual Reader", the app icon as volume icon, LICENSE and THIRD_PARTY_LICENSES next to the app) with a
# .sha256 file. Uploading to GitHub Releases is a separate step.
#   bash scripts/make_release.sh [version]     -> dist/Bilingual-Reader-1.0.dmg, dist/Bilingual-Reader-1.0.dmg.sha256
# The build number is the number of commits, so every release built from a newer commit has a higher one.
set -euo pipefail
K="$(cd "$(dirname "$0")/.." && pwd)"; VERSION="${1:-1.0}"
BUILD="$(git -C "$K" rev-list --count HEAD 2>/dev/null || date +%Y%m%d)"
T="$(mktemp -d)"
SYNC=(); [ -d "$HOME/.agent-skills/bilingual-reader/scripts" ] && SYNC=(--sync-vendor)   # the development Mac: vendor/ fresh
APP_VERSION="$VERSION" APP_BUILD="$BUILD" bash "$K/build_app.sh" ${SYNC[@]+"${SYNC[@]}"} "$T" >/dev/null
bash "$K/vendor/arac-gelistirme/make_dmg.sh" "$T/Bilingual-Reader.app" "$K/dist" "Bilingual-Reader-$VERSION.dmg" \
  "Bilingual Reader" "$K/LICENSE" "$K/THIRD_PARTY_LICENSES"
/usr/bin/trash "$T"
echo "version $VERSION, build $BUILD"
