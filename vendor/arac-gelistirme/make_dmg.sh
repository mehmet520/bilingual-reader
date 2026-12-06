#!/bin/bash
# make_dmg.sh - signs an app ad hoc and packs it into a compressed disk image (UDZO) with a volume icon, extra files next
# to the app, and a SHA-256 file next to the image.
#   bash make_dmg.sh <App.app> <output folder> <name.dmg> <volume name> [extra file ...]
# Ad hoc (no Developer ID, no notarization): Gatekeeper refuses the app on first launch; the user allows it once with
# System Settings > Privacy & Security > Open Anyway. The volume icon is the app's own icon (CFBundleIconFile).
set -euo pipefail
APP="$1"; OUT="$2"; NAME="$3"; VOL="$4"; shift 4
mkdir -p "$OUT"; DMG="$OUT/$NAME"
/usr/bin/codesign --force --deep --sign - "$APP" 2>&1 | grep -v "replacing existing signature" || true
/usr/bin/codesign --verify --deep --strict "$APP"
S="$(mktemp -d)"; M="$(mktemp -d)"
RW="$S/rw.dmg"
# A read-write image first: the volume icon needs the custom-icon flag on the mounted volume's root
/usr/bin/hdiutil create -quiet -volname "$VOL" -fs APFS -size "$(( $(du -sm "$APP" | cut -f1) + 40 ))m" "$RW"
/usr/bin/hdiutil attach -quiet -nobrowse -mountpoint "$M/v" "$RW"
/usr/bin/ditto "$APP" "$M/v/$(basename "$APP")"
for f in "$@"; do cp "$f" "$M/v/"; done
ICON="$(/usr/bin/defaults read "$APP/Contents/Info" CFBundleIconFile 2>/dev/null || true)"
if [ -n "$ICON" ] && [ -f "$APP/Contents/Resources/${ICON%.icns}.icns" ]; then
  cp "$APP/Contents/Resources/${ICON%.icns}.icns" "$M/v/.VolumeIcon.icns"
  /usr/bin/SetFile -a C "$M/v" 2>/dev/null || /usr/bin/xattr -wx com.apple.FinderInfo \
    "0000000000000000040000000000000000000000000000000000000000000000" "$M/v"
fi
/usr/bin/hdiutil detach -quiet "$M/v"
[ -e "$DMG" ] && /usr/bin/trash "$DMG"
/usr/bin/hdiutil convert -quiet "$RW" -format UDZO -imagekey zlib-level=9 -o "$DMG"
( cd "$OUT" && /usr/bin/shasum -a 256 "$NAME" > "$NAME.sha256" )
/usr/bin/trash "$S" "$M"
echo "$DMG"
