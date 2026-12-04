#!/bin/bash
# test_all.sh — "Okuma dosyası yap" testleri (30.10.2026). Yalniz gecici dizinde calisir; kullanicinin dosyasina ve
# ~/Downloads'a dokunmaz: ornekler make_samples.sh ile uretilir, cikti OKUMA_HEDEF ile gecici dizine, OKUMA_SESSIZ=1 ile
# bildirim ve Finder yok. Hizli Islem uctan uca: kurulu is akisinin gecici bir kopyasi (komutuna test ortami eklenmis)
# automator ile calistirilir; Automator ortam degiskenini kabuk eylemine gecirmiyor (olcum 30.10.2026).
# Sayfa testleri gorunmez Edge ile (single_lang_test.mjs); Edge kapanmazsa sayilir ve kalan sayilir.
# Kullanim: bash test_all.sh     Cikis 0 = hepsi gecti.
set -uo pipefail
export PATH="/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin"
K="$(cd "$(dirname "$0")" && pwd)"; T="$(mktemp -d)"; G=0; F=0
PY=/Users/myilm/Agent-Works/00_Ortak/python3
gec() { G=$((G+1)); echo "  ✓ $1"; }; kal() { F=$((F+1)); echo "  ✗ $1"; }; bilgi() { echo "  · $1"; }
export OKUMA_SESSIZ=1 OKUMA_HEDEF="$T/out"
B() { "$PY" "$K/make_reader.py" "$@"; }
J() { "$PY" -c 'import json,sys; d=json.loads(sys.argv[1]); print(d.get(sys.argv[2], ""))' "$1" "$2"; }

echo "0) ornekler"
bash "$K/make_samples.sh" "$T/o" >/dev/null 2>&1
n=$(ls "$T/o" | grep -cE '\.(md|txt|docx|pdf)$'); [ "$n" = 7 ] && gec "7 örnek dosya üretildi" || kal "örnek sayısı $n"
H0=$(cd "$T/o" && /sbin/md5 -q kaynak.md notlar.md belge.docx mektup.txt dias.txt metin.pdf taranmis.pdf | /sbin/md5 -q)

echo "1) her bicim: okuma dosyasi, kaynak metin, dil"
dil_beklenen() { case "$1" in kaynak.md|belge.docx) echo de;; notlar.md) echo tr;; mektup.txt) echo en;; dias.txt) echo es;; *.pdf) echo nl;; esac; }   # bash 3.2: dizi yok
GL0=$(cat "$K/gunluk.tsv" 2>/dev/null | wc -l)
for f in kaynak.md notlar.md belge.docx mektup.txt dias.txt metin.pdf taranmis.pdf; do
  out=$(B --json "$T/o/$f"); h=$(J "$out" html); d=$(J "$out" dil); k=$(J "$out" klasor)
  if [ -s "$h" ] && [ -s "$k/meta.json" ] && [ -s "$k/$d.md" ] && [ "$d" = "$(dil_beklenen "$f")" ]; then gec "$f → $(basename "$h") ($d)"; else kal "$f: $out"; fi
done
O="$T/out"

echo "2) yapi"
grep -q '"title": "Bewerbung und Alltag"' "$O/belge/meta.json" && gec "docx: Title stili belge başlığı oldu" || kal "docx başlığı"
grep -q '^## Erstes Kapitel' "$O/belge/de.md" && grep -q '^### Unterabschnitt' "$O/belge/de.md" && gec "docx: Başlık 1 → metin (##), Başlık 2 → ara başlık (###)" || kal "docx başlık seviyeleri"
grep -q '^- Alpha · 1' "$O/belge/de.md" && ! grep -q '|' "$O/belge/de.md" && gec "docx: tablo satırları liste satırı" || kal "docx tablo"
grep -q '^```' "$O/belge/de.md" && grep -q '^code bleibt so' "$O/belge/de.md" && gec "docx: kod bloğu korunur" || kal "docx kod bloğu"
grep -q 'und kursive Wörter' "$O/kaynak/de.md" && ! grep -q '^title:' "$O/kaynak/de.md" && gec "md: YAML ön bilgi başlığa, *eğik* sadeleşti" || kal "md ön bilgi / eğik"
grep -q '"title": "Toplantı notları"' "$O/notlar/meta.json" && grep -q '^## Kararlar' "$O/notlar/tr.md" && ! grep -q '^# ' "$O/notlar/tr.md" && gec "md: tek # belge başlığı oldu, ## korunur" || kal "md tek başlık"
grep -q 'çğıöşü ÇĞİÖŞÜ' "$O/notlar/notlar.html" && gec "Türkçe harfler sayfada" || kal "Türkçe harfler"
p=$(grep -c . "$O/dias/es.md"); [ "$p" = 3 ] && gec "txt boş satırsız: her satır bir paragraf (3)" || kal "txt satır paragrafları: $p"
grep -c '<p data-p' "$O/mektup/mektup.html" | grep -qx 4 && gec "txt satır kırılımlı: 4 paragraf (satırlar birleşir)" || kal "txt paragrafları: $(grep -c '<p data-p' "$O/mektup/mektup.html")"
grep -q '^## Tweede deel' "$O/metin/nl.md" && [ "$(grep -c . "$O/metin/nl.md")" = 6 ] && gec "pdf metin katmanı: 2 başlık + 4 paragraf, sayfa sınırı birleşmedi" || kal "pdf paragrafları: $(grep -c . "$O/metin/nl.md")"
w1=$(wc -w < "$O/metin/nl.md"); w2=$(wc -w < "$O/taranmis/nl.md")
[ "$w1" -gt 50 ] && [ $((w2 * 100 / w1)) -ge 95 ] && [ $((w2 * 100 / w1)) -le 105 ] && gec "taranmış pdf (OCR): kelime sayısı metinli PDF'in %95–105'i ($w2 / $w1)" || kal "OCR kelime sayısı $w2 / $w1"
[ "$(grep -c . "$O/taranmis/nl.md")" = 6 ] && gec "taranmış pdf: 6 blok (OCR satırları paragraflara toplandı)" || kal "taranmış pdf blokları: $(grep -c . "$O/taranmis/nl.md")"
out=$(B --json "$T/o/taranmis.pdf"); [ "$(J "$out" ocr_sayfa)" = 2 ] && gec "taranmış pdf: 2 sayfa OCR" || kal "OCR sayfa sayısı: $out"
grep -q 'Source file: notlar.md' "$O/notlar/notlar.html" && gec "alt satırda kaynak dosya adı" || kal "alt satır"
! grep -q '{{' "$O/kaynak/kaynak.html" && ! grep -q 'class="gl"' "$O/kaynak/kaynak.html" && gec "terim karşılığı eklenmedi (metin olduğu gibi)" || kal "terim karşılığı eklenmiş"

