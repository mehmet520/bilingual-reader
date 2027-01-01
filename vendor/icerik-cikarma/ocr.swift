// ocr.swift - bir resmin ya da PDF'in metnini Apple Vision ile okur, ekrana basar (icerik-cikarma skill'i). macOS 26+.
//   ocr [--json] [--paragraf] [--sure SN] <dosya> [maxsayfa]      maxsayfa: PDF'te okunacak ilk sayfa sayisi (varsayilan 3; cok sayfali TIFF'te de)
//   --pages 2,5-7: yalniz bu sayfalar (maxsayfa yerine).  --langs de-DE,en-US: Latin gecisinin dilleri (varsayilan tr de en es nl).
//   --stream: --json gibi, ama her sayfa okundukca tek satir: once {"count":okunacak,"total":toplam}, sonra sayfa kayitlari (document_text bunu okur).
//   Dosya yerine klasor (--pages ile): icinde <sayfa>.jpg durur ya da gelecektir; cagiran sayfalari cizerken onlar okunur (document_text, PDF'te).
//   --words: satirlarda ayrica "words":[{"t","x","y","w","h"}]
//   Duz metin: "[OCR gorsel]" ya da "[OCR pdf, N sayfadan ilk n]", PDF'te "--- sayfa N ---", satir satir
//   (--paragraf ile paragraflar, aralarinda bos satir).
//   --json: {"pages":[{"page","width","height","lines":[{"t","x","y","w","h","c","arabic"}],
//            "paragraphs":[{"t","x","y","w","h"}]}]}   kutular piksel, sol ust koseden; "c" guven 0-1;
//            "paragraphs" yalniz --paragraf ile. PDF sayfasi 300 dpi cizilir (150 dpi'da resim icindeki kucuk Arapca
//            satirlar gorulmedi).
// Yontem (olcum 04.12.2026, 42 resim + 13 kitap sayfasi): satir okuma (VNRecognizeTextRequest) Latin dilleriyle
//   (de tr en es nl); bir satirin guveni < 0,5 ise (Arapca Latin diye okununca 0,30 cikiyor) ya da Vision'in dilden
//   bagimsiz yazi kutusu tespiti, guvenli bir satirin kapsamadigi bir yazi bulursa ayrica Arapca okunur ve Arapca
//   satirlar oradan alinir. Tek geciste Arapca ile Latin birlikte iyi okunmuyor. Belge okuma (RecognizeDocumentsRequest)
//   tek basina Arapca satir dusurdu ve kotu taramada harf bozdu; --paragraf yalniz onun paragraf duzenini kullanir,
//   metin satir okumadan gelir.
//   --ekran: ekran goruntusu kipi (kucuk yazi). Vision kucuk yazida i/ı ve İ/I karistiriyor; dil ayari bunu degistirmiyor.
//   Goruntu 3 kat buyutulur, dil duzeltmesi kapanir, Turkce satirlarda i/ı kelimeleri macOS sozluguyle, sozlugun
//   cozemedigi Tesseract (tur+deu+eng) okumasiyla duzeltilir. Olcum: 66_Screen-Text/README.md.
// Modellerin hazirlanmasi. macOS, okuma modellerini ilk kullanimda derler (2-6 dk) ve programin ADINA gore saklar; ayni adli baska bir derleme
//   (skill'in ocr'i, bir uygulamanin kendi kopyasi) calisinca hazir modeli atip yeniden derliyordu: iki program sirayla kullanilinca her gecis 78-203 sn
//   (olcum 01.01.2027). Bu yuzden her derleme modellerini kendi adiyla saklar (Models.name, ~/Library/Caches/ocr-<imza>), ilk seferde bir kez, tek surecte
//   hazirlar (es zamanli surecler bekler) ve hazirlik yarida kesilmez: cagiran vazgecse de surec isini bitirir, sonraki cagri hazir bulur. Yarida kesilen
//   derleme bastan basliyor, kesilenin isi de sirada kaliyordu. 30 gun kullanilmayan derlemenin modelleri silinir.
// Okunamayan sayfa bos sayfa sayilmaz. Vision gecici olarak okuyamayabiliyor: macOS, metin okuma modelini Neural Engine icin
//   derlerken (yeni derlenmis programin ilk cagrisi, macOS'un derlenmis modeli atmasindan sonra) okuma dakikalarca bekliyor ya da
//   TextRecognition.CRImageReaderError 1 veriyor. Olcum 31.12.2026: tek okuma 199 sn'ye kadar bekledi; calisan iki programda hata
//   ayni anda basladi, 108 sn surdu. Hata alan surec 538 sn boyunca yeniden denedi, okuyamadi; ardindan baslayan surec 43 sn'de okudu.
//   Bu yuzden okumayi alt surec yapar (programin kendisi, OCR_CHILD): hata verirse ya da 240 sn (en cok surenin yarisi) yanit vermezse
//   (19 saat asili kalan surec goruldu) bitirilir, okunamayan sayfadan yeni bir surec baslar; sayfa basina --sure kadar (varsayilan 540 sn, --ekran'da 120).
//   Cikis kodu: 0 okundu (bos sayfa dahil), 1 dosya acilamadi, 2 PDF parolali, 3 en az bir sayfa okunamadi. 3'te neden stderr'e yazilir; okunan sayfalar
//   yine basilir, okunamayan sayfa JSON'da "error" tasir, duz metinde "[OKUNAMADI: neden]" olur; hicbir sayfa okunamadiysa stdout bostur.
//   "missing": n (JSON) ve stderr: sayfada satira benzeyen n yazi kutusu var ama okunamadi. Vision ayni donemde hata vermeden satir
//   atlayabiliyor (olcum: 8 satirdan 4'u, 141 sn bekledikten sonra); 308 saglam resimde 1 yanlis alarm. Once 30 sn'ye kadar yeniden okunur.
//   Test: OCR_TEST=error | error:N (sayfanin ilk N denemesi hata verir) | lines | lines:N (ilk N deneme genis satirlari atlar) | hang | hang:N;
//   N'siz error ve lines yeniden denenmeden sonuclanir, hang'de deneme 5 sn'de biter: test, gercek okumaya tam suresini birakir.
//   OCR_TEST_ONLY=metin: yalniz "<dosya adi>#<sayfa>" bu metni iceriyorsa.
// Derleme: bash scripts/build.sh ocr
import Foundation
import Vision
import ImageIO
import PDFKit
import AppKit
import Security

