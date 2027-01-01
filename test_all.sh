#!/bin/bash
# test_all.sh - tests of make_reader.py and the Bilingual Reader window (30.10.2026). Runs only in temporary directories;
# never touches the user's files or ~/Downloads: samples come from make_samples.sh, output goes to a temporary directory
# through OKUMA_HEDEF, OKUMA_SESSIZ=1 turns off notifications and Finder. Quick Action end to end: a temporary copy of the
# installed workflow (test environment added to its command) is run with automator; Automator does not pass environment
# variables to the shell action (measured 30.10.2026).
# Page tests run in a hidden Edge, each with its own throwaway profile and a port the browser picks itself
# (--remote-debugging-port=0, DevToolsActivePort); a browser of a group left running is counted as a failure.
# Usage: bash test_all.sh [--offline | --ci] [-j N | --serial] [--only name,name]     Exit 0 = all passed.
#   --offline: the tests that need the internet (Microsoft's voices, the first download of dmgbuild) are skipped and said so.
#   --ci: the same as --offline on a clean machine (GitHub runner). Whatever this Mac lacks (a program, a helper that can't
#   be built, Apple Vision giving no text) is printed as "skipped (reason)" and counted; nothing passes without running.
#   -j N: N pieces run side by side; without it as many as fit this Mac (tests/run_pieces.py places: cores and free memory). --serial = -j 1. The logs
#   are printed whole, group by group in the order of GROUP_ORDER, then a summary with each group's time and the longest pieces.
#   TEST_TIMES=1: each check also tells how long it took.
#   ENGINE=webkit: the tests of the reading page run in the engine of Safari instead of Edge (--only pages1,pages2); a small part of them always does (group webkit).
#   --only: only these groups (names in GROUP_ORDER) or pieces (names in tests/groups/*.sh), with what they need, e.g. --only pages1,stop.
#   Python: OKUMA_PYTHON (the GitHub runner sets it: .github/workflows/tests.yml), else the project's Python
#   ~/Agent-Works/00_Ortak/python3; never the python3 on the PATH (Homebrew moves it to a new version the tools folder's
#   compiled modules don't fit: lxml for 3.14 under 3.15, 20.12.2026).
# The tests stand in tests/groups/<group>.sh; each file ends with its pieces: piece <group> <name> <seconds it takes> <pieces it needs, or -> <command…>. A
# piece is what runs by itself, side by side with any other: it has its own folder ($T), TMPDIR, output folder, translation cache, level-list folder and browser
# profiles (tests/groups/piece.sh), and looks only at what it made itself, never at the machine's shared state (process names, a fixed port, a log that others
# write too). What several need is made once by a piece of its own and lies in $MADE. What they share: tests/groups/common.sh.
set -uo pipefail
export PATH="/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin"
K="$(cd "$(dirname "$0")" && pwd)"
export OKUMA_NO_LOG=1                                  # the tests never write into the job log
export OKUMA_READER="$K/vendor/bilingual-reader/scripts"   # the page builder: vendor/, not ~/.agent-skills
PY="${OKUMA_PYTHON:-$HOME/Agent-Works/00_Ortak/python3}"   # the project's Python (the runner's in CI)
[ -x "$PY" ] || { echo "No Python: set OKUMA_PYTHON or create ~/Agent-Works/00_Ortak/python3"; exit 2; }
export OKUMA_PYTHON="$PY"                             # the tests and helpers it starts use the same one
GROUP_ORDER="formats misc pipeline pages1 pages2 webkit app py"
OFFLINE=0; NCPU=$(sysctl -n hw.ncpu 2>/dev/null || echo 4); JOBS=""; ONLY=""
while [ $# -gt 0 ]; do
  case "$1" in
    --offline|--ci) OFFLINE=1;;
    --serial) JOBS=1;;
    -j) JOBS="${2:-}"; shift;;
    -j*) JOBS="${1#-j}";;
    --only) ONLY="${2:-}"; shift;;
    *) echo "unknown option: $1 (usage: bash test_all.sh [--offline | --ci] [-j N | --serial] [--only group,group])"; exit 2;;
  esac; shift
