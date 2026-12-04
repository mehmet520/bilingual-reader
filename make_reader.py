#!/Users/myilm/Agent-Works/00_Ortak/python3
# -*- coding: utf-8 -*-
"""make_reader.py — Finder'da secilen .docx .md .txt .pdf dosyasini ceviri ve ajan olmadan TEK DILLI okuma dosyasina
(HTML) cevirir (30.10.2026). Hizli Islem "Okuma dosyası yap" (kisayol Shift Control Option R) bunu cagirir.

  .md / .markdown  metin oldugu gibi; baslik seviyeleri okuma dosyasinin yapisina uydurulur (tablo -> liste satiri,
                   numarali liste -> ayri paragraf, resim atilir)
  .txt             paragraflar bos satirla; bos satir hic yoksa her satir bir paragraf
  .docx            pandoc ile Markdown'a (baslik, liste, tablo); sonra .md gibi
  .pdf             metin katmani (pdftotext); metni olmayan sayfa icerik-cikarma skill'inin `ocr` araciyla (Apple Vision);
                   satirlar paragraflara toplanir (kisa satir = paragraf sonu, tek basina kisa satir = ara baslik)

Dil kendiliginden bulunur (macOS NaturalLanguage; tr de en es nl). Kaynak klasor (meta.json + <dil>.md) gecici dizinde
hazirlanir, okuma dosyasini html-okuma-dosyasi skill'inin build_reader.py'si uretir (degistirilmeden cagrilir).
Cikti: <kaynak dosyanin klasoru>/<ad>/<ad>.html + meta.json + <dil>.md (kullanici karari 31.10.2026); o klasore yazilamazsa
~/Downloads/<ad>/. Klasor varsa <ad>-2, <ad>-3 ... (uzerine yazilmaz).

Kullanim:  make_reader.py DOSYA... [--hedef KLASOR] [--json]
           make_reader.py --metin GECICI_DOSYA [--hedef KLASOR] [--json]
Secili metin (01.12.2026): Hizli Islem "Seçili metinden okuma dosyası yap" (ayni kisayol) secili metni gecici bir dosyaya
yazip --metin ile verir; betik o dosyayi okuyup siler. Ad ve baslik metnin ilk satirindan; cikti ~/Downloads/<ad>/.
PDF: sayfadaki "Save as PDF".
Ortam: OKUMA_SESSIZ=1 (bildirim yok, Finder acilmaz, gunluk yazilmaz; testler), OKUMA_HEDEF=<klasor> (--hedef gibi),
OKUMA_YEDEK=<klasor> (yalniz testler: kaynak klasorune yazilamazsa ~/Downloads yerine)."""
import datetime, html, json, os, re, shutil, subprocess, sys, tempfile, time, unicodedata, signal


class Durduruldu(Exception):
    """Pencereden Durdur (SIGTERM): acilan bos klasor ve gecici dosyalar okuma_dosyasi'nin temizligiyle silinir."""


HOME = os.path.expanduser("~")
WORK = os.path.dirname(os.path.abspath(__file__))
PY = "/Users/myilm/Agent-Works/00_Ortak/python3"
SKILLS = os.path.join(HOME, ".agent-skills")
READER = os.path.join(SKILLS, "html-okuma-dosyasi", "scripts")
# Sayfa resmi JPEG: 300 dpi PNG taranmis bir sayfada 3,0 sn, JPEG 0,31 sn; okunan satirlar ayni (04.12.2026)
JPEG = ["-jpeg", "-jpegopt", "quality=92"]
RESIM_YAZISI = True          # --no-picture-text: metni olan PDF sayfalarindaki resimlere bakilmaz (dergi gibi fotografli belge)
LANGS = ("tr", "de", "en", "es", "nl", "ar")
LANG_TR = {"tr": "Türkçe", "de": "Almanca", "en": "İngilizce", "es": "İspanyolca", "nl": "Hollandaca", "ar": "Arapça"}
TUR = {".md": "md", ".markdown": "md", ".txt": "txt", ".text": "txt", ".docx": "docx", ".pdf": "pdf",
       ".png": "resim", ".jpg": "resim", ".jpeg": "resim", ".heic": "resim", ".heif": "resim", ".tif": "resim",
       ".tiff": "resim", ".webp": "resim"}
OCR = os.path.join(SKILLS, "icerik-cikarma", "scripts", "ocr")   # ortak okuyucu: satir okuma + gerekince Arapca, --json
SESSIZ = os.environ.get("OKUMA_SESSIZ") == "1"
BASLIK = "Okuma dosyası yap"


def arac(ad):
    """Hizli Islem dar PATH ile calisir (/usr/bin:/bin): Homebrew araclari sabit yoldan aranir."""
    for p in ("/opt/homebrew/bin/" + ad, "/usr/local/bin/" + ad):
        if os.access(p, os.X_OK):
            return p
    return shutil.which(ad)


PANDOC, PDFTOTEXT, PDFINFO = arac("pandoc"), arac("pdftotext"), arac("pdfinfo")


# ---------------------------------------------------------------------------------------------------------------------
# Yardimcilar: bildirim, gunluk, calistirma

def bildir(metin, baslik=BASLIK):
    if SESSIZ:
        return
    k = lambda s: s.replace("\\", "\\\\").replace('"', '\\"')
    subprocess.run(["/usr/bin/osascript", "-e", 'display notification "%s" with title "%s"' % (k(metin), k(baslik))],
                   capture_output=True)


def gunluk(*alan):
    if SESSIZ:
        return
    try:
        with open(os.path.join(WORK, "gunluk.tsv"), "a", encoding="utf-8") as f:
            f.write("\t".join([time.strftime("%Y-%m-%d %H:%M:%S")] + [str(a).replace("\t", " ") for a in alan]) + "\n")
    except OSError:
        pass


def calistir(komut, sure=600, girdi=None):
    r = subprocess.run(komut, capture_output=True, text=True, timeout=sure, input=girdi)
    if r.returncode != 0:
        satir = (r.stderr or r.stdout or "hata").strip().splitlines()
        raise RuntimeError("%s: %s" % (os.path.basename(komut[0]), (satir[-1] if satir else "hata")[:200]))
    return r.stdout


def oku_metin(yol):
    """Duz metin dosyasi: UTF-8 (BOM'lu da), UTF-16 (BOM ile), olmazsa Windows-1252."""
    ham = open(yol, "rb").read()
    if ham.startswith((b"\xff\xfe", b"\xfe\xff")):
        return ham.decode("utf-16")
    for kod in ("utf-8-sig", "cp1252"):
        try:
            return ham.decode(kod)
        except UnicodeDecodeError:
            continue
    return ham.decode("latin-1")


# ---------------------------------------------------------------------------------------------------------------------
# Markdown'i okuma dosyasinin yapisina uydurma. build_reader.py: "# " bolum, "## " metin (icindekilerde gorunur),
# "### " ve alti metin ici baslik, paragraflar bos satirla, "- " liste. Tablo, resim, numarali liste, alinti desteklenmez.

FENCE = re.compile(r"^\s*(```|~~~)")


