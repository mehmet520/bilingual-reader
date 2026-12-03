#!/bin/bash
# install.sh — "Okuma dosyası yap": Finder Hizli Islemi ve kisayol Shift Control Option R (30.10.2026)
#   bash install.sh              kur / guncelle (tekrar calistirmak zararsiz)
#   bash install.sh --uninstall  kaldir (Hizli Islem cop kutusuna, kisayol kaydi silinir; betikler ve klasor kalir)
# Sablon: 33_Markdown-Donustur/Markdown-Donustur.workflow.sablon (Automator "Run Shell Script" iskeleti); ilk kurulumda
# buraya Okuma-Dosyasi.workflow.sablon olarak kopyalanir. Kisayol "^~$r" = Control Option Shift R; 30.10.2026'da pbs
# kayitlarinda ve BetterTouchTool'da bostu (BTT'de yalniz Control Option Shift Command R var, o baska kisayol).
# Ikinci Hizli Islem (01.12.2026): "Seçili metinden okuma dosyası yap", her uygulamada secili metni alir; kisayol
# Control Option Shift T. macOS bir Hizli Islemde ya dosya ya metin alir; ikisi ayri is akisi. Ayni kisayol iki hizmete
# verilince Finder'da dosya hizmeti calismadi (kullanici olcumu 02.12.2026): tus tek hizmete baglaniyor. ^~$t pbs'te ve
# BetterTouchTool'da bostu (BTT'de yalniz Control Option Shift Command T).
set -u
WORK="$(cd "$(dirname "$0")" && pwd)"
PY=/Users/myilm/Agent-Works/00_Ortak/python3
SERVICES="$HOME/Library/Services"; WF="Okuma-Dosyasi.workflow"; MENU="Okuma dosyası yap"
WF2="Okuma-Dosyasi-Metin.workflow"; MENU2="Seçili metinden okuma dosyası yap"
TUS="${OKUMA_KISAYOL:-^~\$r}"
TUS2="${OKUMA_METIN_KISAYOL:-^~\$t}"
SABLON="$WORK/Okuma-Dosyasi.workflow.sablon"
if [ -t 1 ]; then ok() { printf '  \033[32m✓\033[0m %s\n' "$*"; }; warn() { printf '  \033[33m!\033[0m %s\n' "$*"; }; err() { printf '  \033[31m✗\033[0m %s\n' "$*"; }
else ok() { echo "  ✓ $*"; }; warn() { echo "  ! $*"; }; err() { echo "  ✗ $*"; }; fi
pbs_yaz() {   # $1 menu adi, $2 kisayol ("" = kaydi sil)
  "$PY" - "$1" "$2" <<'PY'
import plistlib, subprocess, sys
menu, tus = sys.argv[1], sys.argv[2]
raw = subprocess.run(["/usr/bin/defaults", "export", "pbs", "-"], capture_output=True).stdout
prefs = plistlib.loads(raw) if raw.strip() else {}
st = prefs.setdefault("NSServicesStatus", {}); k = "(null) - %s - runWorkflowAsService" % menu
if tus:
    st[k] = {"key_equivalent": tus, "presentation_modes": {"ContextMenu": True, "FinderPreview": True, "ServicesMenu": True, "TouchBar": True}}
else:
    st.pop(k, None)
sys.exit(subprocess.run(["/usr/bin/defaults", "import", "pbs", "-"], input=plistlib.dumps(prefs), capture_output=True).returncode)
PY
}

if [ "${1:-}" = "--uninstall" ]; then
  echo "Okuma dosyası yap: kaldırılıyor"
  for w in "$WF" "$WF2"; do
    if [ -d "$SERVICES/$w" ]; then /usr/bin/trash "$SERVICES/$w" && ok "Hızlı İşlem kaldırıldı (çöp kutusunda): $w"; else ok "Hızlı İşlem zaten yok: $w"; fi
  done
  pbs_yaz "$MENU" "" && pbs_yaz "$MENU2" "" && ok "kısayol kayıtları silindi"
  /System/Library/CoreServices/pbs -flush 2>/dev/null
  echo "Betikler yerinde kaldı: $WORK (yeniden kurmak: bash install.sh)"
  exit 0
fi

