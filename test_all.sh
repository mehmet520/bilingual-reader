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
#   --only: only these groups (names in GROUP_ORDER), e.g. --only pages1,py.
#   Python: OKUMA_PYTHON (the GitHub runner sets it: .github/workflows/tests.yml), else the project's Python
#   ~/Agent-Works/00_Ortak/python3; never the python3 on the PATH (Homebrew moves it to a new version the tools folder's
#   compiled modules don't fit: lxml for 3.14 under 3.15, 20.12.2026).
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
online() { [ $OFFLINE = 0 ] && return 0; skip "--offline" "$1"; return 1; }
pass() { PASSED=$((PASSED+1)); echo "  ✓ $1"; }; fail() { FAILED=$((FAILED+1)); echo "  ✗ $1"; annotate "$1"; }; info() { echo "  · $1"; }
# on GitHub a failed check also becomes an annotation of the run: it is shown on the run's page and can be read without signing in (the log cannot)
annotate() { [ -n "${GITHUB_ACTIONS:-}" ] || return 0; local m="${1:0:900}"; m="${m//%/%25}"; m="${m//$'\n'/%0A}"; echo "::error title=Failed check::$m"; }
skip() { SKIPPED=$((SKIPPED+1)); echo "  · skipped ($1): $2"; }
# a test program that could not run here ends with 77 (the exit status Automake uses for it) and its last line says why: counted as skipped; a caller that does
# not ask takes it for a failure, never for a pass. $1 its exit status, $2 its output, $3 what it would have tested
could_not_run() { [ "$1" = 77 ] || return 1; local w="${2##*$'\n'}"; skip "${w#skipped: }" "$3"; }
export OKUMA_SESSIZ=1 OKUMA_UI_LANG=en                 # English messages, whatever the Mac or app language
export OKUMA_LAYOUT=folder                             # most checks read the Markdown next to the page; "file" is tested on its own
B() { "$PY" "$K/make_reader.py" "$@"; }
J() { "$PY" -c 'import json,sys; d=json.loads(sys.argv[1]); print(d.get(sys.argv[2], ""))' "$1" "$2"; }
# the browsers of this group (their profile lies in its TMPDIR); a shell that waits to sweep one is not counted
own_browsers() { /bin/ps -axo comm=,args= | /usr/bin/grep -F -- "--user-data-dir=$TMPDIR" | /usr/bin/grep -v -E '^(/usr)?(/bin/)?(sh|bash|zsh|grep) ' | wc -l | tr -d ' '; }

