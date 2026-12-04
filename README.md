# Okuma dosyası yap (Finder Hızlı İşlemi)

Finder'da seçilen `.docx`, `.md`, `.txt` ya da `.pdf` dosyasını **tek dilli HTML okuma dosyasına** çevirir: renkler,
yazı boyu, sesli okuma, arama, ⚑ işareti, içindekiler. **Ajan ve çeviri yoktur;** metin olduğu gibi kullanılır.
Kaynak dosyaya dokunulmaz; çıktı kaynak dosyanın yanında açılan `<ad>/` klasörüne yazılır (oraya yazılamazsa `~/Downloads/<ad>/`).
Her uygulamada **seçili metin** de okuma dosyası olur (ikinci Hızlı İşlem, kısa yol ⌃⌥⇧T; çıktı `~/Downloads/<ad>/`).

Okuma sayfasını `html-okuma-dosyasi` skill'inin `build_reader.py`'si üretir; bu araç yalnız metni çıkarır, okuma
dosyası biçimine sokar ve onu **değiştirmeden çağırır**. Görevin kaydı ve kararları: `DURUM.md`.

**Konular:** 1. Kullanıcının kararları · 2. Kurulum ve kaldırma · 3. Nasıl kullanılır · 4. Adım adım ne oluyor ·
5. Güvenlik ağı · 6. Terminal kullanımı · 7. Sınırlar · 8. Sorun giderme · 9. Doğrulama · 10. Kararlar ve ölçümler ·
11. Dosyalar

---

## 1. Kullanıcının kararları (30.10.2026; sorma, uygula)