struct Word: Codable { let t: String; let x: Double; let y: Double; let w: Double; let h: Double }
struct Line: Codable { let t: String; let x: Double; let y: Double; let w: Double; let h: Double; let c: Float; let arabic: Bool; var words: [Word]? = nil }
struct Para: Codable { let t: String; let x: Double; let y: Double; let w: Double; let h: Double }
struct Page: Codable { let page: Int; let width: Double; let height: Double; let lines: [Line]; let paragraphs: [Para]?; var error: String? = nil; var missing: Int? = nil }

func say(_ s: String) { FileHandle.standardError.write((s + "\n").data(using: .utf8)!) }
func now() -> Double { ProcessInfo.processInfo.systemUptime }

/// OCR_TEST (dosya basindaki aciklama); OCR_ATTEMPT: bu sayfanin kacinci denemesi (ana surec verir)
enum Fault {
  static let env = ProcessInfo.processInfo.environment
  static let parts = (env["OCR_TEST"] ?? "").split(separator: ":").map(String.init), only = env["OCR_TEST_ONLY"] ?? ""
  static let first = Int(env["OCR_CHILD"] ?? "") ?? 1, attempt = Int(env["OCR_ATTEMPT"] ?? "") ?? 1
  nonisolated(unsafe) static var name = "", page = 1, index = 1      // index: okunacaklarin kacincisi
  static let forever = parts.count == 1
  static func on(_ kind: String) -> Bool {
    parts.first == kind && (only.isEmpty || "\(name)#\(page)".contains(only)) && (index == first ? attempt : 1) <= (parts.count > 1 ? Int(parts[1]) ?? 0 : Int.max)
  }
}

/// Derlenmis okuma modelleri (dosya basindaki aciklama)
enum Models {
  /// bu derlemenin adi: imzasinin ilk 12 basamagi; kopyasi ayni adi verir, yeniden derlenen ya da imzalanan program baska
  static let name: String = {
    var me: SecCode?, file: SecStaticCode?, info: CFDictionary?
    guard SecCodeCopySelf([], &me) == errSecSuccess, let me, SecCodeCopyStaticCode(me, [], &file) == errSecSuccess, let file,
          SecCodeCopySigningInformation(file, [], &info) == errSecSuccess, let hash = (info as? [CFString: Any])?[kSecCodeInfoUnique] as? Data else { return "ocr" }
    return "ocr-" + hash.prefix(6).map { String(format: "%02x", $0) }.joined()
  }()
  static let caches = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0], folder = caches.appendingPathComponent(name)
  static let marker = "ready"
  /// hazirlayan surec: cagirani kapansa da bitirir
  nonisolated(unsafe) static var preparing = false

  static func ready() -> Bool {
    let m = folder.appendingPathComponent(marker)
    guard (try? String(contentsOf: m, encoding: .utf8)) == system() else { return false }
    // macOS yer acarken onbellegi silebilir: isaret durur, model gitmistir
    let all = FileManager.default.enumerator(at: folder, includingPropertiesForKeys: nil)?.compactMap { ($0 as? URL)?.lastPathComponent } ?? []
    return all.contains { $0.hasSuffix(".bundle") && !$0.contains(".tmp.") }
  }
  static func system() -> String {
    var n = 64, s = [CChar](repeating: 0, count: 64); sysctlbyname("kern.osversion", &s, &n, nil, 0); return String(cString: s)
  }

  /// Alt surecin ilk isi. Hazir degilse: ana surece PREPARING, bitince READY
  static func prepare() {
    ProcessInfo.processInfo.processName = name                // macOS adi buradan alir (setprogname etkisiz, olculdu)
    if ready() { try? FileManager.default.setAttributes([.modificationDate: Date()], ofItemAtPath: folder.appendingPathComponent(marker).path); return }
    print("PREPARING"); fflush(stdout)
    try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
    let lock = open(folder.appendingPathComponent("lock").path, O_CREAT | O_RDWR, 0o644)
    flock(lock, LOCK_EX)
    if !ready() {
      preparing = true
      DispatchQueue.global().asyncAfter(deadline: .now() + 1200) { if preparing { exit(6) } }
      // kucuk bir resimde Latin ve Arapca yazi: butun okuma modelleri yuklenir
      let ctx = CGContext(data: nil, width: 900, height: 300, bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue)!
      ctx.setFillColor(CGColor(gray: 1, alpha: 1)); ctx.fill(CGRect(x: 0, y: 0, width: 900, height: 300))
      for (text, y) in [("Der Garten ist heute still.", 190.0), ("السلام عليكم ورحمة الله", 60.0)] {
        ctx.textPosition = CGPoint(x: 40, y: y)
        CTLineDraw(CTLineCreateWithAttributedString(NSAttributedString(string: text, attributes: [.font: NSFont.systemFont(ofSize: 48)])), ctx)
      }
      let latin = VNRecognizeTextRequest(), arabic = VNRecognizeTextRequest()
      latin.recognitionLanguages = ["tr-TR", "de-DE", "en-US", "es-ES", "nl-NL"]; arabic.recognitionLanguages = ["ar-SA"]
      for q in [latin, arabic] { q.recognitionLevel = .accurate }
      let done = (try? VNImageRequestHandler(cgImage: ctx.makeImage()!).perform([VNDetectTextRectanglesRequest(), latin, arabic])) != nil && !(latin.results ?? []).isEmpty
      if done { try? system().write(to: folder.appendingPathComponent(marker), atomically: true, encoding: .utf8); forgetOld() }
      preparing = false
    }
    flock(lock, LOCK_UN); close(lock)
    print("READY"); fflush(stdout)
  }

  /// 30 gundur kullanilmayan derlemelerin modelleri: yalniz bu programin actigi klasorler
  static func forgetOld() {
    for d in (try? FileManager.default.contentsOfDirectory(at: caches, includingPropertiesForKeys: nil)) ?? [] {
      let n = d.lastPathComponent, m = d.appendingPathComponent(marker).path
      guard n != name, n.range(of: "^ocr-[0-9a-f]{12}$", options: .regularExpression) != nil,
            let used = (try? FileManager.default.attributesOfItem(atPath: m))?[.modificationDate] as? Date, used < Date(timeIntervalSinceNow: -30 * 86400) else { continue }
      try? FileManager.default.removeItem(at: d)
    }
  }
}

