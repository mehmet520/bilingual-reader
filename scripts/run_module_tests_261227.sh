#!/bin/bash
# The shared page modules' test suites (~/.agent-skills/*-modulu, sayfa-cekirdegi, kelime-verisi; zamanlayici-modulu's screenshots go into docs/shots-TAG-timer/), several at a time: every suite is
# independent (its own mktemp -d folder and browser profile, a port the browser chooses itself, only its own processes ended), so
# they run in parallel; each writes its own log, the end merges them with exit code and time per suite and the total wall time.
# Usage: bash scripts/run_module_tests_261227.sh [-j N] [--serial] [--only name,name] [--shots TAG] [--with-br]
#   -j N       N suites at a time (default 4); --serial: one at a time (the same as -j 1)
#   --only     only the suites whose names contain one of the words (e.g. --only notlar,sayfa-cekirdegi)
#   --shots    the screenshots go into docs/shots-TAG-<module>/ (default: today, yymmdd)
#   --with-br  then Bilingual Reader's test_all.sh, alone (it is not parallel-safe yet: see DURUM.md)
#   ENGINE=webkit   every browser suite in the engine of Safari (sayfa-cekirdegi/tests/webkit.mjs): for a look at one; what that engine cannot do on a Mac (touch events,
#                   Reduce Motion, the accessibility tree, a folder chosen) fails there and is no fault of the module
#   SKILLS=<folder>  the modules of another tree (a git worktree) instead of ~/.agent-skills
# A test file of the modules that is not in the list below is named at the end.
# Output: docs/test-runs/<yymmdd-HHMMSS>/<suite>.log and summary.log (also printed). Exit code 77 of a suite: SKIPPED, never passed.
set -u
K="$(cd "$(dirname "$0")/.." && pwd)"; S="${SKILLS:-$HOME/.agent-skills}"; D="$K/docs"; P="$HOME/Agent-Works/00_Ortak/python3"
N="$(command -v node || echo /opt/homebrew/bin/node)"
if [ "${1:-}" = "--one" ]; then   # one suite (called by xargs): name, folder, command; log, exit code and seconds into the run folder
  name="$2"; dir="$3"; cmd="$4"; out="$RUN/$name"; t0=$(date +%s)
  ( cd "$dir" && eval "$cmd" ) > "$out.log" 2>&1; rc=$?
  echo "$rc $(( $(date +%s) - t0 ))" > "$out.rc"; exit 0