echo "Okuma dosyası yap: kurulum"
FATAL=0
[ -x "$PY" ] && ok "python3: $PY" || { err "$PY yok (38_Python-Tek-Kaynak)"; FATAL=1; }
find_bin() { for d in /opt/homebrew/bin /usr/local/bin /usr/bin; do [ -x "$d/$1" ] && { echo "$d/$1"; return; }; done; }
for a in pandoc:pandoc pdftotext:poppler pdfinfo:poppler; do
  ad=${a%%:*}; paket=${a##*:}; p=$(find_bin "$ad")
  [ -n "$p" ] && ok "$ad: $p" || { err "$ad yok (brew install $paket)"; FATAL=1; }
done
R="$HOME/.agent-skills/html-okuma-dosyasi/scripts/build_reader.py"
[ -f "$R" ] && ok "okuma sayfası: $R" || { err "html-okuma-dosyasi skill'i yok ($R)"; FATAL=1; }
O="$HOME/.agent-skills/icerik-cikarma/scripts/ocr"
[ -x "$O" ] && ok "OCR (taranmış PDF): $O" || warn "OCR aracı yok ($O): taranmış PDF okunamaz, öteki biçimler çalışır"
[ "$FATAL" = 0 ] || { err "eksikler var, kurulum yapılmadı"; exit 1; }
chmod +x "$WORK/make_reader.py"

if [ ! -d "$SABLON" ]; then
  K="$WORK/../33_Markdown-Donustur/Markdown-Donustur.workflow.sablon"
  [ -d "$K" ] || { err "Automator şablonu bulunamadı ($K)"; exit 1; }
  /usr/bin/ditto "$K" "$SABLON" && ok "şablon kopyalandı"
fi
mkdir -p "$SERVICES"
kur_wf() {   # $1 is akisi adi, $2 menu adi, $3 girdi: dosya | metin, $4 kisayol, $5 kisayolun yazilisi
  [ -d "$SERVICES/$1" ] && /usr/bin/trash "$SERVICES/$1"
  /usr/bin/ditto "$SABLON" "$SERVICES/$1" || { err "Hızlı İşlem kopyalanamadı: $1"; exit 1; }
  "$PY" - "$SERVICES/$1" "$2" "$WORK" "$PY" "$3" <<'PY'
import plistlib, sys
wf_dir, menu, work, py, girdi = sys.argv[1:6]
ip = wf_dir + "/Contents/Info.plist"; info = plistlib.load(open(ip, "rb")); svc = info["NSServices"][0]
svc["NSMenuItem"]["default"] = menu; svc["NSMessage"] = "runWorkflowAsService"; svc.pop("NSKeyEquivalent", None)
wf = wf_dir + "/Contents/document.wflow"; d = plistlib.load(open(wf, "rb"))
ap = d["actions"][0]["action"]["ActionParameters"]; meta = d.setdefault("workflowMetaData", {})
if girdi == "dosya":
    # Yalniz bu turlerde menude gorunur (public.item olsaydi her dosyada cikardi)
    svc["NSSendFileTypes"] = ["net.daringfireball.markdown", "public.plain-text", "org.openxmlformats.wordprocessingml.document", "com.adobe.pdf"]
    svc["NSRequiredContext"] = {"NSApplicationIdentifier": "com.apple.finder"}; svc.pop("NSSendTypes", None)
    # Arka planda: Finder beklemez; sonuc bildirim ve acilan klasorle gelir
    ap["COMMAND_STRING"] = '/usr/bin/nohup %s "%s/make_reader.py" "$@" >/dev/null 2>&1 &\n' % (py, work)
    ap["inputMethod"] = 1
    meta.update({"serviceInputTypeIdentifier": "com.apple.Automator.fileSystemObject",
        "inputTypeIdentifier": "com.apple.Automator.fileSystemObject", "serviceApplicationBundleID": "com.apple.finder",
        "serviceApplicationPath": "/System/Library/CoreServices/Finder.app"})
else:
    # Secili metin her uygulamadan stdin ile gelir; once gecici dosyaya yazilir, betik arka planda okuyup siler
    svc["NSSendTypes"] = ["public.utf8-plain-text"]; svc.pop("NSSendFileTypes", None); svc.pop("NSRequiredContext", None)
    ap["COMMAND_STRING"] = ('t=$(/usr/bin/mktemp -t okuma-metin) && /bin/cat > "$t" && '
                            '/usr/bin/nohup %s "%s/make_reader.py" --metin "$t" >/dev/null 2>&1 &\n' % (py, work))
    ap["inputMethod"] = 0
    meta.update({"serviceInputTypeIdentifier": "com.apple.Automator.text", "inputTypeIdentifier": "com.apple.Automator.text"})
    for k in ("serviceApplicationBundleID", "serviceApplicationPath"):
        meta.pop(k, None)
ap["shell"] = "/bin/zsh"
meta.update({"serviceProcessesInput": 0, "workflowTypeIdentifier": "com.apple.Automator.servicesMenu"})
plistlib.dump(info, open(ip, "wb")); plistlib.dump(d, open(wf, "wb")); print('  ✓ Hızlı İşlem: "%s"' % menu)
PY
  /usr/bin/plutil -lint "$SERVICES/$1/Contents/Info.plist" >/dev/null && /usr/bin/plutil -lint "$SERVICES/$1/Contents/document.wflow" >/dev/null \
    && ok "plist denetimi: $1" || err "plist bozuk: $1"
  pbs_yaz "$2" "$4" && ok "menü kaydı ve kısayol $5: $2" || err "menü kaydı yazılamadı: $2"
  /usr/bin/touch "$SERVICES/$1"
}
kur_wf "$WF" "$MENU" dosya "$TUS" "⌃ ⌥ ⇧ R"
kur_wf "$WF2" "$MENU2" metin "$TUS2" "⌃ ⌥ ⇧ T"
/System/Library/CoreServices/pbs -flush 2>/dev/null; /System/Library/CoreServices/pbs -update 2>/dev/null
# Kurulum sonu: betik argumansiz cagrilinca kullanim yazip 2 ile cikar
"$PY" "$WORK/make_reader.py" >/dev/null 2>&1; [ $? = 2 ] && ok "betik çalışıyor" || err "betik çalışmadı: $WORK/make_reader.py"
echo
echo "Kurulan yer (başka hiçbir şey yazılmaz, arka planda çalışan bir şey yoktur):"
echo "  $SERVICES/$WF"
echo "  $SERVICES/$WF2"
echo "  kısayol kayıtları: defaults pbs NSServicesStatus → \"(null) - $MENU - runWorkflowAsService\", \"(null) - $MENU2 - runWorkflowAsService\""
echo "Kullanım: Finder'da .docx, .md, .txt ya da .pdf seçip ⌃ ⌥ ⇧ R (ya da sağ tık → Hızlı İşlemler → $MENU)"
echo "          Her uygulamada metni seçip ⌃ ⌥ ⇧ T (ya da sağ tık → Hizmetler → $MENU2)"
