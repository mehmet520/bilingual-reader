#!/bin/bash
# piece.sh - one piece of test_all.sh in a process of its own (tests/run_pieces.py starts it). Usage: piece.sh <its number in the list>
# Every piece has its own folder ($T), TMPDIR, output folder, translation cache and level-list folder. What one piece makes for others lies in $MADE and is
# only read by them. Its counts and time go into $T/counts.
set -uo pipefail
PIECE=$1; T="$TROOT/$PIECE"; mkdir -p "$T/tmp"; : > "$T/last-check"
export TMPDIR="$T/tmp" OKUMA_HEDEF="$T/out" WORD_LEVELS_DIR="$T/word-levels" OKUMA_CACHE="$T/cache.sqlite"
PASSED=0; FAILED=0; SKIPPED=0; t0=$SECONDS
. "$K/tests/groups/common.sh"

# a group file ends with its pieces; here the one with this number runs, when its file has been read up to it
group() { :; }
piece() {
  NUMBER=$((${NUMBER:-0} + 1)); [ "$NUMBER" = "$PIECE" ] || return 0
  local name=$2; shift 4
  "$@"
  # a browser it started and did not close (a sweeper shell of audio_texts.mjs may still wait: it is not counted)
  for _ in $(seq 100); do [ "$(own_browsers)" = 0 ] && break; sleep 0.1; done
  local n; n=$(own_browsers); [ "$n" = 0 ] || fail "$name left $n browser processes running (stopped now)"
  /usr/bin/pkill -KILL -f -- "$TMPDIR/" 2>/dev/null     # only processes whose command line holds this piece's folder
  echo "$PASSED $FAILED $SKIPPED" > "$T/counts"
  exit 0
}
for g in $GROUP_ORDER; do . "$K/tests/groups/$g.sh"; done
echo "  ✗ there is no piece $PIECE"; exit 1
