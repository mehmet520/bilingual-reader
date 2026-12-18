#!/bin/bash
# make_dmg.sh - signs an app and packs it into a compressed disk image (UDZO) that opens as the usual drag-to-install
# window: the app on the left, an Applications shortcut on the right, an arrow between them, the volume icon is the app's
# icon, extra files below; a SHA-256 file next to the image.
#   bash make_dmg.sh <App.app> <output folder> <name.dmg> <volume name> [extra file ...]
# Signing: ad hoc (no Developer ID, no notarization; Gatekeeper refuses the first launch, the user allows it once with
# System Settings > Privacy & Security > Open Anyway). MAKE_DMG_IDENTITY: sign with this code-signing identity instead (a
# local one keeps the privacy grants across updates). It needs the unlocked login keychain (Terminal, not SSH:
# errSecInternalComponent); if signing fails the script stops, it never falls back to ad hoc.
# The window layout (.DS_Store, background alias) is written by dmgbuild without Finder (no Automation permission, no
# window on screen): dmgbuild, ds_store and mac_alias are pure-Python wheels, downloaded once from PyPI into
# ~/Library/Caches/make_dmg (pinned by version and SHA-256) and run with a Python 3.11 or newer (MAKE_DMG_PYTHON, else
# Homebrew's or the system's python3). The background is dmg-background.tiff next to this script (make_dmg_background.swift).
# MAKE_DMG_BACKGROUND: another picture (1x and 2x in one TIFF), e.g. with first-launch instructions; the window takes its
# size, the extra files are 70 points above the bottom. MAKE_DMG_ICON_Y: the height of the two icons' centres from the top
# (190); with text below them put them high (80): Finder may open the image as a tab of a lower window.
set -euo pipefail
APP="$1"; OUT="$2"; NAME="$3"; VOL="$4"; shift 4
D="$(cd "$(dirname "$0")" && pwd)"; BG="${MAKE_DMG_BACKGROUND:-$D/dmg-background.tiff}"
[ -f "$BG" ] || { echo "make_dmg.sh: no background picture $BG" >&2; exit 1; }
read -r BW BH <<< "$(/usr/bin/sips -g pixelWidth -g pixelHeight "$BG" | awk '/pixel/{printf "%s ", $2}')"
mkdir -p "$OUT"; DMG="$OUT/$NAME"
if [ -n "${MAKE_DMG_IDENTITY:-}" ]; then
  E="$(mktemp)"
  if ! /usr/bin/codesign --force --deep --sign "$MAKE_DMG_IDENTITY" "$APP" 2>"$E"; then
    echo "make_dmg.sh: signing with \"$MAKE_DMG_IDENTITY\" failed ($(tail -1 "$E")); run it in Terminal with the login keychain unlocked" >&2
    /usr/bin/trash "$E"; exit 4
  fi
  /usr/bin/trash "$E"
else
  /usr/bin/codesign --force --deep --sign - "$APP" 2>&1 | grep -v "replacing existing signature" || true
fi
/usr/bin/codesign --verify --deep --strict "$APP"

# dmgbuild and its two libraries: pinned wheels, checked against their SHA-256, unpacked into the cache
C="$HOME/Library/Caches/make_dmg/dmgbuild-2.0.0"
WHEELS=("https://files.pythonhosted.org/packages/c7/e6/c05f595fd48046d85e8dd47f6ef9d0f2ce82ad2c263f8e04c2fdf8fdcae3/dmgbuild-2.0.0-py3-none-any.whl 3d4f33f3a0def7ae2a43701a40aa6ae341f90445433694abd4bc67aab779d2f8"
        "https://files.pythonhosted.org/packages/48/9d/ced6d5b2d74d6b30e8afbb384fe7425e521ce963053a72984865aa6a326c/ds_store-1.3.4-py3-none-any.whl 6d8ae662921846c96b03c244a92aab19a5b4fb3d9cada118fc83cace9250f049"
        "https://files.pythonhosted.org/packages/ef/5f/27dfff0e5ae012b4ddcf9db0357f64d51213b881dcef7d9acdedbf5ba42b/mac_alias-2.2.4-py3-none-any.whl c20f95f75d7f966dd8ea2f84c317d4ff4abee0db9cc8a13b454891c15aa04226")
if [ ! -f "$C/.complete" ]; then
  W="$(mktemp -d)"; mkdir -p "$C"
  for w in "${WHEELS[@]}"; do
    url="${w% *}"; sum="${w#* }"; f="$W/$(basename "$url")"
    /usr/bin/curl -fsSL "$url" -o "$f"
    [ "$(/usr/bin/shasum -a 256 "$f" | cut -d" " -f1)" = "$sum" ] || { echo "make_dmg.sh: checksum differs for $(basename "$url")" >&2; /usr/bin/trash "$W"; exit 1; }
    /usr/bin/ditto -x -k "$f" "$C"
  done
  touch "$C/.complete"; /usr/bin/trash "$W"
fi
PY="${MAKE_DMG_PYTHON:-}"
if [ -z "$PY" ]; then
  for p in /opt/homebrew/bin/python3 /usr/local/bin/python3 /usr/bin/python3; do
    [ -x "$p" ] && "$p" -c 'import sys; sys.exit(sys.version_info < (3, 11))' 2>/dev/null && { PY="$p"; break; }
  done
fi
[ -n "$PY" ] || { echo "make_dmg.sh: dmgbuild needs Python 3.11 or newer (brew install python, or MAKE_DMG_PYTHON)" >&2; exit 1; }

S="$(mktemp -d)"
ICON="$(/usr/bin/defaults read "$APP/Contents/Info" CFBundleIconFile 2>/dev/null || true)"
ICNS=""; [ -n "$ICON" ] && [ -f "$APP/Contents/Resources/${ICON%.icns}.icns" ] && ICNS="$APP/Contents/Resources/${ICON%.icns}.icns"
# the settings dmgbuild reads (a Python file): the drag window 640 × 400, icons 128 pt, extras in a row below
"$PY" - "$S/settings.py" "$APP" "$ICNS" "$BG" "$BW" "$BH" "${MAKE_DMG_ICON_Y:-190}" "$@" <<'PYS'
import os, sys
out, app, icns, bg = sys.argv[1:5]
w, h, y = map(int, sys.argv[5:8])
extra = sys.argv[8:]
a = os.path.basename(app)
pos = {a: (160, y), "Applications": (480, y)}
for i, f in enumerate(extra):
    pos[os.path.basename(f)] = (160 + 320 * (i % 2), h - 70 + 100 * (i // 2))
s = {"files": [app] + extra, "symlinks": {"Applications": "/Applications"}, "icon_locations": pos, "background": bg,
     "window_rect": ((200, 120), (w, h)), "icon_size": 96, "text_size": 13, "show_status_bar": False,
     "show_tab_view": False, "show_toolbar": False, "show_pathbar": False, "show_sidebar": False,
     "default_view": "icon-view", "format": "UDZO", "filesystem": "APFS"}
if icns:
    s["icon"] = icns
with open(out, "w") as f:
    for k, v in s.items():
        f.write("%s = %r\n" % (k, v))
PYS
[ -e "$DMG" ] && /usr/bin/trash "$DMG"
PYTHONPATH="$C" "$PY" -m dmgbuild -s "$S/settings.py" "$VOL" "$DMG" >/dev/null
( cd "$OUT" && /usr/bin/shasum -a 256 "$NAME" > "$NAME.sha256" )
/usr/bin/trash "$S"
echo "$DMG"