def on_bilgi(md):
    """YAML on bilgisi (--- ... ---) atilir; icindeki title dondurulur."""
    m = re.match(r"\A---\s*\n(.*?)\n(---|\.\.\.)\s*(\n|\Z)", md, re.S)
    if not m:
        return md, None
    t = re.search(r"^title:\s*(.+?)\s*$", m.group(1), re.M)
    baslik = t.group(1).strip().strip("'\"") if t else None
    return md[m.end():], baslik


def satir_temizle(s):
    """Satir ici: resim atilir, tek yildizli/alt cizgili egik yazi sadelesir (sayfa yalniz **kalin** tanir),
    pandoc'un ters bolu kacislari cozulur, HTML satir sonu atilir."""
    s = re.sub(r"!\[([^\]]*)\]\([^)]*\)(\{[^}]*\})?", "", s)
    s = re.sub(r"<br\s*/?>", " ", s)
    s = re.sub(r"__(\S(?:.*?\S)?)__", r"**\1**", s)
    s = re.sub(r"(?<![*\w\\])\*(?![\s*])([^*\n]+?)(?<![\s\\])\*(?![*\w])", r"\1", s)
    s = re.sub(r"(?<![\w\\])_(?![\s_])([^_\n]+?)(?<!\s)_(?!\w)", r"\1", s)
    s = re.sub(r"\\([\\`*_{}\[\]()#+\-.!|<>~\"'$&^=:;,?@])", r"\1", s)
    return s


def tablo_satiri(s):
    return s.strip().startswith("|") and s.strip().endswith("|") and s.count("|") >= 2


def md_duzenle(md):
    """Markdown -> okuma dosyasi Markdown'i. Dondurur (metin, belge basligi ya da None)."""
    md = md.replace("\r\n", "\n").replace("\r", "\n")
    md, baslik = on_bilgi(md)
    satirlar, out, kod, onceki_bos = md.split("\n"), [], False, True
    i = 0
    while i < len(satirlar):
        s = satirlar[i]
        if FENCE.match(s):
            kod = not kod
            out.append("```")
            i += 1
            continue
        if kod:
            out.append(s)
            i += 1
            continue
        # Girintili kod blogu (pandoc boyle yazar): bos satirdan sonra 4 bosluk, liste icinde degil
        if onceki_bos and s.startswith("    ") and s.strip() and not re.match(r"\s*([-*+]|\d+[.)])\s", s):
            blok = []
            while i < len(satirlar) and (satirlar[i].startswith("    ") or not satirlar[i].strip()):
                blok.append(satirlar[i][4:])
                i += 1
            while blok and not blok[-1].strip():
                blok.pop()
            out += ["```"] + blok + ["```", ""]
            onceki_bos = True
            continue
        if tablo_satiri(s):
            while i < len(satirlar) and tablo_satiri(satirlar[i]):
                hucre = [h.strip() for h in satirlar[i].strip().strip("|").split("|")]
                if not all(re.fullmatch(r":?-{2,}:?", h) for h in hucre if h):
                    out.append("- " + satir_temizle(" · ".join(h for h in hucre if h)))
                i += 1
            out.append("")
            onceki_bos = True
            continue
        t = s.strip()
        if re.fullmatch(r"([-*_])\s*(\1\s*){2,}", t):          # yatay cizgi
            out.append("")
        elif re.match(r"^<!--.*-->$", t):                       # HTML yorumu
            pass
        elif m := re.match(r"^(#{1,6})\s+(.*?)\s*#*\s*$", t):
            out += ["", m.group(1) + " " + satir_temizle(m.group(2)), ""]
        elif m := re.match(r"^(\s*)(?:[-*+•])\s+(.*)", s):
            out.append("- " + satir_temizle(m.group(2)))
        elif m := re.match(r"^\s*(\d{1,3}[.)])\s+(.*)", s):           # numarali liste: her madde ayri paragraf
            out += ["", m.group(1) + " " + satir_temizle(m.group(2)), ""]
        elif t.startswith(">"):
            out.append(satir_temizle(re.sub(r"^(>\s?)+", "", t)))
        else:
            out.append(satir_temizle(s) if t else "")
        onceki_bos = not t
        i += 1
    if kod:
        out.append("```")
    return basliklari_uydur("\n".join(out), baslik)


def basliklari_uydur(md, baslik):
    """Tek bir '#' belge basligiysa (ilk baslik ve baska '#' yok) basliga alinir. Kalan en ust seviye '##' (metin,
    icindekilerde) olur, daha alttakiler '###' ve alti. Boylece icindekiler belgenin bolumlerini gosterir."""
    satirlar, kod, seviye = md.split("\n"), False, []
    for j, s in enumerate(satirlar):
        if s.startswith("```"):
            kod = not kod
        elif not kod and (m := re.match(r"^(#{1,6}) ", s)):
            seviye.append((j, len(m.group(1))))
    if seviye and seviye[0][1] == 1 and sum(1 for _, l in seviye if l == 1) == 1:
        j0 = seviye[0][0]
        on = "\n".join(satirlar[:j0]).strip()
        if not on:                                           # baslik metnin basinda
            baslik = baslik or satirlar[j0][2:].strip()
            satirlar[j0] = ""
            seviye = seviye[1:]
    if seviye:
        ust = min(l for _, l in seviye)
        for j, l in seviye:
            yeni = min(l - ust + 2, 6)
            satirlar[j] = "#" * yeni + satirlar[j][l:]
    metin = re.sub(r"\n{3,}", "\n\n", "\n".join(satirlar)).strip() + "\n"
    return metin, baslik


# ---------------------------------------------------------------------------------------------------------------------
# YouTube'un "Transkripti goster" panelinden kopyalanan metin: her satirin basinda zaman (0:09) ve ekran
# okuyucu icin okunusu (9 Sekunden / 1 minute, 5 seconds / 1 dakika 5 saniye) var, satirlar cumle ortasinda bolunur.
# Satirlarin cogu zamanla basliyorsa zaman ve okunus atilir, satirlar birlestirilir, ~4 cumlelik paragraflar kurulur.

YT_BIRIM = ("Stunden|Stunde|Minuten|Minute|Sekunden|Sekunde|hours|hour|minutes|minute|seconds|second|saat|dakika|"
            "saniye|horas|hora|minutos|minuto|segundos|segundo|uur|minuten|minuut|seconden|seconde")
YT_ZAMAN = re.compile(r"^\s*(?:\d{1,2}:)?\d{1,2}:\d{2}\s*(?:\d+\s*(?:%s)\s*,?\s*(?:(?:und|and|ve|y|en)\s+)?)*" % YT_BIRIM)
YT_SAAT = re.compile(r"^\s*(?:\d{1,2}:)?\d{1,2}:\d{2}")
YT_ETIKET = re.compile(r"\s*\d+\s*(?:%s)" % YT_BIRIM)
YT_OKUNUS = re.compile(r"^\s*(?:\d+\s*(?:%s)\s*,?\s*(?:(?:und|and|ve|y|en)\s+)?)+\s*$" % YT_BIRIM)


