#!/bin/bash
# install.sh - developer tool: builds Bilingual-Reader.app in a temporary folder, installs it into /Applications (the only
# copy on this Mac, where the release's dmg installs it too) and lets macOS read its Services; the temporary copy goes
# to the Trash.
# Signing: with Bilingual Reader's own code-signing identity "Mehmet Yilmaz (mehmet520)", the same as its releases
# (BR_SIGN_IDENTITY for another; missing: it stops and prints the imza-kur.sh command), the
# privacy grants (Device Control and Data Access for the ⌃⌥⇧T option, Automation) stay valid across installs; an ad-hoc
# signature is tied to the exact build, so every install would need the grants again although System Settings shows the
# switch on (measured). Signing with the identity needs the unlocked login keychain: it works in Terminal, not over SSH
# (errSecInternalComponent; codesign in a LaunchAgent of the GUI session did not finish either). Then the installed app
# stays and the command for Terminal is printed; --adhoc installs ad hoc anyway.
#   bash install.sh                          build and install (running it again is harmless)
#   bash install.sh path/to/Bilingual-Reader.app   install an app built elsewhere (it is left where it is)
#   bash install.sh --uninstall              the app to the Trash, its shortcut entries removed
#   bash install.sh --adhoc                  build and install signed ad hoc (the grants must be given again)
# The shortcuts are the app's own Services (Info.plist NSServices, src/app/Services.swift): ⌃⌥⇧R file, ⌃⌥⇧T selected
# text, ⌃⌥⌘R window. The app writes its default keys on first launch. The Automator workflows of the first version
# (Okuma-Dosyasi*.workflow) are removed here when found: a key bound to two services reaches only one.
set -euo pipefail
K="$(cd "$(dirname "$0")" && pwd)"; DEST="/Applications/Bilingual-Reader.app"; OLD="$HOME/Applications/Bilingual-Reader.app"
ADHOC=0; [ "${1:-}" = "--adhoc" ] && { ADHOC=1; shift; }
LSREG=/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister
ok() { echo "  ✓ $*"; }; err() { echo "  ✗ $*"; }
pbs_remove() {   # removes NSServicesStatus entries whose name contains one of the arguments
  /usr/bin/python3 - "$@" <<'PY'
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
  return 0
}

if [ "${1:-}" = "--uninstall" ]; then
  rc=0
  if [ -d "$DEST" ]; then /usr/bin/trash "$DEST" && ok "app to the Trash: $DEST" || { err "could not move $DEST to the Trash"; rc=1; }; fi
  n=$(pbs_remove "io.github.mehmet520.bilingual-reader - " "com.myilm.okumadosyasi - ") && ok "shortcut entries removed: $n" || { err "shortcut entries not removed"; rc=1; }
  old_workflows || rc=1
  /System/Library/CoreServices/pbs -flush; /System/Library/CoreServices/pbs -update || { err "pbs -update failed"; rc=1; }
  exit $rc
fi

if [ -n "${1:-}" ]; then SRC="$1"; BUILT=""                     # an app built elsewhere
else
  SYNC=(); [ -d "$HOME/.agent-skills/bilingual-reader/scripts" ] && SYNC=(--sync-vendor)   # the development Mac: vendor/ fresh
  SRC="$(bash "$K/build_app.sh" ${SYNC[@]+"${SYNC[@]}"} | tail -1)"; BUILT="$(dirname "$SRC")"
fi
[ -x "$SRC/Contents/MacOS/Bilingual-Reader" ] || { err "no built app ($SRC)"; exit 1; }
# Bilingual Reader's own identity, the same as its releases (make_release.sh): an update from a release and an install from
# here are the same program for macOS (the privacy grants stay). Missing: stop and say how to set it up (never another one).
ID="${BR_SIGN_IDENTITY:-Mehmet Yilmaz (mehmet520)}"
if [ $ADHOC = 0 ] && ! security find-identity -v -p codesigning 2>/dev/null | grep -qF "\"$ID\""; then
  err "no code-signing identity \"$ID\" in your keychain. Name one that is there, or sign without one (macOS then asks for the permissions again after each install):"
  echo "    BR_SIGN_IDENTITY=\"<name>\" bash install.sh      # the names: security find-identity -v -p codesigning"
  echo "    bash install.sh --adhoc"
  [ -n "$BUILT" ] && /usr/bin/trash "$BUILT"
  exit 4
fi
if [ $ADHOC = 0 ] && [ -n "$ID" ]; then
  if /usr/bin/codesign --force --deep --sign "$ID" "$SRC" 2>/tmp/br-sign.err; then ok "signed with \"$ID\" (the grants stay)"
  else
    err "signing with \"$ID\" needs the login keychain ($(tail -1 /tmp/br-sign.err)); the installed app stays. Run in Terminal:"
    echo "    bash \"$K/install.sh\""
    [ -n "$BUILT" ] && { "$LSREG" -u "$SRC" 2>/dev/null || true; /usr/bin/trash "$BUILT"; }
    exit 4
  fi
else ok "signed ad hoc: give Device Control and Data Access again after this install"; fi
# the first versions lived in ~/Applications: that copy goes, so Launch Services and Services know only /Applications
if [ -d "$OLD" ]; then "$LSREG" -u "$OLD" 2>/dev/null || true; /usr/bin/trash "$OLD" && ok "old copy to the Trash: $OLD"; fi
# the new copy first, checked; only then the old one goes (a failed copy leaves the installed app as it was)
NEW="$DEST.new"; [ -e "$NEW" ] && /usr/bin/trash "$NEW"
/usr/bin/ditto "$SRC" "$NEW"
/usr/bin/codesign --verify --deep --strict "$NEW" || { err "the copy in $NEW does not verify; the installed app stays"; /usr/bin/trash "$NEW"; exit 1; }
[ -d "$DEST" ] && /usr/bin/trash "$DEST"
mv "$NEW" "$DEST" && ok "installed: $DEST"
"$LSREG" -f "$DEST" || true
old_workflows
/System/Library/CoreServices/pbs -flush; /System/Library/CoreServices/pbs -update
/System/Library/CoreServices/pbs -dump 2>/dev/null | grep -c "NSBundlePath = \"$DEST\"" | sed 's/^/  ✓ services registered: /' || true
# a new build of the text recognition: macOS prepares its models once, 2 to 6 minutes. It starts now and goes on by itself, so that the first picture need not wait
# (ocr.swift "Models"; after one second the program says that it is preparing, and leaves the work behind)
"$DEST/Contents/Resources/scripts/bin/ocr" --sure 1 "$DEST/Contents/Resources/MenuBarIcon.png" >/dev/null 2>&1 || ok "text recognition: macOS is preparing it in the background"
# the temporary build goes; Launch Services forgets it, so Spotlight lists only /Applications
if [ -n "$BUILT" ]; then "$LSREG" -u "$SRC" 2>/dev/null || true; /usr/bin/trash "$BUILT" && ok "temporary build to the Trash"; fi
# an app that is open keeps running the version it was started with, however often a new one is installed
if pgrep -x Bilingual-Reader >/dev/null; then echo "Bilingual Reader is open and still runs the version from before: quit it (⌘ Q) and open it again."
else
  echo "Open the app once: it writes the default keys (⌃ ⌥ ⇧ R, ⌃ ⌥ ⇧ T, ⌃ ⌥ ⌘ R) and shows the Components sheet."
fi