/// Vision hatasi yutulmaz: alt surec nedeni soyleyip biter, ana surec yeniden dener (gecersiz resimde denemez).
func perform<R: VNRequest>(_ img: CGImage, _ r: R) throws -> R {
  if Fault.on("hang") { while true { Thread.sleep(forTimeInterval: 60) } }
  if Fault.on("error") { throw NSError(domain: "OCR_TEST", code: 1) }
  try VNImageRequestHandler(cgImage: img).perform([r])
  return r
}

func isArabic(_ s: String) -> Bool {
  let letters = s.unicodeScalars.filter { CharacterSet.letters.contains($0) }
  let ar = letters.filter { (0x0600...0x06FF).contains($0.value) || (0x0750...0x077F).contains($0.value) || (0xFB50...0xFEFF).contains($0.value) }
  return !letters.isEmpty && ar.count * 2 > letters.count
}

func overlaps(_ a: (Double, Double, Double, Double), _ b: (Double, Double, Double, Double)) -> Bool {
  let ix = max(0, min(a.0 + a.2, b.0 + b.2) - max(a.0, b.0)), iy = max(0, min(a.1 + a.3, b.1 + b.3) - max(a.1, b.1))
  return ix * iy > 0.3 * min(a.2 * a.3, b.2 * b.3)
}
func rect(_ l: Line) -> (Double, Double, Double, Double) { (l.x, l.y, l.w, l.h) }

/// Arapca satirlari Latin satirlarin okuma sirasina yerlestirir: kendi sutununda hemen ustundeki satirin ardina. Yaninda baska bir sutun varsa ve kendi
/// sutununda Latin satir yoksa (karsilikli iki dil) sutun olarak sona. Yukseklige gore siralamak iki sutunlu sayfada sutunlari satir satir karistiriyordu
/// (olcum 01.01.2027). Ayni gorsel satirdaki Arapca parcalar sagdan sola dizilir.
func placed(_ arabic: [Line], in latin: [Line]) -> [Line] {
  func middle(_ l: Line) -> Double { l.y + l.h / 2 }
  func beside(_ x0: Double, _ x1: Double, _ l: Line) -> Bool { min(x1, l.x + l.w) - max(x0, l.x) > 0.3 * min(x1 - x0, l.w) }
  var rows: [[Line]] = []
  for a in arabic.sorted(by: { middle($0) < middle($1) }) {
    if let last = rows.last?.last, abs(middle(last) - middle(a)) < 0.5 * max(last.h, a.h),
       min(abs(last.x - a.x - a.w), abs(a.x - last.x - last.w)) < 3 * max(last.h, a.h) { rows[rows.count - 1].append(a) } else { rows.append([a]) }
  }
  var out = latin
  for row in rows.map({ $0.sorted { $0.x > $1.x } }) {
    let x0 = row.map(\.x).min()!, x1 = row.map { $0.x + $0.w }.max()!, y = middle(row[0])
    func above(_ x0: Double, _ x1: Double) -> Int? {
      out.indices.filter { beside(x0, x1, out[$0]) && middle(out[$0]) < y }.max { (middle(out[$0]), $0) < (middle(out[$1]), $1) }
    }
    if let k = above(x0, x1) {              // ustteki satirin genisligiyle bir daha: kisa son satir soldadir, Arapca sagda
      out.insert(contentsOf: row, at: (above(min(x0, out[k].x), max(x1, out[k].x + out[k].w)) ?? k) + 1)
    } else if let k = out.indices.filter({ beside(x0, x1, out[$0]) }).min(by: { middle(out[$0]) < middle(out[$1]) }) {
      out.insert(contentsOf: row, at: k)
    } else if out.contains(where: { abs(middle($0) - y) < 0.5 * max($0.h, row[0].h) }) { out += row }
    else { out.insert(contentsOf: row, at: out.firstIndex { middle($0) > y } ?? out.count) }
  }
  return out
}