def yt_transkript(metin):
    """Kopyalanmis YouTube transkriptini duz metne cevirir; transkript degilse metni oldugu gibi dondurur."""
    satirlar = [s for s in metin.replace("\r\n", "\n").replace("\r", "\n").split("\n") if s.strip()]
    # Tanima: zamanin hemen arkasinda (ayni ya da sonraki satirda) okunusu olan en az 3 satir ve zamanli satirlarin
    # yarisi boyle; okunussuz kopyada en az 3 yalniz-zaman satiri ve satirlarin dortte biri. Program ya da ajandadaki
    # "9:30 Toplanti" satirlari okunus tasimadigi icin metin degismez.
    zaman = [i for i, s in enumerate(satirlar) if YT_SAAT.match(s)]
    def okunuslu(i):
        kalan = YT_SAAT.sub("", satirlar[i], count=1)
        return bool(YT_ETIKET.match(kalan)) or (not kalan.strip() and i + 1 < len(satirlar)
                                                and bool(YT_OKUNUS.match(satirlar[i + 1])))
    n_ok = sum(1 for i in zaman if okunuslu(i))
    n_yalniz = sum(1 for i in zaman if not YT_SAAT.sub("", satirlar[i], count=1).strip())
    if not ((n_ok >= 3 and n_ok * 2 >= len(zaman)) or (n_yalniz >= 3 and n_yalniz * 4 >= len(satirlar))):
        return metin
    parca = []
    for s in satirlar:
        s = YT_ZAMAN.sub("", s, count=1).strip()
        if s and not YT_OKUNUS.match(s):
            parca.append(s)
    cumleler = re.split(r"(?<=[.!?…])\s+(?=[\"'„“«(]?[A-ZÄÖÜÇĞİŞÂÎÛÁÉÍÓÚÑ0-9])", re.sub(r"\s+", " ", " ".join(parca)).strip())
    return "\n\n".join(" ".join(cumleler[i:i + 4]) for i in range(0, len(cumleler), 4)) + "\n"


# ---------------------------------------------------------------------------------------------------------------------
# Bicimlere gore metin

def txt_md(yol):
    t = yt_transkript(oku_metin(yol)).replace("\r\n", "\n").replace("\r", "\n").replace("\f", "\n\n")
    t = "\n".join(s.rstrip() for s in t.split("\n")).strip()
    if "\n\n" not in t:                                   # bos satir yok: her satir bir paragraf
        t = "\n\n".join(s for s in t.split("\n") if s.strip())
    out = []
    for s in t.split("\n"):
        k = s.strip()
        if re.match(r"^[•·▪◦‣–]\s+", k):
            out.append("- " + re.sub(r"^[•·▪◦‣–]\s+", "", k))
        elif k.startswith("- "):
            out.append(k)
        elif re.match(r"^#{1,6}\s", k) or k == "```":      # duz metindeki # ve ``` isaret sayilmasin
            out.append("​" + k)
        else:
            out.append(k)
    return "\n".join(out).strip() + "\n", None


def docx_md(yol):
    if not PANDOC:
        raise RuntimeError("pandoc kurulu değil (brew install pandoc)")
    md = calistir([PANDOC, yol, "-f", "docx", "-t", "gfm-raw_html", "-s", "--wrap=none"], sure=300)
    return md_duzenle(md)


def sayfa_sayisi(pdf):
    try:
        return int(re.search(r"Pages:\s+(\d+)", calistir([PDFINFO, pdf], sure=60)).group(1))
    except Exception:
        return 0


def pdf_basligi(pdf):
    try:
        m = re.search(r"^Title:\s+(.+?)\s*$", calistir([PDFINFO, pdf], sure=60), re.M)
    except Exception:
        return None
    t = m.group(1) if m else ""
    # Uretici programin koydugu anlamsiz basliklar ("Microsoft Word - x.docx", "untitled") alinmaz
    if not t or re.search(r"(?i)untitled|\.(docx?|pdf|txt|rtf)$|^microsoft|^\s*$", t) or len(t) > 120:
        return None
    return t


def kelime(s):
    return len(re.findall(r"\w{2,}", s))


SAYFA_NO = re.compile(r"(?i)^\s*(\d{1,4}|[-–]\s*\d{1,4}\s*[-–]|(seite|page|sayfa|pagina|página)\s+\d+(\s*(von|of|/|de|van)\s*\d+)?|\d+\s*/\s*\d+)\s*$")


def pdf_sayfalari(pdf):
    """Her sayfanin satirlari. Metin katmani once (pdftotext). Metni olmayan sayfa (tarama) 300 dpi resme cevrilip
    bin/apple-text ocr ile okunur (Latin dilleri ve gerekirse Arapca); yalniz satirlar alinir, paragraflari pdf_md'nin
    metin katmani icin denenmis kurallari kurar (resim kaynaginin bosluk kurali tarama ornekte basligi ve paragraflari
    birlestirdi, 04.12.2026). Metni olan sayfadaki resimler RESIM_YAZISI aciksa resimli_sayfa ile.
    Dondurur (sayfalar, okunan sayfa sayisi)."""
    if not PDFTOTEXT:
        raise RuntimeError("pdftotext kurulu değil (brew install poppler)")
    n = sayfa_sayisi(pdf)
    ham = calistir([PDFTOTEXT, "-enc", "UTF-8", pdf, "-"], sure=600).split("\f")
    sayfalar = [p.split("\n") for p in ham][: max(n, 1)] if n else [p.split("\n") for p in ham if p.strip()]
    eksik = [k for k, p in enumerate(sayfalar) if kelime("\n".join(p)) < 5]
    if eksik:
        pdftoppm = arac("pdftoppm")
        if not (pdftoppm and os.access(OCR, os.X_OK)):
            if len(eksik) == len(sayfalar):
                raise RuntimeError("PDF'te metin katmanı yok ve resim okuyucu bulunamadı (%s)" % OCR)
            return sayfalar, 0
        if len(eksik) >= 3:
            bildir("%s: %d sayfa OCR ile okunuyor" % (os.path.basename(pdf), len(eksik)))
        tmp = tempfile.mkdtemp(prefix="okuma-tarama-")
        try:
            for k in eksik:
                no = str(k + 1)
                calistir([pdftoppm, "-r", "300", "-f", no, "-l", no] + JPEG + [pdf, os.path.join(tmp, "s%s" % no)], sure=300)
                png = next((os.path.join(tmp, f) for f in os.listdir(tmp) if f.startswith("s%s-" % no)), None)
                if png:
                    sayfalar[k] = resim_satirlari(png)
        finally:
            subprocess.run(["/usr/bin/trash", tmp], capture_output=True)
    resimli = 0
    for k in range(len(sayfalar) if RESIM_YAZISI else 0):
        if k not in eksik:
            try:
                yeni = resimli_sayfa(pdf, k, sayfalar[k])
            except Exception:                              # resim okunamazsa sayfa metin katmaniyla kalir
                yeni = None
            if yeni:
                sayfalar[k] = yeni; resimli += 1
    return sayfalar, len(eksik) + resimli