echo "0) helpers (built once, before the groups)"
# bin/ is not in the repository: the two helpers are built here from their sources, as build_app.sh does (a clean checkout
# had none, and every language-detection and OCR test failed for that reason)
SDK0="$(ls -d /Library/Developer/CommandLineTools/SDKs/MacOSX26.*.sdk 2>/dev/null | sort -V | tail -1)"; [ -n "$SDK0" ] || SDK0="$(xcrun --show-sdk-path)"
mkdir -p "$K/bin"
[ "$K/bin/apple-text" -nt "$K/apple_text.swift" ] || /usr/bin/swiftc -O -target arm64-apple-macos26.0 -sdk "$SDK0" -o "$K/bin/apple-text" "$K/apple_text.swift" 2>/dev/null
[ "$K/bin/ocr" -nt "$K/vendor/icerik-cikarma/ocr.swift" ] || /usr/bin/swiftc -O -parse-as-library -target arm64-apple-macos26.0 -sdk "$SDK0" -o "$K/bin/ocr" "$K/vendor/icerik-cikarma/ocr.swift" 2>/dev/null
[ -x "$K/bin/apple-text" ] && [ -x "$K/bin/ocr" ] && pass "helpers built from the repository (bin/apple-text, bin/ocr)" || fail "helpers could not be built (swiftc, SDK $SDK0)"
# Apple Vision on this machine: a drawn line must come back (a virtual Mac may have no text recognition)
swift "$K/tests/make_ocr_image.swift" "$T/ocr-probe.png" "Probe" "Der Hund läuft schnell über die Wiese." "Die Katze schläft." >/dev/null 2>&1
# A freshly built program waits here while macOS prepares its recognition model (44 to 400 s measured): the groups start when it answers. Only GitHub's
# virtual Mac may have no text recognition at all; elsewhere no answer is a failure, never a quiet skip
OCR_OK=0; OCR_T0=$SECONDS; "$K/bin/ocr" --sure "$([ -n "${GITHUB_ACTIONS:-}" ] && echo 120 || echo 540)" "$T/ocr-probe.png" > "$T/ocr-probe.txt" 2> "$T/ocr-probe.err"
grep -q "Wiese" "$T/ocr-probe.txt" && OCR_OK=1; [ $((SECONDS - OCR_T0)) -lt 20 ] || info "text recognition: macOS prepared its model for $((SECONDS - OCR_T0)) s"
if [ ! -s "$T/ocr-probe.png" ]; then fail "the OCR probe image could not be drawn (tests/make_ocr_image.swift): the OCR tests are skipped"
elif [ $OCR_OK = 0 ] && [ -n "${GITHUB_ACTIONS:-}" ]; then info "Apple Vision gave no text on this machine: the OCR tests are skipped"
elif [ $OCR_OK = 0 ]; then fail "Apple Vision gave no text on this Mac, the OCR tests are skipped: $(cat "$T/ocr-probe.err")"; fi
# every page script of the skill parses (a syntax error stopped recorded audio without a clear message)
bad=""; for f in "$OKUMA_READER"/*.mjs; do node --check "$f" 2>/dev/null || bad="$bad $(basename "$f")"; done
[ -z "$bad" ] && pass "the skill's .mjs scripts parse (node --check)" || fail "syntax error in:$bad"
# Mac voices (recorded audio with --audio mac): a runner may have no German or Turkish voice installed
# the worker records only with a high-quality voice (voice_catalog.py auto_mac); a basic voice listed by say does not count
need_voice() { "$PY" "$K/voice_catalog.py" list 2>/dev/null | "$PY" -c 'import json,sys; sys.exit(0 if (json.load(sys.stdin).get(sys.argv[1]) or {}).get("auto_mac") else 1)' "${1%%_*}" && return 0
  skip "no high-quality ${1%%_*} Mac voice here" "$2"; return 1; }
# The hidden browser of recorded audio (audio_texts.mjs): probed once on a tiny page; when it can't open a page here the
# tests that need it are skipped with the browser's own message
BROWSER_OK=""
need_browser() {
  if [ -z "$BROWSER_OK" ]; then
    local d; d=$(mktemp -d); printf 'Ein Satz. Noch einer.\n' > "$d/p.txt"
    OKUMA_HEDEF="$d" "$PY" "$K/make_reader.py" "$d/p.txt" >/dev/null 2>&1
    BROWSER_MSG=$(node "$OKUMA_READER/audio_texts.mjs" "$(find "$d" -name '*.html' | head -1)" 2>&1 | tail -1)
    case "$BROWSER_MSG" in '{'*) BROWSER_OK=1;; *) BROWSER_OK=0;; esac; /usr/bin/trash "$d"
  fi
  [ "$BROWSER_OK" = 1 ] && return 0; skip "the browser could not open a page here: ${BROWSER_MSG:0:90}" "$1"; return 1
}
need_ocr() { [ $OCR_OK = 1 ] && return 0; skip "no text recognition here" "$1"; return 1; }

g_formats() {
bash "$K/make_samples.sh" "$T/o" >/dev/null 2>&1
# the two PDFs need typst and Ghostscript; without them their tests are skipped, the others run
PDFS="metin.pdf taranmis.pdf"; [ -s "$T/o/metin.pdf" ] && [ -s "$T/o/taranmis.pdf" ] || { PDFS=""; info "typst or Ghostscript missing: no sample PDFs, their tests are skipped"; }
need_pdf() { [ -n "$PDFS" ] && return 0; skip "no sample PDFs (typst, Ghostscript)" "$1"; return 1; }
SRCS="kaynak.md notlar.md belge.docx mektup.txt dias.txt $PDFS"
n=$(ls "$T/o" | grep -cE '\.(md|txt|docx|pdf)$'); [ "$n" = $(echo $SRCS | wc -w | tr -d ' ') ] && pass "$n sample files made" || fail "number of samples $n"
H0=$(cd "$T/o" && /sbin/md5 -q $SRCS | /sbin/md5 -q)

r=$("$PY" - "$OKUMA_READER" <<'PY'
import sys; sys.path.insert(0, sys.argv[1]); import reader_page as R
a = R.inline('[l](https://x.invalid/"onpointerenter="alert(1))')
b = R.inline('[a](javascript:alert(1)) [m](mailto:a@b.c) [r](notes/x.html) [h](#top) [g: (javascript:x)]')
ok = 'onpointerenter="' not in a and '&quot;onpointerenter=&quot;' in a and 'href="javascript' not in b \
     and 'href="mailto:a@b.c"' in b and 'href="notes/x.html"' in b and 'href="#top"' in b and ">a<" not in b
print("ok" if ok else a + " | " + b)
PY
)
[ "$r" = ok ] && pass "links: a quote can't leave the href, javascript: becomes plain text; http, mailto, # and relative stay" || fail "links: $r"
r=$("$PY" -c 'import sys; sys.path.insert(0, sys.argv[1]); import punctuate as P; print(P.transfer("o yıl once geldi", "O yil önce geldi.", "tr")[0])' "$K")
[ "$r" = "O yıl once geldi." ] && pass "punctuation keeps the caption's letters (yıl, once), takes the capital and the full stop" || fail "punctuation: $r"
r=$("$PY" - "$K" <<'PY'
import json, sys; sys.path.insert(0, sys.argv[1]); import components as C
C.P.program = lambda n: None                        # no Homebrew: the installer path
C.get = lambda url: json.dumps({"assets": [{"name": "Homebrew-4.9.pkg", "browser_download_url": "https://x.invalid/h.pkg"}]}).encode()
try:
    C.install_poppler(); print("installed without a checksum")
except RuntimeError as e:
    ok1 = "no checksum" in str(e)
import tempfile, os
f = os.path.join(tempfile.mkdtemp(), "fake.pkg"); open(f, "wb").write(b"not a pkg")
try:
    C.check_pkg(f); print("unsigned package accepted")
except RuntimeError:
    print("ok" if ok1 else "digest")
PY
)
[ "$r" = ok ] && pass "Homebrew installer: no checksum or no Homebrew signature, not opened" || fail "Homebrew installer: $r"
r=$(READER_UI_LANG=de "$PY" -c 'import sys; sys.path.insert(0, sys.argv[1]); import youtube_source as Y; print(Y._("this video has no %s captions") % "tr")' "$K")
[ "$r" = "dieses Video hat keine Untertitel auf tr" ] && pass "YouTube: the no-captions message in the interface language" || fail "captions message: $r"
echo "1) every format: reading file, source text, language"
expected_lang() { case "$1" in kaynak.md|belge.docx) echo de;; notlar.md) echo tr;; mektup.txt) echo en;; dias.txt) echo es;; *.pdf) echo nl;; esac; }   # bash 3.2: no associative arrays
for f in $SRCS; do
  [ "$f" = taranmis.pdf ] && ! need_ocr "taranmis.pdf → taranmis.html" && continue
  out=$(B --json "$T/o/$f"); h=$(J "$out" html); d=$(J "$out" dil); k=$(J "$out" klasor)
  if [ -s "$h" ] && [ -s "$k/meta.json" ] && [ -s "$k/$d.md" ] && [ "$d" = "$(expected_lang "$f")" ]; then pass "$f → $(basename "$h") ($d)"; else fail "$f: $out"; fi
done
O="$T/out"

echo "2) structure"
grep -q '"title": "Bewerbung und Alltag"' "$O/belge/meta.json" && pass "docx: Title style became the document title" || fail "docx title"
grep -q '^## Erstes Kapitel' "$O/belge/de.md" && grep -q '^### Unterabschnitt' "$O/belge/de.md" && pass "docx: Heading 1 → text (##), Heading 2 → subheading (###)" || fail "docx heading levels"
grep -q '^- Alpha · 1' "$O/belge/de.md" && ! grep -q '|' "$O/belge/de.md" && pass "docx: table rows became list lines" || fail "docx table"
grep -q '^```' "$O/belge/de.md" && grep -q '^code bleibt so' "$O/belge/de.md" && pass "docx: code block kept" || fail "docx code block"
grep -q 'und kursive Wörter' "$O/kaynak/de.md" && ! grep -q '^title:' "$O/kaynak/de.md" && pass "md: YAML front matter became the title, *italic* became plain" || fail "md front matter / italic"
grep -q '"title": "Toplantı notları"' "$O/notlar/meta.json" && grep -q '^## Kararlar' "$O/notlar/tr.md" && ! grep -q '^# ' "$O/notlar/tr.md" && pass "md: a single # became the document title, ## kept" || fail "md single heading"
grep -q 'çğıöşü ÇĞİÖŞÜ' "$O/notlar/notlar.html" && pass "Turkish letters on the page" || fail "Turkish letters"
p=$(grep -c . "$O/dias/es.md"); [ "$p" = 3 ] && pass "txt without blank lines: every line a paragraph (3)" || fail "txt line paragraphs: $p"
grep -c '<p data-p' "$O/mektup/mektup.html" | grep -qx 4 && pass "txt with line breaks: 4 paragraphs (lines joined)" || fail "txt paragraphs: $(grep -c '<p data-p' "$O/mektup/mektup.html")"
if need_pdf "pdf structure (text layer, OCR)"; then
grep -q '^## Tweede deel' "$O/metin/nl.md" && [ "$(grep -c . "$O/metin/nl.md")" = 6 ] && pass "pdf text layer: 2 headings + 4 paragraphs, no merge at the page break" || fail "pdf paragraphs: $(grep -c . "$O/metin/nl.md")"
if need_ocr "scanned pdf: word count, blocks, pages"; then
w1=$(wc -w < "$O/metin/nl.md"); w2=$(wc -w < "$O/taranmis/nl.md")
[ "$w1" -gt 50 ] && [ $((w2 * 100 / w1)) -ge 95 ] && [ $((w2 * 100 / w1)) -le 105 ] && pass "scanned pdf (OCR): word count 95–105% of the text PDF ($w2 / $w1)" || fail "OCR word count $w2 / $w1"
[ "$(grep -c . "$O/taranmis/nl.md")" = 6 ] && pass "scanned pdf: 6 blocks (OCR lines joined into paragraphs)" || fail "scanned pdf blocks: $(grep -c . "$O/taranmis/nl.md")"
r=$("$PY" "$K/tests/ocr_failure_test.py" "$K" "$T/o/taranmis.pdf" 2>&1) && pass "text recognition without an answer: tried again in a new process; a page it cannot read, incomplete lines and a whole file are told, an empty page is not ($r)" || fail "text recognition without an answer: $r"
out=$(B --json "$T/o/taranmis.pdf"); [ "$(J "$out" ocr_sayfa)" = 2 ] && pass "scanned pdf: 2 pages by OCR" || fail "OCR page count: $out"
fi; fi
grep -Eq '(<span>)?Source file:(</span>)? notlar\.md' "$O/notlar/notlar.html" && pass "source file name in the footer" || fail "footer"
# in the text only: the page's scripts hold {{…}} placeholders of their own (the AI bridge's answer file template)
! sed -n '/<main /,/<\/main>/p' "$O/kaynak/kaynak.html" | grep -q '{{' && ! grep -q 'class="gl"' "$O/kaynak/kaynak.html" && pass "no term equivalents added (text as is)" || fail "term equivalents added"

echo "3) no overwriting, source untouched"
out=$(B --json "$T/o/notlar.md"); [ "$(basename "$(J "$out" klasor)")" = "notlar-2" ] && [ -s "$O/notlar/notlar.html" ] && pass "second run goes to notlar-2/" || fail "name clash: $out"
H1=$(cd "$T/o" && /sbin/md5 -q $SRCS | /sbin/md5 -q)
[ "$H0" = "$H1" ] && pass "source files unchanged (md5)" || fail "a source file changed"

echo "3b) default output place: the source folder, Downloads if not writable (user decision 31.10.2026)"
mkdir -p "$T/src" "$T/ro" "$T/home/Downloads"; cp "$T/o/kaynak.md" "$T/src/"; cp "$T/o/notlar.md" "$T/ro/"; chmod 555 "$T/ro"
env -u OKUMA_HEDEF OKUMA_YEDEK="$T/home/Downloads" "$PY" "$K/make_reader.py" "$T/src/kaynak.md" >/dev/null 2>&1
[ -s "$T/src/kaynak/kaynak.html" ] && [ -s "$T/src/kaynak/meta.json" ] && pass "output in the source file's folder (src/kaynak/)" || fail "not written to the source folder"
env -u OKUMA_HEDEF OKUMA_YEDEK="$T/home/Downloads" "$PY" "$K/make_reader.py" "$T/ro/notlar.md" >/dev/null 2>&1
[ -s "$T/home/Downloads/notlar/notlar.html" ] && [ ! -e "$T/ro/notlar" ] && pass "unwritable folder: fell back to Downloads" || fail "read-only folder: no fallback to Downloads"
chmod 755 "$T/ro"
# A language file of an earlier reading file (src/kaynak/de.md next to its meta.json): named after that reading file
env -u OKUMA_HEDEF "$PY" "$K/make_reader.py" "$T/src/kaynak/de.md" >/dev/null 2>&1
[ -s "$T/src/kaynak/kaynak/kaynak.html" ] && [ ! -e "$T/src/kaynak/de" ] && pass "a language file (de.md) of a reading file is named after it (kaynak/kaynak.html, not de/de.html)" || fail "language file named after itself: $(ls "$T/src/kaynak")"

echo "4) errors"
echo x > "$T/o/z.xyz"; out=$(B "$T/o/z.xyz"); [ $? = 1 ] && echo "$out" | grep -q "is not supported" && pass "unsupported type: error, exit 1" || fail "unsupported type: $out"
printf '\n\n  \n' > "$T/o/bos.txt"; out=$(B "$T/o/bos.txt"); echo "$out" | grep -q "no text to read in the file" && [ ! -e "$O/bos" ] && pass "empty file: 'no text to read', no folder created" || fail "empty file: $out"
r_de=$(B --ui-lang de "$T/o/bos.txt"); r_tr=$(B --ui-lang tr "$T/o/bos.txt"); r_env=$(OKUMA_UI_LANG=de B "$T/o/bos.txt")
grep -q "^FEHLER .*: in der Datei wurde kein lesbarer Text gefunden$" <<<"$r_de" && grep -q "^HATA .*: dosyada okunacak metin bulunamadı$" <<<"$r_tr" \
  && grep -q "^ERROR .*: no text to read in the file$" <<<"$out" && grep -q "^FEHLER " <<<"$r_env" \
  && pass "message language: --ui-lang de and tr, OKUMA_UI_LANG=de, English when forced" || fail "message language: $r_de | $r_tr | $out | $r_env"
"$PY" - "$K" <<'PY' && pass "every message of make_reader.py has German and Turkish in messages.json, with the same placeholders" || fail "messages.json incomplete"
import json, re, sys
k = sys.argv[1]; src = open(k + "/make_reader.py", encoding="utf-8").read(); msgs = json.load(open(k + "/messages.json", encoding="utf-8"))
used = set(re.findall(r'\b_\("((?:[^"\\]|\\.)*)"\)', src))
ph = lambda t: sorted(re.findall(r"%[sd]", t))
bad = [m for m in used if m not in msgs or any(not msgs[m].get(l) or ph(msgs[m][l]) != ph(m) for l in ("de", "tr"))]
print("\n".join(bad)); sys.exit(0 if used and not bad else 1)
PY
/usr/bin/sips -s format pdf "$K/make_samples.sh" --out "$T/o/x.pdf" >/dev/null 2>&1 || cp /dev/null "$T/o/x.pdf"
out=$(B "$T/o/x.pdf"); [ $? = 1 ] && pass "broken PDF: error, exit 1 ($(echo "$out" | cut -c1-60)…)" || fail "broken PDF: $out"
out=$(B "$T/o/notlar.md" "$T/o/z.xyz"); [ $? = 1 ] && [ -s "$O/notlar-3/notlar-3.html" ] && pass "several files: one fails, the other is still made" || fail "several files: $out"
printf 'Merhaba d\xfcnya, bu bir Windows-1252 metnidir ve T\xfcrk\xe7e harfleri vard\xfdr.\n' > "$T/o/eski.txt"
B "$T/o/eski.txt" >/dev/null && [ -s "$O/eski/eski.html" ] && pass "non-UTF-8 txt (cp1252) read" || fail "cp1252 txt"

SK="$K/vendor/bilingual-reader/scripts"        # the repository's own copy: the tests run without ~/.agent-skills
"$PY" - "$SK" <<'PY' && pass "every message of the bilingual-reader skill has German and Turkish in its messages.json" || fail "skill messages.json incomplete"
import ast, json, pathlib, re, sys
d = pathlib.Path(sys.argv[1]); msgs = json.loads((d / "messages.json").read_text(encoding="utf-8")); used = set()
for f in list(d.glob("*.py")) + list(d.glob("collection/*.py")):
    for n in ast.walk(ast.parse(f.read_text(encoding="utf-8"))):     # AST: joins implicitly concatenated strings
        if isinstance(n, ast.Call) and getattr(n.func, "id", None) == "msg" and n.args and isinstance(n.args[0], ast.Constant):
            used.add(n.args[0].value)
for f in d.glob("*.mjs"):
    used |= set(re.findall(r"\bmsg\('((?:[^'\\]|\\.)*)'\)", f.read_text(encoding="utf-8")))
ph = lambda t: sorted(re.findall(r"%[sd]|%\.\d+f", t))
bad = [m for m in used if m not in msgs or any(not msgs[m].get(l) or ph(msgs[m][l]) != ph(m) for l in ("de", "tr"))]
print("\n".join(bad)); sys.exit(0 if used and not bad else 1)
PY
printf '<!doctype html><title>x</title><p>x</p>\n' > "$T/noaudio.html"
r_de=$(READER_UI_LANG=de "$PY" "$SK/strip_audio.py" "$T/noaudio.html"); r_en=$(env -u READER_UI_LANG "$PY" "$SK/strip_audio.py" "$T/noaudio.html")
[[ "$r_de" == *"keine aufgenommene Audiospur, Datei unverändert."* && "$r_en" == *"no recorded audio, file unchanged."* ]] \
  && pass "skill message: German with READER_UI_LANG=de, English by default" || fail "skill message language: $r_de | $r_en"
mkdir -p "$T/k81/fake"; printf 'import os, sys\nif __name__ == "__main__":\n    print(os.environ.get("READER_UI_LANG", "-"), file=sys.stderr); sys.exit(1)\n' > "$T/k81/fake/build_reader.py"
printf '# Baslik\n\nBir iki uc dort bes alti.\n' > "$T/k81/deneme.md"
"$PY" - "$K" "$T/k81" <<'PY' && pass "make_reader.py gives the skill its message language (READER_UI_LANG=tr)" || fail "READER_UI_LANG not passed"
import os, sys
sys.path[:0] = [sys.argv[1], os.environ["OKUMA_READER"]]; import make_reader as M
M.READER, M.UI_LANG = os.path.join(sys.argv[2], "fake"), "tr"
try:
    M.make_reading_file(os.path.join(sys.argv[2], "deneme.md"), os.path.join(sys.argv[2], "out")); sys.exit(1)
except RuntimeError as e:
    sys.exit(0 if str(e) == "build_reader.py: tr" else print(e) or 1)
PY

echo "4b) missing components (OKUMA_HIDE_TOOLS acts as if they were missing)"
export OKUMA_TOOLS="$T/no-tools"                # an empty tools folder: hidden components stay hidden
r=$(OKUMA_HIDE_TOOLS=pandoc B "$T/o/belge.docx" --events); r2='{"event": "missing", "component": "poppler"}'
need_pdf "missing Poppler" && r2=$(OKUMA_HIDE_TOOLS=poppler B "$T/o/metin.pdf" --events)
grep -q '{"event": "missing", "component": "pandoc"}' <<<"$r" && grep -q '{"event": "missing", "component": "poppler"}' <<<"$r2" \
  && grep -q 'pandoc is missing (needed for .docx files). Install it in Settings > Components.' <<<"$r" \
  && pass "missing pandoc and Poppler: a \"missing\" event for the window, the error names Components" || fail "missing event: $r | $r2"
r=$(OKUMA_HIDE_TOOLS=node,browser B "$T/o/mektup.txt" --hedef "$T/m1" --langs de --engine mock --fallback none --audio mac --events)
grep -q '"component": "node"' <<<"$r" && grep -q '"component": "browser"' <<<"$r" && [ ! -e "$T/m1/mektup/mektup.html" ] \
  && pass "recorded audio without Node.js and a browser: the window is asked first (two events, no file yet)" || fail "audio missing: $r"
r=$(OKUMA_HIDE_TOOLS=node B "$T/o/mektup.txt" --hedef "$T/m2" --langs de --engine mock --fallback none --audio mac)
[ -s "$T/m2/mektup/mektup.html" ] && ! grep -q 'id="aud-' "$T/m2/mektup/mektup.html" \
  && pass "without the window (Quick Action): the reading file is made without recorded audio" || fail "no-window fallback: $r"
r=$(OKUMA_HIDE_TOOLS=yt-dlp "$PY" "$K/youtube_source.py" info "https://youtu.be/jNQXAC9IVRw")
[ "$r" = '{"error": "yt-dlp is missing", "missing": "yt-dlp"}' ] && pass "YouTube without yt-dlp: no silent install, the window is told" || fail "yt-dlp: $r"
r=$(OKUMA_HIDE_TOOLS=pandoc,poppler,node,yt-dlp,edge-tts,browser "$PY" "$K/components.py" status); r_all=$("$PY" "$K/components.py" status)
"$PY" -c 'import json,sys; a=json.loads(sys.argv[1]); b=json.loads(sys.argv[2]); c=("pandoc","poppler","yt-dlp","edge-tts","node","browser"); sys.exit(0 if all(a[x] is None for x in c) and all(b[x] for x in c) else 1)' "$r" "$r_all" \
  && pass "components.py status: all six found on this Mac, all null when hidden" || fail "status: $r | $r_all"
# Level Lists (Components): the word meanings module's level lists; CEFR-J comes with the module, Oxford and Goethe are fetched
"$PY" -c 'import json,sys; d=json.loads(sys.argv[1])["levels"]; s={x["id"]: x for x in d["sources"]}; sys.exit(0 if d["dir"] == sys.argv[2] and d["poppler"] and s["cefrj"]["installed"] and s["cefrj"]["ships"] and not s["oxford"]["installed"] and not s["goethe"]["installed"] and s["goethe"]["page"].startswith("https://") else 1)' "$r_all" "$WORD_LEVELS_DIR" \
  && pass "components.py status: the level lists (CEFR-J built in, Oxford and Goethe not fetched, the folder, Poppler)" || fail "level lists status: $r_all"
r=$(OKUMA_HIDE_TOOLS=poppler "$PY" "$K/components.py" levels download | tail -1)
grep -q '"missing": "poppler"' <<<"$r" && pass "Level Lists without Poppler: an error that names it, nothing fetched" || fail "levels without Poppler: $r"
if online "Level Lists: fetched from the publishers"; then
  r=$("$PY" "$K/components.py" levels download); st=$("$PY" "$K/components.py" status)
  "$PY" -c 'import json,sys; e=[json.loads(l) for l in sys.argv[1].splitlines()]; s={x["id"]: x for x in json.loads(sys.argv[2])["levels"]["sources"]}; sys.exit(0 if sorted(x["id"] for x in e if x["event"] == "done") == ["goethe", "oxford"] and s["oxford"]["installed"] and s["goethe"]["forms"] > 3000 and s["oxford"]["size"] > 0 else 1)' "$r" "$st" \
    && pass "Level Lists > Download: Oxford 3000/5000 and Goethe A1–B1 fetched, converted and checked into the Mac's folder" || fail "levels download: $r"
  r=$("$PY" "$K/components.py" levels remove); [ ! -e "$WORD_LEVELS_DIR/en/oxford.tsv" ] && grep -q '"removed"' <<<"$r" \
    && pass "Level Lists > Remove: the fetched lists go to the Trash" || fail "levels remove: $r"
fi
r=$(OKUMA_COMPONENTS_DRY=1 "$PY" "$K/components.py" install poppler); r2=$(OKUMA_HIDE_TOOLS=homebrew OKUMA_COMPONENTS_DRY=1 "$PY" "$K/components.py" install poppler)
[[ "$r" == '{"event": "dry", "command": ["/opt/homebrew/bin/brew", "install", "poppler"]}' && "$r2" =~ \"/usr/bin/open\",\ \"https://github.com/Homebrew/brew/releases/download/[^\"]+\.pkg\" ]] \
  && pass "Poppler: brew install poppler; without Homebrew its .pkg from GitHub is opened (both only built, not run)" \
  || { [ $OFFLINE = 1 ] && [[ "$r2" == *"rate limit"* ]] && skip "GitHub API rate limit on this runner (HTTP 403); set GITHUB_TOKEN" "Poppler without Homebrew: the .pkg from GitHub"; } \
  || fail "poppler install: $r | $r2"
# GitHub API: a token in the environment (GITHUB_TOKEN / GH_TOKEN; the workflow passes the job's) goes to api.github.com only
r=$("$PY" - "$K" <<'PY'
import sys, os, urllib.request; sys.path.insert(0, sys.argv[1]); import components as C
seen = []
class R:
    def __enter__(self): return self
    def __exit__(self, *a): pass
    def read(self): return b"{}"
urllib.request.urlopen = lambda req, timeout=0: (seen.append((req.full_url, req.get_header("Authorization"))), R())[1]
os.environ["GITHUB_TOKEN"] = "t0k"; C.get("https://api.github.com/repos/x/y/releases/latest"); C.get("https://github.com/x/y/releases/download/a.pkg")
del os.environ["GITHUB_TOKEN"]; os.environ["GH_TOKEN"] = "t1"; C.get("https://api.github.com/x")
print(seen == [("https://api.github.com/repos/x/y/releases/latest", "Bearer t0k"), ("https://github.com/x/y/releases/download/a.pkg", None), ("https://api.github.com/x", "Bearer t1")])
PY
)
[ "$r" = True ] && pass "GitHub API requests carry GITHUB_TOKEN / GH_TOKEN, other hosts never" || fail "GitHub token: $r"

unset OKUMA_TOOLS
echo "5) narrow PATH (Finder environment)"
if need_pdf "narrow PATH" && need_ocr "narrow PATH (the scanned PDF)"; then
env -i HOME="$HOME" PATH=/usr/bin:/bin TMPDIR="$TMPDIR" OKUMA_SESSIZ=1 OKUMA_NO_LOG=1 OKUMA_LAYOUT=folder OKUMA_HEDEF="$T/dar" "$PY" "$K/make_reader.py" "$T/o/belge.docx" "$T/o/metin.pdf" "$T/o/taranmis.pdf" >/dev/null \
  && [ -s "$T/dar/belge/belge.html" ] && [ -s "$T/dar/metin/metin.html" ] && [ -s "$T/dar/taranmis/taranmis.html" ] && pass "docx, pdf and OCR work with a narrow PATH" || fail "narrow PATH"
fi

echo "5b) selected text (--metin; the Quick Action writes a temporary file, the script reads and deletes it)"
printf 'Ein Tag am See: kurze Notizen\n\nAm Morgen war das Wasser ganz ruhig, und nur wenige Boote fuhren hinaus. Später kamen viele Familien mit ihren Kindern.\n\nAm Abend wurde es kühl, und alle gingen langsam nach Hause.\n' > "$T/sec.txt"
out=$(B --json --metin "$T/sec.txt"); h=$(J "$out" html); k=$(J "$out" klasor)
[ -s "$h" ] && [ "$(J "$out" dil)" = de ] && [ "$(basename "$k")" = "$(B_SLUG="Ein Tag am See kurze Notizen" "$PY" -c 'import os,sys; sys.path.insert(0, os.environ["OKUMA_READER"]); from prepare_source import slug; print(slug("Ein Tag am See kurze Notizen"))')" ] \
  && pass "selected text → $(basename "$k")/ (de), name from the first line" || fail "selected text: $out"
grep -q '"title": "Ein Tag am See kurze Notizen"' "$k/meta.json" && ! grep -q 'Source: selected text' "$h" && pass "title from the first line, no source line for selected text (Source details)" || fail "selected text title / footer"
[ ! -e "$T/sec.txt" ] && pass "temporary input file deleted" || fail "temporary input file left"
printf 'Kurz.\n' > "$T/sec2.txt"; env -u OKUMA_HEDEF OKUMA_YEDEK="$T/home/Downloads" "$PY" "$K/make_reader.py" --metin "$T/sec2.txt" >/dev/null 2>&1
[ -s "$T/home/Downloads/kurz/kurz.html" ] && pass "default output place Downloads (no source folder)" || fail "selected text not written to Downloads: $(ls "$T/home/Downloads")"
printf '  \n\n' > "$T/sec3.txt"; out=$(B --metin "$T/sec3.txt"); [ $? = 1 ] && echo "$out" | grep -q "the selected text is empty" && [ ! -e "$T/sec3.txt" ] && pass "empty selection: error, exit 1, input deleted" || fail "empty selection: $out"

echo "6) services (the shortcuts are the app's own NSServices)"
"$PY" - "$K" <<'PY' && pass "three services: build_app.sh messages = Services.swift handlers, German and Turkish menu names" || fail "services declaration"
import re, sys
k = sys.argv[1]; b = open(k + "/build_app.sh").read(); sw = open(k + "/src/app/Services.swift").read()
msgs = re.findall(r"<key>NSMessage</key><string>(\w+)</string>", b)
names = re.findall(r"<key>default</key><string>([^<]+)</string>", b)
ok = msgs == ["makeReadingFile", "makeReadingFileFromSelection", "openBilingualReader"] and all(("@objc func %s(" % m) in sw for m in msgs)
for l in ("de", "tr"):
    t = open(f"{k}/src/app/Resources/{l}.lproj/ServicesMenu.strings").read()
    ok &= all(('"%s" =' % n) in t for n in names)
sys.exit(0 if ok and len(names) == 3 else 1)
PY
"$PY" - <<'PY' && pass "this Mac: ⌃ ⌥ ⇧ R, ⌃ ⌥ ⇧ T and ⌃ ⌥ ⌘ R each bound to one Bilingual Reader service only" || skip "the default keys are not written on this Mac yet: open the app once" "the keys of the three services"
import plistlib, subprocess, sys
st = plistlib.loads(subprocess.run(["/usr/bin/defaults", "export", "pbs", "-"], capture_output=True).stdout).get("NSServicesStatus", {})
want = {"^~$r": "Make Bilingual Reading File - makeReadingFile", "^~$t": "Make Bilingual Reading File from Selection - makeReadingFileFromSelection",
        "@~^r": "Open Bilingual Reader - openBilingualReader"}
sys.exit(0 if all([k for k, v in st.items() if v.get("key_equivalent") == key] == ["io.github.mehmet520.bilingual-reader - " + n] for key, n in want.items()) else 1)
PY
[ ! -e "$HOME/Library/Services/Okuma-Dosyasi.workflow" ] && [ ! -e "$HOME/Library/Services/Okuma-Dosyasi-Metin.workflow" ] && bash -n "$K/install.sh" \
  && pass "the old Automator workflows are gone; install.sh is valid" || fail "old workflows still installed"

echo "7) reading page (hidden Edge)"
if [ -x "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge" ] && command -v node >/dev/null; then
  for x in "kaynak 1280" "belge 1280" "taranmis 1280" "dias 1280" "notlar 414"; do
    set -- $x
    [ "$1" = taranmis ] && ! need_ocr "taranmis.html @1280" && continue
    r=$(node "$K/single_lang_test.mjs" "$O/$1/$1.html" "$2" 2>&1); c=$?
    ok=$(echo "$r" | grep -c '^OK'); [ $c = 0 ] && pass "$1.html @$2: $ok checks" || { fail "$1.html @$2: $(echo "$r" | grep -v '^OK' | head -c 700)"; }
  done
  # 36_HTML-Okuma-Dosyasi/smoke_test.mjs expects two languages; it is expected to crash on a one-language page (info, not counted)
  S36="$HOME/Agent-Works/36_HTML-Okuma-Dosyasi/smoke_test.mjs"
  # It starts Edge itself: only when it keeps the browser out of the Keychain (--use-mock-keychain)
  if [ -f "$S36" ] && grep -q -- '--use-mock-keychain' "$S36"; then r=$(node "$S36" "$O/kaynak/kaynak.html" 1280 2>&1 | tail -1); info "smoke_test.mjs (expects two languages): ${r:0:90}"
  elif [ -f "$S36" ]; then info "smoke_test.mjs skipped: it starts Edge without --use-mock-keychain"; fi
  sleep 1
  n=$(own_browsers); [ "$n" = 0 ] && pass "no hidden Edge left" || fail "Edge still running: $n"
else
  skip "no Edge or node" "reading page tests"
fi

}

g_misc() {
echo "9) a failed build leaves no empty folder"
mkdir -p "$T/k9/fake" "$T/k9/out"; printf 'import sys\nif __name__ == "__main__":\n    sys.exit(1)\n' > "$T/k9/fake/build_reader.py"; printf '# Baslik\n\nBir iki uc dort bes alti.\n' > "$T/k9/deneme.md"
"$PY" - "$K" "$T/k9" <<'PY' && pass "build_reader failed: the new empty folder was removed" || fail "empty folder left"
import sys, os
sys.path[:0] = [sys.argv[1], os.environ["OKUMA_READER"]]; import make_reader as M
M.READER = os.path.join(sys.argv[2], "fake")
try:
    M.make_reading_file(os.path.join(sys.argv[2], "deneme.md"), os.path.join(sys.argv[2], "out")); sys.exit(1)
except RuntimeError:
    sys.exit(0 if not os.listdir(os.path.join(sys.argv[2], "out")) else 1)
PY
echo "9b) copied YouTube transcript"
"$PY" - "$K" <<'PY' && pass "transcript: times and their readings dropped, lines became sentences (joined, multi-line, Turkish); agenda unchanged" || fail "YouTube transcript not cleaned"
import sys; sys.path.insert(0, sys.argv[1]); import make_reader as M
y = M.yt_transcript
ok = y("Başlık burada.\n0:099 SekundenHoca Efendiyi tanıdıktan\n0:1717 Sekundensonra ömrü geçmiş.\n1:051 Minute, 5 SekundenÖnce İzmir.\n") == "Başlık burada. Hoca Efendiyi tanıdıktan sonra ömrü geçmiş. Önce İzmir.\n"
ok &= y("0:00\n0 seconds\nHello and welcome\nto this video.\n0:05\n5 seconds\nToday we talk\n1:05\n1 minute, 5 seconds\nabout git.\n") == "Hello and welcome to this video. Today we talk about git.\n"
ok &= y("0:12\n12 saniye\nmerhaba\n1:03\n1 dakika 3 saniye\nbugün başlıyoruz.\n2:00\n2 dakika\n5 dakika sonra bitti.\n") == "merhaba bugün başlıyoruz. 5 dakika sonra bitti.\n"
agenda = "Programm:\n9:30 Begrüßung\n10:00 Vortrag\n10:45 Pause\n11:00 Vortrag\n12:00 Mittag\n"
ok &= y(agenda) == agenda
sys.exit(0 if ok else 1)
PY
echo "9c) YouTube link and punctuation"
"$PY" - "$K" <<'PY' && pass "YouTube link recognized; punctuation moves only marks and capitals, changed words stay; punctuated captions skipped" || fail "YouTube/punctuation unit test"
import sys; sys.path[:0] = [sys.argv[1]]; import youtube_source as Y, punctuate as P
ok = all(Y.is_youtube(u) for u in ("https://www.youtube.com/watch?v=GB_ZIlKsHSs", "youtu.be/jNQXAC9IVRw", "https://youtube.com/shorts/abcdefghijk"))
ok &= not any(Y.is_youtube(u) for u in ("https://example.com/watch?v=abc", "Bir metin youtu.be/jNQXAC9IVRw içinde", ""))
f, s = P.transfer("merhaba arkadaşlar önce git nedir ona bakalım sonra hesap açacağız",
                  "Merhaba arkadaşlar, öncelikle Git nedir, ona bakalım. Sonra hesap açacağız.", "tr")
ok &= f == "Merhaba arkadaşlar, önce Git nedir, ona bakalım. Sonra hesap açacağız." and s > 0.8
ok &= P.transfer("ilk iş bu sonra ikinci iş", "İlk iş bu. Sonra ikinci iş.", "tr")[0] == "İlk iş bu. Sonra ikinci iş."
ok &= P.transfer("x y z", "Could you please clarify what you mean?", "en")[1] < 0.7
r, rep = P.punctuate(["Bu bir cümle. Bu da ikinci. Ve üçüncü."], "tr", "mock")
ok &= rep.get("skipped") == "already punctuated" and r == ["Bu bir cümle. Bu da ikinci. Ve üçüncü."]
sys.exit(0 if ok else 1)
PY
r=$("$PY" "$K/youtube_source.py" info "https://youtu.be/jNQXAC9IVRw" 2>/dev/null)
if [[ "$r" == *'"captions": "manual"'* && "$r" == *'"title": "Me at the zoo"'* ]]; then pass "YouTube info read (title, caption type)"; else skip "no answer from YouTube: ${r:0:120}" "YouTube info (title, caption type)"; fi
r=$("$PY" "$K/tests/ocr_wait_test.py" "$K" 2>&1) && pass "a picture that takes long to read: one line while macOS prepares its text recognition, gone with the next step; Stop ends the job and the reading program ($r)" || fail "line and Stop while a picture is read: $r"
echo "9d) image source (Apple Vision; images drawn by tests/make_ocr_image.swift)"
if need_ocr "image sources: PNG, Arabic/HEIC, clipboard image, PDF picture text"; then
T9="$(mktemp -d)"; export OKUMA_CACHE=off   # this block only
swift "$K/tests/make_ocr_image.swift" "$T9/es.png" "Cómo escribir una carta" "La carta de presentación debe ser breve y clara. Menciona el puesto en la primera frase y explica por qué te interesa la empresa." "Al final, revisa la ortografía. Un error pequeño puede causar una mala impresión en el lector." 2>/dev/null
swift "$K/tests/make_ocr_image.swift" "$T9/ar.png" "دعاء" "اللهم إنا نستعينك ونستغفرك ونستهديك ونؤمن بك ونتوب إليك" "Allah'ım! Senden yardım dileriz, bağışlanma dileriz." 2>/dev/null
sips -s format heic "$T9/es.png" --out "$T9/es-kopya.heic" >/dev/null 2>&1
"$PY" "$K/make_reader.py" "$T9/es.png" --hedef "$T9/o1" --langs de --engine mock --fallback none --events >/dev/null 2>&1
d=$(ls -d "$T9"/o1/*/ 2>/dev/null | head -1)
[ -s "$d/es.md" ] && [ "$(awk 'BEGIN{RS=""}END{print NR}' "$d/es.md")" = 3 ] && grep -q '^Cómo escribir una carta$' "$d/es.md" && pass "PNG: Spanish detected, a heading and two paragraphs" || fail "PNG: $(ls "$d" 2>&1 | head -3)"
"$PY" - "$K" "$T9" <<'PY' && pass "Arabic and Turkish lines in one image: both in the right script, separate paragraphs; HEIC read" || fail "Arabic/HEIC OCR"
import sys; sys.path.insert(0, sys.argv[1]); import make_reader as M
p = M.image_paragraphs(sys.argv[2] + "/ar.png")
ok = len(p) == 3 and "نستعينك" in p[1] and "Senden yardım dileriz" in p[2]
ok &= M.image_paragraphs(sys.argv[2] + "/es-kopya.heic")[0] == "Cómo escribir una carta"
sys.exit(0 if ok else 1)
PY
cp "$T9/es.png" "$T9/pano.png"
"$PY" "$K/make_reader.py" --pano-resim "$T9/pano.png" --hedef "$T9/o2" --langs de --engine mock --fallback none --events >/dev/null 2>&1
[ -d "$T9/o2/como-escribir-una-carta" ] && [ ! -e "$T9/pano.png" ] && pass "clipboard image: name from the first line, temporary file in the Trash" || fail "clipboard image: $(ls "$T9/o2" 2>&1)"
swift "$K/tests/make_pdf_with_image.swift" "$T9/afis.pdf" "$T9/ar.png" "Allah'ım! Senden yardım dileriz." "Sana inanır, sana döneriz." 2>/dev/null
"$PY" "$K/make_reader.py" "$T9/afis.pdf" --hedef "$T9/o3" --langs de --engine mock --fallback none --events >/dev/null 2>&1
d=$(ls -d "$T9"/o3/*/ 2>/dev/null | head -1); m="$d/$(J "$(cat "$d/meta.json" 2>/dev/null)" source_lang).md"
o=$(awk 'BEGIN{RS=""} /نستعينك/{a=NR} /Senden yardım/{b=NR} /Sana inanır/{c=NR} END{print (a&&b&&c&&a<b&&b<c)?"ok":a" "b" "c}' "$m" 2>/dev/null)
[ "$o" = ok ] && pass "PDF: Arabic text in a picture read and placed between the text layer lines" || fail "PDF picture text: $o $(head -c 300 "$m" 2>/dev/null)"
/usr/bin/trash "$T9"; export OKUMA_CACHE="$T/cache.sqlite"
fi
echo "10a) engines: OpenAI-compatible against a mock server, Claude and Codex with fake programs (no internet, no quota)"
eo=$("$PY" "$K/tests/engines_test.py" 2>/dev/null); erc=$?
while IFS= read -r l; do case "$l" in "ok "*) pass "${l#ok }";; "FAIL "*) fail "${l#FAIL }";; esac; done <<<"$eo"
# a checker that ended early (crash, exception) is a failure, not fewer passes
[ $erc = 0 ] && grep -q '^ok ' <<<"$eo" && pass "engines_test.py ran to its end ($(grep -c '^ok ' <<<"$eo") checks)" || fail "engines_test.py ended early (exit $erc): $(tail -3 <<<"$eo")"
if command -v node >/dev/null && [ -x "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge" ]; then
  T133="$(mktemp -d)"; printf 'Ein kurzer Satz.\n' > "$T133/w.txt"
  r=$("$PY" "$K/make_reader.py" --metin "$T133/w.txt" --hedef "$T133/o" --langs "" --audio mac --events 2>/dev/null)
  rep=$(grep -o '"event": "warning", "code": "audio_skipped"' <<<"$r" | head -1)
  h=$(echo "$r" | grep '"event": "file_done"' | "$PY" -c 'import json,sys; print(json.loads(sys.stdin.read())["html"])' 2>/dev/null)
  { [ -s "$h" ] && grep -q 'id="audmap"' "$h" && [ -z "$rep" ]; } || { [ -n "$rep" ]; } \
    && pass "recorded audio: made, or a warning names the languages without it (${rep:+warning}${rep:-recorded})" || fail "audio report: $r"
  /usr/bin/trash "$T133"
fi
echo "10b) Arabic font: the user's font or Amiri (no download)"
F10="$(mktemp -d)"; FC() { OKUMA_FONTS="$F10/fonts" "$PY" "$K/components.py" "$@" 2>&1 | tail -1; }
r=$(FC add-font /System/Library/Fonts/Supplemental/Times\ New\ Roman.ttf)
grep -q '"confirm"' <<<"$r" && pass "another family with Arabic letters is asked first (add-font)" || fail "add-font, other family: $r"
r=$(FC add-font /System/Library/Fonts/Supplemental/Courier\ New.ttf --confirm)
grep -q '"done"' <<<"$r" && [ "$(OKUMA_FONTS="$F10/fonts" "$PY" -c 'import app_paths; print(app_paths.arabic_font() or "")')" = "$F10/fonts/Courier New.ttf" ] \
  && pass "a confirmed font is copied into the fonts folder and found" || fail "add-font --confirm: $r"
r=$(FC add-font "$K/README.md"); grep -q '"error"' <<<"$r" && pass "a file that is not a font is refused" || fail "add-font, not a font: $r"
# a verse ([1:2]) gets the mushaf font (the user's), the prose next to it Amiri (ÖNERİ-263)
printf '# دعاء\n\n[1:2] الحمد لله رب العالمين.\n\nهذا الكتاب في المسجد.\n' > "$F10/ar.md"
OKUMA_SESSIZ=1 OKUMA_FONTS="$F10/none" "$PY" "$K/make_reader.py" "$F10/ar.md" --hedef "$F10/o1" >/dev/null 2>&1
OKUMA_SESSIZ=1 OKUMA_FONTS="$F10/fonts" "$PY" "$K/make_reader.py" "$F10/ar.md" --hedef "$F10/o2" >/dev/null 2>&1
# without a user font: Amiri, or on this Mac the skill's own copy of the font (a woff2); never the user's .ttf
grep -q '@font-face' "$F10/o1/ar/ar.html" && ! grep -q 'src:url(data:font/ttf' "$F10/o1/ar/ar.html" \
  && grep -q 'font-family:"Shaikh Hamdullah Mushaf";font-weight:400;font-display:swap;src:url(data:font/ttf' "$F10/o2/ar/ar.html" \
  && grep -q 'font-family:"Amiri"' "$F10/o2/ar/ar.html" \
  && pass "the reading page embeds the user's font (a .ttf) for verses and Amiri for other Arabic" || fail "Arabic font in the page"
/usr/bin/trash "$F10"
}

g_pipeline() {
echo "10) translation pipeline (mock engine; no internet, no quota)"
T10s="$(mktemp -d)"; printf 'Mitarbeiter gesucht\n' > "$T10s/w.txt"
r=$(OKUMA_GROQ_KEYCHAIN=bilingual-reader-test-none OKUMA_API_KEY= "$PY" "$K/make_reader.py" --metin "$T10s/w.txt" --hedef "$T10s/o" --langs "" --engine openai --fallback none --audio none --events 2>/dev/null)
h=$(echo "$r" | grep '"event": "file_done"' | "$PY" -c 'import json,sys; print(json.loads(sys.stdin.read())["html"])' 2>/dev/null)
[ -s "$h" ] && ! echo "$r" | grep -q '"stage": "translate"' && ! grep -qE '^[[:space:]]*// ' "$h" \
  && pass "no target language: a source-only page, no engine call, no code comments in it ($(( $(wc -c < "$h") / 1024 )) KB)" || fail "source only: $r"
/usr/bin/trash "$T10s"
T10="$(mktemp -d)"; export OKUMA_CACHE="$T10/cache.sqlite"
printf '# Mein Weg\n\n## Anfang\n\nDr. Müller kam am 3. Oktober zu uns. Er sagte z.B. nichts. Siehe [Seite](https://example.com/a) und `code x`.\n\n- Erster **wichtiger** Punkt.\n- Zweiter Punkt.\n\n```\nbleibt so\n```\n\nDas ist alles. Danke!\n' > "$T10/weg.md"
printf 'Erster Satz hier ist lang genug. Zweiter Satz ist auch lang genug. Dritter Satz kommt jetzt hier.\n\nVierter Satz steht allein da.\n' > "$T10/a.md"
C() { "$PY" "$K/make_reader.py" "$@" --events 2>/dev/null; }
S() { echo "$1" | grep '"event": "file_done"' | tail -1; }
out=$(C "$T10/weg.md" --hedef "$T10/o1" --langs tr,en --engine mock --fallback none); s=$(S "$out")
[ -n "$s" ] && [ -s "$T10/o1/weg/tr.md" ] && [ -s "$T10/o1/weg/en.md" ] && grep -q '"untranslated": 0' <<<"$s" && pass "two target languages, structure passed build_reader --check" || fail "translation: $(echo "$out" | tail -2)"
grep -q '^- \[tr\] Erster \*\*wichtiger\*\* Punkt\.$' "$T10/o1/weg/tr.md" && grep -q '^bleibt so$' "$T10/o1/weg/tr.md" && grep -q '](https://example.com/a)' "$T10/o1/weg/tr.md" && grep -q '`code x`' "$T10/o1/weg/tr.md" && pass "list, bold, code block, link address and inline code kept" || fail "structure/mask: $(head -c 400 "$T10/o1/weg/tr.md")"
grep -q '\[tr\] Dr. Müller kam am 3. Oktober zu uns. \[tr\] Er sagte z.B. nichts.' "$T10/o1/weg/tr.md" && pass "sentence split: Dr., 3. Oktober, z.B. not split" || fail "sentence split: $(sed -n 3p "$T10/o1/weg/tr.md")"
"$PY" -c 'import json,sys; m=json.load(open(sys.argv[1])); s=m["settings"]; sys.exit(0 if s["langs"]==["de","tr","en"] and s["report"]["langs"]["tr"]["engines"]=={"mock":8} else 1)' "$T10/o1/weg/meta.json" && pass "meta.json: languages and engine report" || fail "meta.json settings"
grep -q 'data-v="tr"' "$T10/o1/weg/weg.html" && grep -q 'data-v="en"' "$T10/o1/weg/weg.html" && pass "three languages on the page" || fail "no language tabs on the page"
printf '## Dua\n\nBu dua her sabah okunur ve çok faydalıdır. Das ist ein ganz kurzer deutscher Satz hier. Sonra بسم الله deriz ve بسم الله الرحمن الرحيم yazarız.\n\nاللهم إني أسألك العفو والعافية في الدنيا والآخرة\n\nThis whole paragraph is written in English for testing purposes.\n' > "$T10/karisik.md"
C "$T10/karisik.md" --hedef "$T10/o3" --source-lang tr >/dev/null
"$PY" - "$T10/o3/karisik" <<'PY' && pass "mixed source: block languages (ar, en), German sentence in a paragraph in italics, short Arabic inline, long Arabic on its own line" || fail "mixed source marks"
import json, re, sys
d = sys.argv[1]; m = json.load(open(d + "/meta.json")); h = open(d + "/karisik.html", encoding="utf-8").read()
want = {"0-0": {"0": {"s": [["Das ist ein ganz kurzer deutscher Satz hier.", "de"]]}, "1": {"l": "ar"}, "2": {"l": "en"}}}
ok = (m.get("block_langs") == want and '<p data-p="1" lang="ar">' in h and '<p data-p="2" lang="en">' in h
      and '<span lang="de" class="ol">Das ist' in h and '<span lang="ar" dir="rtl">بسم الله</span> deriz' in h
      and '<span lang="ar" dir="rtl" class="arl">بسم الله الرحمن الرحيم</span>' in h and ' data-arabic' in h and "@font-face" in h)
sys.exit(0 if ok else 1)
PY
out=$(C "$T10/weg.md" --hedef "$T10/o2" --langs tr,en --engine mock --fallback none); grep -q '"mock (cache)": 8' <<<"$(S "$out")" && pass "second build from the cache (no engine call)" || fail "cache: $(S "$out" | head -c 300)"
export OKUMA_CACHE=off
for f in drop merge badjson same; do
  s=$(S "$(OKUMA_MOCK_FAULT=$f C "$T10/a.md" --hedef "$T10/f-$f" --langs tr --engine mock --fallback none)")
  grep -q '"untranslated": 0' <<<"$s" && ! grep -q '\[tr\]' "$T10/a.md" && grep -c '\[tr\]' "$T10/f-$f/a/tr.md" | grep -qx 2 && pass "broken answer ($f) asked again and fixed" || fail "$f: $s"
done
out=$(OKUMA_MOCK_FAULT=drop OKUMA_MOCK_FAULT_ALL=1 C "$T10/a.md" --hedef "$T10/f-x" --langs tr --engine mock --fallback none)
grep -q '"code": "untranslated_sentences", "lang": "tr", "count": 1' <<<"$out" && grep -q 'Vierter Satz steht allein da.' "$T10/f-x/a/tr.md" && pass "a sentence always missing stayed in the source language and was reported with its count" || fail "missing sentence: $out"
out=$(OKUMA_MOCK_FAULT=fail OKUMA_MOCK_FAULT_ALL=1 C "$T10/a.md" --hedef "$T10/f-y" --langs tr --engine mock --fallback none)
grep -q '"event": "file_error"' <<<"$out" && grep -q '"event": "finished", "ok": 0, "failed": 1' <<<"$out" && [ ! -e "$T10/f-y/a" ] && pass "no engine can translate: error, no empty folder" || fail "no engine: $out"
printf 'Heute gehen wir in den Park und spielen Fußball. The weather is really nice today, so we stay outside. Danach essen wir zusammen zu Abend.\n' > "$T10/karisik.md"
s=$(S "$(C "$T10/karisik.md" --hedef "$T10/k" --langs en,tr --engine mock --fallback none)")
grep -q '"en": {"engines": {"kept": 1, "mock": 2}, "untranslated": 0}' <<<"$s" && grep -q ' The weather is really nice today, so we stay outside. \[en\]' "$T10/k/karisik/en.md" && grep -q '\[tr\] The weather' "$T10/k/karisik/tr.md" && pass "a sentence already in the target language stayed as is, not counted as untranslated" || fail "sentence in target language: $s"
printf 'Bugün hava çok güzel. Yarın denize gideceğiz.\n' > "$T10/ses.txt"
if need_voice tr_TR "--audio-langs tr" && need_browser "--audio-langs tr"; then
ao=$(C "$T10/ses.txt" --hedef "$T10/s1" --langs de --engine mock --fallback none --audio mac --audio-langs tr)
h=$(ls "$T10"/s1/*/*.html 2>/dev/null | head -1); a=$(grep -o 'id="aud-[a-z]*"' "$h" 2>/dev/null | tr '\n' ' ')
[ "$a" = 'id="aud-tr" ' ] && pass "--audio-langs tr: only Turkish audio embedded" || fail "--audio-langs: audio ids '$a'; $(grep -E '"warning"|"error"' <<<"$ao" | head -2 | cut -c1-200)"
fi
# Settings > Reading Page: --colors reaches the page (reader_page.colors_css); without it the page has only its own colours;
# the app's default colours are the page's own (PageColors.swift = reader_page.py)
C "$T10/ses.txt" --hedef "$T10/col" --langs de --engine mock --fallback none --colors '{"light": ["#123456"], "style": "dotted", "width": 3}' >/dev/null
h=$(find "$T10/col" -name '*.html' | head -1); h0=$(find "$T10/s1" -name '*.html' | head -1)
pal=$("$PY" - "$OKUMA_READER" "$K/src/app/PageColors.swift" <<'PY'
import re, sys
css = open(sys.argv[1] + "/reader_page.py").read(); sw = open(sys.argv[2]).read()
light = re.search(r"^:root\{(--c0:[^}]*)", css, re.M).group(1)
dark = re.search(r"prefers-color-scheme:dark\)\{:root:not\(\[data-theme\]\)\{(--c0:[^}]*)", css).group(1)
pick = lambda s: [re.search(r"--c%d:(#[0-9a-f]{6})" % i, s).group(1) for i in range(12)]
arr = lambda name: re.findall(r'"(#[0-9a-f]{6})"', re.search(r"static let %s = \[([^\]]*)\]" % name, sw).group(1))
hl = re.search(r"--hl:(#[0-9a-f]{6})", css).group(1)
print("same" if pick(light) == arr("defaultLight") and pick(dark) == arr("defaultDark") and '"%s4d"' % hl in sw and '"%s"' % hl in sw else "differ")
PY
)
grep -q '<style id="reader-colors">@layer base{:root{--c0:#123456}' "$h" && grep -q -- '--spw:3px' "$h" && grep -q -- '--sps:dotted' "$h" \
  && ! grep -q 'id="reader-colors"' "$h0" && [ "$pal" = same ] \
  && grep -q '<script id="colorDefaults" type="application/json">{"light": \["#123456", "#f5cba3"' "$h" \
  && pass "reading page colours: --colors goes into the page and is its default for the page's own colour settings, a page without it keeps its own; the app's defaults are the page's" \
  || fail "reading page colours: $pal $(grep -o '<style id="reader-colors">[^<]*' "$h" | head -c 300)"
# Colour palettes (ÖNERİ-290): the palettes the app ships reach text 7:1 on every colour and on the read-aloud highlight, the
# frame 4.5:1 on every colour and the page, in every light and dark theme (scripts/palette_contrast.py); --palettes goes into the page
pc=$("$PY" "$K/scripts/palette_contrast.py" "$OKUMA_READER/reader_page.py" "$K/src/app/PageColors.swift" --json 2>&1 | "$PY" -c 'import json,sys
d=json.load(sys.stdin); bad=[f"{n} {m} {k} {v[m][k]}" for n,v in d.items() for m in ("light","dark") for k,lim in (("text",7),("hl",7),("frame",4.5)) if v[m][k] is not None and v[m][k]<lim]
print("ok "+" ".join(n+":"+str(v["light"]["text"])+"/"+str(v["dark"]["text"]) for n,v in d.items()) if len(d)>=3 and not bad else "bad "+" ".join(bad))' 2>&1)
[ "${pc%% *}" = ok ] && pass "shipped palettes: text >= 7:1, highlight text >= 7:1, frame >= 4.5:1 in every theme (${pc#ok })" || fail "shipped palettes contrast: $pc"
# Language colours (--g-en … --g-ar): >= 7:1 on every theme background and palette colour, light and dark (scripts/language_colors.py)
lc=$("$PY" "$K/scripts/language_colors.py" "$OKUMA_READER/reader_page.py" "$K/src/app/PageColors.swift" --json 2>&1 | "$PY" -c 'import json,sys
d=json.load(sys.stdin); c={m+" "+l: v for m in d for l, v in d[m]["contrast"].items()}
print(("ok " if len(c) == 12 and min(c.values()) >= 7 else "bad ") + " ".join("%s %.2f" % kv for kv in c.items()))' 2>&1)
[ "${lc%% *}" = ok ] && pass "language colours: six languages >= 7:1 on every background, light and dark" || fail "language colours: $lc"
PALJ=$("$PY" -c 'import json,re,sys; s=open(sys.argv[1]).read(); a=json.loads(re.search(r"shippedJSON = \"\"\"\n(.*?)\n\s*\"\"\"", s, re.S).group(1)); n={"pastel":"Pastel","highContrast":"High Contrast","warm":"Warm","bright":"Bright"}
for p in a: p["name"] = n[p["id"]]
print(json.dumps(a))' "$K/src/app/PageColors.swift")
PALC=$("$PY" -c 'import json,sys; p=json.loads(sys.argv[1])[0]; p.pop("id"); p.pop("name"); print(json.dumps(p))' "$PALJ")
C "$T10/ses.txt" --hedef "$T10/palf" --langs de --engine mock --fallback none --colors "$PALC" --palettes "$PALJ" >/dev/null
hpal=$(find "$T10/palf" -name '*.html' | head -1)
grep -q '<script id="palettes" type="application/json">\[{"id": "pastel", "name": "Pastel"' "$hpal" && grep -q '"id": "warm", "name": "Warm"' "$hpal" && ! grep -q 'id="palettes"' "$h0" \
  && pass "--palettes: the app's palettes go into the reading file (a browser without palettes takes them once); a file without them has none" \
  || fail "--palettes: $(grep -o '<script id="palettes"[^<]*' "$hpal" | head -c 200)"
printf 'Bugün hava çok güzel ve biz dışarıda kalıyoruz.\n\nاللهم إني أسألك العفو والعافية في الدنيا والآخرة\n' > "$T10/ses2.txt"
if online "recorded audio with Microsoft's voices"; then
C "$T10/ses2.txt" --hedef "$T10/s1b" --source-lang tr --langs de --engine mock --fallback none --audio microsoft --audio-langs tr >/dev/null
h=$(ls "$T10"/s1b/*/*.html 2>/dev/null | head -1); a=$(grep -o 'id="aud-[a-z]*"' "$h" 2>/dev/null | sort | tr '\n' ' ')
[ "$a" = 'id="aud-ar" id="aud-tr" ' ] && pass "recorded tab: an Arabic paragraph in the Turkish tab is recorded with an Arabic voice, German tab not recorded (online)" || fail "audio by sentence language: $a"
fi
printf 'Bugün hava çok güzel. Yarın denize gideceğiz.\n' > "$T10/sira.txt"
C "$T10/sira.txt" --hedef "$T10/s2" --langs ar,en,de --engine mock --fallback none >/dev/null
s=$(grep -o 'data-v="[a-z]*"' "$T10"/s2/*/*.html 2>/dev/null | head -4 | cut -d'"' -f2 | tr '\n' ' ')
[ "$s" = "tr de en ar " ] && pass "tab order: source first, then the order of languages.json (DE TR EN ES NL AR …)" || fail "tab order: $s"
r=$("$PY" "$K/make_reader.py" "$T10/a.md" --hedef "$T10/f-z" --langs tr,xx 2>&1); [[ "$r" == *"unknown language: xx"* ]] && pass "a language that is not in languages.json is refused" || fail "xx: $r"
"$PY" - "$K" <<'PY' && pass "sentence repair: Prof. Dr., Av., A. Demir, 2. kattaki" || fail "sentence repair"
import sys; sys.path.insert(0, sys.argv[1]); import translate_doc as T
r = T.repair(["Prof.", "Dr.", "Ahmet Bey 2.", "kattaki odada.", "Sayın Av.", "Kemal geldi.", "A.", "Demir sagte das."], "tr")
sys.exit(0 if r == ["Prof. Dr. Ahmet Bey 2. kattaki odada.", "Sayın Av. Kemal geldi.", "A. Demir sagte das."] else print(r) or 1)
PY
"$PY" - "$K" <<'PY' && pass "every sentence translated from its own language (Turkish paragraph on an Arabic poster), target-language one kept" || fail "source language per sentence"
import sys; sys.path.insert(0, sys.argv[1]); import translate_doc as T, translate_engines as E
calls = []
class R:
    name, batch = "r", 5
    def translate(self, src, tgt, items, before=(), after=()):
        calls.append((src, tgt, [i["id"] for i in items])); return {i["id"]: "X " + i["t"] for i in items}
    def close(self): pass
E.make = lambda n, **kw: R()
md = "اللَّهُمَّ إِنَّا نُقَدِّمُ إِلَيْكَ بَيْنَ يَدَيْ كُلَّ نَفَسِ وَلَمْحَةٍ\n\nŞahitlik ederim ki Allah'tan başka ilah yoktur. O tektir, ortağı yoktur.\n"
out, rep = T.translate_markdown(md, "ar", ["de", "tr"], ["r"], cache_path="off")
ok = (calls == [("ar", "de", ["u1s1"]), ("tr", "de", ["u2s1", "u2s2"]), ("ar", "tr", ["u1s1"])]
      and rep["langs"]["tr"]["engines"] == {"kept": 2, "r": 1} and "O tektir, ortağı yoktur." in out["tr"])
sys.exit(0 if ok else print(calls, rep) or 1)
PY
/usr/bin/trash "$T10"
}

# The pages the page tests open (mock engine): three texts with a Turkish text of their own (colours by sentence), and one
# with the app's palettes; each group builds what it opens
pages_setup() {
  T10="$(mktemp -d)"; export OKUMA_CACHE=off
  C() { "$PY" "$K/make_reader.py" "$@" --events 2>/dev/null; }
  printf '# Lesetexte\n\n## Erster Text\n\nHeute lernen wir eine neue Sprache. Das braucht vor allem Geduld. Jeden Tag lesen wir ein wenig.\n\nWir spielen im Garten. Danach essen wir zusammen.\n\n## Zweiter Text\n\nDie Kinder malen Bilder. Sie zeigen sie den Eltern.\n\n## Dritter Text\n\nErste Zeile des Liedes\\\nzweite Zeile des Liedes\n\nAm Ende singen alle. Dann gehen wir nach Hause.\n' > "$T10/sg.md"
  OKUMA_LAYOUT=folder C "$T10/sg.md" --hedef "$T10/sg" --langs tr --engine mock --fallback none >/dev/null
  sgd=$(dirname "$(find "$T10/sg" -name '*.html' | head -1)")
  printf '# Okuma metinleri\n\n## Birinci metin\n\nBugün yeni bir dil öğreniyoruz. Bunun için her şeyden önce sabır gerekir. Her gün biraz okuyoruz.\n\nBahçede oynuyoruz. Sonra birlikte yemek yiyoruz.\n\n## İkinci metin\n\nÇocuklar resim yapıyor. Resimleri ailelerine gösteriyorlar.\n\n## Üçüncü metin\n\nŞarkının ilk satırı\\\nşarkının ikinci satırı\n\nSonunda herkes şarkı söylüyor. Sonra eve gidiyoruz.\n' > "$sgd/tr.md"
  "$PY" "$OKUMA_READER/build_reader.py" "$sgd" --out-dir "$sgd" >/dev/null 2>&1
  SG="$(find "$sgd" -maxdepth 1 -name '*.html' | head -1)"
}

g_pages1() {
echo "10c) reading page in a hidden Edge, part 1: colours by sentence, contents panel, Look Up Words, check and edit, review fixes, read-aloud highlight"
if [ -x "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge" ]; then
  pages_setup
# Colours by sentence on a page with three texts, side by side: a paragraph with line breaks in the third text wraps every
# sentence while that text is laid out; the texts laid out before it must get their sentence groups too (Kita file: 4 of 5 had none)
  sj=$(node "$K/tests/sentence_groups_test.mjs" "$SG" 2>&1 | tail -1)
  grep -q '"ok":true' <<<"$sj" && pass "colours by sentence: every text of the page has its sentence groups, light and dark ($sj)" || fail "colours by sentence: $sj"
  # Word Cards (Look Up Words, the small window, the list, reader_cards.py with the word cards module) and the level line in How This Page Works
  cp=$(OKUMA_LAYOUT=file OKUMA_PYTHON="$PY" node "$K/tests/contents_panel_test.mjs" "$K" 2>&1 | tail -1)
  grep -q '"ok":true' <<<"$cp" && pass "page contents panel (the contents module): one ☰, Keep open and Peek, 📌 Keep Sidebar Open, ⌃ ⌘ S, C, a narrow window only Peek; notices; Keep Open carried over" || fail "contents panel: $cp"
  # the shared page modules on the reading page: Find in a closed word list, Print… (⋯, ⌘ P, beforeprint), S / ⇧ S, the key registry, the timer's +, old settings carried over once
  pm=$(OKUMA_LAYOUT=file OKUMA_PYTHON="$PY" node "$K/tests/page_modules_test.mjs" "$K" 2>&1 | tail -1)
  grep -q '"ok":true' <<<"$pm" && pass "page modules: Find opens a closed word list, Print… from ⋯ and ⌘ P with the choice applied in print, S and ⇧ S, no key conflict, the timer's + stays in its panel, old settings carried over once" || fail "page modules: $pm"
  wl=$(OKUMA_LAYOUT=file OKUMA_PYTHON="$PY" node "$K/tests/word_lookup_test.mjs" "$K" 2>&1 | tail -1)
  grep -q '"ok":true' <<<"$wl" && pass "page Look Up Words: the word, its sentence and the translated sentence; the list; cards written by the app's worker; the level only in How This Page Works" || fail "word lookup: $wl"
  # Check Translations, the second engine's check (no mark on the text) and Edit Text, through make_reader --edits
  ce=$(OKUMA_LAYOUT=file OKUMA_PYTHON="$PY" node "$K/tests/page_check_edit_test.mjs" "$K" 2>&1 | tail -1)
  grep -q '"ok":true' <<<"$ce" && pass "page review mode, check info and Edit Text applied by the app's worker" || fail "page check/edit: $ce"
  # Ask AI on the reading page: the six ready questions for a language learner, their texts, what the AI is told on each of the three ways, the default question
  aq=$(OKUMA_PYTHON="$PY" node "$K/tests/ai_questions_test.mjs" "$K" 2>&1 | tail -1)
  grep -q '"ok":true' <<<"$aq" && pass "Ask AI on the reading page: six ready questions at every place, the fitting ones recommended, texts in five languages with and without a level, the page and the level told on every way, My turn in the chat" || fail "Ask AI ready questions: $aq"
  # Reading-page review, group a (docs/page-review): search both languages, Esc order, single-key shortcuts, history,
  # switches, interface language; on a phone the read-aloud options fit on the screen
  for wh in 1280,900 390,844; do
    pr=$(node "$K/tests/page_review_test.mjs" "$SG" "" "$wh" 2>&1 | tail -1)
    grep -q '"ok":true' <<<"$pr" && pass "reading page review fixes @$wh ($pr)" || fail "reading page review fixes @$wh: $pr"
  done
# The read-aloud highlight on the 12 sentence colours, light and dark (headless Edge): the same opaque colour on every one,
# the text readable on it (contrast >= 4.5); the page's own colour settings change, reorder, stay after a reload, Reset
  "$PY" -c "import sys; s=['Heute lernen wir eine neue Sprache.','Das braucht vor allem Geduld.','Jeden Tag lesen wir ein wenig.']; open(sys.argv[1],'w').write(chr(10).join([' '.join(s)]*14).replace(chr(10),chr(10)*2))" "$T10/hl.md"
  C "$T10/hl.md" --hedef "$T10/hl" --langs tr --engine mock --fallback none >/dev/null
  hj=$(node "$K/tests/highlight_test.mjs" "$(find "$T10/hl" -name '*.html' | head -1)" 2>&1 | tail -1)
  hv=$("$PY" -c "import json,sys
d=json.loads(sys.argv[1]); bad=[]
for m in ('light','dark'):
    x=d[m]; r=x['colours']; o=x['opposite']
    if not (len(r)==12 and len({v.get('rgb') for v in r})<=2 and all(v.get('contrast',0)>=7 for v in r)): bad.append(m+' fill')
    if not (all(f['ok'] for f in x['frames']) and not x['textMoved']): bad.append(m+' frame')
    if not (len(o)==12 and all(v.get('contrast',0)>=7 for v in o)): bad.append(m+' opposite fill')
bad+=[k for k in ('editor','marks','anim') if not d[k]['ok']]+[k for k,v in d['palette'].items() if k!='nightAll' and v<7]
print('failed: '+', '.join(bad) if bad else 'ok')" "$hj" 2>&1)
  [ "$hv" = ok ] && pass "read-aloud highlight: one opaque colour on all 12 sentence colours, light and dark, text >= 7:1 (also on a light fill in dark and a dark fill in light); the frame (1, 2, 4 px; dashed, dotted, solid, none) lies in the sentence's own line box, the text does not move; the page's own colour settings work and are kept (both palettes, Save as Default, Restore Original); text >= 7:1 on the 12 colours in all 16 themes; marks switch and the matching sentence frame" \
    || fail "read-aloud highlight: $(echo "$hv" | tail -1) $(echo "$hj" | head -c 600)"
  /usr/bin/trash "$T10"
else skip "no Microsoft Edge" "reading page tests in a hidden Edge (pages1)"; fi
}

g_pages2() {
echo "10d) reading page in a hidden Edge, part 2: design decisions, names and layout, colour palettes"
if [ -x "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge" ]; then
  pages_setup
  printf 'Bugün hava çok güzel. Yarın denize gideceğiz.\n' > "$T10/ses.txt"
PALJ=$("$PY" -c 'import json,re,sys; s=open(sys.argv[1]).read(); a=json.loads(re.search(r"shippedJSON = \"\"\"\n(.*?)\n\s*\"\"\"", s, re.S).group(1)); n={"pastel":"Pastel","highContrast":"High Contrast","warm":"Warm","bright":"Bright"}
for p in a: p["name"] = n[p["id"]]
print(json.dumps(a))' "$K/src/app/PageColors.swift")
PALC=$("$PY" -c 'import json,sys; p=json.loads(sys.argv[1])[0]; p.pop("id"); p.pop("name"); print(json.dumps(p))' "$PALJ")
C "$T10/ses.txt" --hedef "$T10/palf" --langs de --engine mock --fallback none --colors "$PALC" --palettes "$PALJ" >/dev/null
hpal=$(find "$T10/palf" -name '*.html' | head -1)
  # The second language in its three layouts and both orders: word box, sentence, card, request, Ask AI, flag and Edit Text give the same everywhere
  sl=$(node "$K/tests/second_language_test.mjs" "$K" 2>&1 | tail -1)
  grep -q '"ok":true' <<<"$sl" && pass "second language: a word, its sentence and translation, card, request, Ask AI, flag and Edit Text are the same side by side, under each paragraph and under each sentence, in both orders" || fail "second language: $sl"
  # What the reader keeps in the browser: a reader page's files apart, damaged data, Clear, arrow keys, bold text over a sentence end, no HTML from data, quotes
  rd=$(node "$K/tests/reading_data_test.mjs" "$K" 2>&1 | tail -1)
  grep -q '"ok":true' <<<"$rd" && pass "reading data: each file of a reader page on its own, damaged data does not stop the page, Clear puts edited text back, arrow keys choose once, quotes without the second language" || fail "reading data: $rd"
  # Small things of the look and housekeeping: ✓ and its space, the player's row on a phone, Mark as Read, the source line in print, names, no timer or watcher that runs all the time
  rl=$(node "$K/tests/reading_look_test.mjs" "$K" 2>&1 | tail -1)
  grep -q '"ok":true' <<<"$rl" && pass "reading look: ✓ and its space, the player's row on a phone, Mark as Read under the text, the source line last in print, template names and order, nothing runs or watches all the time" || fail "reading look: $rl"
  # Design decisions of the review, group b (ÖNERİ-243…273): Settings tabs, find bar, keys, colours on/off and their precedence,
  # player counter, sleep timer, swipe; the read-aloud frame is one shape and never on other text (1, 2, 4 px, both layouts)
  for c in "1280,900 light" "1280,900 dark" "390,844 light"; do set -- $c
    pd=$(THEME=$2 node "$K/tests/page_design_test.mjs" "$SG" "" "$1" 2>&1 | tail -1)
    grep -q '"ok":true' <<<"$pd" && pass "reading page design decisions @$1 $2" || fail "reading page design decisions @$1 $2: $pd"
  done
  # Round of 11.12.2026: standard names, switch rows, app-sized controls on a desktop and touch sizes on a touch screen,
  # the highlight animation is a choice, a colour's On/Off keeps Settings open, display language in place (no reload)
  for c in "1280,900 light 0" "1280,900 dark 0" "390,844 light 1"; do set -- $c
    nl=$(THEME=$2 TOUCH=$3 node "$K/tests/names_layout_test.mjs" "$SG" "" "$1" 2>&1 | tail -1)
    grep -q '"ok":true' <<<"$nl" && pass "reading page names, sizes, display language in place @$1 $2 touch=$3" || fail "reading page names and layout @$1 $2 touch=$3: $nl"
  done
  # Colour palettes in the page (ÖNERİ-290): File Colors and Original locked, the browser's palettes, each file's choice, + − ⋯, rename
  # in place, a change to a locked palette goes into a copy, older data become palettes, Reset All Settings keeps them
  for c in "1280,900 light 0" "1280,900 dark 0" "390,844 light 1"; do set -- $c
    pt=$(THEME=$2 TOUCH=$3 node "$K/tests/palette_test.mjs" "$SG" "$hpal" "" "$1" 2>&1 | tail -1)
    grep -q '"ok":true' <<<"$pt" && pass "reading page colour palettes @$1 $2 touch=$3" || fail "reading page colour palettes @$1 $2 touch=$3: $pt"
  done
  /usr/bin/trash "$T10"
else skip "no Microsoft Edge" "reading page tests in a hidden Edge (pages2)"; fi
}

g_app() {
echo "11) window app (build, worker link, Stop, texts in three languages)"
T11="$(mktemp -d)"; SDK11="$(ls -d /Library/Developer/CommandLineTools/SDKs/MacOSX26.*.sdk 2>/dev/null | sort -V | tail -1)"; [ -n "$SDK11" ] || SDK11="$(xcrun --show-sdk-path)"
bash "$K/build_app.sh" "$T11" >/dev/null 2>&1 && [ -x "$T11/Bilingual-Reader.app/Contents/MacOS/Bilingual-Reader" ] && pass "app built (Command Line Tools, SDK $(basename "$SDK11"))" || fail "app not built"
A11="$T11/Bilingual-Reader.app"; R11="$A11/Contents/Resources"; E11="$(mktemp -d)"
[ -s "$R11/THIRD_PARTY_LICENSES" ] && ! ls "$R11/scripts/bilingual-reader/scripts/fonts" | grep -qi hamdullah && [ -e "$R11/scripts/bilingual-reader/scripts/from_html.py" ] \
  && [ -s "$R11/scripts/tema-modulu/assets/themes.css" ] && [ -s "$R11/scripts/tema-modulu/assets/theme-editor.js" ] && [ -s "$R11/scripts/tema-modulu/assets/language-colors.css" ] \
  && pass "the app carries THIRD_PARTY_LICENSES, from_html.py (rebuilding a reading file) and the theme module, not the Shaikh Hamdullah Mushaf font" || fail "bundle contents"
WM11="$R11/scripts/kelime-anlamlari-modulu"
[ -s "$R11/scripts/kelime-verisi/scripts/word_entry/_vendor/simplemma/strategies/dictionaries/data/de.plzma" ] && [ -s "$R11/scripts/kelime-verisi/VERSION" ] && [ -s "$WM11/assets/levels/en/cefrj.tsv" ] \
  && [ "$(find "$WM11/assets/levels" -name '*.tsv' | wc -l | tr -d ' ')" = 1 ] && grep -q "simplemma" "$R11/THIRD_PARTY_LICENSES" && grep -q "CEFR-J" "$R11/THIRD_PARTY_LICENSES" \
  && pass "the app carries simplemma and the CEFR-J list with their licences, no Oxford or Goethe list" || fail "level lists in the bundle"
/usr/bin/codesign --verify --deep --strict "$A11" 2>/dev/null && [ -x "$R11/python/bin/python3" ] && [ -x "$R11/scripts/bin/ocr" ] && [ -x "$R11/scripts/bin/apple-text" ] \
  && [ -s "$R11/scripts/bilingual-reader/scripts/build_reader.py" ] && [ -s "$R11/scripts/components.py" ] && [ -s "$R11/AppIcon.icns" ] && [ "$(/usr/bin/plutil -extract CFBundleIconFile raw "$A11/Contents/Info.plist")" = AppIcon ] \
  && [ "$(/usr/bin/plutil -extract NSServices raw "$A11/Contents/Info.plist")" = 3 ] && [ -s "$R11/de.lproj/ServicesMenu.strings" ] && [ ! -e "$R11/scripts/bilingual-reader/scripts/terms" ] \
  && pass "the app carries python, the scripts, the bilingual-reader skill, ocr, apple-text, the icon and three services, and its signature is valid ($(du -sh "$A11" | cut -f1))" \
  || fail "app contents or signature"
# A Mac without ~/Agent-Works, ~/.agent-skills or Homebrew Python: empty HOME, narrow PATH, only the app's own python
printf '# Test\n\nDas ist ein kurzer deutscher Text. Er hat zwei Saetze.\n' > "$E11/a.md"
printf 'Bugün hava çok güzel ve parkta uzun bir yürüyüş yaptık.\n\nAkşam da birlikte kitap okuduk.\n' > "$E11/b.txt"
swift "$K/tests/make_ocr_image.swift" "$E11/c.png" "Cómo escribir una carta" "La carta de presentación debe ser breve y clara." "Al final, revisa la ortografía." 2>/dev/null
mkdir "$E11/home"; ok11=""
snap() { /usr/bin/find "$A11" -print0 | /usr/bin/xargs -0 /usr/bin/stat -f '%m %z %N' | /usr/bin/sort; }
snap > "$E11/before.txt"
APPF="a.md b.txt c.png"; WANT11=" md:de txt:tr png:es"
need_ocr "the app alone: the image" || { APPF="a.md b.txt"; WANT11=" md:de txt:tr"; }
for f in $APPF; do
  extra=(); [ "$f" = a.md ] && extra=(--audio mac)     # recorded audio: node and the hidden browser run too
  r=$(env -i HOME="$E11/home" PATH=/usr/bin:/bin TMPDIR="$TMPDIR" OKUMA_SESSIZ=1 OKUMA_UI_LANG=en PYTHONDONTWRITEBYTECODE=1 "$R11/python/bin/python3" "$R11/scripts/make_reader.py" "$E11/$f" --hedef "$E11/out" --json ${extra[@]+"${extra[@]}"} 2>&1)
  h=$(J "$r" html); [ -s "$h" ] && grep -q 'data-p="0"' "$h" && ok11="$ok11 ${f##*.}:$(J "$r" dil)" || ok11="$ok11 ${f##*.}:FAIL"
done
[ "$ok11" = "$WANT11" ] && [ ! -e "$E11/home/Agent-Works" ] && ! find "$R11" -name __pycache__ -newer "$A11/Contents/Info.plist" | grep -q . \
  && pass "the app alone (empty HOME, its own python) made reading files from .md, .txt and an image:$ok11" || fail "app alone:$ok11"
snap > "$E11/after.txt"
AUD11=1; need_browser "recorded audio in the app-alone job (the bundle check still runs)" || AUD11=0
[ $AUD11 = 0 ] || need_voice de_DE "recorded audio in the app-alone job (the bundle check still runs)" || AUD11=0
# a browser that open -a started late is removed by audio_texts.mjs's sweeper within 45 s: wait for it, then count
for _ in $(seq 50); do [ "$(pgrep -f -- "$TMPDIR/reader-edge-audio" | wc -l | tr -d ' ')" = 0 ] && break; sleep 1; done
cmp -s "$E11/before.txt" "$E11/after.txt" && [ "$(pgrep -f -- "$TMPDIR/reader-edge-audio" | wc -l | tr -d ' ')" = 0 ] && { [ $AUD11 = 0 ] || grep -q 'id="aud-de"' "$E11"/out/a.html; } \
  && pass "a job with recorded audio leaves the app bundle unchanged (file list, sizes, times) and no hidden browser behind" \
  || fail "bundle changed or browser left: bundle $(cmp -s "$E11/before.txt" "$E11/after.txt" && echo same || diff "$E11/before.txt" "$E11/after.txt" | head -3 | tr '\n' ' '); browsers left $(pgrep -f -- "$TMPDIR/reader-edge-audio" | wc -l | tr -d ' '); aud-de $(grep -c 'id="aud-de"' "$E11"/out/a.html 2>/dev/null)"
/usr/bin/trash "$E11"
m=$(vtool -show-build "$T11/Bilingual-Reader.app/Contents/MacOS/Bilingual-Reader" 2>/dev/null | awk '/minos/{print $2}'); [ "$m" = "26.0" ] && pass "minimum macOS 26.0 (target written explicitly)" || fail "minos $m"
for l in de tr; do plutil -lint "$K/src/app/Resources/$l.lproj/Localizable.strings" >/dev/null && pass "$l interface texts valid" || fail "$l .strings"; done
missing=$("$PY" - "$K" <<'PY'
import re, glob, sys
k = sys.argv[1]; keys = set()
for f in glob.glob(k + "/src/app/*.swift"):
    keys |= {m.group(1).encode().decode("unicode_escape").encode("latin-1").decode("utf-8") for m in re.finditer(r'\b(?:L|LF)\("((?:[^"\\]|\\.)*)"', open(f).read())}
for l in ("de", "tr"):
    t = open(f"{k}/src/app/Resources/{l}.lproj/Localizable.strings").read()
    have = {m.group(1).encode().decode("unicode_escape").encode("latin-1").decode("utf-8") for m in re.finditer(r'^"((?:[^"\\]|\\.)*)" =', t, re.M)}
    for x in sorted(keys - have): print(l, x)
print("checked", len(keys))
PY
); [ "${missing%% *}" = checked ] && [ "${missing#checked }" -gt 100 ] 2>/dev/null && pass "every interface text has German and Turkish (${missing#checked } texts)" || fail "translation missing: $missing"
mkdir "$T11/c"; for f in "$K"/src/app/*.swift; do sed 's/^@main$//' "$f" > "$T11/c/$(basename "$f")"; done; cp "$K/tests/command_test.swift" "$T11/c/main.swift"
/usr/bin/swiftc -O -target arm64-apple-macos26.0 -sdk "$SDK11" -o "$T11/ct" "$T11"/c/*.swift 2>/dev/null
r=$(OKUMA_DEV_SCRIPTS="$K" OKUMA_PYTHON="$PY" OKUMA_SETTINGS="$T11/s.json" OKUMA_BR_FOLDER="$T11/br" "$T11/ct" 2>/dev/null); [ "$r" = "de tr ui skip defaults keep notify migrate api hotkey sourceonly settingssize chain handoff shortcuts automodel languages recent round1 rebuild handtest chips colors audiolangs outweb" ] && pass "the window passes the source language (detected de, chosen tr) and its interface language; a skipped component is remembered; a service uses the saved defaults; \"Use these settings for the shortcuts\" saves them without a job and its line goes with the next change; the notification payload (Open, Show in Finder, Open Log); the first version's folders move to the new bundle id; the API engine passes preset, URL and model, an older \"groq\" choice becomes it; the ⌃⌥⇧T option restores the pasteboard and takes the Services key away and back; no target means source only; Settings opens each tab at its measured content height, clamped to the screen's visible frame; the fallback chain follows the dragged order and switches, the result names the engines (Groq 40 · Claude 5 · Apple 1); a command-line result becomes a Ready row; each shortcut's state and a service on the same key; Auto's model order and names; audio languages: every language recorded unless switched off, source only records its language" || fail "source language command: $r"
# the preview of an image that takes long to read, with a stand-in for ocr where the app has its own (<resources>/scripts/bin/ocr)
mkdir -p "$T11/scripts/bin" "$T11/pics"; touch "$T11/pics/slow.png" "$T11/pics/quick.png"
printf '#!/bin/bash\ncase "$2" in *slow.png) sleep 4;; esac\necho %s\n' "'{\"pages\":[{\"lines\":[{\"t\":\"Ein kurzer Satz.\"}]}]}'" > "$T11/scripts/bin/ocr"; chmod +x "$T11/scripts/bin/ocr"
r=$(OKUMA_OCR_SLOW=1.5 OKUMA_DEV_SCRIPTS="$K" OKUMA_PYTHON="$PY" OKUMA_SETTINGS="$T11/s2.json" "$T11/ct" --ocr "$T11/pics" 2>/dev/null); [ "$r" = "preview ok" ] && pass "preview of an image that takes long to read: the line after the limit, only for that image, gone when it is read" || fail "preview of a slow image: $r"
/usr/bin/trash "$T11/scripts"
# Developer mode: devScripts (here OKUMA_DEV_SCRIPTS, the test override) points to a copy of the repository
D11="$T11/devcopy"; mkdir -p "$D11"; cp "$K"/*.py "$K/messages.json" "$K/api_presets.json" "$D11/"; cp -R "$K/bin" "$D11/"
s_dev=$(OKUMA_DEV_SCRIPTS="$D11" OKUMA_SETTINGS="$T11/s.json" "$T11/ct" --script 2>/dev/null)
s_none=$(OKUMA_DEV_SCRIPTS="$T11/no-such-folder" OKUMA_SETTINGS="$T11/s.json" "$T11/ct" --script 2>/dev/null)
printf 'Ein kurzer Satz für den Entwicklertest. Noch ein Satz.\n' > "$T11/dev.md"
r_dev=$(OKUMA_SESSIZ=1 "$PY" "$s_dev" "$T11/dev.md" --hedef "$T11/devout" --json 2>&1)
[ "$s_dev" = "$D11/make_reader.py" ] && [ -s "$(J "$r_dev" html)" ] && [ -z "$s_none" ] \
  && pass "developer mode: the command path runs the scripts of the given folder; a folder without make_reader.py is ignored" \
  || fail "developer mode: $s_dev | $s_none | $(echo "$r_dev" | tail -1)"
cp "$K/tests/worker_test.swift" "$T11/main.swift"
/usr/bin/swiftc -O -target arm64-apple-macos26.0 -sdk "$SDK11" -o "$T11/wt" "$K/src/app/Worker.swift" "$K/src/app/Store.swift" "$K/src/app/PageColors.swift" "$T11/main.swift" 2>/dev/null
printf 'Erster Satz hier ist lang genug. Zweiter Satz ist auch lang genug.\n\nDritter Satz ist hier.\n' > "$T11/a.md"; mkdir -p "$T11/o1" "$T11/o2"
r=$(OKUMA_SETTINGS="$T11/s.json" "$T11/wt" "$PY" "$K/make_reader.py" "$T11/a.md" "$T11/o1") && pass "the window ran the worker and read the result ($r)" || fail "worker link: $r"
r=$(OKUMA_MOCK_DELAY=1.5 OKUMA_SETTINGS="$T11/s.json" "$T11/wt" "$PY" "$K/make_reader.py" "$T11/a.md" "$T11/o2" stop) && pass "Stop: process group stopped, no folder left" || fail "Stop: $r"
r=$(OKUMA_MOCK_DELAY=1.5 OKUMA_SETTINGS="$T11/s.json" "$T11/wt" "$PY" "$K/make_reader.py" "$T11/a.md" "$T11/o3" stop-next) && pass "Stop, then a new job on the same worker: its own result, one end per job ($r)" || fail "stop then next: $r"
r=$(OKUMA_SETTINGS="$T11/s.json" "$T11/wt" "$PY" "$K/make_reader.py" "$T11/a.md" "$T11/o8" stop-late) && pass "Stop when the last file is already in its place: the window shows the result ($r)" || fail "late Stop: $r"
r=$(OKUMA_SETTINGS="$T11/s.json" "$T11/wt" "$PY" "$K/make_reader.py" "$T11/a.md" "$T11/o4" multi) && pass "two sources, one missing: done with one file and the error listed, one end ($r)" || fail "multi: $r"
r=$(OKUMA_SETTINGS="$T11/s.json" "$T11/wt" "$PY" "$K/make_reader.py" "$T11/a.md" "$T11/o6" skipwait) && pass "a limit wait shows Continue with the next engines; the choice reaches the worker ($r)" || fail "continue while waiting: $r"
r=$(OKUMA_STOP_GRACE=3 OKUMA_SETTINGS="$T11/s.json" "$T11/wt" "$PY" "$K/make_reader.py" "$T11/a.md" "$T11/o9" stop-deaf) && pass "Stop with a worker that does not answer: ended by force after the time it may take ($r)" || fail "Stop with a worker that does not answer: $r"
r=$(OKUMA_SETTINGS="$T11/s.json" "$T11/wt" "$PY" "$K/make_reader.py" "$T11/a.md" "$T11/o7" ocrwait) && pass "text recognition that takes long: the line without buttons, gone with the next progress ($r)" || fail "line while macOS prepares its text recognition: $r"
r=$(OKUMA_SETTINGS="$T11/s.json" "$T11/wt" "$PY" "$K/make_reader.py" "$T11/a.md" "$T11/o5" runfail) && pass "a worker that can't start: failed with the reason, one end ($r)" || fail "run failure: $r"
# The command line (~/.local/bin, agents) ends like a job of the app: the result goes to the app's job list, nothing opens
TH="$(mktemp -d)"; printf 'Erster Satz hier ist lang genug. Zweiter Satz ist auch lang genug.\n' > "$TH/h.md"
env -u OKUMA_SESSIZ OKUMA_HANDOFF_FILE="$TH/url" OKUMA_SETTINGS="$TH/s.json" "$PY" "$K/make_reader.py" "$TH/h.md" "$TH/missing.md" --hedef "$TH/o" --langs "" --audio none >/dev/null 2>&1
r=$("$PY" -c 'import base64,json,sys,urllib.parse as u; s=open(sys.argv[1]).read(); q=u.parse_qs(u.urlparse(s).query)["d"][0]; d=json.loads(base64.urlsafe_b64decode(q+"="*(-len(q)%4))); print(s.split("?")[0], len(d["results"]), len(d["errors"]), d["results"][0]["html"].endswith(".html"), d["errors"][0]["source"].endswith("missing.md"))' "$TH/url" 2>&1)
[ "$r" = "bilingual-reader://finished 1 1 True True" ] && pass "command line: the result (1 ready, 1 failed) goes to the app's job list (bilingual-reader://finished), no folder is opened" || fail "command line hand-over: $r"
/usr/bin/trash "$TH"
# Languages of languages.json beyond the first six: a French tab with its voice locale, a Persian tab right to left
TL="$(mktemp -d)"; printf 'Heute gehen wir in den Park. Danach essen wir zusammen zu Abend.\n' > "$TL/l.md"
"$PY" "$K/make_reader.py" "$TL/l.md" --hedef "$TL/o" --langs fr,fa --engine mock --fallback none >/dev/null 2>&1
h=$(ls "$TL"/o/*/*.html 2>/dev/null | head -1)
grep -q 'data-v="fr"' "$h" && grep -q 'data-v="fa"' "$h" && grep -q '"fr": "fr-FR"' "$h" && grep -q ':is(\[lang="ar"\],\[lang="ps"\],\[lang="fa"\],\[lang="ur"\])' "$h" \
  && pass "more languages: French and Persian tabs, French voice locale, Persian right to left like Arabic" || fail "languages: $(ls "$TL/o" 2>&1 | head -3)"
/usr/bin/trash "$TL"
# The .dmg opens as the drag-to-install window: app left, Applications right (dmgbuild writes .DS_Store without Finder)
if online "the .dmg window (dmgbuild comes from PyPI)"; then
TD="$(mktemp -d)"; mkdir -p "$TD/X.app/Contents/MacOS"; cp /usr/bin/true "$TD/X.app/Contents/MacOS/X"
printf '<?xml version="1.0"?><plist version="1.0"><dict><key>CFBundleExecutable</key><string>X</string><key>CFBundleIdentifier</key><string>x.test.dmg</string></dict></plist>' > "$TD/X.app/Contents/Info.plist"
bash "$K/vendor/arac-gelistirme/make_dmg.sh" "$TD/X.app" "$TD/out" x.dmg "X Test" "$K/LICENSE" >/dev/null 2>&1
hdiutil attach -quiet -nobrowse -mountpoint "$TD/m" "$TD/out/x.dmg" 2>/dev/null
r=$(PYTHONPATH="$HOME/Library/Caches/make_dmg/dmgbuild-2.0.0" "$PY" -c 'import ds_store,sys; d=ds_store.DSStore.open(sys.argv[1]+"/.DS_Store","r"); print(sorted((e.filename, tuple(e.value)) for e in d if e.code==b"Iloc"))' "$TD/m" 2>&1)
lnk=$(readlink "$TD/m/Applications" 2>/dev/null); hdiutil detach -quiet "$TD/m" 2>/dev/null
[ "$r" = "[('Applications', (480, 190)), ('LICENSE', (160, 330)), ('X.app', (160, 190))]" ] && [ "$lnk" = /Applications ] && [ -s "$TD/out/x.dmg.sha256" ] \
  && pass "dmg: drag-to-install window (app 160,190, Applications 480,190, arrow background), .sha256" || fail "dmg: $r $lnk"
/usr/bin/trash "$TD"
fi
if online "Microsoft's voice list"; then
r=$("$PY" - "$OKUMA_READER/languages.json" <<'PY'
import asyncio, json, os, sys
sys.path.insert(0, os.path.expanduser("~/Library/Caches/bilingual-reader/pylib"))
import edge_tts
have = {v["ShortName"] for v in asyncio.run(edge_tts.list_voices())}
gone = [n for x in json.load(open(sys.argv[1])) for n in x["voices"] if n not in have]
print("ok %d" % len(have) if not gone else "gone %s" % gone)
PY
); [[ "$r" == ok* ]] && pass "every voice of languages.json is in Microsoft's list (${r#ok } voices there)" || fail "voices: $r"
fi
mkdir "$T11/q"; cp "$K/tests/jobqueue_test.swift" "$T11/q/main.swift"
/usr/bin/swiftc -O -target arm64-apple-macos26.0 -sdk "$SDK11" -o "$T11/jq" "$K/src/app/JobQueue.swift" "$K/src/app/Worker.swift" "$K/src/app/Store.swift" "$K/src/app/PageColors.swift" "$T11/q/main.swift" 2>/dev/null
r=$("$T11/jq" 2>&1) && pass "job list: every state change, Stop while queued, Stop all, Remove, a press while stopping is queued" || fail "job list: $r"
r=$(OKUMA_MOCK_DELAY=1.5 OKUMA_SETTINGS="$T11/s.json" "$T11/jq" "$PY" "$K/make_reader.py" "$T11/a.md" "$T11/jqo" 2>&1) && pass "job list with the real worker: Stop shows stopping until the process ended, the next press waits and runs ($r)" || fail "job list, real worker: $r"
/usr/bin/trash "$T11"
}