echo "3) uzerine yazmaz, kaynaga dokunmaz"
out=$(B --json "$T/o/notlar.md"); [ "$(basename "$(J "$out" klasor)")" = "notlar-2" ] && [ -s "$O/notlar/notlar.html" ] && gec "ikinci çalıştırma notlar-2/" || kal "ad çakışması: $out"
H1=$(cd "$T/o" && /sbin/md5 -q kaynak.md notlar.md belge.docx mektup.txt dias.txt metin.pdf taranmis.pdf | /sbin/md5 -q)
[ "$H0" = "$H1" ] && gec "kaynak dosyalar değişmedi (md5)" || kal "kaynak dosya değişti"

echo "3b) varsayilan cikti yeri: kaynak klasoru, yazilamazsa Downloads (kullanici karari 31.10.2026)"
mkdir -p "$T/src" "$T/ro" "$T/home/Downloads"; cp "$T/o/kaynak.md" "$T/src/"; cp "$T/o/notlar.md" "$T/ro/"; chmod 555 "$T/ro"
env -u OKUMA_HEDEF OKUMA_YEDEK="$T/home/Downloads" "$PY" "$K/make_reader.py" "$T/src/kaynak.md" >/dev/null 2>&1
[ -s "$T/src/kaynak/kaynak.html" ] && [ -s "$T/src/kaynak/meta.json" ] && gec "çıktı kaynak dosyanın klasöründe (src/kaynak/)" || kal "kaynak klasörüne yazılmadı"
env -u OKUMA_HEDEF OKUMA_YEDEK="$T/home/Downloads" "$PY" "$K/make_reader.py" "$T/ro/notlar.md" >/dev/null 2>&1
[ -s "$T/home/Downloads/notlar/notlar.html" ] && [ ! -e "$T/ro/notlar" ] && gec "yazılamayan klasörde Downloads'a düştü" || kal "salt okunur klasör: Downloads'a düşmedi"
chmod 755 "$T/ro"

echo "4) hatalar"
echo x > "$T/o/z.xyz"; out=$(B "$T/o/z.xyz"); [ $? = 1 ] && echo "$out" | grep -q "desteklenmiyor" && gec "desteklenmeyen tür: hata, çıkış 1" || kal "desteklenmeyen tür: $out"
printf '\n\n  \n' > "$T/o/bos.txt"; out=$(B "$T/o/bos.txt"); echo "$out" | grep -q "metin bulunamadı" && [ ! -e "$O/bos" ] && gec "boş dosya: 'metin bulunamadı', klasör açılmadı" || kal "boş dosya: $out"
/usr/bin/sips -s format pdf "$K/make_samples.sh" --out "$T/o/x.pdf" >/dev/null 2>&1 || cp /dev/null "$T/o/x.pdf"
out=$(B "$T/o/x.pdf"); [ $? = 1 ] && gec "bozuk PDF: hata, çıkış 1 ($(echo "$out" | cut -c1-60)…)" || kal "bozuk PDF: $out"
out=$(B "$T/o/notlar.md" "$T/o/z.xyz"); [ $? = 1 ] && [ -s "$O/notlar-3/notlar-3.html" ] && gec "çoklu seçim: biri hatalı, öteki yine üretildi" || kal "çoklu seçim: $out"
printf 'Merhaba d\xfcnya, bu bir Windows-1252 metnidir ve T\xfcrk\xe7e harfleri vard\xfdr.\n' > "$T/o/eski.txt"
B "$T/o/eski.txt" >/dev/null && [ -s "$O/eski/eski.html" ] && gec "UTF-8 olmayan txt (cp1252) okundu" || kal "cp1252 txt"
GL1=$(cat "$K/gunluk.tsv" 2>/dev/null | wc -l); [ "$GL0" = "$GL1" ] && gec "test çalıştırmaları günlüğe yazmaz (OKUMA_SESSIZ)" || kal "günlüğe test satırı yazıldı"