def arapca(s):
    h = [c for c in s if c.isalpha()]
    return bool(h) and sum(1 for c in h if "\u0600" <= c <= "\u06ff" or "\ufb50" <= c <= "\ufeff") * 2 > len(h)


def blok_dilleri(md, dil):
    """meta.json "block_langs": blocks of the source tab in another language than the tab (l) and sentences in another
    language inside a paragraph (s), {"<section>-<text>": {"<block>": {"l": "ar", "s": [["sentence", "de"]]}}}. Blocks are
    counted by the skill's own functions, so the numbers match the page. Arabic is known by its script, the other languages
    by the same certainty rule as the translation (sure_lang)."""
    sys.path.insert(0, READER)
    from build_reader import parse
    from reader_page import blocks_of
    import translate_doc as td
    bloklar = [(f"{si}-{ai}", str(i), b["s"]) for si, sec in enumerate(parse(md)) for ai, art in enumerate(sec[1])
               for i, b in enumerate(blocks_of("\n".join(art[1]))) if b["t"] != "pre"]
    cumleler = td.split_sentences([t for _, _, t in bloklar], dil) if bloklar else []
    items = [{"id": f"b{k}", "t": t} for k, (_, _, t) in enumerate(bloklar)]
    items += [{"id": f"b{k}s{j}", "t": c} for k, cs in enumerate(cumleler) for j, c in enumerate(cs)]
    bul = td.detect_langs(items, list(td.ABBREV))
    sonuc = {}
    for k, (anahtar, i, t) in enumerate(bloklar):
        bl = "ar" if arapca(t) else td.sure_lang(t, bul.get(f"b{k}")) or dil
        e = {"l": bl} if bl != dil else {}
        if bl != "ar":                                  # the skill marks Arabic-script sentences itself
            ss = [[c, l] for j, c in enumerate(cumleler[k]) if not arapca(c)
                  for l in [td.sure_lang(c, bul.get(f"b{k}s{j}"))] if l and l not in (bl, "ar")]
            if ss and len(cumleler[k]) > 1:
                e["s"] = ss
        if e:
            sonuc.setdefault(anahtar, {})[i] = e
    return sonuc


def resimli_sayfa(pdf, k, satirlar):
    """Metni olan sayfadaki resimlerin yazisi. Sayfada 20.000 pikselden buyuk resim varsa sayfa 300 dpi resme cevrilir ve
    okunur (bin/apple-text ocr); metin katmaninin satirlariyla ustuste gelmeyen satirlar resimden gelmistir ve sayfadaki
    yerlerine gore metnin arasina girer. Metin katmani oldugu gibi kalir (yeri -bbox-layout satirlarindan, bosluksuz metin
    eslestirerek: harf aralikli basliklar orada harf harf gelir). 150 dpida resim icindeki kucuk Arapca satirlar hicn gorulmedi, 200 ve 300 dpida okundu (04.12.2026). Resim yoksa ya da resimde yazi yoksa None."""
    pdfimages, pdftoppm = arac("pdfimages"), arac("pdftoppm")
    if not (pdfimages and pdftoppm and PDFTOTEXT and os.access(OCR, os.X_OK)):
        return None
    no = str(k + 1)
    liste = calistir([pdfimages, "-list", "-f", no, "-l", no, pdf], sure=120).splitlines()[2:]
    if not any(len(c) > 4 and c[2] == "image" and int(c[3]) * int(c[4]) >= 20000 for c in (x.split() for x in liste)):
        return None
    bbox = calistir([PDFTOTEXT, "-f", no, "-l", no, "-bbox-layout", pdf, "-"], sure=120)
    kutular = []                                           # metin katmaninin satirlari: (x0, y0, x1, y1, bosluksuz metin)
    for m in re.finditer(r'<line xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">(.*?)</line>', bbox, re.S):
        kelimeler = re.findall(r">([^<]*)</word>", m.group(5))
        kutular.append((float(m.group(1)), float(m.group(2)), float(m.group(3)), float(m.group(4)),
                        re.sub(r"[\W_]+", "", html.unescape("".join(kelimeler)))))
    tmp = tempfile.mkdtemp(prefix="okuma-sayfa-")
    try:
        calistir([pdftoppm, "-r", "300", "-f", no, "-l", no] + JPEG + [pdf, os.path.join(tmp, "s")], sure=300)
        png = next((os.path.join(tmp, f) for f in os.listdir(tmp) if f.endswith(".jpg")), None)
        if not png:
            return None
        okunan = resim_ocr(png)
    finally:
        subprocess.run(["/usr/bin/trash", tmp], capture_output=True)
    o = 72 / 300                                           # piksel -> punto

    def ustuste(a, b):
        ix = max(0, min(a[2], b[2]) - max(a[0], b[0])); iy = max(0, min(a[3], b[3]) - max(a[1], b[1]))
        return ix * iy > 0.3 * min((a[2] - a[0]) * (a[3] - a[1]), (b[2] - b[0]) * (b[3] - b[1]))
    resimden = []
    for s in okunan:
        r_ = (s["x"] * o, s["y"] * o, (s["x"] + s["w"]) * o, (s["y"] + s["h"]) * o)
        # dusuk guvenli Latin satir cogu zaman imza ya da muhurdur ("petunapts", 0,30)
        if not any(ustuste(r_, q[:4]) for q in kutular) and (s["arabic"] or s.get("c", 1) >= 0.5):
            resimden.append((r_[1], r_[0], s["t"].strip(), True))
    if not resimden:
        return None
    # metin katmaninin satirlarina yer: sirayla bosluksuz metni ayni olan kutu; bulunamazsa bir oncekinin hemen alti
    sirali, i, y = [], 0, 0.0
    for s in satirlar:
        anahtar = re.sub(r"[\W_]+", "", s)                  # yalniz harf ve rakam: bbox ciktisi ' isaretini &apos; yaziyor
        if anahtar:
            for j in range(i, len(kutular)):
                if kutular[j][4] == anahtar:
                    y, i = kutular[j][1], j + 1
                    break
        y += 0.001
        sirali.append((y, 0.0, s, False))
    hepsi = sorted(sirali + resimden, key=lambda x: (round(x[0], 1), x[1]))
    out, onceki = [], None
    for _, _, s, res in hepsi:
        if onceki is not None and res != onceki and out and out[-1] != "":
            out.append("")                                # resimden gelen blok ayri paragraf
        out.append(s); onceki = res
    return out


def resim_ocr(yol):
    """Resmin satirlari (icerik-cikarma `ocr --json`): {"t","x","y","w","h","c","arabic"}, kutular piksel, sol ust."""
    if not os.access(OCR, os.X_OK):
        raise RuntimeError("resim okuyucu bulunamadı (%s)" % OCR)
    r = subprocess.run([OCR, "--json", yol], capture_output=True, text=True, timeout=600)
    try:
        d = json.loads(r.stdout)
    except ValueError:
        raise RuntimeError("resim okunamadı: %s" % (r.stderr or r.stdout)[-200:])
    return (d.get("pages") or [{}])[0].get("lines", [])