| Karar | Ayrıntı |
|---|---|
| Kısa yol | ⌃⌥⇧R (Control Option Shift R) |
| Seçili metin | Seçili metin de okuma dosyası olur; kısa yol ⌃⌥⇧T (Control Option Shift T). Aynı kısa yol Finder'da dosya hizmetini durdurdu, 02.12.2026'da ayrıldı |
| Eski betikler değişmez | `build_reader.py`, `reader_page.py`, `icerik-cikarma` araçları yalnız çağrılır. `reader_page.py`'de tek dilli dosyaya özgü hata bulunursa önce kullanıcıya bildirilir (`DURUM.md` bölüm 5) |
| Metin çıkarma | `.md`, `.txt` olduğu gibi; `.docx` başlık ve listeleriyle; `.pdf` metin katmanı, yoksa OCR; yeni OCR aracı yazılmaz |
| Dil | Kendiliğinden bulunur (tr, de, en, es, nl) |
| Çıktı | Kaynak dosyanın klasöründe `<ad>/` (yazılamazsa `~/Downloads/<ad>/`; kullanıcı kararı 31.10.2026): okuma dosyası ve kaynak metin (`<dil>.md`, `meta.json`) yan yana; bitince bildirim, klasör Finder'da açılır |
| Ses | Yok (ses metni Microsoft'a gönderir); istenirse ikinci Hızlı İşlem |

## 2. Kurulum ve kaldırma

```bash
bash ~/Agent-Works/41_Okuma-Dosyasi-Hizli-Islem/install.sh              # kur / güncelle
bash ~/Agent-Works/41_Okuma-Dosyasi-Hizli-Islem/install.sh --uninstall  # kaldır
```

**Kurulan yerler** (başka hiçbir şey yazılmaz, arka planda çalışan bir şey yoktur):

| Ne | Nerede |
|---|---|
| Hızlı İşlem (dosya) | `~/Library/Services/Okuma-Dosyasi.workflow` (menü adı "Okuma dosyası yap") |
| Hızlı İşlem (seçili metin) | `~/Library/Services/Okuma-Dosyasi-Metin.workflow` (menü adı "Seçili metinden okuma dosyası yap") |
| Kısa yol kayıtları | `defaults pbs` → `NSServicesStatus` → `(null) - Okuma dosyası yap - runWorkflowAsService` (`^~$r`) ve `(null) - Seçili metinden okuma dosyası yap - runWorkflowAsService` (`^~$t`) |

Kaldırma Hızlı İşlemi çöp kutusuna atar ve kısa yol kaydını siler; bu klasör ve betikler kalır. Klasör taşınırsa
`install.sh` yeniden çalıştırılır (yol Hızlı İşlem'e kurulumda yazılır).

Gerekenler: `~/Agent-Works/00_Ortak/python3`, `pandoc` (Word), `pdftotext` ve `pdfinfo` (`brew install poppler`),
`~/.agent-skills/html-okuma-dosyasi/`, taranmış PDF için `~/.agent-skills/icerik-cikarma/scripts/ocr`.
`install.sh` bunları denetler; eksik varsa kurmaz ve `brew install` komutunu yazar.

## 3. Nasıl kullanılır

1. Finder'da bir ya da birkaç dosya seçin (`.docx`, `.md`, `.txt`, `.pdf`).
2. **⌃⌥⇧R** ya da sağ tık → Hızlı İşlemler → **Okuma dosyası yap**.
3. Birkaç saniye sonra bildirim gelir ve kaynak dosyanın yanındaki `<ad>/` klasörü açılır (yazılamıyorsa `~/Downloads/<ad>/`). `<ad>.html`'i çift tıklayın.

- Her dosya **ayrı** bir okuma dosyası olur. Üçten fazla dosyada yalnız ilk üçünün klasörü, sonra dördüncünün bulunduğu klasör açılır.
- Aynı adlı klasör varsa üzerine yazılmaz: `<ad>-2`, `<ad>-3`.
- Taranmış PDF'te (üç sayfa ve üstü) başta "OCR ile okunuyor" bildirimi gelir.
- Telefonda ve tablette: dosyayı https://mehmet520.github.io/html-library/ sayfasında "＋ Open file" ile açın.
- PDF olarak saklamak: sayfada ⋮ → **Save as PDF…**.

**Seçili metin:** Safari, Mail, Notlar, Önizleme gibi herhangi bir uygulamada metni seçin, **⌃⌥⇧T** ya da sağ tık →
Hizmetler → **Seçili metinden okuma dosyası yap**. Çıktı `~/Downloads/<ad>/`; ad ve başlık metnin ilk satırından
(en fazla 60 harf). Seçim düz metin olarak gelir: web sayfasındaki başlık biçimi kaybolur, paragraflar boş satırdan ayrılır.

**YouTube:** Linki kopyalayıp pencereyi açın (Pano), pencereye bırakın ya da linki seçip **⌃⌥⇧T**. Altyazı alınır
(`youtube_source.py`): videoyu yükleyenin yazdığı, yoksa otomatik altyazı. Otomatik altyazıda noktalama yoksa önce seçili
motor (Claude, Groq) ya da Apple Intelligence düzeltir (`punctuate.py`); sözcükler değişmez, model bir sözcüğü değiştirirse
o sözcük altyazıdaki hâliyle kalır. YouTube altyazıyı zaten noktalamışsa (100 sözcükte en az 3 cümle sonu) bu adım atlanır.
Kopyalanan transkript metni (zaman damgalı) da tanınır, zamanlar atılır.

**Resim:** `.png .jpg .heic .tiff .webp` da kaynak olur (Dosya sekmesi, bırakma, Finder). ⌃⇧⌘4 ile panoya alınan ekran
resmi Pano sekmesine gelir; ad ilk satırdan. Metin Apple Vision ile bu Mac'te okunur (`icerik-cikarma` skill'inin `ocr` aracı (`--json`); Latin dilleri ve
Arapça iki ayrı geçişte, satır kendi yazısının geçişinden alınır). Satırlar boşluğa, punto değişimine ve yazıya göre paragraf
olur. Uygulama penceresinin ekran resminde menü ve düğme yazıları da metne girer; yalnız metin bölgesini seçin.

**PDF'teki resimler:** Metni olan bir PDF sayfasında büyük bir resim varsa sayfa 300 dpi resme çevrilip okunur; metin
katmanıyla üst üste gelmeyen satırlar (resimdeki yazı, metin katmanında eksik kalmış satırlar) sayfadaki yerlerine göre
eklenir. Güveni düşük satırlar (imza, mühür) atılır. Resimli sayfa başına yaklaşık 1–3 sn.

**Sürükle-bırak:** Pencereye dosya, link, düz metin ya da tarayıcıdaki bir video bırakılabilir; metin ve link Metin
sekmesine yazılır (oradaki metnin yerine geçer).

**Ses dilleri:** Ses açıkken "Ses kaydedilecek diller" düğmeleriyle hangi dillerin sesinin dosyaya kaydedileceği seçilir
(`--audio-langs`, `build_reader.py`). Kaydedilmeyen dili sayfa tarayıcının sesiyle okur; ekran kilitliyken okumaz.

## 4. Adım adım ne oluyor

| Biçim | Metin nasıl alınır | Yapı |
|---|---|---|
| `.md` | dosyanın kendisi | başlıklar okuma dosyasına uydurulur (aşağıda); YAML ön bilgideki `title` belge başlığı olur |
| `.txt` | dosyanın kendisi (UTF-8, UTF-16, olmazsa Windows-1252) | paragraflar boş satırla; hiç boş satır yoksa her satır bir paragraf; `•` → liste |
| `.docx` | `pandoc` → Markdown | Başlık stilleri bölüm ve ara başlık; listeler; tablo satırları "a · b · c" liste satırı; "Title" stili belge başlığı |
| `.pdf` | `pdftotext` (metin katmanı); metni olmayan sayfa `icerik-cikarma` skill'inin `ocr` aracıyla (Apple Vision) | satırlar paragraflara toplanır: kısa satır ya da cümle sonuyla biten sayfa paragrafı bitirir; tek başına kısa, noktasız satır ara başlık olur; satır sonu heceleme birleşir; sayfa numarası ve her sayfada tekrarlanan üst/alt bilgi atılır |

**Başlıklar:** Belgede tek bir `#` başlığı en baştaysa belge başlığı olur. Kalan en üst seviye `##` olur ve
içindekilerde görünür (ör. Word'ün "Başlık 1"leri); daha alttakiler metin içi ara başlık (`###`).

**Sadeleşenler:** `*eğik*` düz yazıya döner (sayfa yalnız **kalın** tanır), resimler atılır, alıntı işareti `>`
kalkar, numaralı liste maddeleri ayrı paragraf olur (numara kalır).

**Dil:** macOS'un kendi dil tanıyıcısı (NaturalLanguage, tr/de/en/es/nl ile sınırlı; metnin ilk 8000 harfi);
olasılık 0,5'in altındaysa sık kelime sayımı.

**Okuma dosyası:** geçici klasörde `meta.json` + `<dil>.md` hazırlanır, `build_reader.py <klasör> --out-dir
<kaynağın klasörü>/<ad> --name <ad> --no-glossary` çağrılır, sonra kaynak metin yanına kopyalanır. Terim karşılıkları
(`--no-glossary`) eklenmez: metin olduğu gibi kalsın diye.

## 5. Güvenlik ağı

- Kaynak dosya yalnız okunur (testte md5 ile denetlenir).
- Var olan klasörün üzerine yazılmaz.
- Okunacak metin çıkmazsa (boş dosya, metinsiz ve OCR'ı boş PDF) okuma dosyası **üretilmez**; bildirim "metin
  bulunamadı" der. Boş küme başarı sayılmaz.
- Birden çok dosyada biri hata verirse ötekiler yine üretilir; hata bildirimi dosya adıyla gelir.
- Geçici klasör iş bitince çöp kutusuna gider.
- Her çalışma `gunluk.tsv`'ye bir satır yazar (tarih, tamam/hata, dosya, çıktı, dil, blok, OCR sayfa, süre).

## 6. Terminal kullanımı

```bash
~/Agent-Works/00_Ortak/python3 ~/Agent-Works/41_Okuma-Dosyasi-Hizli-Islem/make_reader.py DOSYA... [--hedef KLASOR] [--json]
~/Agent-Works/00_Ortak/python3 ~/Agent-Works/41_Okuma-Dosyasi-Hizli-Islem/make_reader.py --metin GECICI.txt   # seçili metin; dosya okunup silinir
~/Agent-Works/00_Ortak/python3 ~/Agent-Works/41_Okuma-Dosyasi-Hizli-Islem/make_reader.py https://youtu.be/jNQXAC9IVRw --langs de [--punctuate off]
~/Agent-Works/00_Ortak/python3 ~/Agent-Works/41_Okuma-Dosyasi-Hizli-Islem/youtube_source.py info https://youtu.be/jNQXAC9IVRw   # başlık, süre, altyazı türü (JSON)
```

| Ortam değişkeni | Ne yapar |
|---|---|
| `OKUMA_SESSIZ=1` | bildirim yok, Finder açılmaz, günlük yazılmaz (testler) |
| `OKUMA_HEDEF=<klasör>` | `--hedef` gibi; çıktı kaynak klasörü yerine oraya |
| `OKUMA_KISAYOL`, `OKUMA_METIN_KISAYOL` | yalnız `install.sh` için: dosya ve seçili metin hizmetine başka kısa yol (`defaults pbs` gösterimi, ör. `@~^r`) |

Çıkış kodu: 0 hepsi tamam, 1 en az bir dosyada hata, 2 dosya verilmedi.

## 7. Sınırlar

- **Tek dil:** belge karışık dilliyse (Almanca mektupta Türkçe ek) tek dil seçilir; sesli okuma o dilin sesiyle okur.
- **PDF:** paragraf sınırları tahmindir. Tam satır genişliğinde biten ve noktayla biten bir paragraf bir sonrakiyle
  birleşebilir. Tablolar düz satıra, çok sütunlu sayfa `pdftotext`'in okuma sırasına kalır; resimler atılır.
- **OCR:** `ocr` aracı Apple Vision'ı tr/de/en dilleriyle çalıştırır; İspanyolca ve Hollandaca taramada aksanlı harf
  hatası olabilir. Uzun taranmış belge sayfa başına yaklaşık 0,4 sn sürer (2 sayfa 0,85 sn, 30.10.2026).
- **Word:** dipnot, yorum, metin kutusu ve resim gelmez; iç içe liste düzleşir.
- **PDF:** sayfanın menüsündeki "Save as PDF…" ile.
- Menü `public.plain-text` türünde de çıkar: `.csv`, `.py` gibi metin dosyalarında da görünür; bu dosyalar
  "bu tür desteklenmiyor" bildirimi alır.

## 8. Sorun giderme

| Belirti | Sebep | Çare |
|---|---|---|
| Kısa yol bir şey yapmıyor | Finder önde değil ya da hizmet kaydı yenilenmedi | Finder'ı öne alın; olmazsa `killall Finder` ya da `bash install.sh` |
| Menüde "Okuma dosyası yap" yok | seçili dosyanın türü listede değil | `.docx`, `.md`, `.txt`, `.pdf` seçin |
| Bildirim gelmedi, klasör açıldı | Betik Düzenleyici'nin bildirim izni kapalı | Sistem Ayarları → Bildirimler → Betik Düzenleyici → İzin Ver |
| "metin bulunamadı" | dosya boş ya da PDF'te ne metin ne okunur görüntü var | dosyayı açıp bakın; taranmışsa çözünürlüğü düşük olabilir |
| "PDF'te metin katmanı yok ve OCR aracı bulunamadı" | `icerik-cikarma` skill'i yok | skill'i kurun ya da önce ⌃⌥⌘O ile OCR yapın |
| Dil yanlış | kısa ya da karışık metin | `<ad>/meta.json`'da `source_lang`'ı ve `<dil>.md` adını düzeltip `build_reader.py` ile yeniden üretin |
| Ne olduğunu görmek | — | `gunluk.tsv` son satırı |

## 9. Doğrulama

`bash test_all.sh` — kullanıcının dosyasına ve `~/Downloads`'a dokunmaz: örnekleri `make_samples.sh` geçici klasörde
üretir (Almanca `.md` ve ondan `.docx`, Türkçe `.md`, İngilizce ve İspanyolca `.txt`, Hollandaca metinli PDF ve onun
taranmış resmi). Bölümler: her biçim, yapı, üzerine yazmama, hatalar, dar PATH (Finder ortamı), kurulum ve
Hızlı İşlem uçtan uca (`automator`, kurulu iş akışının geçici kopyası), okuma sayfası (görünmez Edge,
`single_lang_test.mjs`, 1280 ve 414 piksel).

**Son koşu: Geçen 42, Kalan 0 (30.10.2026).**

Test takımı yaklaşık 50 sn sürer. Edge'in test profili geçici klasörde (`$TMPDIR/okuma-single-edge-test`) kalır ve her
koşuda yeniden kullanılır; görünmez Edge her denetimden sonra kapanır (takım bunu sayar).

`single_lang_test.mjs` tek dilli sayfada şunları dener: hata yok; ikinci dil isteyen tuşlar (S A X 2 3 T D E I L)
ve "Show two languages" zararsız; cümle ve paragraf renkleri; sesli okuma (taklit ses: tık o cümleyi sayfa diliyle
okur, sonrakine geçer, Esc durdurur); yazı boyu; arama; ⚑ işareti; yatay taşma yok; baskı PDF'inde metin var.
`36_HTML-Okuma-Dosyasi/smoke_test.mjs` en az iki dil varsayar ve tek dilli sayfada çöker; test takımı bunu yalnız
bilgi olarak yazar.

## 10. Kararlar ve ölçümler

| Karar | Gerekçe |
|---|---|
| `.pdf` metni `pdftotext`, `describe.sh` değil | `describe.sh` çıktıyı kısaltır (2500 harf), boş satırları siler ve OCR'ı 3 sayfayla sınırlar; paragraf bilgisi kaybolur. `ocr` aracı doğrudan, sayfa sayısıyla çağrılır |
| OCR yalnız metni olmayan sayfaya | karışık PDF'te metin katmanı olan sayfalar asıl metniyle kalır |
| Paragraf eşiği: satır, tam satırın (%90'lık uzunluk) %75'inden kısaysa paragraf biter | örnek PDF'te metin katmanı ve OCR aynı 6 bloğu verdi (30.10.2026) |
| Terim karşılığı yok (`--no-glossary`) | `glossary.tsv` Almanca metne İngilizce/Türkçe karşılık ekler; karar "metin olduğu gibi" |
| `build_reader.py --out-dir` + kaynakların kopyası bu betikte | testler çıktıyı `~/Downloads` dışına yazabilsin; varsayılan yolda `build_reader.py` aynı kopyayı kendisi yapıyor |
| Bildirim `osascript` ile | `33_Markdown-Donustur` gibi küçük araç; `00_Ortak/bildirim.py` yardımcı paket ve imza ister |
| Dil: macOS NaturalLanguage | yerleşik; beş örnek cümlede doğru (30.10.2026). Yedek: sık kelime sayımı |
| Hızlı İşlem arka planda (`nohup … &`) | Finder beklemez; uzun OCR'da menü donmaz |
| Seçili metin ayrı Hızlı İşlem | macOS'ta bir Hızlı İşlem ya dosya ya metin alır. Dosya olanı yalnız Finder'da (`NSRequiredContext`), metin olanı her uygulamada. Kısa yollar ayrı: aynı tuş iki hizmete verilince macOS onu tek hizmete bağladı, Finder'da dosya hizmeti çalışmadı (ölçüm 02.12.2026) |
| Seçili metin önce geçici dosyaya | metin stdin'den gelir; `nohup … &` ile arka plana geçmeden `mktemp` dosyasına yazılır, `make_reader.py --metin` okuyup çöpe atar |

**Tuzaklar (hepsi yaşandı):**

| Tuzak | Ne oldu | Çare |
|---|---|---|
| `automator -i` ortam değişkenini kabuk eylemine geçirmez | ilk uçtan uca denemede çıktı `~/Downloads/mektup/`'a gitti, Finder açıldı, bildirim çıktı (çöpe atıldı) | testte iş akışının kopyası, komutuna ortam eklenerek |
| macOS `/bin/bash` 3.2 | `declare -A` yok | `case` ile |
| `smoke_test.mjs` iki dil varsayar | tek dilde `other` tanımsız, test çöküyor | `single_lang_test.mjs` |

## 11. Dosyalar

| Dosya | Ne |
|---|---|
| `make_reader.py` | asıl betik: metin çıkarma, Markdown'a uydurma, dil, `build_reader.py` çağrısı, bildirim |
| `youtube_source.py` | YouTube linki: video bilgisi (`info`) ve altyazı paragrafları; `html-okuma-dosyasi` skill'inin `fetch_youtube.py` ve `prepare_source.py`'sini kullanır |
| `punctuate.py` | otomatik altyazıya noktalama: Claude, Groq ya da Apple Intelligence (`bin/apple-text punctuate`); sözcük sözcük hizalar, yalnız işaret ve büyük harf alır |
| `install.sh` | kur / `--uninstall`; iki Hızlı İşlem (dosya, seçili metin) |
| `Okuma-Dosyasi.workflow.sablon` | Automator iskeleti (`33_Markdown-Donustur`'dan kopya; `install.sh` ilk kurulumda üretir). Kurulu kopyayı elle düzenlemeyin: `install.sh` yeniden yazar |
| `test_all.sh` | test takımı |
| `tests/make_ocr_image.swift` | OCR testleri için başlıklı, iki paragraflı test resmi çizer |
| `tests/make_pdf_with_image.swift` | metin katmanı ve yalnız resim olarak duran yazı içeren test PDF'i üretir |
| `make_samples.sh` | test örneklerini üretir |
| `single_lang_test.mjs` | tek dilli okuma sayfasının görünmez Edge testi |
| `gunluk.tsv` | çalışma günlüğü (betik yazar) |
| `DURUM.md` | görevin kaydı: kararlar, yapılanlar, bulgular |