echo "5) dar PATH (Finder ortami)"
env -i HOME="$HOME" PATH=/usr/bin:/bin OKUMA_SESSIZ=1 OKUMA_HEDEF="$T/dar" "$PY" "$K/make_reader.py" "$T/o/belge.docx" "$T/o/metin.pdf" "$T/o/taranmis.pdf" >/dev/null \
  && [ -s "$T/dar/belge/belge.html" ] && [ -s "$T/dar/metin/metin.html" ] && [ -s "$T/dar/taranmis/taranmis.html" ] && gec "dar PATH'te docx, pdf ve OCR çalışıyor" || kal "dar PATH"

echo "5b) secili metin (--metin; Hizli Islem gecici dosyaya yazar, betik okuyup siler)"
printf 'Mein Weg in die IT: ein Rückblick\n\nIch habe lange als Lehrer gearbeitet und wollte danach etwas Neues lernen. Deshalb habe ich eine Weiterbildung angefangen.\n\nHeute schreibe ich jeden Tag Programme und lerne dabei sehr viel.\n' > "$T/sec.txt"
out=$(B --json --metin "$T/sec.txt"); h=$(J "$out" html); k=$(J "$out" klasor)
[ -s "$h" ] && [ "$(J "$out" dil)" = de ] && [ "$(basename "$k")" = "$(B_SLUG="Mein Weg in die IT ein Rückblick" "$PY" -c 'import os,sys; sys.path.insert(0, os.path.expanduser("~/.agent-skills/html-okuma-dosyasi/scripts")); from prepare_source import slug; print(slug("Mein Weg in die IT ein Rückblick"))')" ] \
  && gec "seçili metin → $(basename "$k")/ (de), ad ilk satırdan" || kal "seçili metin: $out"
grep -q '"title": "Mein Weg in die IT ein Rückblick"' "$k/meta.json" && grep -q 'Source: selected text' "$h" && gec "başlık ilk satırdan, alt satırda 'selected text'" || kal "seçili metin başlık / alt satır"
[ ! -e "$T/sec.txt" ] && gec "geçici girdi dosyası silindi" || kal "geçici girdi dosyası kaldı"
printf 'Kurz.\n' > "$T/sec2.txt"; env -u OKUMA_HEDEF OKUMA_YEDEK="$T/home/Downloads" "$PY" "$K/make_reader.py" --metin "$T/sec2.txt" >/dev/null 2>&1
[ -s "$T/home/Downloads/kurz/kurz.html" ] && gec "varsayılan çıktı yeri Downloads (kaynak klasörü yok)" || kal "seçili metin Downloads'a yazılmadı: $(ls "$T/home/Downloads")"
printf '  \n\n' > "$T/sec3.txt"; out=$(B --metin "$T/sec3.txt"); [ $? = 1 ] && echo "$out" | grep -q "seçili metin boş" && [ ! -e "$T/sec3.txt" ] && gec "boş seçim: hata, çıkış 1, girdi silindi" || kal "boş seçim: $out"

echo "6) kurulum"
WF="$HOME/Library/Services/Okuma-Dosyasi.workflow"
if [ -d "$WF" ]; then
  /usr/bin/plutil -lint "$WF/Contents/Info.plist" "$WF/Contents/document.wflow" >/dev/null && gec "plist'ler geçerli" || kal "plist bozuk"
  "$PY" - "$WF" "$K" <<'PY' && gec "menü adı, dosya türleri, komut (bu klasördeki make_reader.py)" || kal "Hızlı İşlem içeriği"
import plistlib, sys
wf, k = sys.argv[1:3]
svc = plistlib.load(open(wf + "/Contents/Info.plist", "rb"))["NSServices"][0]
ap = plistlib.load(open(wf + "/Contents/document.wflow", "rb"))["actions"][0]["action"]["ActionParameters"]
ok = svc["NSMenuItem"]["default"] == "Okuma dosyası yap" and "public.item" not in svc["NSSendFileTypes"] \
    and {"com.adobe.pdf", "org.openxmlformats.wordprocessingml.document", "net.daringfireball.markdown", "public.plain-text"} <= set(svc["NSSendFileTypes"]) \
    and ('"%s/make_reader.py"' % k) in ap["COMMAND_STRING"] and "/Agent-Works/00_Ortak/python3" in ap["COMMAND_STRING"] and ap["inputMethod"] == 1
sys.exit(0 if ok else 1)
PY
  "$PY" - <<'PY' && gec "kısayollar: dosya ⌃ ⌥ ⇧ R (^~\$r), seçili metin ⌃ ⌥ ⇧ T (^~\$t), başka hizmette aynı tuş yok" || kal "kısayol kaydı"
import plistlib, subprocess, sys
st = plistlib.loads(subprocess.run(["/usr/bin/defaults", "export", "pbs", "-"], capture_output=True).stdout).get("NSServicesStatus", {})
mine = st.get("(null) - Okuma dosyası yap - runWorkflowAsService", {}).get("key_equivalent")
metin = st.get("(null) - Seçili metinden okuma dosyası yap - runWorkflowAsService", {}).get("key_equivalent")
others = [k for k, v in st.items() if v.get("key_equivalent") in ("^~$r", "^~$t") and "okuma dosyası yap" not in k.lower()]
sys.exit(0 if mine == "^~$r" and metin == "^~$t" and not others else 1)
PY
  WM="$HOME/Library/Services/Okuma-Dosyasi-Metin.workflow"
  "$PY" - "$WM" "$K" <<'PY' && gec "seçili metin Hızlı İşlemi: menü adı, metin girdisi, komut" || kal "seçili metin Hızlı İşlemi içeriği"
