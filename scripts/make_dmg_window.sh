#!/bin/bash
# make_dmg_window.sh - draws assets/dmg-background.tiff (make_dmg_window.swift): run it after changing the text.
set -euo pipefail
K="$(cd "$(dirname "$0")/.." && pwd)"; T="$(mktemp -d)"; trap 'rm -r "$T"' EXIT
/usr/bin/swiftc -O "$K/scripts/make_dmg_window.swift" -o "$T/draw"
"$T/draw" "$T"
/usr/bin/tiffutil -cathidpicheck "$T/bg.png" "$T/bg@2x.png" -out "$K/assets/dmg-background.tiff" 2>/dev/null
echo "$K/assets/dmg-background.tiff"