/// Satir okuma: Latin dilleri, gerekirse Arapca ikinci gecis. Satirlar Vision'in okuma sirasinda.
/// missing: satira benzeyen (sayfanin en az 0,3'u genislikte, en az 6:1) ama guvenli hicbir satirin dusmedigi yazi kutusu sayisi.
func readLines(_ img: CGImage, correction: Bool = true, langs: [String], words: Bool) throws -> (lines: [Line], missing: Int) {
  if img.width <= 2 || img.height <= 2 { return ([], 0) }      // Vision bu boyu reddeder; icinde yazi olamaz
  let W = Double(img.width), H = Double(img.height)
  func pass(_ langs: [String]) throws -> [Line] {
    let r = VNRecognizeTextRequest(); r.recognitionLevel = .accurate; r.recognitionLanguages = langs; r.usesLanguageCorrection = correction
    _ = try perform(img, r)
    return (r.results ?? []).compactMap { o in
      guard let top = o.topCandidates(1).first, !top.string.trimmingCharacters(in: .whitespaces).isEmpty else { return nil }
      let b = o.boundingBox
      var parts: [Word]?
      if words {
        parts = top.string.split(separator: " ").compactMap { w in
          guard let q = try? top.boundingBox(for: w.startIndex..<w.endIndex)?.boundingBox else { return nil }
          return Word(t: String(w), x: q.minX * W, y: (1 - q.maxY) * H, w: q.width * W, h: q.height * H)
        }
      }
      return Line(t: top.string, x: b.minX * W, y: (1 - b.maxY) * H, w: b.width * W, h: b.height * H, c: top.confidence, arabic: isArabic(top.string), words: parts)
    }
  }
  let boxes: [(Double, Double, Double, Double)] = try (perform(img, VNDetectTextRectanglesRequest()).results ?? []).map { o in
    let b = o.boundingBox
    return (b.minX * W, (1 - b.maxY) * H, b.width * W, b.height * H)
  }
  func uncovered(_ ls: [Line]) -> [(Double, Double, Double, Double)] {
    boxes.filter { box in box.2 * box.3 > 0.0005 * W * H && !ls.contains { $0.c >= 0.5 && overlaps(rect($0), box) } }
  }
  var latinAll = try pass(langs)
  if Fault.on("lines") { latinAll.removeAll { $0.w > 0.3 * W } }
  let arabic = latinAll.contains { $0.c < 0.5 } || !uncovered(latinAll).isEmpty ? try pass(["ar-SA"]).filter { $0.arabic } : []
  let latin = latinAll.filter { l in !l.arabic && !arabic.contains { overlaps(rect($0), rect(l)) } }
  return (arabic.isEmpty ? latin : placed(arabic, in: latin),
          uncovered(latin + arabic).filter { $0.2 >= 0.3 * W && $0.2 >= 6 * $0.3 }.count)
}

/// --paragraf: belge okumanin paragraflari, metni satir okumadan. Bir paragrafa dusmeyen satir kendi paragrafi olur ve
/// yuksekligine gore araya girer.
func paragraphs(_ img: CGImage, _ lines: [Line]) async -> [Para] {
  let W = Double(img.width), H = Double(img.height)
  // yalniz duzen icin: okunamazsa her satir kendi paragrafi olur, metin eksilmez
  var doc: DocumentObservation.Container?
  if !lines.isEmpty {
    do { doc = try await RecognizeDocumentsRequest().perform(on: img).first?.document }
    catch { say("sayfa duzeni okunamadi, her satir ayri paragraf: \((error as NSError).domain) \((error as NSError).code)") }
  }
  let boxes: [(Double, Double, Double, Double)] = (doc?.paragraphs ?? []).map { p in
    let b = p.boundingRegion.boundingBox.cgRect
    return (b.minX * W, (1 - b.maxY) * H, b.width * W, b.height * H)
  }
  var owned = [[Line]](repeating: [], count: boxes.count), alone: [Line] = []
  for l in lines {
    if let i = boxes.indices.first(where: { overlaps(boxes[$0], rect(l)) }) { owned[i].append(l) } else { alone.append(l) }
  }
  /// Paragraf metni: parcalar gorsel satirlara toplanir (dikey merkezler satir yuksekliginin yarisindan yakinsa ayni
  /// satir), satirlar yukaridan asagi; Arapca satirda parcalar sagdan sola. Yalniz (y, x) siralamak parcali Arapca
  /// satirlari karistiriyordu (Uraler s.150, 04.12.2026).
  func para(_ ls: [Line]) -> Para {
    let x0 = ls.map(\.x).min()!, y0 = ls.map(\.y).min()!
    let x1 = ls.map { $0.x + $0.w }.max()!, y1 = ls.map { $0.y + $0.h }.max()!
    var rows: [[Line]] = []
    for l in ls.sorted(by: { $0.y + $0.h / 2 < $1.y + $1.h / 2 }) {
      if let last = rows.last?.last, abs((last.y + last.h / 2) - (l.y + l.h / 2)) < 0.5 * max(last.h, l.h) {
        rows[rows.count - 1].append(l)
      } else { rows.append([l]) }
    }
    var text = ""
    for r in rows {
      let rtl = r.filter(\.arabic).count * 2 > r.count
      let s = r.sorted { rtl ? $0.x > $1.x : $0.x < $1.x }.map(\.t).joined(separator: " ")
      // satir sonu tiresi (tasdî- / kan): harften sonra "-" ve sonraki satir kucuk harfle basliyorsa birlesir
      if text.hasSuffix("-"), text.dropLast().last?.isLetter == true, s.first?.isLowercase == true { text = String(text.dropLast()) + s }
      else { text += (text.isEmpty ? "" : " ") + s }
    }
    return Para(t: text, x: x0, y: y0, w: x1 - x0, h: y1 - y0)
  }
  var out = owned.filter { !$0.isEmpty }.map { para($0) }
  for l in alone {
    let p = para([l])
    let i = out.firstIndex { $0.y > p.y } ?? out.count
    out.insert(p, at: i)
  }
  return out
}

