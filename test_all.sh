#!/bin/bash
# test_all.sh - tests of make_reader.py and the Bilingual Reader window (30.10.2026). Runs only in temporary directories;
# never touches the user's files or ~/Downloads: samples come from make_samples.sh, output goes to a temporary directory
# through OKUMA_HEDEF, OKUMA_SESSIZ=1 turns off notifications and Finder. Quick Action end to end: a temporary copy of the
# installed workflow (test environment added to its command) is run with automator; Automator does not pass environment
# variables to the shell action (measured 30.10.2026).
# Page tests run in a hidden Edge, each with its own throwaway profile and a port the browser picks itself
# (--remote-debugging-port=0, DevToolsActivePort); a browser of a group left running is counted as a failure.
# Usage: bash test_all.sh [--offline | --ci] [-j N | --serial] [--only group,group]     Exit 0 = all passed.
#   --offline: the tests that need the internet (Microsoft's voices, the first download of dmgbuild) are skipped and said so.
#   --ci: the same as --offline on a clean machine (GitHub runner). Whatever this Mac lacks (a program, a helper that can't
#   be built, Apple Vision giving no text) is printed as "skipped (reason)" and counted; nothing passes without running.
#   -j N: groups run side by side, N at a time (default 4, at most the number of cores); --serial = -j 1. Each group
#   writes into its own log; the logs are printed whole, in the order of GROUP_ORDER, then a summary with each group's time.
#   TEST_TIMES=1: each check also tells how long it took.
#   --only: only these groups (names in GROUP_ORDER), e.g. --only pages1,py.
#   Python: OKUMA_PYTHON (the GitHub runner sets it: .github/workflows/tests.yml), else the project's Python
#   ~/Agent-Works/00_Ortak/python3; never the python3 on the PATH (Homebrew moves it to a new version the tools folder's
#   compiled modules don't fit: lxml for 3.14 under 3.15, 20.12.2026).
# The groups stand in tests/groups/<group>.sh (g_<group>), what they share in tests/groups/common.sh, each test in a file of tests/.
# A group shares nothing with another (docs/development.md "Tests"): its own folder ($T), TMPDIR, output folder, translation
# cache, level-list folder and browser profiles; a check looks only at what its own group made, never at the machine's
# shared state (process names, a fixed port, a log that others write too).
set -uo pipefail
export PATH="/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin"
K="$(cd "$(dirname "$0")" && pwd)"; PASSED=0; FAILED=0; SKIPPED=0
export OKUMA_NO_LOG=1                                  # the tests never write into the job log
export OKUMA_READER="$K/vendor/bilingual-reader/scripts"   # the page builder: vendor/, not ~/.agent-skills
PY="${OKUMA_PYTHON:-$HOME/Agent-Works/00_Ortak/python3}"   # the project's Python (the runner's in CI)
[ -x "$PY" ] || { echo "No Python: set OKUMA_PYTHON or create ~/Agent-Works/00_Ortak/python3"; exit 2; }
export OKUMA_PYTHON="$PY"                             # the tests and helpers it starts use the same one
GROUP_ORDER="formats misc pipeline pages1 pages2 app py"
# longest first, so that the last group to start is a short one (times of 28.12.2026; see docs/development.md)
LAUNCH_ORDER="app py pages2 formats pages1 pipeline misc"
OFFLINE=0; NCPU=$(sysctl -n hw.ncpu 2>/dev/null || echo 4); JOBS=$(( NCPU < 4 ? NCPU : 4 )); ONLY=""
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
case "$JOBS" in ''|*[!0-9]*|0) echo "-j needs a number of 1 or more"; exit 2;; esac
if [ -n "$ONLY" ]; then
  for g in ${ONLY//,/ }; do case " $GROUP_ORDER " in *" $g "*) ;; *) echo "unknown group: $g (groups: $GROUP_ORDER)"; exit 2;; esac; done
fi
# a short path: TMPDIR of a group lies in it and the browser's socket path must stay under 104 characters
TROOT="$(mktemp -d /tmp/br-tests.XXXXXX)"; T="$TROOT"
export OKUMA_SESSIZ=1 OKUMA_UI_LANG=en                 # English messages, whatever the Mac or app language
export OKUMA_LAYOUT=folder                             # most checks read the Markdown next to the page; "file" is tested on its own
. "$K/tests/groups/common.sh"
for g in $GROUP_ORDER; do . "$K/tests/groups/$g.sh"; done
# stopped from outside (Ctrl C, SIGTERM): the groups, the programs they started (their command line holds this run's folder) and the folder go too
stopped() {
  trap - INT TERM HUP
  kill $(jobs -p) 2>/dev/null; /usr/bin/pkill -KILL -f -- "$TROOT/"; chmod -R u+w "$TROOT"; rm -rf "$TROOT"; exit 130
}
trap stopped INT TERM HUP

: > "$T/last-check"
build_helpers

# ---------------------------------------------------------------------------------------------------------------------------
# Running the groups. A group runs in a subshell with its own folder ($T), TMPDIR, output folder, translation cache and
# level-list folder; its output goes into $TROOT/<group>.log, its counts and time into $TROOT/<group>.counts.
run_group() {
  local name=$1
  (
    T="$TROOT/$name"; mkdir -p "$T/tmp"; : > "$T/last-check"
    export TMPDIR="$T/tmp" OKUMA_HEDEF="$T/out" WORD_LEVELS_DIR="$T/word-levels" OKUMA_CACHE="$T/cache.sqlite"
    PASSED=0; FAILED=0; SKIPPED=0; t0=$(date +%s)
    "g_$name"
    # a browser this group started and did not close (a sweeper shell of audio_texts.mjs may still wait: it is not counted)
    for _ in $(seq 20); do [ "$(own_browsers)" = 0 ] && break; sleep 0.5; done
    n=$(own_browsers); [ "$n" = 0 ] || fail "group $name left $n browser processes running (stopped now)"
    /usr/bin/pkill -KILL -f -- "$TMPDIR/" 2>/dev/null     # only processes whose command line holds this group's folder
    echo "$PASSED $FAILED $SKIPPED $(( $(date +%s) - t0 ))" > "$TROOT/$name.counts"
  ) > "$TROOT/$name.log" 2>&1
}

# one after another: in the order of the log, so each group is printed as soon as it ends
[ "$JOBS" = 1 ] && LAUNCH_ORDER="$GROUP_ORDER"
RUN=""; for g in $LAUNCH_ORDER; do [ -z "$ONLY" ] || case ",$ONLY," in *",$g,"*) ;; *) continue;; esac; RUN="$RUN $g"; done
SHOW=""; for g in $GROUP_ORDER; do case " $RUN " in *" $g "*) SHOW="$SHOW $g";; esac; done
NRUN=$(echo $RUN | wc -w | tr -d ' ')
[ "$JOBS" -gt "$NRUN" ] && JOBS=$NRUN
echo; echo "Groups:$SHOW ($([ "$JOBS" = 1 ] && echo "one after another" || echo "$JOBS side by side"))"
W0=$(date +%s); PIDS=""
started() { case " $PIDS " in *" $1="*) return 0;; esac; return 1; }
pid_of() { local x; for x in $PIDS; do [ "${x%%=*}" = "$1" ] && echo "${x#*=}"; done; }
# the logs, whole and in GROUP_ORDER: a group is printed once it and every group before it have ended
SHOWN=""
print_ready() {
  local g p
  for g in $SHOW; do
    case " $SHOWN " in *" $g "*) continue;; esac
    started "$g" || return 0
    p=$(pid_of "$g"); jobs -rp | grep -qx "$p" && return 0
    wait "$p" 2>/dev/null; cat "$TROOT/$g.log"; SHOWN="$SHOWN $g"
  done
}
for g in $RUN; do
  while [ "$(jobs -rp | wc -l | tr -d ' ')" -ge "$JOBS" ]; do print_ready; sleep 0.5; done
  run_group "$g" & PIDS="$PIDS $g=$!"