def resim_satirlari(yol):
    """Taranmis sayfanin satirlari, yukaridan asagi (dusuk guvenli Latin satir atilir: imza, muhur)."""
    return [s["t"].strip() for s in resim_ocr(yol) if s["arabic"] or s.get("c", 1) >= 0.5]


def resim_paragraflar(yol):
    """Resimdeki metin (bin/apple-text ocr: Apple Vision, Latin dilleri ve Arapca ayri gecis). Satirlar yukaridan asagi;
    aradaki bosluk satir yuksekliginin 0,9 katindan buyukse, punto belirgin degisirse (baslik) ya da yazi (Arapca/Latin)
    degisirse yeni paragraf. Satir sonu
    tirelemesi (Ver- / wendung) birlestirilir."""
    satirlar = resim_ocr(yol)
    if not satirlar:
        return []
    yuks = sorted(s["h"] for s in satirlar)[len(satirlar) // 2]
    paras, cur, onceki = [], "", None
    for s in satirlar:
        m = s["t"].strip()
        yeni = (onceki is None or s["arabic"] != onceki["arabic"] or s["y"] - (onceki["y"] + onceki["h"]) > 0.9 * yuks
                or s["y"] < onceki["y"] - 0.5 * yuks                                  # yukari sicradi: yeni sutun ya da blok
                or (s["h"] > 1.35 * yuks) != (onceki["h"] > 1.35 * yuks))      # baslik (ortancadan iri) basladi ya da bitti
        if yeni:
            if cur:
                paras.append(cur)
            cur = m
        elif re.search(r"\w-$", cur) and m[:1].islower():
            cur = cur[:-1] + m
        else:
            cur += " " + m
        onceki = s
    if cur:
        paras.append(cur)
    return paras


def resim_md(yol):
    paras = resim_paragraflar(yol)
    # duz metindeki # ve ``` isaret sayilmasin (txt_md gibi)
    out = ["​" + q if re.match(r"^(#{1,6}\s|```)", q) else q for q in paras]
    return "\n\n".join(out) + "\n", None


def pano_resmi(gecici, hedef, ceviri=None, emit=lambda e: None):
    """Panodaki resim (pencere gecici PNG olarak verir): metni okunur, adi ilk satirindan; gecici dosya cop kutusuna."""
    tmp = tempfile.mkdtemp(prefix="okuma-pano-")
    try:
        paras = resim_paragraflar(gecici) if os.path.isfile(gecici) else []
        if not paras:
            raise RuntimeError("panodaki resimde okunacak metin bulunamadı")
        kaynak = os.path.join(tmp, metin_ad(paras[0]) + ".txt")
        with open(kaynak, "w", encoding="utf-8") as f:
            f.write("\n\n".join(paras) + "\n")
        return okuma_dosyasi(kaynak, hedef, dipnot="Source: clipboard image, %s" % time.strftime("%d.%m.%Y"),
                             ceviri=ceviri, emit=emit)
    finally:
        for y in (tmp, gecici):
            if os.path.exists(y):
                subprocess.run(["/usr/bin/trash", y], capture_output=True)


def pdf_md(yol):
    sayfalar, ocr_n = pdf_sayfalari(yol)
    # Her sayfada tekrar eden ust/alt bilgi (3+ sayfali belgede sayfalarin yarisinda ayni satir) ve sayfa numarasi atilir
    tekrar = set()
    if len(sayfalar) >= 3:
        say = {}
        for p in sayfalar:
            for s in {x.strip() for x in p if x.strip()}:
                say[s] = say.get(s, 0) + 1
        tekrar = {s for s, c in say.items() if c >= max(3, len(sayfalar) / 2) and len(s) < 120}
    satirlar = []                                          # (metin, sayfa sonu mu)
    for p in sayfalar:
        temiz = [s.rstrip() for s in p]
        temiz = [s for s in temiz if not SAYFA_NO.match(s) and s.strip() not in tekrar]
        for j, s in enumerate(temiz):
            satirlar.append(s.strip())
        satirlar.append(None)                              # sayfa siniri
    # tam satirin uzunlugu (90. yuzdelik), Arapca ve Latin satirlar icin ayri: Arapca satirlar Latin satirlari kisa gosteriyordu
    kisa_y = {}
    for ar in (False, True):
        dolu = sorted(len(s) for s in satirlar if s and len(s) > 20 and arapca(s) == ar)
        kisa_y[ar] = 0.75 * (dolu[int(len(dolu) * 0.9)] if dolu else 80)

    def sonraki(j):
        for k in range(j + 1, len(satirlar)):
            if satirlar[k]:
                return satirlar[k]
        return None

    paras, cur, onceki_bitti = [], [], True
    for j, s in enumerate(satirlar):
        if s is None or s == "":
            # Bos satir: paragraf sonu. Sayfa siniri: son satir cumle sonuyla bitiyorsa paragraf biter, yoksa surer.
            if cur and (s == "" or re.search(r"[.!?:…\"”»]$", cur[-1])):
                paras.append(" ".join(cur)); cur = []; onceki_bitti = True
            continue
        if cur and arapca(s) != arapca(cur[-1]):               # yazi degisti (Arapca / Latin): yeni paragraf
            paras.append(" ".join(cur)); cur = []; onceki_bitti = True
        kisa = kisa_y[arapca(s)]
        nx = sonraki(j)
        cumle_bitti = bool(cur) and re.search(r"[.!?:…\"”»]$", cur[-1]) is not None
        baslik_gibi = ((onceki_bitti and not cur) or cumle_bitti) and (len(s) <= 80 and len(s) < kisa and len(s.split()) <= 10
                       and not re.search(r"[.,;:!?…\"”»)\-]$", s) and re.match(r"[\w(\"„“«]", s)
                       and nx is not None and len(nx) >= kisa and re.match(r"[A-ZÄÖÜÇĞİŞÁÉÍÓÚÑ0-9„“\"«(]", nx))
        if baslik_gibi:
            if cur:
                paras.append(" ".join(cur)); cur = []
            paras.append("### " + s); onceki_bitti = True
            continue
        if cur and cur[-1].endswith("-") and re.match(r"[a-zäöüßçğıöşáéíóúñ]", s) and re.search(r"\w-$", cur[-1]):
            cur[-1] = cur[-1][:-1] + s                     # satir sonu heceleme: kelime birlesir
        else:
            cur.append(s)
        if len(s) < kisa:                                  # kisa satir: paragraf burada biter
            paras.append(" ".join(cur)); cur = []; onceki_bitti = True
        else:
            onceki_bitti = False
    if cur:
        paras.append(" ".join(cur))
    out = []
    for p in paras:
        p = re.sub(r"\s{2,}", " ", p).strip()
        if not p:
            continue
        if re.match(r"^[•·▪◦‣]\s*", p):
            p = "- " + re.sub(r"^[•·▪◦‣]\s*", "", p)
        elif re.match(r"^(#{1,6}\s|```)", p) and not p.startswith("### "):
            p = "​" + p
        out.append(p)
    # Ara basliklar icindekilere girsin: en ust seviye "##" olur (basliklari_uydur)
    md, _ = basliklari_uydur("\n\n".join(out) + "\n", None)
    return md, pdf_basligi(yol), ocr_n


# ---------------------------------------------------------------------------------------------------------------------
# Dil

NL_JS = r"""
ObjC.import('NaturalLanguage');
function run(argv) {
  var d = $.NSFileHandle.fileHandleWithStandardInput.readDataToEndOfFile;
  var s = $.NSString.alloc.initWithDataEncoding(d, $.NSUTF8StringEncoding);
  var r = $.NLLanguageRecognizer.alloc.init;
  r.languageConstraints = $(["tr","de","en","es","nl","ar"]);
  r.processString(s);
  return JSON.stringify(ObjC.deepUnwrap(r.languageHypothesesWithMaximum(5)));
}
"""

KOK = {
    "tr": "ve bir bu da de için ile çok ne gibi daha olarak olan ama var değil ben sen o biz şu kadar sonra",
    "de": "der die das und ist nicht ein eine zu den mit von sich auch auf für es im dem wir ich sie werden",
    "en": "the and is of to in that it for with as are this be was on not you have by from they we",
    "es": "el la los las y es de que en un una por con para no se del al lo como más pero su",
    "nl": "de het een en is van dat niet in op te zijn met voor ook maar er aan dit die wordt bij",
}


def dil_bul(metin):
    """macOS NaturalLanguage (tr de en es nl ile sinirli); olmazsa sik kelime sayimi. Dondurur (dil, yontem)."""
    ornek = re.sub(r"```.*?```", " ", metin, flags=re.S)[:8000]
    try:
        r = subprocess.run(["/usr/bin/osascript", "-l", "JavaScript", "-e", NL_JS], input=ornek, capture_output=True,
                           text=True, timeout=60)
        h = json.loads(r.stdout.strip() or "{}")
        if h:
            dil, p = max(h.items(), key=lambda x: x[1])
            if dil in LANGS and p >= 0.5:
                return dil, "NaturalLanguage %.2f" % p
    except Exception:
        pass
    kel = re.findall(r"\w+", ornek.lower())
    puan = {d: sum(1 for k in kel if k in set(v.split())) for d, v in KOK.items()}
    dil = max(puan, key=puan.get)
    return (dil if puan[dil] else "en"), "kelime sayımı"


# ---------------------------------------------------------------------------------------------------------------------
# Tek dosya

def slug(ad):
    sys.path.insert(0, READER)
    from prepare_source import slug as s     # html-okuma-dosyasi ile ayni ad kurali (ASCII, tireli)
    return s(ad)


def hedef_klasor():
    """Sabit hedef (--hedef, OKUMA_HEDEF; testler); yoksa None: her dosya kendi klasorune."""
    h = os.environ.get("OKUMA_HEDEF")
    return os.path.expanduser(h) if h else None


def yedek_klasor():
    # OKUMA_YEDEK: yalniz testler (yazilamayan kaynak klasorunde ~/Downloads'a dokunmadan denemek icin)
    if os.environ.get("OKUMA_YEDEK"):
        return os.path.expanduser(os.environ["OKUMA_YEDEK"])
    d = os.path.join(HOME, "Downloads")
    return d if os.path.isdir(d) else os.getcwd()


def cikti_klasoru(kaynak, sabit, ad):
    """Okuma dosyasinin klasoru (kullanici karari 31.10.2026): once kaynak dosyanin klasorunde <ad>/; oraya yazilamazsa
    (salt okunur birim, izin yok) ~/Downloads/<ad>/. Klasor burada acilir; varsa <ad>-2 ..."""
    for kok in ([sabit] if sabit else [os.path.dirname(kaynak), yedek_klasor()]):
        a = bos_ad(kok, ad)
        try:
            os.makedirs(os.path.join(kok, a))
            return kok, a
        except OSError:
            continue
    raise RuntimeError("çıktı klasörü açılamadı (%s)" % (sabit or os.path.dirname(kaynak)))


def bos_ad(kok, ad):
    if not os.path.exists(os.path.join(kok, ad)):
        return ad
    n = 2
    while os.path.exists(os.path.join(kok, "%s-%d" % (ad, n))):
        n += 1
    return "%s-%d" % (ad, n)


def okuma_dosyasi(kaynak, hedef, dipnot=None, ceviri=None, emit=lambda e: None):
    uz = os.path.splitext(kaynak)[1].lower()
    tur = TUR.get(uz)
    if not tur:
        raise RuntimeError("bu tür desteklenmiyor (%s); .docx .md .txt .pdf .png .jpg .heic .tiff .webp" % (uz or "uzantısız"))
    if not os.path.isfile(os.path.join(READER, "build_reader.py")):
        raise RuntimeError("html-okuma-dosyasi skill'i bulunamadı (%s)" % READER)
    ocr_n = 0
    if tur == "md":
        md, baslik = md_duzenle(yt_transkript(oku_metin(kaynak)))
    elif tur == "txt":
        md, baslik = txt_md(kaynak)
    elif tur == "docx":
        md, baslik = docx_md(kaynak)
    elif tur == "resim":
        md, baslik = resim_md(kaynak); ocr_n = 1
    else:
        md, baslik, ocr_n = pdf_md(kaynak)
    if kelime(md) == 0:
        raise RuntimeError("dosyada okunacak metin bulunamadı")
    stem = os.path.splitext(os.path.basename(kaynak))[0]
    baslik = (baslik or stem).strip()
    dil, yontem = dil_bul(md)
    if ceviri and ceviri.get("source_lang"):
        dil, yontem = ceviri["source_lang"], "elle"
    hedefler = [l for l in (ceviri or {}).get("langs", []) if l != dil]
    hedef, ad = cikti_klasoru(kaynak, hedef or (yedek_klasor() if dipnot else None), slug(stem))
    od = os.path.join(hedef, ad)
    tmp = tempfile.mkdtemp(prefix="okuma-")
    try:
        meta = {"title": baslik, "name": ad, "source_lang": dil, "origin": "file",
                "footer": dipnot or "Source file: %s" % os.path.basename(kaynak)}
        try:
            bd = blok_dilleri(md, dil)
        except Exception as e:                          # marks only; without them the page is built as before
            gunluk("block_langs", repr(e)); bd = {}
        if bd:
            meta["block_langs"] = bd
        with open(os.path.join(tmp, "meta.json"), "w", encoding="utf-8") as f:
            f.write(json.dumps(meta, ensure_ascii=False, indent=1) + "\n")
        with open(os.path.join(tmp, dil + ".md"), "w", encoding="utf-8") as f:
            f.write(md)
        env = dict(os.environ, PATH="/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin")
        rapor = None
        if hedefler:
            # Ceviri (Faz 1, 03.12.2026): translate_doc.py ayni yapida <dil>.md uretir; build_reader --check sart
            # (yoksa uyumsuz dil sayfadan sessizce duser)
            import translate_doc
            mdler, rapor = translate_doc.translate_markdown(md, dil, hedefler, ceviri["engines"], emit,
                                                            claude={"host": ceviri.get("claude_host")} if ceviri.get("claude_host") is not None else {})
            for l, m in mdler.items():
                with open(os.path.join(tmp, l + ".md"), "w", encoding="utf-8") as f:
                    f.write(m)
            meta["settings"] = {"langs": [dil] + hedefler, "engines": ceviri["engines"], "audio": ceviri.get("audio", "none"),
                                "report": rapor}
            with open(os.path.join(tmp, "meta.json"), "w", encoding="utf-8") as f:
                f.write(json.dumps(meta, ensure_ascii=False, indent=1) + "\n")
            emit({"event": "progress", "stage": "check"})
            ck = subprocess.run([PY, os.path.join(READER, "build_reader.py"), tmp, "--check"], capture_output=True,
                                text=True, timeout=600, env=env)
            if ck.returncode != 0:
                uyumsuz = [s for s in ck.stdout.splitlines() if s.startswith("UYUMSUZ")]
                raise RuntimeError("çeviri yapısı kaynağa uymuyor: " + "; ".join(uyumsuz[:3]))
        # build_reader.py: --out-dir ile yalniz HTML yazar; kaynaklar (meta.json, <dil>.md) burada yanina kopyalanir.
        # Terim karsiliklari yalniz istenirse ve Almanca varsa (--terms).
        komut = [PY, os.path.join(READER, "build_reader.py"), tmp, "--out-dir", od, "--name", ad]
        if not ((ceviri or {}).get("terms") and "de" in [dil] + hedefler):
            komut.append("--no-glossary")
        ses = (ceviri or {}).get("audio", "none")
        if ses in ("mac", "microsoft"):
            komut += ["--audio"] + (["local"] if ses == "mac" else [])
            for v in (ceviri or {}).get("voices", []):
                komut += ["--voice", v]
            if (ceviri or {}).get("audio_langs"):        # yalniz secilen dillere kayitli ses
                komut += ["--audio-langs", ",".join(ceviri["audio_langs"])]
        emit({"event": "progress", "stage": "page"})
        r = subprocess.run(komut, capture_output=True, text=True, timeout=3600, env=env)
        html = os.path.join(od, ad + ".html")
        if r.returncode != 0 or not os.path.isfile(html):
            satir = (r.stderr or r.stdout or "hata").strip().splitlines()
            raise RuntimeError("build_reader.py: " + (satir[-1] if satir else "hata")[:200])
        for f in ["meta.json"] + [l + ".md" for l in [dil] + hedefler]:
            shutil.copy2(os.path.join(tmp, f), os.path.join(od, f))
    except Exception:
        # Kurulamadiysa acilan klasor bossa silinir (03.11.2026): yoksa sonraki deneme <ad>-2 klasorune yaziyordu
        if os.path.isdir(od) and not os.listdir(od):
            subprocess.run(["/usr/bin/trash", od], capture_output=True)
        raise
    finally:
        subprocess.run(["/usr/bin/trash", tmp], capture_output=True)
    bloklar = len([p for p in re.split(r"\n\s*\n", md) if p.strip()])
    return {"kaynak": kaynak, "html": html, "klasor": od, "dil": dil, "dil_yontemi": yontem, "baslik": baslik,
            "blok": bloklar, "kelime": kelime(md), "ocr_sayfa": ocr_n, "diller": [dil] + hedefler,
            "ceviri": rapor}


def metin_ad(metin):
    """Secili metnin adi: ilk dolu satirin en fazla 60 harfi, kelime ortasinda kesilmez; dosya adina giremeyen isaretler atilir."""
    ilk = next((s.strip() for s in metin.splitlines() if s.strip()), "")
    ilk = re.sub(r"[/\\:*?\"<>|\x00-\x1f]+", " ", ilk).strip(" .-#")
    if len(ilk) > 60:
        ilk = ilk[:60].rsplit(" ", 1)[0] if " " in ilk[:60] else ilk[:60]
    return re.sub(r"\s+", " ", ilk).strip() or "Seçili metin"


def secili_metin(gecici, hedef, ceviri=None, emit=lambda e: None, noktalama=True):
    """Hizli Islemin yazdigi gecici dosyadaki secili metni <ilk satir>.txt olarak okuma dosyasina cevirir; gecici dosya
    her durumda silinir (cop kutusuna)."""
    tmp = tempfile.mkdtemp(prefix="okuma-metin-")
    try:
        metin = oku_metin(gecici) if os.path.isfile(gecici) else ""
        if not metin.strip():
            raise RuntimeError("seçili metin boş")
        import youtube_source
        if youtube_source.is_youtube(metin):                # secilen ya da kopyalanan YouTube linki
            return youtube_kaynak(metin.strip(), hedef, ceviri, emit, noktalama)
        kaynak = os.path.join(tmp, metin_ad(metin) + ".txt")
        with open(kaynak, "w", encoding="utf-8") as f:
            f.write(metin)
        return okuma_dosyasi(kaynak, hedef, dipnot="Source: selected text, %s" % time.strftime("%d.%m.%Y"),
                             ceviri=ceviri, emit=emit)
    finally:
        for y in (tmp, gecici):
            if os.path.exists(y):
                subprocess.run(["/usr/bin/trash", y], capture_output=True)


def youtube_kaynak(url, hedef, ceviri=None, emit=lambda e: None, noktalama=True):
    """YouTube linki: altyazi youtube_source.py ile alinir; otomatik altyaziysa ve noktalama aciksa once
    punctuate.py noktalamayi duzeltir (sozcukler degismez), sonra okuma dosyasi her zamanki gibi kurulur. Cikti
    ~/Downloads/<baslik>/ (ya da --hedef)."""
    import youtube_source as Y
    import punctuate as P
    emit({"event": "progress", "stage": "captions"})
    try:
        v = Y.fetch(url, (ceviri or {}).get("source_lang"))
    except Durduruldu:
        raise
    except BaseException as e:                              # fetch_youtube/yt-dlp sys.exit ile de cikabiliyor
        raise RuntimeError("YouTube: %s" % (str(e).strip()[-300:] or type(e).__name__))
    if v["lang"] not in LANGS:
        raise RuntimeError("videonun dili %s; okuma dosyası %s ile çalışır" % (v["lang"], " ".join(LANGS)))
    paras, nok = v["paras"], None
    if v["auto"]:                                           # otomatik altyazidaki [müzik], [Musik], [Applause] isaretleri
        paras = [q for q in (re.sub(r"\s*\[[^\]\n]{1,30}\]\s*", " ", x).strip() for x in paras) if q]
    if v["auto"] and noktalama:
        paras, nok = P.punctuate(paras, v["lang"], (ceviri or {}).get("engine", "apple"), emit,
                                 claude_host=(ceviri or {}).get("claude_host"))
        if not nok["engine"] and nok["failed"]:
            emit({"event": "warning", "code": "punctuation_skipped", "detail": "; ".join(nok["failed"])})
    tmp = tempfile.mkdtemp(prefix="okuma-yt-")
    try:
        kaynak = os.path.join(tmp, metin_ad(v["title"]) + ".md")
        with open(kaynak, "w", encoding="utf-8") as f:
            f.write("# %s\n\n%s\n" % (v["title"].replace("#", "").strip(), "\n\n".join(paras)))
        tur = "automatic subtitles" if v["auto"] else "subtitles by the uploader"
        if nok and nok["engine"]:
            tur += ", punctuation: %s" % {"apple": "Apple Intelligence", "claude": "Claude", "groq": "Groq"}[nok["engine"]]
        dipnot = "YouTube: %s · %s" % (", ".join(x for x in (v["channel"], v["date"], v["url"]) if x), tur)
        cv = dict(ceviri) if ceviri else None
        if cv is not None and not cv.get("source_lang"):
            cv["source_lang"] = v["lang"]
        r = okuma_dosyasi(kaynak, hedef, dipnot=dipnot, ceviri=cv, emit=emit)
        r["noktalama"] = nok
        return r
    finally:
        subprocess.run(["/usr/bin/trash", tmp], capture_output=True)


def main(argv):
    hedef, js, metin = hedef_klasor(), False, False
    dosyalar, i = [], 0
    # Ceviri secenekleri (Faz 1): --langs tr,en --engine groq --fallback apple|none --audio none|mac|microsoft
    # --audio-langs tr,de (yalniz bu dillere kayitli ses)
    # --voice de=Anna (tekrar) --terms --source-lang de --claude-host HOST --events (NDJSON olaylar, stdout)
    cv = {"langs": [], "engine": "groq", "fallback": "apple", "audio": "none", "voices": [], "terms": False, "audio_langs": [],
          "claude_host": os.environ.get("OKUMA_CLAUDE_HOST"), "source_lang": None}
    olay, noktalama = False, True
    while i < len(argv):
        a = argv[i]
        if a == "--hedef" and i + 1 < len(argv):
            hedef = os.path.expanduser(argv[i + 1]); i += 2; continue
        deger = argv[i + 1] if i + 1 < len(argv) else None
        if a in ("--langs", "--engine", "--fallback", "--audio", "--voice", "--source-lang", "--claude-host", "--audio-langs") and deger is not None:
            k = {"--langs": "langs", "--engine": "engine", "--fallback": "fallback", "--audio": "audio", "--audio-langs": "audio_langs",
                 "--voice": "voices", "--source-lang": "source_lang", "--claude-host": "claude_host"}[a]
            if k in ("langs", "audio_langs"):
                cv[k] = [x.strip() for x in deger.split(",") if x.strip()]
            elif k == "voices":
                cv[k].append(deger)
            else:
                cv[k] = deger
            i += 2; continue
        if a == "--punctuate" and deger in ("on", "off"):
            noktalama = deger == "on"; i += 2; continue
        if a == "--terms":
            cv["terms"] = True
        elif a == "--events":
            olay = True
        elif a == "--json":
            js = True
        elif a == "--metin":
            metin = True
        elif a == "--no-picture-text":
            global RESIM_YAZISI
            RESIM_YAZISI = False
        elif a == "--pano-resim":
            metin = "resim"
        elif a in ("-h", "--help"):
            print(__doc__); return 0
        else:
            dosyalar.append(a)
        i += 1
    if not dosyalar:
        print(__doc__)
        return 2
    if hedef:
        os.makedirs(hedef, exist_ok=True)
    bilinmeyen = [l for l in cv["langs"] if l not in LANGS]
    if bilinmeyen:
        print("HATA bilinmeyen dil: %s (%s)" % (",".join(bilinmeyen), " ".join(LANGS))); return 2
    cv["engines"] = [cv["engine"]] + [e for e in cv["fallback"].split(",") if e and e != "none" and e != cv["engine"]]
    # a chosen source language counts also without translation (the window always sends it)
    ceviri = cv if cv["langs"] or cv["audio"] != "none" or cv["terms"] or cv.get("source_lang") else None

    def emit(e):
        if olay:
            print(json.dumps(e, ensure_ascii=False), flush=True)
    if olay:
        # Pencere sureci grubuyla durdurur (kill -TERM -pgid): alt surecler (claude, ssh, build_reader) de durur
        os.setpgrp()

        def dur(*_):
            raise Durduruldu("durduruldu")
        signal.signal(signal.SIGTERM, dur)
    tamam, hata = [], []
    import youtube_source
    for k in dosyalar:
        link = youtube_source.is_youtube(k)
        k = k.strip() if link else os.path.abspath(k)
        t0 = time.time()
        try:
            if link:
                r = youtube_kaynak(k, hedef, ceviri, emit, noktalama)
            elif metin == "resim":
                r = pano_resmi(k, hedef, ceviri, emit); k = "panodaki resim"
            elif metin:
                r = secili_metin(k, hedef, ceviri, emit, noktalama); k = "seçili metin"
            elif not os.path.isfile(k):
                raise RuntimeError("dosya yok")
            else:
                r = okuma_dosyasi(k, hedef, ceviri=ceviri, emit=emit)
            r["sure"] = round(time.time() - t0, 1)
            tamam.append(r)
            gunluk("tamam", k, r["html"], r["dil"], "%s blok" % r["blok"], "%s OCR sayfa" % r["ocr_sayfa"], "%.1f sn" % r["sure"])
            if olay:
                emit({"event": "summary", "html": r["html"], "folder": r["klasor"], "langs": r["diller"],
                      "punctuation": r.get("noktalama"),
                      "seconds": r["sure"], "report": r["ceviri"]})
            else:
                print(json.dumps(r, ensure_ascii=False) if js else "%s  dil=%s (%s) blok=%d ocr_sayfa=%d diller=%s" % (
                    r["html"], r["dil"], r["dil_yontemi"], r["blok"], r["ocr_sayfa"], ",".join(r["diller"])))
        except Durduruldu:
            gunluk("durduruldu", k)
            emit({"event": "stopped", "source": k})
            return 143
        except Exception as e:
            hata.append((k, str(e)))
            gunluk("hata", k, str(e))
            if olay:
                emit({"event": "error", "source": k, "detail": str(e)})
            else:
                print(json.dumps({"kaynak": k, "hata": str(e)}, ensure_ascii=False) if js else "HATA %s: %s" % (k, e))
            bildir("%s: %s" % (os.path.basename(k), e), BASLIK + ": yapılamadı")
    if tamam and not SESSIZ:
        if len(tamam) == 1:
            r = tamam[0]
            bildir("%s hazır (%s). Klasör açılıyor." % (os.path.basename(r["html"]), LANG_TR.get(r["dil"], r["dil"])))
            subprocess.run(["/usr/bin/open", r["klasor"]], capture_output=True)
        else:
            bildir("%d okuma dosyası hazır%s." % (len(tamam), ", %d hata" % len(hata) if hata else ""))
            for r in tamam[:3]:
                subprocess.run(["/usr/bin/open", r["klasor"]], capture_output=True)
            if len(tamam) > 3:
                subprocess.run(["/usr/bin/open", os.path.dirname(tamam[3]["klasor"])], capture_output=True)
    return 1 if hata else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