func render(_ page: PDFPage, dpi: CGFloat = 300) -> CGImage? {
  // dondurulmus sayfada (Rotate 90, 270) cizilen sayfanin eni ve boyu yer degistirir; degistirilmeyince yazi tuvalin disinda kaliyor, sayfa bos saniliyordu
  let r = page.bounds(for: .mediaBox), s = dpi / 72, turned = page.rotation % 180 != 0
  let w = Int((turned ? r.height : r.width) * s), h = Int((turned ? r.width : r.height) * s)
  guard let ctx = CGContext(data: nil, width: w, height: h, bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpaceCreateDeviceRGB(),
                            bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue) else { return nil }
  ctx.setFillColor(CGColor(gray: 1, alpha: 1)); ctx.fill(CGRect(x: 0, y: 0, width: w, height: h))
  ctx.scaleBy(x: s, y: s); page.draw(with: .mediaBox, to: ctx)
  return ctx.makeImage()
}

/// Okunacak dosya: PDF ya da resim. Cok sayfali TIFF'in her resmi bir sayfadir. Tur, addan degil icerikten anlasilir.
enum Source {
  case pdf(PDFDocument), images(CGImageSource, Int), folder(URL)
  /// .failure: acilamadi; neden ana surecin basacagi satir
  static func open(_ path: String) -> (Source?, String) {
    let url = URL(fileURLWithPath: path)
    if url.hasDirectoryPath || (try? url.resourceValues(forKeys: [.isDirectoryKey]))?.isDirectory == true { return (.folder(url), "") }
    let head = (try? FileHandle(forReadingFrom: url).read(upToCount: 1024)) ?? Data()
    if head.range(of: Data("%PDF-".utf8)) == nil, let i = CGImageSourceCreateWithURL(url as CFURL, nil), CGImageSourceGetCount(i) > 0 {
      return (.images(i, CGImageSourceGetType(i) as String? == "public.tiff" ? CGImageSourceGetCount(i) : 1), "")
    }
    let named = path.lowercased().hasSuffix(".pdf")
    guard let d = PDFDocument(url: url) else { return (nil, named ? "ERR: pdf acilamadi" : "ERR: gorsel acilamadi") }
    return d.isLocked ? (nil, "ERR: pdf parolali") : (.pdf(d), "")
  }
  var count: Int { switch self { case .pdf(let d): d.pageCount; case .images(_, let n): n; case .folder: Int.max } }
  var isPDF: Bool { switch self { case .pdf, .folder: true; case .images: false } }
  /// Sayfanin goruntusu; fotografin yon bilgisi (EXIF) uygulanir
  func picture(_ n: Int) -> CGImage? {
    switch self {
    case .pdf(let d): return d.page(at: n - 1).flatMap { render($0) }
    case .folder(let u):
      let f = u.appendingPathComponent("\(n).jpg"), end = now() + 200
      while !FileManager.default.fileExists(atPath: f.path), FileManager.default.fileExists(atPath: u.path), now() < end { usleep(30_000) }
      return CGImageSourceCreateWithURL(f as CFURL, nil).flatMap { CGImageSourceCreateImageAtIndex($0, 0, nil) }
    case .images(let i, _):
      let p = CGImageSourceCopyPropertiesAtIndex(i, n - 1, nil) as? [CFString: Any]
      if let o = p?[kCGImagePropertyOrientation] as? Int, o > 1, let w = p?[kCGImagePropertyPixelWidth] as? Int, let h = p?[kCGImagePropertyPixelHeight] as? Int,
         let t = CGImageSourceCreateThumbnailAtIndex(i, n - 1, [kCGImageSourceCreateThumbnailFromImageAlways: true, kCGImageSourceCreateThumbnailWithTransform: true,
                                                                kCGImageSourceThumbnailMaxPixelSize: max(w, h)] as CFDictionary) { return t }
      return CGImageSourceCreateImageAtIndex(i, n - 1, nil)
    }
  }
}

// MARK: --ekran

func enlarged(_ img: CGImage) -> CGImage {
  let px = img.width * img.height
  let k = [3, 2].first { px * $0 * $0 <= 60_000_000 } ?? 1
  guard k > 1, let c = CGContext(data: nil, width: img.width * k, height: img.height * k, bitsPerComponent: 8, bytesPerRow: 0,
                                 space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue) else { return img }
  c.interpolationQuality = .high
  c.draw(img, in: CGRect(x: 0, y: 0, width: img.width * k, height: img.height * k))
  return c.makeImage() ?? img
}

/// i/ı ve İ/I duzeltmesi. Yalniz bu dort harf degisir; baska harfe dokunulmaz.
final class DotFixer {
  private let checker = NSSpellChecker.shared
  private var cache: [String: Bool] = [:]
  private let image: CGImage
  private lazy var votes: [String: String] = tesseractWords()
  init(_ image: CGImage) { self.image = image }

  private func ok(_ w: String, _ lang: String) -> Bool {
    if let v = cache[lang + w] { return v }
    let v = checker.checkSpelling(of: w, startingAt: 0, language: lang, wrap: false, inSpellDocumentWithTag: 0, wordCount: nil).location == NSNotFound
    cache[lang + w] = v
    return v
  }
  private func fold(_ s: String) -> String { String(s.map { "ıİI".contains($0) ? "i" : $0 }) }
  private func isApostrophe(_ c: Character) -> Bool { c == "'" || c == "’" }
  private func stem(_ w: String) -> String { String(w.prefix { !isApostrophe($0) }) }

