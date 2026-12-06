#!/bin/bash
# bundle_python.sh - puts a standalone Python (python-build-standalone, install_only_stripped) into an app's Resources.
# The archive is downloaded once into the cache and checked against the release's SHA256SUMS; IDLE, Tk/Tcl, ensurepip,
# the headers and the docs are removed (pip stays: an app can install packages into its own folder with it).
#   bash bundle_python.sh <Resources folder> <cache folder> <release, e.g. 20261201> <version, e.g. 3.14.10>
# Result: <Resources>/python/bin/python3. Measured with 3.14.10+20261201 (arm64): archive 27 MB, in the app 56 MB.
set -euo pipefail
R="$1"; CACHE="$2"; REL="$3"; VER="$4"; MINOR="${VER%.*}"
TAR="cpython-$VER+$REL-aarch64-apple-darwin-install_only_stripped.tar.gz"
URL="https://github.com/astral-sh/python-build-standalone/releases/download/$REL"
mkdir -p "$CACHE"
[ -s "$CACHE/SHA256SUMS-$REL" ] || /usr/bin/curl -sSfL -o "$CACHE/SHA256SUMS-$REL" "$URL/SHA256SUMS"
[ -s "$CACHE/$TAR" ] || { /usr/bin/curl -sSfL -o "$CACHE/$TAR.part" "$URL/${TAR//+/%2B}" && mv "$CACHE/$TAR.part" "$CACHE/$TAR"; }
want="$(awk -v f="$TAR" '$2 == f {print $1}' "$CACHE/SHA256SUMS-$REL")"
got="$(/usr/bin/shasum -a 256 "$CACHE/$TAR" | cut -d' ' -f1)"
[ -n "$want" ] && [ "$want" = "$got" ] || { echo "Python archive checksum differs: $CACHE/$TAR" >&2; exit 1; }
/usr/bin/tar -xzf "$CACHE/$TAR" -C "$R"
L="$R/python/lib"
for x in idlelib tkinter ensurepip turtledemo __phello__ pydoc_data; do /bin/rm -rf "$L/python$MINOR/$x"; done
/bin/rm -rf "$L"/itcl* "$L"/libtcl* "$L"/tcl9* "$L"/tk9* "$L"/thread* "$L/python$MINOR"/lib-dynload/_tkinter* \
  "$R/python/include" "$R/python/share" "$R/python/bin"/idle* "$R/python/bin"/pydoc*