done
while [ "$(echo $SHOWN | wc -w | tr -d ' ')" -lt "$NRUN" ]; do print_ready; sleep 0.5; done
WALL=$(( $(date +%s) - W0 ))

# a line of this run in the job log: every make_reader.py of the tests runs with OKUMA_NO_LOG=1 (also the ones with env -i);
# only this run's own folder is looked for, so another program writing the log at the same time does not count
n=$(/usr/bin/grep -cF "$TROOT/" "$K/gunluk.tsv" 2>/dev/null); n=${n:-0}
[ "$n" = 0 ] && pass "test runs write no line into the job log (gunluk.tsv)" || fail "the tests wrote $n lines into the job log (gunluk.tsv)"

# the Trash keeps where each thing came from: nothing of this run may be in it but the folders of the jobs that failed or were stopped with a page in them
r=$("$PY" "$K/tests/trash_test.py" "$TROOT" "$RUN" 2>&1); c=$?
could_not_run $c "$r" "what the run put into the Trash" || { [ $c = 0 ] && pass "the run put nothing into the Trash but the work of jobs that failed ($r)" || fail "the run put into the Trash: $r"; }

echo; echo "Group       passed  failed  skipped   time"
SUM=0
for g in $SHOW; do
  if [ -s "$TROOT/$g.counts" ]; then
    read -r p f s t < "$TROOT/$g.counts"
  else
    p=0; f=1; s=0; t=0; echo "  ✗ group $g ended without its counts (it stopped early; its log is above)"; annotate "group $g ended without its counts"
  fi
  PASSED=$((PASSED+p)); FAILED=$((FAILED+f)); SKIPPED=$((SKIPPED+s)); SUM=$((SUM+t))
  printf '%-10s %7d %7d %8d %5d s\n' "$g" "$p" "$f" "$s" "$t"
done
printf 'Time: %d s (%d:%02d), the groups one after another %d s; %s\n' "$WALL" $((WALL/60)) $((WALL%60)) "$SUM" \
  "$([ "$JOBS" = 1 ] && echo "--serial" || echo "-j $JOBS")"
rm -rf "$TROOT" 2>/dev/null || { chmod -R u+w "$TROOT"; rm -rf "$TROOT"; }
echo; echo "Passed: $PASSED   Failed: $FAILED   Skipped: $SKIPPED"; [ "$FAILED" = 0 ]