import plistlib, sys
wf, k = sys.argv[1:3]
svc = plistlib.load(open(wf + "/Contents/Info.plist", "rb"))["NSServices"][0]
d = plistlib.load(open(wf + "/Contents/document.wflow", "rb")); ap = d["actions"][0]["action"]["ActionParameters"]
ok = svc["NSMenuItem"]["default"] == "Seçili metinden okuma dosyası yap" and svc.get("NSSendTypes") == ["public.utf8-plain-text"] \
    and "NSSendFileTypes" not in svc and ('"%s/make_reader.py" --metin' % k) in ap["COMMAND_STRING"] and ap["inputMethod"] == 0 \
    and d["workflowMetaData"]["serviceInputTypeIdentifier"] == "com.apple.Automator.text"
sys.exit(0 if ok else 1)
PY
  # Uctan uca: kurulu is akisinin kopyasi, komutuna test ortami eklenir (Automator ortam degiskeni gecirmez)
  cp -R "$WF" "$T/Test.workflow"
  "$PY" - "$T/Test.workflow" "$T/auto" <<'PY'
import plistlib, sys
wf, hedef = sys.argv[1:3]; p = wf + "/Contents/document.wflow"; d = plistlib.load(open(p, "rb"))
ap = d["actions"][0]["action"]["ActionParameters"]
ap["COMMAND_STRING"] = ap["COMMAND_STRING"].replace("/usr/bin/nohup ", "OKUMA_SESSIZ=1 OKUMA_HEDEF=%s /usr/bin/nohup " % hedef)
plistlib.dump(d, open(p, "wb"))
PY
  /usr/bin/automator -i "$T/o/mektup.txt" "$T/Test.workflow" >/dev/null 2>&1
  for i in $(seq 1 20); do [ -s "$T/auto/mektup/mektup.html" ] && break; sleep 0.5; done
  [ -s "$T/auto/mektup/mektup.html" ] && gec "Hızlı İşlem uçtan uca (automator, arka planda) okuma dosyası üretti" || kal "Hızlı İşlem uçtan uca"
  cp -R "$WM" "$T/TestMetin.workflow"
  "$PY" - "$T/TestMetin.workflow" "$T/auto2" <<'PY'