  private func variants(_ w: String) -> [String] {
    var out = [""]
    for c in w {
      let o: [Character] = "iı".contains(c) ? ["i", "ı"] : "Iİ".contains(c) ? ["I", "İ"] : [c]
      out = out.flatMap { p in o.map { p + String($0) } }
      if out.count > 256 { return [w] }
    }
    return out
  }
  private func mapWords(_ line: String, _ f: (String) -> String) -> String {
    var out = "", cur = ""
    for c in line {
      if c.isLetter || c.isNumber || (isApostrophe(c) && !cur.isEmpty) { cur.append(c) }
      else { if !cur.isEmpty { out += f(cur); cur = "" }; out.append(c) }
    }
    return cur.isEmpty ? out : out + f(cur)
  }
  private func isTurkish(_ line: String) -> Bool {
    var tr = 0, other = 0
    _ = mapWords(line) { w in
      let s = stem(w)
      if s.count > 2 {
        let t = variants(s).contains { ok($0, "tr") }, o = ok(s, "de") || ok(s, "en")
        if t && !o { tr += 1 } else if o && !t { other += 1 }
      }
      return w
    }
    return tr > other
  }
  /// Kelime basindaki I: sonraki unlu ince ise İ (İngilizce, İzmir); kalin ise sozluk, sonra Tesseract (Isparta / İstanbul).
  private func fixInitial(_ s: String) -> String {
    guard s.first == "I", s.count > 2, s != s.uppercased() else { return s }
    let dotted = "İ" + s.dropFirst()
    if let v = s.dropFirst().first(where: { "aıoueiöü".contains($0) }), "eiöü".contains(v) { return dotted }
    let plain = ok(s, "tr"), dot = ok(dotted, "tr")
    if plain != dot { return dot ? dotted : s }
    return votes[fold(s)].map { stem($0) } ?? s
  }
  private func fixTurkish(_ w: String) -> String {
    guard w.contains(where: { "ıiIİ".contains($0) }) else { return w }
    var s = stem(w)
    let suffix = String(w.dropFirst(s.count))
    let good = variants(s).filter { ok($0, "tr") }
    if !good.contains(s) {
      if good.count == 1 { s = good[0] }
      else if !good.isEmpty || !(ok(s, "de") || ok(s, "en")), let v = votes[fold(w)].map({ stem($0) }), good.isEmpty || good.contains(v) { s = v }
      else if let g = good.first { s = g }
    }
    if suffix.count > 1, s.first == "i" { s = "İ" + s.dropFirst() }      // ozel ad + ek: izmir'in -> İzmir'in
    s = fixInitial(s)
    if suffix.contains(where: { "iı".contains($0) }), let v = votes[fold(w)], stem(v).count < v.count { return s + suffix.prefix(1) + v.dropFirst(stem(v).count + 1) }
    return s + suffix
  }
  /// Turkce olmayan satirda ı/İ, noktali/noktasiz karsiligi Almanca ya da Ingilizce ise ona cevrilir.
  private func fixOther(_ w: String) -> String {
    guard w.contains(where: { "ıİ".contains($0) }) else { return w }
    let p = String(w.map { $0 == "ı" ? "i" : $0 == "İ" ? "I" : $0 })
    return ok(p, "de") || ok(p, "en") ? p : w
  }
  func fix(_ line: String) -> String { mapWords(line, isTurkish(line) ? fixTurkish : fixOther) }

  /// Ikinci gorus; yalniz sozluk karar veremezse bir kez calisir. Tesseract yoksa bos doner.
  private func tesseractWords() -> [String: String] {
    let tool = "/opt/homebrew/bin/tesseract"
    let png = FileManager.default.temporaryDirectory.appendingPathComponent("ocr-\(UUID().uuidString).png")
    defer { try? FileManager.default.removeItem(at: png) }
    guard FileManager.default.isExecutableFile(atPath: tool),
          let data = NSBitmapImageRep(cgImage: image).representation(using: .png, properties: [:]), (try? data.write(to: png)) != nil else { return [:] }
    let p = Process(), pipe = Pipe()
    p.executableURL = URL(fileURLWithPath: tool); p.arguments = [png.path, "-", "-l", "tur+deu+eng", "--psm", "6"]
    p.standardOutput = pipe; p.standardError = FileHandle.nullDevice
    guard (try? p.run()) != nil else { return [:] }
    let text = String(decoding: pipe.fileHandleForReading.readDataToEndOfFile(), as: UTF8.self)
    p.waitUntilExit()
    var out: [String: String] = [:]
    for line in text.split(separator: "\n") { _ = mapWords(String(line)) { out[fold($0)] = $0; return $0 } }
    return out
  }
}

// MARK: alt surec okur, ana surec yonetir

/// Alt surecin her sayfa icin bastigi tek satir JSON
struct Reading: Codable { let page: Page; let text: String }
struct Options {
  var json = false, para = false, screen = false, stream = false, words = false, limit = 540.0, path = "", maxPages = 3
  var pages: [Int]?, langs = ["tr-TR", "de-DE", "en-US", "es-ES", "nl-NL"]
  /// okunacak sayfalarin numaralari
  func wanted(of total: Int) -> [Int] { pages.map { $0.filter { $0 <= total } } ?? (total < 1 ? [] : Array(1...max(1, min(total, maxPages)))) }
  /// "2,5-7" -> [2, 5, 6, 7]; gecersizse nil
  static func list(_ s: String) -> [Int]? {
    var out: [Int] = []
    for part in s.split(separator: ",") {
      let a = part.split(separator: "-", omittingEmptySubsequences: false).map { Int($0) }
      guard let x = a.first ?? nil, let y = a.last ?? nil, a.count < 3, x > 0, x <= y, y < 1_000_000 else { return nil }
      out += Array(x...y)
    }
    return out.isEmpty ? nil : Array(Set(out)).sorted()
  }
}

