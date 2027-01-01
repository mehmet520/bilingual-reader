#!/bin/bash
# sync_vendor.sh - refreshes vendor/ from the skills, as committed there (an edit that is not finished never gets into the app); build_app.sh --sync-vendor runs it.
# Usage: bash scripts/sync_vendor.sh [--worktree]     --worktree: the folder as it is, to try uncommitted edits
#   AGENT_SKILLS: another folder than ~/.agent-skills, e.g. a git worktree of a branch
# vendor/SOURCES.txt says which commit it is, and every folder that was taken.
set -euo pipefail
K="$(cd "$(dirname "$0")/.." && pwd)"; V="$K/vendor"; SKLIVE="${AGENT_SKILLS:-$HOME/.agent-skills}"; SK="$SKLIVE"; WORKTREE=0; [ "${1:-}" = --worktree ] && WORKTREE=1
# What is taken, one skill a line: its folder, then the folders and files of it; VERSION comes along by itself. A new module of the reading page: one line here
# and one in reader_page.py (_PAGE_MODULES); build_app.sh puts every one of them into the app, except the two marked there.
TAKE=(
  "yapay-zeka-motorlari-modulu scripts/ai_engines scripts/apple_model.swift" # how an AI engine is asked; Apple's model is built from its source by build_app.sh
  "bilingual-reader scripts assets tests"                                    # the page builder, the page's own style and JavaScript, its own tests
  "icerik-cikarma scripts/ocr.swift scripts/document_text tests/make_documents.py"     # reading documents: the package, its text recognition, sample documents for the tests
  "arac-gelistirme scripts/bundle_python.sh scripts/make_dmg.sh scripts/dmg-background.tiff"
  "sayfa-cekirdegi assets scripts/page_core.py scripts/page_sentences.py scripts/whole_file.py scripts/run_group.py scripts/address_check.py tests/browser.mjs tests/webkit.mjs tests/webkit_view.swift"     # the page core, where a sentence ends; address_check.py is for tests/ui_text_test.py, browser.mjs for the page tests, webkit.mjs and its program for them in the engine of Safari
  "tema-modulu assets scripts/theme_head.py scripts/palettes.py"             # themes, theme editor, language colours, palettes
  "kelime-verisi scripts/word_entry"                                         # the word entry, simplemma
  "kelime-anlamlari-modulu assets scripts/word_meanings"
  "kelime-karti-modulu assets scripts/word_cards"
  "ayarlar-modulu assets scripts/settings_panel.py"                          # settings and notices
  "icindekiler-modulu assets scripts/contents_panel.py"
  "bul-modulu assets scripts/page_find.py"
  "yazdirma-modulu assets scripts/page_print.py"
  "notlar-modulu assets scripts/page_notes.py"                               # sticky notes and the Scratchpad
  "zamanlayici-modulu assets scripts/page_timer.py"
  "okuma-duzeni-modulu assets scripts/reading_view.py"                       # one text or all, the place read last, read marks, the toolbar
  "iki-dilli-duzen-modulu assets scripts/two_languages.py"                    # two languages side by side or one under the other, language buttons and keys
  "sesli-okuma-modulu assets scripts"                                          # reading aloud: the page's part, and the recording of its audio
  "metin-duzeltme-modulu assets scripts"                                        # a text corrected in place or flagged, and the list of both
  "klasor-secimi-modulu assets scripts/folder_choice.py"
  "klasordeki-belge-modulu assets scripts/folder_document.py"                 # Saving and Backup: keeps the notes file; the notes module brings it
  "yapay-zeka-koprusu-modulu assets scripts/ai_bridge templates"             # the AI bridge, without KaTeX: an answer file with formulas loads it
)
# never taken: the term tools and the Shaikh Hamdullah Mushaf font (its license allows no redistribution; the user adds it in Components), KaTeX, build leftovers
NOT=(--exclude __pycache__ --exclude .DS_Store --exclude .gitignore --exclude backups --exclude katex --exclude terms --exclude 'shaikh-hamdullah-mushaf*' --exclude 'Shaikh-Hamdullah-Mushaf*')
if [ $WORKTREE = 0 ]; then
  git -C "$SKLIVE" rev-parse -q --verify HEAD >/dev/null 2>&1 || { echo "sync_vendor: $SKLIVE is no git repository with a commit; use --worktree" >&2; exit 1; }
  SK="$(mktemp -d -t bilingual-reader-skills)"; trap 'rm -rf "$SK"' EXIT
  git -C "$SKLIVE" archive HEAD | /usr/bin/tar -x -C "$SK"
fi
P=()
for line in "${TAKE[@]}"; do
  read -r -a x <<<"$line"; m="${x[0]}"
  for p in "${x[@]:1}"; do
    [ -e "$SK/$m/$p" ] || { echo "sync_vendor: no $m/$p in $SKLIVE" >&2; exit 1; }
    to="$V/$m/$p"; case "$m" in icerik-cikarma|arac-gelistirme) to="$V/$m/$(basename "$p")";; esac     # these two lie flat in vendor/
    mkdir -p "$(dirname "$to")"
    if [ -d "$SK/$m/$p" ]; then /usr/bin/rsync -a --checksum --delete --delete-excluded "${NOT[@]}" $([ "$p" = tests ] || echo --exclude=test_*) "$SK/$m/$p/" "$to/"; else cp "$SK/$m/$p" "$to"; fi
    P+=("$m/$p")
  done
  [ ! -f "$SK/$m/VERSION" ] || { cp "$SK/$m/VERSION" "$V/$m/VERSION"; P+=("$m/VERSION"); }
done
# "with changes" when those folders had uncommitted edits (--worktree; a release stops)
st=""; [ $WORKTREE = 0 ] || st="$(git -C "$SKLIVE" status --porcelain -- "${P[@]}" 2>/dev/null)"
printf '%s\n' "agent-skills $(git -C "$SKLIVE" rev-parse --short HEAD 2>/dev/null || echo unknown) $([ -z "$st" ] && echo committed || echo "with changes")" "${P[@]}" > "$V/SOURCES.txt"