import plistlib, sys
wf, hedef = sys.argv[1:3]; p = wf + "/Contents/document.wflow"; d = plistlib.load(open(p, "rb"))
ap = d["actions"][0]["action"]["ActionParameters"]
ap["COMMAND_STRING"] = ap["COMMAND_STRING"].replace("/usr/bin/nohup ", "OKUMA_SESSIZ=1 OKUMA_HEDEF=%s /usr/bin/nohup " % hedef)
plistlib.dump(d, open(p, "wb"))
PY
  /usr/bin/automator -i "Bugün hava çok güzel ve parkta uzun bir yürüyüş yaptık. Akşam da kitap okuduk." "$T/TestMetin.workflow" >/dev/null 2>&1
  for i in $(seq 1 20); do ls "$T/auto2"/*/*.html >/dev/null 2>&1 && break; sleep 0.5; done
  ls "$T/auto2"/*/*.html >/dev/null 2>&1 && grep -q '"source_lang": "tr"' "$T/auto2"/*/meta.json && gec "seçili metin Hızlı İşlemi uçtan uca (automator, metin girdisi, tr)" || kal "seçili metin uçtan uca: $(ls -R "$T/auto2" 2>&1 | head -3)"
else
  kal "Hızlı İşlem kurulu değil ($WF) — önce bash install.sh"
fi

echo "7) okuma sayfasi (gorunmez Edge)"
if [ -x "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge" ] && command -v node >/dev/null; then
  for x in "kaynak 1280" "belge 1280" "taranmis 1280" "dias 1280" "notlar 414"; do
    set -- $x
    r=$(node "$K/single_lang_test.mjs" "$O/$1/$1.html" "$2" 2>&1); c=$?
    ok=$(echo "$r" | grep -c '^OK'); [ $c = 0 ] && gec "$1.html @$2: $ok denetim" || { kal "$1.html @$2"; echo "$r" | grep -v '^OK' | sed 's/^/      /'; }
  done
  # 36_HTML-Okuma-Dosyasi/smoke_test.mjs iki dil varsayar; tek dilli sayfada cokmesi beklenir (bilgi, sayilmaz)
  S36="$HOME/Agent-Works/36_HTML-Okuma-Dosyasi/smoke_test.mjs"
  if [ -f "$S36" ]; then r=$(node "$S36" "$O/kaynak/kaynak.html" 1280 2>&1 | tail -1); bilgi "smoke_test.mjs (iki dil varsayar): ${r:0:90}"; fi
  sleep 1
  n=$(pgrep -f 'okuma-single-edge-test|reader-edge-test' | wc -l | tr -d ' '); [ "$n" = 0 ] && gec "görünmez Edge kalmadı" || kal "kapanmayan Edge: $n"
else
  kal "Edge ya da node yok: sayfa testi yapılamadı"
fi

/usr/bin/trash "$T"
echo "9) kurulamazsa bos klasor kalmaz"
mkdir -p "$T/k9/fake" "$T/k9/out"; printf 'import sys\nif __name__ == "__main__":\n    sys.exit(1)\n' > "$T/k9/fake/build_reader.py"; printf '# Baslik\n\nBir iki uc dort bes alti.\n' > "$T/k9/deneme.md"
"$PY" - "$K" "$T/k9" <<'PY' && gec "build_reader hata verince açılan boş klasör silindi" || kal "boş klasör kaldı"
import sys, os
sys.path[:0] = [sys.argv[1], os.path.expanduser("~/.agent-skills/html-okuma-dosyasi/scripts")]; import make_reader as M
M.READER = os.path.join(sys.argv[2], "fake")
try:
    M.okuma_dosyasi(os.path.join(sys.argv[2], "deneme.md"), os.path.join(sys.argv[2], "out")); sys.exit(1)
except RuntimeError:
    sys.exit(0 if not os.listdir(os.path.join(sys.argv[2], "out")) else 1)
PY
echo "9b) kopyalanan YouTube transkripti"
"$PY" - "$K" <<'PY' && gec "transkript: zaman ve okunuşu atıldı, satırlar cümle oldu (yapışık, çok satırlı, Türkçe); ajanda değişmedi" || kal "YouTube transkripti temizlenmedi"
import sys; sys.path.insert(0, sys.argv[1]); import make_reader as M
y = M.yt_transkript
ok = y("Başlık burada.\n0:099 SekundenHoca Efendiyi tanıdıktan\n0:1717 Sekundensonra ömrü geçmiş.\n1:051 Minute, 5 SekundenÖnce İzmir.\n") == "Başlık burada. Hoca Efendiyi tanıdıktan sonra ömrü geçmiş. Önce İzmir.\n"
ok &= y("0:00\n0 seconds\nHello and welcome\nto this video.\n0:05\n5 seconds\nToday we talk\n1:05\n1 minute, 5 seconds\nabout git.\n") == "Hello and welcome to this video. Today we talk about git.\n"
ok &= y("0:12\n12 saniye\nmerhaba\n1:03\n1 dakika 3 saniye\nbugün başlıyoruz.\n2:00\n2 dakika\n5 dakika sonra bitti.\n") == "merhaba bugün başlıyoruz. 5 dakika sonra bitti.\n"
ag = "Programm:\n9:30 Begrüßung\n10:00 Vortrag\n10:45 Pause\n11:00 Vortrag\n12:00 Mittag\n"
ok &= y(ag) == ag
sys.exit(0 if ok else 1)
PY
echo "9c) YouTube linki ve noktalama"
"$PY" - "$K" <<'PY' && gec "YouTube linki tanınır; noktalama yalnız işaret ve büyük harf taşır, değişen sözcük kalır; noktalanmış altyazı atlanır" || kal "YouTube/noktalama birim testi"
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
if [[ "$r" == *'"captions": "manual"'* && "$r" == *'"title": "Me at the zoo"'* ]]; then gec "YouTube bilgisi okundu (başlık, altyazı türü)"; else bilgi "YouTube bilgisi okunamadı (internet?): ${r:0:120}"; fi
echo "9d) resim kaynagi (Apple Vision; resimler tests/make_ocr_image.swift ile cizilir)"
T9="$(mktemp -d)"; export OKUMA_CACHE=off
swift "$K/tests/make_ocr_image.swift" "$T9/es.png" "Cómo escribir una carta" "La carta de presentación debe ser breve y clara. Menciona el puesto en la primera frase y explica por qué te interesa la empresa." "Al final, revisa la ortografía. Un error pequeño puede causar una mala impresión en el lector." 2>/dev/null
swift "$K/tests/make_ocr_image.swift" "$T9/ar.png" "دعاء" "اللهم إنا نستعينك ونستغفرك ونستهديك ونؤمن بك ونتوب إليك" "Allah'ım! Senden yardım dileriz, bağışlanma dileriz." 2>/dev/null
sips -s format heic "$T9/es.png" --out "$T9/es-kopya.heic" >/dev/null 2>&1
"$PY" "$K/make_reader.py" "$T9/es.png" --hedef "$T9/o1" --langs de --engine mock --fallback none --events >/dev/null 2>&1
d=$(ls -d "$T9"/o1/*/ 2>/dev/null | head -1)
[ -s "$d/es.md" ] && [ "$(awk 'BEGIN{RS=""}END{print NR}' "$d/es.md")" = 3 ] && grep -q '^Cómo escribir una carta$' "$d/es.md" && gec "PNG: İspanyolca tanındı, başlık ve iki paragraf" || kal "PNG: $(ls "$d" 2>&1 | head -3)"
"$PY" - "$K" "$T9" <<'PY' && gec "Arapça ve Türkçe satır aynı resimde: ikisi de doğru yazıyla, ayrı paragrafta; HEIC okunur" || kal "Arapça/HEIC OCR"
import sys; sys.path.insert(0, sys.argv[1]); import make_reader as M
p = M.resim_paragraflar(sys.argv[2] + "/ar.png")
ok = len(p) == 3 and "نستعينك" in p[1] and "Senden yardım dileriz" in p[2]
ok &= M.resim_paragraflar(sys.argv[2] + "/es-kopya.heic")[0] == "Cómo escribir una carta"
sys.exit(0 if ok else 1)
PY
cp "$T9/es.png" "$T9/pano.png"
"$PY" "$K/make_reader.py" --pano-resim "$T9/pano.png" --hedef "$T9/o2" --langs de --engine mock --fallback none --events >/dev/null 2>&1
[ -d "$T9/o2/como-escribir-una-carta" ] && [ ! -e "$T9/pano.png" ] && gec "panodaki resim: ad ilk satırdan, geçici dosya çöpte" || kal "pano resmi: $(ls "$T9/o2" 2>&1)"
swift "$K/tests/make_pdf_with_image.swift" "$T9/afis.pdf" "$T9/ar.png" "Allah'ım! Senden yardım dileriz." "Sana inanır, sana döneriz." 2>/dev/null
"$PY" "$K/make_reader.py" "$T9/afis.pdf" --hedef "$T9/o3" --langs de --engine mock --fallback none --events >/dev/null 2>&1
d=$(ls -d "$T9"/o3/*/ 2>/dev/null | head -1); m="$d/$(J "$(cat "$d/meta.json" 2>/dev/null)" source_lang).md"
o=$(awk 'BEGIN{RS=""} /نستعينك/{a=NR} /Senden yardım/{b=NR} /Sana inanır/{c=NR} END{print (a&&b&&c&&a<b&&b<c)?"ok":a" "b" "c}' "$m" 2>/dev/null)
[ "$o" = ok ] && gec "PDF: resimdeki Arapça yazı okundu, metin katmanıyla yerine göre sıralandı" || kal "PDF resim yazısı: $o $(head -c 300 "$m" 2>/dev/null)"
/usr/bin/trash "$T9"
echo "10) ceviri hatti (sahte motor; internet ve kota kullanmaz)"
T10="$(mktemp -d)"; export OKUMA_CACHE="$T10/cache.sqlite"
printf '# Mein Weg\n\n## Anfang\n\nDr. Müller kam am 3. Oktober zu uns. Er sagte z.B. nichts. Siehe [Seite](https://example.com/a) und `code x`.\n\n- Erster **wichtiger** Punkt.\n- Zweiter Punkt.\n\n```\nbleibt so\n```\n\nDas ist alles. Danke!\n' > "$T10/weg.md"
printf 'Erster Satz hier ist lang genug. Zweiter Satz ist auch lang genug. Dritter Satz kommt jetzt hier.\n\nVierter Satz steht allein da.\n' > "$T10/a.md"
C() { "$PY" "$K/make_reader.py" "$@" --events 2>/dev/null; }
S() { echo "$1" | grep '"event": "summary"' | tail -1; }
out=$(C "$T10/weg.md" --hedef "$T10/o1" --langs tr,en --engine mock --fallback none); s=$(S "$out")
[ -n "$s" ] && [ -s "$T10/o1/weg/tr.md" ] && [ -s "$T10/o1/weg/en.md" ] && grep -q '"untranslated": 0' <<<"$s" && gec "iki hedef dil, yapı build_reader --check'ten geçti" || kal "çeviri: $(echo "$out" | tail -2)"
grep -q '^- \[tr\] Erster \*\*wichtiger\*\* Punkt\.$' "$T10/o1/weg/tr.md" && grep -q '^bleibt so$' "$T10/o1/weg/tr.md" && grep -q '](https://example.com/a)' "$T10/o1/weg/tr.md" && grep -q '`code x`' "$T10/o1/weg/tr.md" && gec "liste, kalın, kod bloğu, bağlantı adresi ve satır içi kod korundu" || kal "yapı/maske: $(head -c 400 "$T10/o1/weg/tr.md")"
grep -q '\[tr\] Dr. Müller kam am 3. Oktober zu uns. \[tr\] Er sagte z.B. nichts.' "$T10/o1/weg/tr.md" && gec "cümle bölme: Dr., 3. Oktober, z.B. bölünmedi" || kal "cümle bölme: $(sed -n 3p "$T10/o1/weg/tr.md")"
"$PY" -c 'import json,sys; m=json.load(open(sys.argv[1])); s=m["settings"]; sys.exit(0 if s["langs"]==["de","tr","en"] and s["report"]["langs"]["tr"]["engines"]=={"mock":8} else 1)' "$T10/o1/weg/meta.json" && gec "meta.json: diller ve motor raporu" || kal "meta.json settings"
grep -q 'data-v="tr"' "$T10/o1/weg/weg.html" && grep -q 'data-v="en"' "$T10/o1/weg/weg.html" && gec "sayfada üç dil" || kal "sayfada dil sekmeleri yok"
printf '## Dua\n\nBu dua her sabah okunur ve çok faydalıdır. Das ist ein ganz kurzer deutscher Satz hier. Sonra بسم الله deriz ve بسم الله الرحمن الرحيم yazarız.\n\nاللهم إني أسألك العفو والعافية في الدنيا والآخرة\n\nThis whole paragraph is written in English for testing purposes.\n' > "$T10/karisik.md"
C "$T10/karisik.md" --hedef "$T10/o3" --source-lang tr >/dev/null
"$PY" - "$T10/o3/karisik" <<'PY' && gec "karışık kaynak: blok dili (ar, en), paragraf içi Almanca cümle italik, Arapça ibare satır içinde, uzun Arapça kendi satırında" || kal "karışık kaynak işaretleri"
import json, re, sys
d = sys.argv[1]; m = json.load(open(d + "/meta.json")); h = open(d + "/karisik.html", encoding="utf-8").read()
want = {"0-0": {"0": {"s": [["Das ist ein ganz kurzer deutscher Satz hier.", "de"]]}, "1": {"l": "ar"}, "2": {"l": "en"}}}
ok = (m.get("block_langs") == want and '<p data-p="1" lang="ar">' in h and '<p data-p="2" lang="en">' in h
      and '<span lang="de" class="ol">Das ist' in h and '<span lang="ar" dir="rtl">بسم الله</span> deriz' in h
      and '<span lang="ar" dir="rtl" class="arl">بسم الله الرحمن الرحيم</span>' in h and 'id="fsam"' in h and "@font-face" in h)
sys.exit(0 if ok else 1)
PY
out=$(C "$T10/weg.md" --hedef "$T10/o2" --langs tr,en --engine mock --fallback none); grep -q '"mock (cache)": 8' <<<"$(S "$out")" && gec "ikinci üretim önbellekten (motor çağrısı yok)" || kal "önbellek: $(S "$out" | head -c 300)"
export OKUMA_CACHE=off
for f in drop merge badjson same; do
  s=$(S "$(OKUMA_MOCK_FAULT=$f C "$T10/a.md" --hedef "$T10/f-$f" --langs tr --engine mock --fallback none)")
  grep -q '"untranslated": 0' <<<"$s" && ! grep -q '\[tr\]' "$T10/a.md" && grep -c '\[tr\]' "$T10/f-$f/a/tr.md" | grep -qx 2 && gec "bozuk cevap ($f) yeniden sorulup düzeldi" || kal "$f: $s"
done
out=$(OKUMA_MOCK_FAULT=drop OKUMA_MOCK_FAULT_ALL=1 C "$T10/a.md" --hedef "$T10/f-x" --langs tr --engine mock --fallback none)
grep -q '"code": "untranslated_sentences", "lang": "tr", "count": 1' <<<"$out" && grep -q 'Vierter Satz steht allein da.' "$T10/f-x/a/tr.md" && gec "hep eksik gelen cümle kaynak dilde kaldı ve sayısıyla bildirildi" || kal "eksik cümle: $out"
out=$(OKUMA_MOCK_FAULT=fail OKUMA_MOCK_FAULT_ALL=1 C "$T10/a.md" --hedef "$T10/f-y" --langs tr --engine mock --fallback none)
grep -q '"event": "error"' <<<"$out" && [ ! -e "$T10/f-y/a" ] && gec "hiçbir motor çeviremezse hata, boş klasör kalmaz" || kal "motor yok: $out"
printf 'Heute gehen wir in den Park und spielen Fußball. The weather is really nice today, so we stay outside. Danach essen wir zusammen zu Abend.\n' > "$T10/karisik.md"
s=$(S "$(C "$T10/karisik.md" --hedef "$T10/k" --langs en,tr --engine mock --fallback none)")
grep -q '"en": {"engines": {"kept": 1, "mock": 2}, "untranslated": 0}' <<<"$s" && grep -q ' The weather is really nice today, so we stay outside. \[en\]' "$T10/k/karisik/en.md" && grep -q '\[tr\] The weather' "$T10/k/karisik/tr.md" && gec "hedef dilde yazılı cümle olduğu gibi kaldı, çevrilmedi sayılmadı" || kal "hedef dilde cümle: $s"
printf 'Bugün hava çok güzel. Yarın denize gideceğiz.\n' > "$T10/ses.txt"
C "$T10/ses.txt" --hedef "$T10/s1" --langs de --engine mock --fallback none --audio mac --audio-langs tr >/dev/null
h=$(ls "$T10"/s1/*/*.html 2>/dev/null | head -1); a=$(grep -o 'id="aud-[a-z]*"' "$h" 2>/dev/null | tr '\n' ' ')
[ "$a" = 'id="aud-tr" ' ] && gec "--audio-langs tr: yalnız Türkçe ses gömüldü" || kal "--audio-langs: $a"
printf 'Bugün hava çok güzel. Yarın denize gideceğiz.\n' > "$T10/sira.txt"
C "$T10/sira.txt" --hedef "$T10/s2" --langs ar,en,de --engine mock --fallback none >/dev/null
s=$(grep -o 'data-v="[a-z]*"' "$T10"/s2/*/*.html 2>/dev/null | head -4 | cut -d'"' -f2 | tr '\n' ' ')
[ "$s" = "tr de en ar " ] && gec "sekme sırası: kaynak başta, sonra DE TR EN ES NL AR" || kal "sekme sırası: $s"
r=$("$PY" "$K/make_reader.py" "$T10/a.md" --hedef "$T10/f-z" --langs tr,fr 2>&1); [[ "$r" == *"bilinmeyen dil: fr"* ]] && gec "desteklenmeyen hedef dil reddedildi" || kal "fr: $r"
"$PY" - "$K" <<'PY' && gec "cümle onarımı: Prof. Dr., Av., A. Demir, 2. kattaki" || kal "cümle onarımı"
import sys; sys.path.insert(0, sys.argv[1]); import translate_doc as T
r = T.repair(["Prof.", "Dr.", "Ahmet Bey 2.", "kattaki odada.", "Sayın Av.", "Mehmet geldi.", "A.", "Demir sagte das."], "tr")
sys.exit(0 if r == ["Prof. Dr. Ahmet Bey 2. kattaki odada.", "Sayın Av. Mehmet geldi.", "A. Demir sagte das."] else print(r) or 1)
PY
"$PY" - "$K" <<'PY' && gec "her cümle kendi dilinden çevrildi (Arapça afişte Türkçe paragraf), hedef dilde olan kaldı" || kal "cümle başına kaynak dil"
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
unset OKUMA_CACHE; /usr/bin/trash "$T10"
echo "11) pencere uygulamasi (derleme, isci baglantisi, Durdur, uc dil metni)"
T11="$(mktemp -d)"; SDK11="$(ls -d /Library/Developer/CommandLineTools/SDKs/MacOSX26.*.sdk | sort -V | tail -1)"
bash "$K/build_app.sh" "$T11" >/dev/null 2>&1 && [ -x "$T11/Bilingual-Reader.app/Contents/MacOS/Bilingual-Reader" ] && gec "uygulama derlendi (Command Line Tools, SDK $(basename "$SDK11"))" || kal "uygulama derlenemedi"
m=$(vtool -show-build "$T11/Bilingual-Reader.app/Contents/MacOS/Bilingual-Reader" 2>/dev/null | awk '/minos/{print $2}'); [ "$m" = "26.0" ] && gec "en düşük macOS 26.0 (hedef açık yazılı)" || kal "minos $m"
for l in de tr; do plutil -lint "$K/src/app/Resources/$l.lproj/Localizable.strings" >/dev/null && gec "$l arayüz metinleri geçerli" || kal "$l .strings"; done
eksik=$("$PY" - "$K" <<'PY'
import re, glob, sys
k = sys.argv[1]; keys = set()
for f in glob.glob(k + "/src/app/*.swift"):
    keys |= {m.group(1).encode().decode("unicode_escape").encode("latin-1").decode("utf-8") for m in re.finditer(r'\b(?:L|LF)\("((?:[^"\\]|\\.)*)"', open(f).read())}
for l in ("de", "tr"):
    t = open(f"{k}/src/app/Resources/{l}.lproj/Localizable.strings").read()
    have = {m.group(1).encode().decode("unicode_escape").encode("latin-1").decode("utf-8") for m in re.finditer(r'^"((?:[^"\\]|\\.)*)" =', t, re.M)}
    for x in sorted(keys - have): print(l, x)
PY
); [ -z "$eksik" ] && gec "her arayüz metninin Almancası ve Türkçesi var" || kal "çevirisi eksik: $eksik"
mkdir "$T11/c"; for f in "$K"/src/app/*.swift; do sed 's/^@main$//' "$f" > "$T11/c/$(basename "$f")"; done; cp "$K/tests/command_test.swift" "$T11/c/main.swift"
/usr/bin/swiftc -O -target arm64-apple-macos26.0 -sdk "$SDK11" -o "$T11/ct" "$T11"/c/*.swift 2>/dev/null
r=$(OKUMA_SETTINGS="$T11/s.json" "$T11/ct" 2>/dev/null); [ "$r" = "de tr" ] && gec "pencerenin gösterdiği kaynak dil işçiye gidiyor (tanınan de, elle seçilen tr)" || kal "kaynak dil komutu: $r"
cp "$K/tests/worker_test.swift" "$T11/main.swift"
/usr/bin/swiftc -O -target arm64-apple-macos26.0 -sdk "$SDK11" -o "$T11/wt" "$K/src/app/Worker.swift" "$K/src/app/Store.swift" "$T11/main.swift" 2>/dev/null
printf 'Erster Satz hier ist lang genug. Zweiter Satz ist auch lang genug.\n\nDritter Satz ist hier.\n' > "$T11/a.md"; mkdir -p "$T11/o1" "$T11/o2"
r=$(OKUMA_SETTINGS="$T11/s.json" "$T11/wt" "$PY" "$K/make_reader.py" "$T11/a.md" "$T11/o1") && gec "pencere işçiyi çalıştırıp sonucu okudu ($r)" || kal "işçi bağlantısı: $r"
r=$(OKUMA_MOCK_DELAY=1.5 OKUMA_SETTINGS="$T11/s.json" "$T11/wt" "$PY" "$K/make_reader.py" "$T11/a.md" "$T11/o2" stop) && gec "Durdur: süreç grubu durdu, klasör kalmadı" || kal "Durdur: $r"
r=$("$PY" "$K/voice_catalog.py" list | "$PY" -c 'import json,sys; d=json.load(sys.stdin); ok=set(d)=={"de","tr","en","es","nl","ar"} and all(v["auto_microsoft"] for v in d.values()) and all((v["auto_mac"] is None) == (not v["mac_good"]) for v in d.values()); print(sum(len(v["mac"]) for v in d.values()), sum(len(v["microsoft"]) for v in d.values())) if ok else sys.exit(1)') && gec "ses listesi: Mac $(cut -d" " -f1 <<<"$r"), Microsoft $(cut -d" " -f2 <<<"$r") ses; her dilde Auto belli" || kal "ses listesi"
/usr/bin/trash "$T11"
echo; echo "Geçen: $G   Kalan: $F"; [ "$F" = 0 ]
