#!/bin/bash
# piece.sh - one piece of test_all.sh in a process of its own (tests/run_pieces.py starts it). Usage: piece.sh <its number in the list>
# Every piece has its own folder ($T), TMPDIR, output folder, translation cache and level-list folder. What one piece makes for others lies in $MADE and is
# only read by them. Its counts and time go into $T/counts.
# A piece that checks nothing has failed: a check that is never reached must not look like one that passed. The pieces that only prepare something for others are
# told by the name of their command, make_… and probe_…; they fail when it ends with an error.
set -uo pipefail
PIECE=$1; T="$TROOT/$PIECE"; mkdir -p "$T/tmp"; : > "$T/last-check"
export TMPDIR="$T/tmp" OKUMA_HEDEF="$T/out" WORD_LEVELS_DIR="$T/word-levels" OKUMA_CACHE="$T/cache.sqlite"
PASSED=0; FAILED=0; SKIPPED=0; t0=$SECONDS
# a command that is not there, in any function of the piece (a misspelt name): noted here, a failure at the end
set -E; trap '[ $? = 127 ] && echo "$BASH_COMMAND" >> "$T/not-found"' ERR
. "$K/tests/groups/common.sh"

# a group file ends with its pieces; here the one with this number runs, when its file has been read up to it
group() { :; }
piece() {
  NUMBER=$((${NUMBER:-0} + 1)); [ "$NUMBER" = "$PIECE" ] || return 0
  local name=$2; shift 4
  "$@"; local code=$?
  trap - ERR
  # a browser it started and did not close (a sweeper shell of audio_texts.mjs may still wait: it is not counted)
  for _ in $(seq 100); do [ "$(own_browsers)" = 0 ] && break; sleep 0.1; done
  local n; n=$(own_browsers); [ "$n" = 0 ] || fail "$name left $n browser processes running (stopped now)"
  case "$1" in
    make_*|probe_*) [ $code = 0 ] || fail "$name could not prepare what other pieces need ($*: exit $code)";;
    *) [ $((PASSED + FAILED + SKIPPED)) != 0 ] || fail "$name made no check ($*: exit $code)";;     # its exit code alone says nothing: its last line may be a condition
  esac
  [ ! -s "$T/not-found" ] || fail "$name calls what is not there: $(sed "s/^\"\$@\"\$/$1/" "$T/not-found" | sort -u | head -3 | cut -c1-200 | tr '\n' ';')"
  /usr/bin/pkill -KILL -f -- "$TMPDIR/" 2>/dev/null     # only processes whose command line holds this piece's folder
  echo "$PASSED $FAILED $SKIPPED" > "$T/counts"
  exit 0
}
for g in $GROUP_ORDER; do . "$K/tests/groups/$g.sh"; done
echo "  ✗ there is no piece $PIECE"; exit 1