/// Alt surec: okunacaklarin `from`'uncusundan baslar, her sayfayi okudukca basar. Cikis: 0 bitti, 1 dosya acilamadi, 2 parolali, 4 sayfa okunamadi (neden
/// stderr'de; yeniden denenir), 5 okunamadi ve denemek bosuna. Ana surec olurse kendisi de biter.
func child(_ o: Options, from: Int) async -> Never {
  let parent = getppid(), guardian = DispatchSource.makeTimerSource(queue: .global())
  guardian.schedule(deadline: .now() + 1, repeating: 1)
  guardian.setEventHandler { if getppid() != parent && !Models.preparing { exit(6) } }
  guardian.resume()
  if Fault.parts.isEmpty || !Fault.forever { Models.prepare() }
  let (opened, problem) = Source.open(o.path)
  guard let source = opened else { print(problem); exit(problem.hasSuffix("parolali") ? 2 : 1) }
  let nums = o.wanted(of: source.count)
  print("PAGES \(source.count) \(source.isPDF ? "pdf" : "gorsel")"); fflush(stdout)
  Fault.name = URL(fileURLWithPath: o.path).lastPathComponent
  for (k, i) in nums.enumerated().dropFirst(from - 1) {
    Fault.page = i; Fault.index = k + 1
    guard let img = source.picture(i) else { say("sayfa cizilemedi"); exit(5) }
    do {
      let (lines, missing) = try readLines(o.screen ? enlarged(img) : img, correction: !o.screen, langs: o.langs, words: o.words)
      let paras = o.para && !o.screen ? await paragraphs(img, lines) : nil
      let fixer = o.screen ? DotFixer(img) : nil
      let p = Page(page: i, width: Double(img.width), height: Double(img.height), lines: lines, paragraphs: paras, missing: missing > 0 ? missing : nil)
      let text = paras.map { $0.map(\.t).joined(separator: "\n\n") } ?? lines.map { fixer?.fix($0.t) ?? $0.t }.joined(separator: "\n")
      print(String(data: try JSONEncoder().encode(Reading(page: p, text: text)), encoding: .utf8)!); fflush(stdout)
    } catch {
      let e = error as NSError
      say("Apple Vision: \(e.domain) \(e.code)"); exit(e.domain == VNErrorDomain && [13, 14].contains(e.code) || e.domain == "OCR_TEST" && Fault.forever ? 5 : 4)   // gecersiz resim, gecersiz istek
    }
  }
  exit(0)
}

/// Bir alt surec: satirlari sirayla verir. `line(within:)` nil: surec bitti; .timeout: sure doldu.
final class Reader {
  enum Next { case line(String), end, timeout }
  private let p = Process(), out = Pipe(), err = Pipe(), lock = NSLock(), ready = DispatchSemaphore(value: 0)
  private nonisolated(unsafe) var lines: [String] = [], errText = ""
  init(from: Int, attempt: Int) throws {
    p.executableURL = Bundle.main.executableURL ?? URL(fileURLWithPath: CommandLine.arguments[0]); p.arguments = Array(CommandLine.arguments.dropFirst())
    p.environment = ProcessInfo.processInfo.environment.merging(["OCR_CHILD": "\(from)", "OCR_ATTEMPT": "\(attempt)"]) { $1 }
    p.standardOutput = out; p.standardError = err; p.standardInput = FileHandle.nullDevice
    try p.run()
    let e = err.fileHandleForReading, o = out.fileHandleForReading, errDone = DispatchSemaphore(value: 0)
    DispatchQueue.global().async { [self] in let d = e.readDataToEndOfFile(); lock.withLock { errText = String(decoding: d, as: UTF8.self) }; errDone.signal() }
    DispatchQueue.global().async { [self] in
      var rest = Data()
      while case let d = o.availableData, !d.isEmpty {
        rest.append(d)
        while let i = rest.firstIndex(of: 10) { let s = String(decoding: rest[rest.startIndex..<i], as: UTF8.self); rest = Data(rest[(i + 1)...]); lock.withLock { lines.append(s) }; ready.signal() }
      }
      errDone.wait(); p.waitUntilExit(); ready.signal()
    }
  }
  func next(within s: Double) -> Next {
    guard ready.wait(timeout: .now() + max(0.1, s)) == .success else { return .timeout }
    return lock.withLock { lines.isEmpty ? .end : .line(lines.removeFirst()) }
  }
  var code: Int32 { p.terminationReason == .exit ? p.terminationStatus : 4 }
  /// Alt surecin kendi satirlari; sistem kitapliklarinin stderr'e yazdiklari (CoreGraphics PDF …) degil
  var notes: [String] { lock.withLock { errText.split(separator: "\n").map(String.init).filter { $0.hasPrefix("Apple Vision: ") || $0.hasPrefix("sayfa ") } } }
  var why: String { notes.last ?? "okuma sureci kendiliginden kapandi" }
  func kill() { Darwin.kill(p.processIdentifier, SIGKILL) }
  /// hazirlik suren surec birakilir: isini bitirir, sonra ana surecin kapandigini gorup cikar
  var preparing = false
}

