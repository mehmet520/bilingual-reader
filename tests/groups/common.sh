# common.sh - what every piece of test_all.sh uses: counting, running the worker, and what this Mac has (probed once, before the pieces)
. "$K/scripts/sdk.sh"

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
  if grep -q '"ok":true' <<<"$last"; then
    pass "$ok"
    grep -q '"leftOut"' <<<"$last" && info "left out in this browser: $(sed 's/.*"leftOut":\[\([^]]*\)\].*/\1/' <<<"$last" | cut -c1-300)"
    return 0
  fi
  grep -q '✗' <<<"$out" && out=${out%$'\n'*} || out=$(tail -c 1500 <<<"$out")     # it ended early: what it said last
  fail "$name: $out"
}

# -- temporary folders: in the piece's own (TMPDIR; macOS's mktemp -d does not look at it), deleted with drop, never put into the user's Trash
tmp_folder() { mktemp -d "$TMPDIR/XXXXXX"; }
drop() {
  local d
  for d in "$@"; do case "$d" in "$TMPDIR"/?*) rm -rf "$d";; *) echo "drop: not in this piece's temporary folder: $d" >&2;; esac; done
}

# -- the worker
B() { "$PY" "$K/make_reader.py" "$@"; }
J() { "$PY" -c 'import json,sys; d=json.loads(sys.argv[1]); print(d.get(sys.argv[2], ""))' "$1" "$2"; }      # one value of a JSON object
html_of() { echo "$1" | grep '"event": "file_done"' | "$PY" -c 'import json,sys; print(json.loads(sys.stdin.read())["html"])' 2>/dev/null; }   # of its events

