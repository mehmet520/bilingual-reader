# common.sh - what every group of test_all.sh uses: counting, running the worker, and what this Mac has (probed once, before the groups)

# -- counting. A check is one pass or one fail; what cannot run here is a skip with its reason, never a pass
pass() { PASSED=$((PASSED+1)); echo "  ✓ $1$(took)"; }
fail() { FAILED=$((FAILED+1)); echo "  ✗ $1$(took)"; annotate "$1"; }
# TEST_TIMES=1: each check also tells how long it took, the time since the check before it
took() {
  [ -n "${TEST_TIMES:-}" ] || return 0
  /usr/bin/perl -MTime::HiRes=time -e 'my $was = (Time::HiRes::stat($ARGV[0]))[9]; open(my $h, ">", $ARGV[0]); close $h; utime(undef, undef, $ARGV[0]); printf "  [%.1f s]", time - $was' "$T/last-check"
}
skip() { SKIPPED=$((SKIPPED+1)); echo "  · skipped ($1): $2"; }
info() { echo "  · $1"; }
# on GitHub a failed check also becomes an annotation of the run: it is shown on the run's page and can be read without signing in (the log cannot)
annotate() {
  [ -n "${GITHUB_ACTIONS:-}" ] || return 0
  local m="${1:0:900}"; m="${m//%/%25}"; m="${m//$'\n'/%0A}"; echo "::error title=Failed check::$m"
}
# a test program that could not run here ends with 77 (the exit status Automake uses for it) and its last line says why: counted as skipped; a caller that does
# not ask takes it for a failure, never for a pass. $1 its exit status, $2 its output, $3 what it would have tested
could_not_run() { [ "$1" = 77 ] || return 1; local w="${2##*$'\n'}"; skip "${w#skipped: }" "$3"; }
# a test of the page (node): its last line is {"ok": …}; the lines before it name each failed check with its sentence, what was expected and what came.
# page_test <what it shows when it passes> <its name when it fails> <command…>
page_test() {
  local ok=$1 name=$2 out last; shift 2
  out=$("$@" 2>&1); last=${out##*$'\n'}
  if grep -q '"ok":true' <<<"$last"; then pass "$ok"; return; fi
  grep -q '✗' <<<"$out" && out=${out%$'\n'*} || out=$(tail -c 1500 <<<"$out")     # it ended early: what it said last
  fail "$name: $out"
}

# -- a long test beside the others of its group: beside <name> <command…> starts it, after the ones started before it have ended; r=$(result_of <name>) waits for it
# and gives what it said and its exit status
BESIDE=""
beside() {
  local name=$1 before=$BESIDE; shift
  ( while [ -n "$before" ] && [ ! -e "$T/beside-$before.status" ]; do [ -d "$T" ] || exit; sleep 0.2; done
    "$@" > "$T/beside-$name.out" 2>&1; echo $? > "$T/beside-$name.part"; mv "$T/beside-$name.part" "$T/beside-$name.status" ) &
  BESIDE=$name
}
result_of() {
  while [ ! -e "$T/beside-$1.status" ]; do sleep 0.2; done
  cat "$T/beside-$1.out"; return "$(cat "$T/beside-$1.status")"
}

# -- temporary folders: in the group's own (TMPDIR; macOS's mktemp -d does not look at it), deleted with drop, never put into the user's Trash
tmp_folder() { mktemp -d "$TMPDIR/XXXXXX"; }
drop() {
  local d
  for d in "$@"; do case "$d" in "$TMPDIR"/?*) rm -rf "$d";; *) echo "drop: not in this group's temporary folder: $d" >&2;; esac; done
}

# -- the worker
B() { "$PY" "$K/make_reader.py" "$@"; }
J() { "$PY" -c 'import json,sys; d=json.loads(sys.argv[1]); print(d.get(sys.argv[2], ""))' "$1" "$2"; }      # one value of a JSON object
html_of() { echo "$1" | grep '"event": "file_done"' | "$PY" -c 'import json,sys; print(json.loads(sys.stdin.read())["html"])' 2>/dev/null; }   # of its events