done
case "$JOBS" in *[!0-9]*|0) echo "-j needs a number of 1 or more"; exit 2;; esac
# a short path: TMPDIR of a piece lies in it and the browser's socket path must stay under 104 characters
TROOT="$(mktemp -d /tmp/br-tests.XXXXXX)"; T="$TROOT"; MADE="$TROOT/made"; mkdir "$MADE"
export OKUMA_SESSIZ=1 OKUMA_UI_LANG=en                 # English messages, whatever the Mac or app language
export OKUMA_LAYOUT=folder                             # most checks read the Markdown next to the page; "file" is tested on its own
PASSED=0; FAILED=0; SKIPPED=0
. "$K/tests/groups/common.sh"
# stopped from outside (Ctrl C, SIGTERM): the pieces, the programs they started (their command line holds this run's folder) and the folder go too
RUNNER=""
stopped() {
  trap - INT TERM HUP
  [ -z "$RUNNER" ] || { kill "$RUNNER" 2>/dev/null; wait "$RUNNER" 2>/dev/null; }
  /usr/bin/pkill -KILL -f -- "$TROOT/"; chmod -R u+w "$TROOT"; rm -rf "$TROOT"; exit 130
}
trap stopped INT TERM HUP

: > "$T/last-check"
build_helpers

# the list of the pieces, then the run (in the background and waited for: so a signal is heard at once)
export K PY TROOT MADE OFFLINE NCPU GROUP_ORDER
# a group file that cannot be read to its end, or names no piece, stops the run: its checks would be missing without a word
(
  set -E; trap 'echo "tests/groups/$g.sh: stopped at: $BASH_COMMAND" >&2; exit 3' ERR
  group() { printf 'group\t%s\t%s\n' "$1" "$2"; }
  piece() { NUMBER=$((${NUMBER:-0} + 1)); printf 'piece\t%s\t%s\t%s\t%s\t%s\n' "$NUMBER" "$1" "$2" "$3" "$4"; }
  for g in $GROUP_ORDER; do
    /bin/bash -n "$K/tests/groups/$g.sh" || exit 3
    before=${NUMBER:-0}; . "$K/tests/groups/$g.sh"
    [ "${NUMBER:-0}" -gt "$before" ] || { echo "tests/groups/$g.sh names no piece" >&2; exit 3; }
  done
) > "$TROOT/list" || { rm -rf "$TROOT"; exit 2; }
"$PY" "$K/tests/run_pieces.py" "$K" "$TROOT" "$TROOT/list" ${JOBS:+-j "$JOBS"} ${ONLY:+--only "$ONLY"} & RUNNER=$!
wait "$RUNNER"; [ -s "$TROOT/total" ] || { rm -rf "$TROOT"; exit 2; }
read -r p f s RAN < "$TROOT/total"; PASSED=$((PASSED+p)); FAILED=$((FAILED+f)); SKIPPED=$((SKIPPED+s)); RUNNER=""

# a line of this run in the job log: every make_reader.py of the tests runs with OKUMA_NO_LOG=1 (also the ones with env -i);
# only this run's own folder is looked for, so another program writing the log at the same time does not count
n=$(/usr/bin/grep -cF "$TROOT/" "$K/gunluk.tsv" 2>/dev/null); n=${n:-0}
[ "$n" = 0 ] && pass "test runs write no line into the job log (gunluk.tsv)" || fail "the tests wrote $n lines into the job log (gunluk.tsv)"

# the Trash keeps where each thing came from: nothing of this run may be in it but the folders of the jobs that failed or were stopped with a page in them, and the level lists a test removed
r=$("$PY" "$K/tests/trash_test.py" "$TROOT" "$RAN" 2>&1); c=$?
could_not_run $c "$r" "what the run put into the Trash" || { [ $c = 0 ] && pass "the run put nothing into the Trash but the work of jobs that failed and removed level lists ($r)" || fail "the run put into the Trash: $r"; }

rm -rf "$TROOT" 2>/dev/null || { chmod -R u+w "$TROOT"; rm -rf "$TROOT"; }
echo; echo "Passed: $PASSED   Failed: $FAILED   Skipped: $SKIPPED"; [ "$FAILED" = 0 ]
