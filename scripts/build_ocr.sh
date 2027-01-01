#!/bin/bash
# build_ocr.sh - bin/ocr, the text recognition (vendor/icerik-cikarma/ocr.swift), for build_app.sh and the tests.
# macOS prepares its recognition models for every build of it once, 2 to 6 minutes, and the other builds wait meanwhile; a copy, the same bytes, does not wait again.
# So one build of a source serves the whole Mac: the icerik-cikarma skill's own program if it has this source, else one in the caches folder under the hash of the source.
set -euo pipefail
K="$(cd "$(dirname "$0")/.." && pwd)"; SRC="$K/vendor/icerik-cikarma/ocr.swift"; SKILL="$HOME/.agent-skills/icerik-cikarma/scripts"
C="$HOME/Library/Caches/io.github.mehmet520.bilingual-reader"; P="$C/ocr-$(/usr/bin/shasum -a 256 "$SRC" | cut -c1-16)"
mkdir -p "$K/bin" "$C"
if [ ! -x "$P" ]; then
  T="$(mktemp "$C/.ocr.XXXXXX")"; trap 'rm -f "$T"' EXIT
  # the skill's program stands for its source only as committed: an edit that is not built yet must not pass for it
  if /usr/bin/cmp -s "$SRC" "$SKILL/ocr.swift" && [ -x "$SKILL/ocr" ] && [ -z "$(git -C "$SKILL" status --porcelain -- ocr ocr.swift 2>/dev/null || echo unknown)" ]; then
    cat "$SKILL/ocr" > "$T"
  else
    SDK="$(ls -d /Library/Developer/CommandLineTools/SDKs/MacOSX26.*.sdk 2>/dev/null | sort -V | tail -1)"; [ -n "$SDK" ] || SDK="$(xcrun --show-sdk-path)"
    /usr/bin/swiftc -O -parse-as-library -target arm64-apple-macos26.0 -sdk "$SDK" -o "$T" "$SRC"
  fi
  chmod 755 "$T"; mv -f "$T" "$P"
  find "$C" -maxdepth 1 -name 'ocr-*' -mtime +30 ! -path "$P" -delete
fi
/usr/bin/cmp -s "$P" "$K/bin/ocr" || { rm -f "$K/bin/ocr"; cp "$P" "$K/bin/ocr"; }