# -- a Swift test program: swift_program <program> <source files…>. Not optimized and file by file on every core: the app's whole source in 9 s instead of 86
swift_program() {
  local out=$1 dir made; shift; dir=$(tmp_folder)
  (cd "$dir" && /usr/bin/swiftc -c -Onone -enable-batch-mode -j"$NCPU" -module-name "$(basename "$out")" -target arm64-apple-macos26.0 -sdk "$SDK11" "$@" \
    && /usr/bin/swiftc -target arm64-apple-macos26.0 -sdk "$SDK11" -o "$out" ./*.o) >"$dir/said" 2>&1
  made=$?; [ $made = 0 ] || fail "$(basename "$out") could not be built: $(grep -m 3 'error:' "$dir/said" || tail -c 500 "$dir/said")"
  drop "$dir"; return $made
}

# -- what this Mac has: a check asks with need_… or online; "no" counts it as skipped
online() { [ $OFFLINE = 0 ] && return 0; skip "--offline" "$1"; return 1; }
need_ocr() { [ -e "$MADE/ocr" ] && return 0; skip "no text recognition here" "$1"; return 1; }
# Mac voices (recorded audio with --audio mac): a runner may have no German or Turkish voice installed
# the worker records only with a high-quality voice (voice_catalog.py auto_mac); a basic voice listed by say does not count
has_voice() {
  local list; list=$("$PY" "$K/voice_catalog.py" list 2>&1)
  "$PY" -c 'import json,sys
try: voices = json.loads(sys.argv[2])
except ValueError: sys.exit(2)
sys.exit(0 if (voices.get(sys.argv[1]) or {}).get("auto_mac") else 1)' "${1%%_*}" "$list"
}
need_voice() {
  has_voice "$1"
  case $? in
    0) return 0;;
    1) skip "no high-quality ${1%%_*} Mac voice here" "$2";;
    *) fail "voice_catalog.py gave no list of voices, not tested: $2";;
  esac
  return 1
}
# The hidden browser of recorded audio (audio_texts.mjs): probed once on a tiny page by the piece probe_browser; when it can't open a page here the
# tests that need it are skipped with the browser's own message. Only GitHub's Mac may have a browser that can't; on any other Mac with Edge and Node.js that is a failure
probe_browser() {
  local d said
  have_edge && command -v node >/dev/null || { echo "no Microsoft Edge or no Node.js" > "$MADE/browser"; return 0; }
  d=$(tmp_folder); printf 'Ein Satz. Noch einer.\n' > "$d/p.txt"
  OKUMA_HEDEF="$d" B "$d/p.txt" >/dev/null 2>&1
  said=$(node "$OKUMA_READER/../../sesli-okuma-modulu/scripts/audio_texts.mjs" "$(find "$d" -name '*.html' | head -1)" 2>&1 | tail -1)
  printf '%s\n' "$said" > "$MADE/browser"; drop "$d"
  case "$said" in '{'*) ;; *) [ -n "${GITHUB_ACTIONS:-}" ] || fail "the hidden browser of recorded audio could not read a page here: ${said:0:300}";; esac
}
need_browser() {
  local said; said=$(cat "$MADE/browser")
  case "$said" in '{'*) return 0;; esac
  skip "the browser could not open a page here: ${said:0:90}" "$1"; return 1
}
# the engine of Safari: a small program built from vendor/sayfa-cekirdegi/tests/webkit_view.swift. Probed once on an empty page (piece probe_webkit); GitHub's Mac may
# not build or show it, then its tests are skipped with the reason; on any other Mac that is a failure
probe_webkit() {
  local said; printf '<!doctype html><title>x</title><p>Ein Satz.</p>\n' > "$T/p.html"
  said=$(ENGINE=webkit EDGE_LIMIT=90 node --input-type=module -e "
    import { browser } from '$K/vendor/sayfa-cekirdegi/tests/browser.mjs'
    const t = await (await browser()).tab('file://$T/p.html')
    console.log(await t.js('document.querySelector(\"p\").getBoundingClientRect().height>0?\"ok\":\"the page is not drawn\"')); process.exit(0)" 2>&1 | tail -1)
  printf '%s\n' "$said" > "$MADE/webkit"
  [ "$said" = ok ] || [ -n "${GITHUB_ACTIONS:-}" ] || fail "the engine of Safari could not show a page here (vendor/sayfa-cekirdegi/tests/webkit.mjs): ${said:0:300}"
}
need_webkit() {
  local said; [ -e "$MADE/webkit" ] || probe_webkit; said=$(cat "$MADE/webkit")
  [ "$said" = ok ] && return 0
  skip "the engine of Safari could not show a page here: ${said:0:90}" "$1"; return 1
}
have_edge() { [ -x "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge" ]; }
# the browsers of this piece (their profile lies in its TMPDIR); a shell that waits to sweep one is not counted
own_browsers() {
  /bin/ps -axo comm=,args= | /usr/bin/grep -F -- "--user-data-dir=$TMPDIR" | /usr/bin/grep -v -E '^(/usr)?(/bin/)?(sh|bash|zsh|grep) ' | wc -l | tr -d ' '
}

# Apple Vision on this machine: a drawn line must come back (a virtual Mac may have no text recognition). macOS prepares its recognition model now and then
# (44 to 400 s measured) and answers nothing meanwhile: the pieces that need it start when it answers. Only GitHub's virtual Mac may have no text recognition at all;
# elsewhere no answer is a failure, never a quiet skip
probe_ocr() {
  local t0=$SECONDS limit=540
  [ -z "${GITHUB_ACTIONS:-}" ] || limit=120
  swift "$K/tests/make_ocr_image.swift" "$T/ocr-probe.png" "Probe" "Der Hund läuft schnell über die Wiese." "Die Katze schläft." >/dev/null 2>&1
  "$K/bin/ocr" --sure $limit "$T/ocr-probe.png" > "$T/ocr-probe.txt" 2> "$T/ocr-probe.err"
  grep -q "Wiese" "$T/ocr-probe.txt" && : > "$MADE/ocr"
  [ $((SECONDS - t0)) -lt 20 ] || info "text recognition: macOS prepared its model for $((SECONDS - t0)) s"
  if [ ! -s "$T/ocr-probe.png" ]; then fail "the OCR probe image could not be drawn (tests/make_ocr_image.swift): the OCR tests are skipped"
  elif [ ! -e "$MADE/ocr" ] && [ -n "${GITHUB_ACTIONS:-}" ]; then info "Apple Vision gave no text on this machine: the OCR tests are skipped"
  elif [ ! -e "$MADE/ocr" ]; then fail "Apple Vision gave no text on this Mac, the OCR tests are skipped: $(cat "$T/ocr-probe.err")"; fi
}

parse_scripts() {
  local f bad=""
  # every page script of the skill parses (a syntax error stopped recorded audio without a clear message)
  for f in "$OKUMA_READER"/../assets/page/*.js "$OKUMA_READER"/../../sesli-okuma-modulu/scripts/*.mjs; do
    node --check "$f" 2>/dev/null || bad="$bad $(basename "$f")"     # a folder without one gives its pattern here, a file that is not there
  done
  [ -z "$bad" ] && pass "the page's scripts and the one that reads its texts for a recording parse (node --check)" || fail "syntax error in:$bad"
}

# -- before the pieces
build_helpers() {
  echo "0) helpers (built once, before the pieces)"
  # bin/ is not in the repository: the helpers are built here from their sources, as build_app.sh does (a clean checkout
  # had none, and every language-detection and OCR test failed for that reason)
  local sdk said; sdk="$(macos_sdk)"; mkdir -p "$K/bin"
  # a helper that is there from an earlier build does not stand for one that can no longer be built
  helper() { [ "$K/bin/$1" -nt "$2" ] || /usr/bin/swiftc -O -target arm64-apple-macos26.0 -sdk "$sdk" -o "$K/bin/$1" "$2"; }
  said=$( { helper apple-text "$K/apple_text.swift" && helper apple-model "$K/vendor/yapay-zeka-motorlari-modulu/scripts/apple_model.swift" \
    && bash "$K/scripts/build_ocr.sh"; } 2>&1 ) && [ -x "$K/bin/apple-text" ] && [ -x "$K/bin/apple-model" ] && [ -x "$K/bin/ocr" ] \
    && pass "helpers built from the repository (bin/apple-text, bin/apple-model, bin/ocr)" || fail "helpers could not be built (swiftc, SDK $sdk): $(tail -c 700 <<<"$said")"
}
