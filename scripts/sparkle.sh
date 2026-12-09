#!/bin/bash
# sparkle.sh - Sparkle (in-app updates), the release the app is built with: downloaded once into the build cache, checked
# against GitHub's SHA-256 of the release asset. Sourced by build_app.sh, sparkle_keys.sh and make_appcast.sh:
#   SP=$(sparkle_dir)   -> the folder with Sparkle.framework and bin/ (generate_keys, generate_appcast, sign_update)
SPARKLE_VERSION=2.10.1
SPARKLE_SHA256=1a856d2a9edb8e628de88121d7be04cf0e2167f8641650b78fca00b14244cf27
# the update feed: every release on GitHub carries an appcast.xml; "latest" is the newest release's
SPARKLE_FEED="https://github.com/mehmet520/bilingual-reader/releases/latest/download/appcast.xml"
sparkle_dir() {
  local d="$HOME/Library/Caches/io.github.mehmet520.bilingual-reader/sparkle-$SPARKLE_VERSION"
  if [ ! -f "$d/.complete" ]; then
    local t; t="$(mktemp -d)"
    /usr/bin/curl -fsSL "https://github.com/sparkle-project/Sparkle/releases/download/$SPARKLE_VERSION/Sparkle-$SPARKLE_VERSION.tar.xz" -o "$t/s.tar.xz" >&2
    [ "$(/usr/bin/shasum -a 256 "$t/s.tar.xz" | cut -d" " -f1)" = "$SPARKLE_SHA256" ] || { echo "sparkle.sh: checksum differs" >&2; /usr/bin/trash "$t"; return 1; }
    mkdir -p "$d"; /usr/bin/tar -xJf "$t/s.tar.xz" -C "$d"; touch "$d/.complete"; /usr/bin/trash "$t"
  fi
  echo "$d"
}