# -- a Swift test program: swift_program <program> <source files…>. Not optimized and file by file on every core: the app's whole source in 9 s instead of 86
swift_program() {
  local out=$1 dir made; shift; dir=$(tmp_folder)
  (cd "$dir" && /usr/bin/swiftc -c -Onone -enable-batch-mode -j"$NCPU" -module-name "$(basename "$out")" -target arm64-apple-macos26.0 -sdk "$SDK11" "$@" \
    && /usr/bin/swiftc -target arm64-apple-macos26.0 -sdk "$SDK11" -o "$out" ./*.o) >/dev/null 2>&1
  made=$?; drop "$dir"; return $made
}

# -- what this Mac has: a check asks with need_… or online; "no" counts it as skipped
online() { [ $OFFLINE = 0 ] && return 0; skip "--offline" "$1"; return 1; }
need_ocr() { [ $OCR_OK = 1 ] && return 0; skip "no text recognition here" "$1"; return 1; }
# Mac voices (recorded audio with --audio mac): a runner may have no German or Turkish voice installed
# the worker records only with a high-quality voice (voice_catalog.py auto_mac); a basic voice listed by say does not count
need_voice() {
  "$PY" "$K/voice_catalog.py" list 2>/dev/null \
    | "$PY" -c 'import json,sys; sys.exit(0 if (json.load(sys.stdin).get(sys.argv[1]) or {}).get("auto_mac") else 1)' "${1%%_*}" && return 0
  skip "no high-quality ${1%%_*} Mac voice here" "$2"; return 1
}
# The hidden browser of recorded audio (audio_texts.mjs): probed once on a tiny page; when it can't open a page here the
# tests that need it are skipped with the browser's own message
BROWSER_OK=""
need_browser() {
  if [ -z "$BROWSER_OK" ]; then
    local d; d=$(tmp_folder); printf 'Ein Satz. Noch einer.\n' > "$d/p.txt"
    OKUMA_HEDEF="$d" B "$d/p.txt" >/dev/null 2>&1
    BROWSER_MSG=$(node "$OKUMA_READER/../../sesli-okuma-modulu/scripts/audio_texts.mjs" "$(find "$d" -name '*.html' | head -1)" 2>&1 | tail -1)
    case "$BROWSER_MSG" in '{'*) BROWSER_OK=1;; *) BROWSER_OK=0;; esac; drop "$d"
  fi
  [ "$BROWSER_OK" = 1 ] && return 0
  skip "the browser could not open a page here: ${BROWSER_MSG:0:90}" "$1"; return 1
}
have_edge() { [ -x "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge" ]; }
# the browsers of this group (their profile lies in its TMPDIR); a shell that waits to sweep one is not counted
own_browsers() {
  /bin/ps -axo comm=,args= | /usr/bin/grep -F -- "--user-data-dir=$TMPDIR" | /usr/bin/grep -v -E '^(/usr)?(/bin/)?(sh|bash|zsh|grep) ' | wc -l | tr -d ' '
}

# -- before the groups
build_helpers() {
  echo "0) helpers (built once, before the groups)"
  # bin/ is not in the repository: the helpers are built here from their sources, as build_app.sh does (a clean checkout
  # had none, and every language-detection and OCR test failed for that reason)
  local sdk f bad=""
  sdk="$(ls -d /Library/Developer/CommandLineTools/SDKs/MacOSX26.*.sdk 2>/dev/null | sort -V | tail -1)"; [ -n "$sdk" ] || sdk="$(xcrun --show-sdk-path)"
  mkdir -p "$K/bin"
  [ "$K/bin/apple-text" -nt "$K/apple_text.swift" ] \
    || /usr/bin/swiftc -O -target arm64-apple-macos26.0 -sdk "$sdk" -o "$K/bin/apple-text" "$K/apple_text.swift" 2>/dev/null
  [ "$K/bin/apple-model" -nt "$K/vendor/yapay-zeka-motorlari-modulu/scripts/apple_model.swift" ] \
    || /usr/bin/swiftc -O -target arm64-apple-macos26.0 -sdk "$sdk" -o "$K/bin/apple-model" "$K/vendor/yapay-zeka-motorlari-modulu/scripts/apple_model.swift" 2>/dev/null
  [ "$K/bin/ocr" -nt "$K/vendor/icerik-cikarma/ocr.swift" ] \
    || /usr/bin/swiftc -O -parse-as-library -target arm64-apple-macos26.0 -sdk "$sdk" -o "$K/bin/ocr" "$K/vendor/icerik-cikarma/ocr.swift" 2>/dev/null
  [ -x "$K/bin/apple-text" ] && [ -x "$K/bin/apple-model" ] && [ -x "$K/bin/ocr" ] \
    && pass "helpers built from the repository (bin/apple-text, bin/apple-model, bin/ocr)" || fail "helpers could not be built (swiftc, SDK $sdk)"
  probe_ocr
  # every page script of the skill parses (a syntax error stopped recorded audio without a clear message)
  for f in "$OKUMA_READER"/*.mjs "$OKUMA_READER"/../assets/page/*.js "$OKUMA_READER"/../../sesli-okuma-modulu/scripts/*.mjs; do
    [ ! -e "$f" ] || node --check "$f" 2>/dev/null || bad="$bad $(basename "$f")"
  done
  [ -z "$bad" ] && pass "the skill's .mjs scripts parse (node --check)" || fail "syntax error in:$bad"
}
# Apple Vision on this machine: a drawn line must come back (a virtual Mac may have no text recognition). macOS prepares its recognition model now and then
# (44 to 400 s measured) and answers nothing meanwhile: the groups start when it answers. Only GitHub's virtual Mac may have no text recognition at all;
# elsewhere no answer is a failure, never a quiet skip
probe_ocr() {
  local t0=$SECONDS limit=540
  [ -z "${GITHUB_ACTIONS:-}" ] || limit=120
  swift "$K/tests/make_ocr_image.swift" "$T/ocr-probe.png" "Probe" "Der Hund läuft schnell über die Wiese." "Die Katze schläft." >/dev/null 2>&1
  OCR_OK=0; "$K/bin/ocr" --sure $limit "$T/ocr-probe.png" > "$T/ocr-probe.txt" 2> "$T/ocr-probe.err"
  grep -q "Wiese" "$T/ocr-probe.txt" && OCR_OK=1
  [ $((SECONDS - t0)) -lt 20 ] || info "text recognition: macOS prepared its model for $((SECONDS - t0)) s"
  if [ ! -s "$T/ocr-probe.png" ]; then fail "the OCR probe image could not be drawn (tests/make_ocr_image.swift): the OCR tests are skipped"
  elif [ $OCR_OK = 0 ] && [ -n "${GITHUB_ACTIONS:-}" ]; then info "Apple Vision gave no text on this machine: the OCR tests are skipped"
  elif [ $OCR_OK = 0 ]; then fail "Apple Vision gave no text on this Mac, the OCR tests are skipped: $(cat "$T/ocr-probe.err")"; fi
}