func run(_ o: Options) -> Never {
  var nums = o.pages ?? [1], total = 0, kind = "gorsel"
  var done: [Reading] = [], limit = o.limit, attempt = 1, wait = 1.0, began = now(), best: Reading?, reread = 0.0
  var paged: Bool { kind == "pdf" || total > 1 }
  func at(_ n: Int) -> String { paged ? "sayfa \(n)" : "gorsel" }
  let encoder = JSONEncoder(); encoder.outputFormatting = [.withoutEscapingSlashes]
  func stream<T: Encodable>(_ x: T) { if o.stream { print(String(data: try! encoder.encode(x), encoding: .utf8)!); fflush(stdout) } }
  func add(_ r: Reading) {
    if let e = r.page.error { say("\(at(r.page.page)) okunamadi: \(e)"); if Fault.parts.isEmpty { limit = min(limit, 60) } }     // sonraki sayfalar ayni nedenle uzun uzun beklemesin
    else if let m = r.page.missing { say("\(at(r.page.page)): \(m) satir okunamamis olabilir") }
    stream(r.page)
    done.append(r); attempt = 1; wait = 1; began = now(); best = nil; reread = 0
  }
  func unread(_ why: String) { add(Reading(page: Page(page: nums[done.count], width: 0, height: 0, lines: [], paragraphs: nil, error: why), text: "")) }
  reading: while done.count < nums.count {
    let n = done.count + 1
    guard let r = try? Reader(from: n, attempt: attempt) else { unread("okuma sureci baslatilamadi"); continue }
    var why = ""
    lines: while true {
      switch r.next(within: r.preparing ? limit - (now() - began) : min(Fault.parts.first == "hang" ? 5 : 240, limit / 2, limit - (now() - began))) {
      case .timeout where r.preparing: unread("macOS metin okuma modelini hazirliyor (ilk kullanimda birkac dakika); hazirlik suruyor, birazdan yeniden deneyin"); continue reading
      case .timeout: r.kill(); why = "Apple Vision yanit vermedi"; break lines
      case .end:
        if r.code == 1 || r.code == 2 { print(done.isEmpty ? "ERR: dosya acilamadi" : ""); exit(r.code) }
        if r.code == 0, done.count >= nums.count { r.notes.forEach(say); continue reading }
        why = r.why; if r.code == 5 { unread(why); continue reading }
        break lines
      case .line(let s):
        if s == "PREPARING" { r.preparing = true; continue }
        if s == "READY" { r.preparing = false; continue }
        if s.hasPrefix("ERR") { print(s); exit(s.hasSuffix("parolali") ? 2 : 1) }
        if s.hasPrefix("PAGES ") {
          let a = s.split(separator: " "), first = total == 0
          total = Int(a[1]) ?? 1; kind = String(a[2]); nums = o.wanted(of: total)
          if first { stream(["count": nums.count, "total": total == Int.max ? nums.count : total]) }
          continue
        }
        guard let x = try? JSONDecoder().decode(Reading.self, from: Data(s.utf8)) else { continue }
        // eksik gorunen sayfa 30 sn'ye kadar yeniden okunur, en az eksigi olan alinir (hata veren denemeler bu sureden sayilmaz)
        if x.page.missing != nil {
          if best == nil || x.page.missing! < best!.page.missing! { best = x }
          if reread + wait <= (Fault.parts.first == "lines" && Fault.forever ? 0 : min(30, o.limit / 10)) { reread += wait; r.kill(); break lines }
          add(best!)
        } else { add(x) }                            // ayni surec sonraki sayfayla surer
      }
    }
    if now() - began + wait > limit { if let b = best { add(b) } else { unread(why) }; continue }
    Thread.sleep(forTimeInterval: wait); wait = min(wait * 2, 5); attempt += 1
  }
  let bad = done.filter { $0.page.error != nil }.count
  if !o.stream && (done.isEmpty || bad < done.count) {
    if o.json && !o.screen {
      print(String(data: try! encoder.encode(["pages": done.map(\.page)]), encoding: .utf8)!)
    } else {
      let which = o.pages == nil ? "ilk \(nums.count)" : nums.map(String.init).joined(separator: ",")
      print(paged ? "[OCR \(kind), \(total) sayfadan \(which)]" : "[OCR gorsel]")
      for x in done {
        if paged && !o.screen { print("--- sayfa \(x.page.page) ---") }
        print(x.page.error.map { "[OKUNAMADI: \($0)]" } ?? x.text)
      }
    }
  }
  exit(bad > 0 ? 3 : 0)
}

@main struct OCR {
  static func main() async {
    var o = Options(), rest: [String] = [], sure: Double?
    var it = CommandLine.arguments.dropFirst().makeIterator()
    while let a = it.next() {
      switch a {
      case "--json": o.json = true
      case "--paragraf": o.para = true
      case "--ekran": o.screen = true
      case "--stream": o.stream = true
      case "--words": o.words = true
      case "--pages":
        guard let p = it.next().flatMap(Options.list) else { print("ERR: --pages 2,5-7 gibi sayfa numaralari ister"); exit(1) }
        o.pages = p
      case "--langs":
        guard let l = it.next()?.split(separator: ",").map(String.init), !l.isEmpty else { print("ERR: --langs de-DE,en-US gibi diller ister"); exit(1) }
        o.langs = l
      case "--sure":
        guard let n = it.next().flatMap(Double.init), n > 0 else { print("ERR: --sure bir saniye sayisi ister"); exit(1) }
        sure = n
      default: rest.append(a)
      }
    }
    guard let path = rest.first else { print("kullanim: ocr [--json | --stream] [--paragraf] [--words] [--pages 2,5-7] [--langs de-DE,en-US] | [--ekran] [--sure SN] <dosya> [maxsayfa]"); exit(1) }
    o.path = path; o.maxPages = rest.count > 1 ? Int(rest[1]) ?? 3 : 3; o.limit = sure ?? (o.screen ? 120 : 540)
    if let n = ProcessInfo.processInfo.environment["OCR_CHILD"].flatMap(Int.init) { await child(o, from: n) }
    run(o)
  }
}