g_py() {
echo "12) the Python tests of tests/ (mock engine, fake programs)"
r=$("$PY" "$K/tests/rebuild_test.py" "$K" 2>&1) && pass "$r" || fail "reading file only / rebuild: $r"
if need_browser "recorded audio of a rebuilt reading file"; then r=$("$PY" "$K/tests/old_audio_test.py" "$K" 2>&1); c=$?; could_not_run $c "$r" "recorded audio of a rebuilt reading file" || { [ $c = 0 ] && pass "$r" || fail "old audio: $r"; }; fi
r=$("$PY" "$K/tests/slow_engine_test.py" "$K" 2>&1) && pass "a translation part slower than 90 s hands the rest to the next engine of the fallback order ($r)" || fail "slow engine: $r"
r=$("$PY" "$K/tests/ytdlp_path_test.py" "$K" 2>&1) && pass "yt-dlp in the app's tools folder or \$TMPDIR: the child process (python -m yt_dlp) imports it too" || fail "yt-dlp path: $r"
r=$("$PY" "$K/tests/components_order_test.py" "$K" 2>&1) && pass "components: Homebrew and system copies before the app's own download; status shows version and path; Check for Updates compares only the app's copies (3.1.2 < 3.15)" || fail "components order: $r"
r=$("$PY" "$K/tests/claude_code_test.py" "$K" 2>&1) && pass "Claude Code in Components: an existing copy (native, npm) is used and kept; Anthropic.s install.sh runs saved, without input or API key, with a time limit; the result is read from the installed program, its signature checked after; the engine then names the login command" || fail "Claude Code: $r"
if need_browser "own-language sentences (read in parts in the page)"; then r=$("$PY" "$K/tests/own_lang_test.py" "$K" 2>&1) && pass "an English sentence in a Turkish paragraph is marked for its own voice (plain, bold, code, list item); an English run of 4+ words set off by quotes or bold too, and the page reads that sentence in parts (tr, en, tr); a plain or short run is not ($r)" || fail "own-language sentences: $r"; fi
# German abbreviations followed by a capital ("z. B. unter", "Fr. Cordes") are not sentence ends, in the page (segCuts, node:
# the same ICU sentence rules as Chrome) and in the translation (translate_doc.repair); both read the list from languages.json
r=$("$PY" "$K/tests/breaks_test.py" "$K" 2>&1) && pass "PDF paragraphs from the layout keep sentences whole; the paragraph break check joins only suspicious breaks, never changes the text; glossary \"!\" forms; buildinfo terms ($r)" || fail "paragraph breaks: $r"
r=$(OKUMA_LAYOUT=file "$PY" -W ignore "$K/tests/web_test.py" "$K" 2>&1); c=$?; case "$c:$r" in 77:*) could_not_run $c "$r" "web pages as a source";; 0:*checks) pass "web pages as a source (local pages): main text with title, headings and lists; menu, advert, footer, comments removed; blocks of a list or topic page in order; MSN from its JSON; author, date and address none, at the top or the end; a login page and a 403 say to open the page in the browser; a missing trafilatura asks to install it ($r)";; *) fail "web pages: $r";; esac
r=$("$PY" "$K/tests/retranslate_test.py" "$K" 2>&1) && pass "flagged paragraphs translated again: only the flagged one changes, a copy's flags do not reach the rebuilt page ($r)" || fail "retranslate: $r"
r=$("$PY" "$K/tests/level_test.py" "$K" 2>&1) && pass "language levels with the mock engine: translation at a level, simplified source as one sentence unit, malformed answers keep the source, rebuild keeps the level ($r)" || fail "levels: $r"
r=$("$PY" "$K/tests/word_meanings_test.py" "$K" 2>&1) && pass "word meanings with the mock engine: per paragraph, only words that stand in it, kept on rebuild, new for an edited paragraph, the reader's requested meanings filed by kind ($r)" || fail "word meanings: $r"
r=$("$PY" "$K/tests/word_cards_test.py" "$K" 2>&1) && pass "word cards from the page with the mock engine into the card file beside the reading file: entries in the Kelime Kartı format, appended under a dated heading, duplicates skipped, malformed answers change nothing ($r)" || fail "word cards: $r"
r=$("$PY" "$K/tests/check_edit_test.py" "$K" 2>&1) && pass "second-engine check and page edits with the mock engine: reported translations fixed, bad replies change nothing, only changed sentences translated ($r)" || fail "check/edit: $r"
r=$("$PY" "$K/tests/page_edits_test.py" "$K" 2>&1) && pass "page edits, flagged paragraphs and the second engine's corrections change only what changed, in every kind of block and mark, and only in their own paragraph ($r)" || fail "page edits: $r"
r=$("$PY" "$OKUMA_READER/../tests/test_verse_marks.py" 2>&1); c=$?; could_not_run $c "$r" "verse marks of a page made again" || { [ $c = 0 ] && pass "each verse keeps its own recording when a page is made again" || fail "verse marks: $r"; }
r=$("$PY" "$K/tests/sentence_split_test.py" "$K" 2>&1) && pass "abbreviations: the page and the translation split sentences alike ($r: z. B., Fr., d. h., usw., S. 12, no-break space, Arabic د. ص. ؟ ، ؛; so., us., م. stay ends)" || fail "abbreviations: $r"
# The interface texts of the page and of the app: every text the page asks for has its row, three languages, the same placeholders; German says du
r=$("$PY" "$K/tests/ui_text_test.py" "$K" 2>&1) && pass "interface texts: every key of the page translated, German says du to the reader, no Turkish ending on a placeholder ($r)" || fail "interface texts: $r"
r=$("$PY" "$K/tests/page_review_py_test.py" "$OKUMA_READER" 2>&1) && pass "reading page review (Python): a fresh audio cache without its page is kept, German Tag (day) is not glossed" || fail "reading page review (Python): $r"
r=$("$PY" "$K/tests/stop_test.py" "$K/make_reader.py" 2>&1) && pass "Stop at each of the first steps, while the page is built, its audio recorded and the file put in its place: nothing left, or a whole file" || fail "Stop at each step: $r"
r=$("$PY" "$K/voice_catalog.py" list | "$PY" -c 'import json,sys; d=json.load(sys.stdin); L=[x["code"] for x in json.load(open(sys.argv[1]))]; ok=set(d)==set(L) and len(L)>=40 and all(v["auto_microsoft"] for v in d.values()) and all((v["auto_mac"] is None) == (not v["mac_good"]) for v in d.values()); print(sum(len(v["mac"]) for v in d.values()), sum(len(v["microsoft"]) for v in d.values()), len(L)) if ok else sys.exit(1)' "$OKUMA_READER/languages.json") && pass "voice list: $(cut -d" " -f3 <<<"$r") languages of languages.json, Mac $(cut -d" " -f1 <<<"$r"), Microsoft $(cut -d" " -f2 <<<"$r") voices; Auto set in every language" || fail "voice list"
}

# ---------------------------------------------------------------------------------------------------------------------------
# Running the groups. A group runs in a subshell with its own folder ($T), TMPDIR, output folder, translation cache and
# level-list folder; its output goes into $TROOT/<group>.log, its counts and time into $TROOT/<group>.counts.
run_group() {
  local name=$1
  (
    T="$TROOT/$name"; mkdir -p "$T/tmp"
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
