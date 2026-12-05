#!/bin/bash
# install.sh - developer tool: builds Bilingual-Reader.app in a temporary folder, installs it into ~/Applications (the only
# copy on this Mac) and lets macOS read its Services; the temporary copy goes to the Trash.
#   bash install.sh                          build and install (running it again is harmless)
#   bash install.sh path/to/Bilingual-Reader.app   install an app built elsewhere (it is left where it is)
#   bash install.sh --uninstall              the app to the Trash, its shortcut entries removed
# The shortcuts are the app's own Services (Info.plist NSServices, src/app/Services.swift): ⌃⌥⇧R file, ⌃⌥⇧T selected
# text, ⌃⌥⌘R window. The app writes its default keys on first launch. The Automator workflows of the first version
# (Okuma-Dosyasi*.workflow) are removed here when found: a key bound to two services reaches only one.
set -u
K="$(cd "$(dirname "$0")" && pwd)"; DEST="$HOME/Applications/Bilingual-Reader.app"
LSREG=/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister
ok() { echo "  ✓ $*"; }; err() { echo "  ✗ $*"; }
pbs_remove() {   # removes NSServicesStatus entries whose name contains one of the arguments
  "$HOME/Agent-Works/00_Ortak/python3" - "$@" <<'PY'
import plistlib, subprocess, sys
raw = subprocess.run(["/usr/bin/defaults", "export", "pbs", "-"], capture_output=True).stdout
prefs = plistlib.loads(raw) if raw.strip() else {}
st = prefs.get("NSServicesStatus", {})
gone = [k for k in list(st) if any(a in k for a in sys.argv[1:])]
for k in gone:
    del st[k]
if gone:
    subprocess.run(["/usr/bin/defaults", "import", "pbs", "-"], input=plistlib.dumps(prefs), check=True)
print(len(gone))
PY
}
old_workflows() {
  for w in Okuma-Dosyasi.workflow Okuma-Dosyasi-Metin.workflow; do
    [ -d "$HOME/Library/Services/$w" ] && /usr/bin/trash "$HOME/Library/Services/$w" && ok "old workflow to the Trash: $w"
  done
  n=$(pbs_remove "(null) - Okuma dosyası yap - runWorkflowAsService" "(null) - Seçili metinden okuma dosyası yap - runWorkflowAsService")
  [ "$n" != 0 ] && ok "old shortcut entries removed: $n"
}

if [ "${1:-}" = "--uninstall" ]; then
  [ -d "$DEST" ] && /usr/bin/trash "$DEST" && ok "app to the Trash: $DEST"
  ok "shortcut entries removed: $(pbs_remove "io.github.mehmet520.bilingual-reader - " "com.myilm.okumadosyasi - ")"
  old_workflows
  /System/Library/CoreServices/pbs -flush; /System/Library/CoreServices/pbs -update
  exit 0
fi

if [ -n "${1:-}" ]; then SRC="$1"; BUILT=""                     # an app built elsewhere
else SRC="$(bash "$K/build_app.sh" | tail -1)"; BUILT="$(dirname "$SRC")"; fi
[ -x "$SRC/Contents/MacOS/Bilingual-Reader" ] || { err "no built app ($SRC)"; exit 1; }
mkdir -p "$HOME/Applications"
[ -d "$DEST" ] && /usr/bin/trash "$DEST"
/usr/bin/ditto "$SRC" "$DEST" && ok "installed: $DEST"
"$LSREG" -f "$DEST"
old_workflows
/System/Library/CoreServices/pbs -flush; /System/Library/CoreServices/pbs -update
/System/Library/CoreServices/pbs -dump 2>/dev/null | grep -c "NSBundlePath = \"$DEST\"" | sed 's/^/  ✓ services registered: /'
# the temporary build goes; Launch Services forgets it, so Spotlight lists only ~/Applications
if [ -n "$BUILT" ]; then "$LSREG" -u "$SRC" 2>/dev/null; /usr/bin/trash "$BUILT" && ok "temporary build to the Trash"; fi
echo "Open the app once: it writes the default keys (⌃ ⌥ ⇧ R, ⌃ ⌥ ⇧ T, ⌃ ⌥ ⌘ R) and shows the Components sheet."