fi
J=4; ONLY=""; TAG="$(date +%y%m%d)"; BR=0
while [ $# -gt 0 ]; do case "$1" in -j) J="$2"; shift 2;; --serial) J=1; shift;; --only) ONLY="$2"; shift 2;; --shots) TAG="$2"; shift 2;; --with-br) BR=1; shift;; *) echo "unknown option $1" >&2; exit 2;; esac; done
export RUN="$D/test-runs/$(date +%y%m%d-%H%M%S)-${ENGINE:-edge}-$$"; mkdir -p "$RUN";   # of this run alone: two runs of one second would write into each other's results
 export PYTHON="$P"
shotdir() { local d="$D/shots-$TAG-$1"; mkdir -p "$d"; echo "$d"; }
# name | folder | command (run in that folder)
LIST="$RUN/suites.tsv"
{
printf '%s\t%s\t%s\n' klasordeki-two-browsers "$S/klasordeki-belge-modulu" "\"$N\" tests/test_two_browsers.mjs"   # the longest first
printf '%s\t%s\t%s\n' klasordeki-document "$S/klasordeki-belge-modulu" "\"$N\" tests/test_folder_document.mjs"
printf '%s\t%s\t%s\n' okuma-duzeni "$S/okuma-duzeni-modulu" "\"$N\" tests/test_reading_view.mjs"
printf '%s\t%s\t%s\n' okuma-duzeni-kept "$S/okuma-duzeni-modulu" "\"$N\" tests/test_kept.mjs"
printf '%s\t%s\t%s\n' notlar-two-browsers "$S/notlar-modulu" "\"$N\" tests/test_notes_two_browsers.mjs"
printf '%s\t%s\t%s\n' klasordeki-rules "$S/klasordeki-belge-modulu" "\"$N\" tests/test_rules.mjs"
printf '%s\t%s\t%s\n' tema-palette_colors "$S/tema-modulu" "\"$N\" tests/test_palette_colors.mjs"
for m in notlar-modulu:test_page_notes sayfa-cekirdegi:test_page_core ayarlar-modulu:test_settings_panel icindekiler-modulu:test_contents_panel bul-modulu:test_page_find yazdirma-modulu:test_page_print; do
  mod=${m%%:*}; t=${m##*:}; printf '%s\t%s\t%s\n' "$mod" "$S/$mod" "\"$N\" tests/$t.mjs \"$(shotdir "${mod%-modulu}")\""
done
printf '%s\t%s\t%s\n' sesli-okuma "$S/sesli-okuma-modulu" "\"$N\" tests/test_read_aloud.mjs"
printf '%s\t%s\t%s\n' sesli-okuma-messages "$S/sesli-okuma-modulu" "\"$P\" tests/test_messages.py"
printf '%s\t%s\t%s\n' iki-dilli-duzen "$S/iki-dilli-duzen-modulu" "\"$N\" tests/test_two_languages.mjs"
printf '%s\t%s\t%s\n' sohbet-layout "$S/sohbet-okuma-dosyasi" "\"$N\" tests/test_layout.mjs"
printf '%s\t%s\t%s\n' metin-duzeltme "$S/metin-duzeltme-modulu" "\"$N\" tests/test_corrections.mjs"
printf '%s\t%s\t%s\n' metin-duzeltme-py "$S/metin-duzeltme-modulu" "\"$P\" tests/test_text_corrections.py"
printf '%s\t%s\t%s\n' quiz-page "$S/quiz-modulu" "\"$N\" tests/test_page_quiz.mjs"
printf '%s\t%s\t%s\n' quiz-storage "$S/quiz-modulu" "\"$N\" tests/test_quiz_storage.mjs"
printf '%s\t%s\t%s\n' quiz-guards "$S/quiz-modulu" "\"$N\" tests/test_quiz_guards.mjs"
printf '%s\t%s\t%s\n' quiz-print "$S/quiz-modulu" "\"$N\" tests/test_quiz_print.mjs"
printf '%s\t%s\t%s\n' quiz-judging "$S/quiz-modulu" "\"$N\" tests/test_judging.mjs"   # no browser
printf '%s\t%s\t%s\n' quiz-py "$S/quiz-modulu" "\"$P\" tests/test_page_quiz.py"
printf '%s\t%s\t%s\n' quiz-document "$S/quiz-modulu" "\"$N\" tests/test_quiz_document.mjs"
printf '%s\t%s\t%s\n' quiz-backup "$S/quiz-modulu" "\"$N\" tests/test_quiz_backup.mjs"
printf '%s\t%s\t%s\n' ayarlar-look "$S/ayarlar-modulu" "\"$N\" tests/test_look.mjs"
printf '%s\t%s\t%s\n' tema-palettes "$S/tema-modulu" "\"$N\" tests/test_palettes.mjs"
printf '%s\t%s\t%s\n' tema-store "$S/tema-modulu" "\"$N\" tests/test_theme_store.mjs"
printf '%s\t%s\t%s\n' basics-edge "$S/sayfa-cekirdegi" "\"$N\" tests/test_basics.mjs"   # a few checks of every module, the same in two engines
printf '%s\t%s\t%s\n' basics-webkit "$S/sayfa-cekirdegi" "ENGINE=webkit \"$N\" tests/test_basics.mjs"   # the engine of Safari: what fails there and is known stands in its last line
printf '%s\t%s\t%s\n' cekirdek-browser "$S/sayfa-cekirdegi" "\"$N\" tests/test_browser.mjs"
printf '%s\t%s\t%s\n' cekirdek-places "$S/sayfa-cekirdegi" "\"$N\" tests/test_places.mjs"
printf '%s\t%s\t%s\n' cekirdek-sentences "$S/sayfa-cekirdegi" "\"$N\" tests/test_sentences.mjs"
printf '%s\t%s\t%s\n' cekirdek-menu "$S/sayfa-cekirdegi" "\"$N\" tests/test_menu.mjs"
printf '%s\t%s\t%s\n' klasor-secimi "$S/klasor-secimi-modulu" "\"$P\" tests/test_folder_choice.py"
printf '%s\t%s\t%s\n' klasor-secimi-file "$S/klasor-secimi-modulu" "\"$N\" tests/test_folder_file.mjs"
printf '%s\t%s\t%s\n' klasor-secimi-chosen "$S/klasor-secimi-modulu" "\"$N\" tests/test_chosen_folder.mjs"
printf '%s\t%s\t%s\n' notlar-data "$S/notlar-modulu" "\"$N\" tests/test_notes_data.mjs"
printf '%s\t%s\t%s\n' notlar-earlier "$S/notlar-modulu" "\"$N\" tests/test_notes_earlier.mjs"
printf '%s\t%s\t%s\n' notlar-look "$S/notlar-modulu" "\"$N\" tests/test_notes_look.mjs"
printf '%s\t%s\t%s\n' kopru-test_ai_bridge "$S/yapay-zeka-koprusu-modulu" "\"$P\" tests/test_ai_bridge.py"
printf '%s\t%s\t%s\n' kopru-test_ai_bridge_page "$S/yapay-zeka-koprusu-modulu" "\"$P\" tests/test_ai_bridge_page.py"
printf '%s\t%s\t%s\n' kopru-questions "$S/yapay-zeka-koprusu-modulu" "\"$N\" tests/test_questions.mjs"
printf '%s\t%s\t%s\n' kopru-data "$S/yapay-zeka-koprusu-modulu" "\"$N\" tests/test_bridge_data.mjs"
printf '%s\t%s\t%s\n' kopru-answers "$S/yapay-zeka-koprusu-modulu" "\"$N\" tests/test_answers.mjs"
printf '%s\t%s\t%s\n' kopru-style-text "$S/yapay-zeka-koprusu-modulu" "\"$N\" tests/test_style_text.mjs"
printf '%s\t%s\t%s\n' kopru-send-keys "$S/yapay-zeka-koprusu-modulu" "\"$N\" tests/test_send_and_keys.mjs"
printf '%s\t%s\t%s\n' kelime-verisi "$S/kelime-verisi" "\"$P\" tests/test_word_entry.py"
printf '%s\t%s\t%s\n' kelime-karti "$S/kelime-karti-modulu" "\"$P\" tests/test_word_cards.py"
printf '%s\t%s\t%s\n' kelime-karti-list "$S/kelime-karti-modulu" "\"$N\" tests/test_word_cards_list.mjs"
printf '%s\t%s\t%s\n' kelime-karti-storage "$S/kelime-karti-modulu" "\"$N\" tests/test_word_cards_storage.mjs"
printf '%s\t%s\t%s\n' kelime-karti-document "$S/kelime-karti-modulu" "\"$N\" tests/test_word_cards_document.mjs"
printf '%s\t%s\t%s\n' whole-file "$S/sayfa-cekirdegi" "\"$P\" tests/test_whole_file.py"
printf '%s\t%s\t%s\n' run-group "$S/sayfa-cekirdegi" "\"$P\" tests/test_run_group.py"
printf '%s\t%s\t%s\n' ai-engines "$S/yapay-zeka-motorlari-modulu" "\"$P\" tests/test_ai_engines.py"
printf '%s\t%s\t%s\n' ai-engines-programs "$S/yapay-zeka-motorlari-modulu" "\"$P\" tests/test_programs.py"
printf '%s\t%s\t%s\n' module-versions "$S/sayfa-cekirdegi" "\"$P\" tests/test_versions.py"
printf '%s\t%s\t%s\n' module-address "$S/sayfa-cekirdegi" "\"$P\" tests/test_address.py"
printf '%s\t%s\t%s\n' module-touch "$S/sayfa-cekirdegi" "\"$N\" tests/test_touch.mjs"
printf '%s\t%s\t%s\n' module-own-scroll "$S/sayfa-cekirdegi" "\"$P\" tests/test_own_scroll.py"
printf '%s\t%s\t%s\n' module-parts "$S/sayfa-cekirdegi" "\"$P\" tests/test_parts.py"
printf '%s\t%s\t%s\n' sayfa-kurulumu "$S/sayfa-kurulumu-modulu" "\"$N\" tests/test_page_setup.mjs"
printf '%s\t%s\t%s\n' sayfa-kurulumu-py "$S/sayfa-kurulumu-modulu" "\"$P\" tests/test_page_setup.py"
printf '%s\t%s\t%s\n' cekirdek-records "$S/sayfa-cekirdegi" "\"$N\" tests/test_records.mjs"
printf '%s\t%s\t%s\n' cekirdek-reveal "$S/sayfa-cekirdegi" "\"$N\" tests/test_reveal.mjs"
printf '%s\t%s\t%s\n' cekirdek-selection "$S/sayfa-cekirdegi" "\"$N\" tests/test_selection.mjs"
printf '%s\t%s\t%s\n' klasordeki-windows "$S/klasordeki-belge-modulu" "\"$N\" tests/test_windows.mjs"
printf '%s\t%s\t%s\n' klasordeki-marks "$S/klasordeki-belge-modulu" "\"$N\" tests/test_marks.mjs"
printf '%s\t%s\t%s\n' notlar-by-hand "$S/notlar-modulu" "\"$N\" tests/test_by_hand.mjs"
printf '%s\t%s\t%s\n' module-names "$S/sayfa-cekirdegi" "\"$N\" scripts/check_script.mjs names"   # a name nobody declares, in the joined script of every module (ESLint)
printf '%s\t%s\t%s\n' kelime-karti-page "$S/kelime-karti-modulu" "\"$N\" tests/test_word_cards_page.mjs"
printf '%s\t%s\t%s\n' kelime-anlamlari-test_word_meanings "$S/kelime-anlamlari-modulu" "\"$P\" tests/test_word_meanings.py"
printf '%s\t%s\t%s\n' kelime-anlamlari-page_test "$S/kelime-anlamlari-modulu" "\"$N\" tests/page_test.mjs \"$(shotdir kelime-anlamlari)\""
printf '%s\t%s\t%s\n' kelime-anlamlari-places "$S/kelime-anlamlari-modulu" "\"$N\" tests/places_test.mjs"
printf '%s\t%s\t%s\n' kelime-anlamlari-storage "$S/kelime-anlamlari-modulu" "\"$N\" tests/storage_test.mjs"
printf '%s\t%s\t%s\n' kelime-anlamlari-document "$S/kelime-anlamlari-modulu" "\"$N\" tests/document_test.mjs"
printf '%s\t%s\t%s\n' kelime-anlamlari-test_levels "$S/kelime-anlamlari-modulu" "\"$P\" tests/test_levels.py"
printf '%s\t%s\t%s\n' tema-test_apply_theme "$S/tema-modulu" "\"$P\" tests/test_apply_theme.py"
printf '%s\t%s\t%s\n' tema-test_theme_editor "$S/tema-modulu" "\"$P\" tests/test_theme_editor.py"
printf '%s\t%s\t%s\n' tema-apply_theme-check "$S/tema-modulu" "\"$P\" scripts/apply_theme.py --check"
printf '%s\t%s\t%s\n' zamanlayici-modulu "$S/zamanlayici-modulu" "\"$N\" tests/test_page_timer.mjs \"$(shotdir timer)\""   # its screenshots: docs/shots-TAG-timer/
} > "$RUN/all.tsv"
# Not in the list on purpose, both want the reader's own study pages on their command line, which are not in this repository:
#   quiz-modulu/tests/test_former_engine.mjs BODY.html            the former engine and the module side by side, before the module's rules change
#   klasordeki-belge-modulu/tests/test_old_pages.mjs PAGE.html …  files and pages of earlier versions, before the format of a file changes
UNLISTED="$(cd "$S" && ls -- *-modulu/tests/*test*.mjs *-modulu/tests/test_*.py sayfa-cekirdegi/tests/test_*.* kelime-verisi/tests/test_*.py 2>/dev/null | grep -v -e /test_former_engine.mjs -e /test_old_pages.mjs | while read -r t; do awk -F'\t' -v d="$S/${t%%/*}" -v f="tests/${t##*/}" '$2==d && index($3,f) {x=1} END {exit !x}' "$RUN/all.tsv" || printf '%s ' "$t"; done)"
awk -F'\t' -v only="$ONLY" 'only=="" {print; next} {n=split(only,w,","); for(i=1;i<=n;i++) if (index($1,w[i])) {print; next}}' "$RUN/all.tsv" > "$LIST"
T0=$(date +%s)
tr '\n' '\0' < "$LIST" | xargs -0 -S 8192 -P "$J" -I{} bash -c 'IFS=$(printf "\t") read -r n d c <<< "$1"; bash "$0" --one "$n" "$d" "$c"' "$0" {}
WALL=$(( $(date +%s) - T0 ))
SUM="$RUN/summary.log"; SERIAL=0; FAILS=0
{
  echo "module test suites, $J at a time: $(date '+%d.%m.%Y %H:%M')"
  while IFS=$'\t' read -r n d c; do
    read -r rc s < "$RUN/$n.rc" 2>/dev/null || { rc=x; s=0; }
    SERIAL=$((SERIAL + s)); st="rc=$rc"; [ "$rc" = 77 ] && st="SKIPPED"; [ "$rc" != 0 ] && [ "$rc" != 77 ] && FAILS=$((FAILS + 1))
    printf '%-40s %-8s %4ss  %s\n' "$n" "$st" "$s" "$(grep -E '"ok"|checks|passed|failed|FAIL' "$RUN/$n.log" | tail -1 | cut -c1-110)"
  done < "$LIST"
  [ -z "$UNLISTED" ] || echo "not in the list: $UNLISTED"
  echo "suites: $(wc -l < "$LIST" | tr -d ' '), failed: $FAILS; wall time ${WALL}s; the suites' own times added up ${SERIAL}s (one at a time)"
} | tee "$SUM"
if [ $BR = 1 ]; then t=$(date +%s); (cd "$K" && bash test_all.sh) > "$RUN/BR-test_all.log" 2>&1; echo "BR test_all.sh rc=$? $(( $(date +%s) - t ))s: $(tail -1 "$RUN/BR-test_all.log")" | tee -a "$SUM"; fi
[ $FAILS = 0 ]
