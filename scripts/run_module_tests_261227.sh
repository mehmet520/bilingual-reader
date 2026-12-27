#!/bin/bash
# all module test suites once (27.12.2026 fix rounds); screenshots into docs/shots-261227d-<module>/ (Claude round); browsers with the network blocked
S=~/.agent-skills; D=~/Agent-Works/41_Okuma-Dosyasi-Hizli-Islem/docs; P=~/Agent-Works/00_Ortak/python3; N=/opt/homebrew/bin/node
LOG=$D/review-261227/test-run.log; : > $LOG
export PYTHON=$P
# exit 77: the suite was skipped (no browser, …): said as SKIPPED, never counted as passed (Claude L23)
run() { local name=$1; shift; local t0=$(date +%s); echo "=== $name" >> $LOG; "$@" > /tmp/tr.$$ 2>&1; local rc=$?; tail -4 /tmp/tr.$$ >> $LOG; if [ $rc -eq 77 ]; then echo "--- SKIPPED $(( $(date +%s)-t0 ))s" >> $LOG; else echo "--- rc=$rc $(( $(date +%s)-t0 ))s" >> $LOG; fi; }
mkdir -p $D/shots-261227d-kelime-anlamlari
for m in sayfa-cekirdegi:test_page_core ayarlar-modulu:test_settings_panel icindekiler-modulu:test_contents_panel bul-modulu:test_page_find yazdirma-modulu:test_page_print notlar-modulu:test_page_notes; do
  mod=${m%%:*}; t=${m##*:}; sh=$D/shots-261227d-${mod%-modulu}; mkdir -p $sh
  (cd $S/$mod && run "$mod $t" $N tests/$t.mjs $sh)
done
(cd $S/klasor-secimi-modulu && run "klasor test_folder_choice" $P tests/test_folder_choice.py)
(cd $S/yapay-zeka-koprusu-modulu && run "kopru test_ai_bridge" $P tests/test_ai_bridge.py && run "kopru test_ai_bridge_page" $P tests/test_ai_bridge_page.py)
(cd $S/kelime-verisi && run "kelime-verisi" $P tests/test_word_entry.py)
(cd $S/kelime-karti-modulu && run "kelime-karti" $P tests/test_word_cards.py && run "kelime-karti page" $N tests/test_word_cards_page.mjs)
(cd $S/kelime-anlamlari-modulu && run "kelime-anlamlari test_word_meanings" $P tests/test_word_meanings.py && run "kelime-anlamlari page_test" $N tests/page_test.mjs $D/shots-261227d-kelime-anlamlari && run "kelime-anlamlari test_levels" $P tests/test_levels.py)
(cd $S/tema-modulu && run "tema test_apply_theme" $P tests/test_apply_theme.py && run "tema test_theme_editor" $P tests/test_theme_editor.py && run "tema apply_theme --check" $P scripts/apply_theme.py --check)
(cd ~/Agent-Works/41_Okuma-Dosyasi-Hizli-Islem && run "BR test_all" bash test_all.sh)
rm -f /tmp/tr.$$; echo "=== DONE" >> $LOG
