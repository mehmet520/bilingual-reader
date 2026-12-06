// ocr.swift - bir resmin ya da PDF'in metnini Apple Vision ile okur, ekrana basar (icerik-cikarma skill'i). macOS 26+.
//   ocr [--json] [--paragraf] <dosya> [maxsayfa]      maxsayfa: PDF'te okunacak ilk sayfa sayisi (varsayilan 3)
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
// Derleme: swiftc -O -parse-as-library -target arm64-apple-macos26.0 -o scripts/ocr scripts/ocr.swift
import Foundation
import Vision
import ImageIO
import PDFKit

struct Line: Codable { let t: String; let x: Double; let y: Double; let w: Double; let h: Double; let c: Float; let arabic: Bool }
struct Para: Codable { let t: String; let x: Double; let y: Double; let w: Double; let h: Double }
struct Page: Codable { let page: Int; let width: Double; let height: Double; let lines: [Line]; let paragraphs: [Para]? }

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

/// Satir okuma: Latin dilleri, gerekirse Arapca ikinci gecis. Satirlar Vision'in okuma sirasinda (Arapca eklenince yukseklige gore).
func readLines(_ img: CGImage) -> [Line] {
  let W = Double(img.width), H = Double(img.height)
  func pass(_ langs: [String]) -> [Line] {
    let r = VNRecognizeTextRequest(); r.recognitionLevel = .accurate; r.recognitionLanguages = langs; r.usesLanguageCorrection = true
    try? VNImageRequestHandler(cgImage: img).perform([r])
    return (r.results ?? []).compactMap { o in
      guard let top = o.topCandidates(1).first, !top.string.trimmingCharacters(in: .whitespaces).isEmpty else { return nil }
      let b = o.boundingBox
      return Line(t: top.string, x: b.minX * W, y: (1 - b.maxY) * H, w: b.width * W, h: b.height * H, c: top.confidence, arabic: isArabic(top.string))
    }
  }
  let latinAll = pass(["tr-TR", "de-DE", "en-US", "es-ES", "nl-NL"])
  func uncoveredText() -> Bool {
    let r = VNDetectTextRectanglesRequest()
    try? VNImageRequestHandler(cgImage: img).perform([r])
    let good = latinAll.filter { $0.c >= 0.5 }
    return (r.results ?? []).contains { o in
      let b = o.boundingBox
      let box = (b.minX * W, (1 - b.maxY) * H, b.width * W, b.height * H)
      return box.2 * box.3 > 0.0005 * W * H && !good.contains { overlaps(rect($0), box) }
    }
  }
  let arabic = latinAll.contains { $0.c < 0.5 } || uncoveredText() ? pass(["ar-SA"]).filter { $0.arabic } : []
  let latin = latinAll.filter { l in !l.arabic && !arabic.contains { overlaps(rect($0), rect(l)) } }
  return arabic.isEmpty ? latin : (arabic + latin).sorted { ($0.y, $0.x) < ($1.y, $1.x) }
}

/// --paragraf: belge okumanin paragraflari, metni satir okumadan. Bir paragrafa dusmeyen satir kendi paragrafi olur ve
/// yuksekligine gore araya girer.
func paragraphs(_ img: CGImage, _ lines: [Line]) async -> [Para] {
  let W = Double(img.width), H = Double(img.height)
  let doc = try? await RecognizeDocumentsRequest().perform(on: img).first?.document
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
  let r = page.bounds(for: .mediaBox), s = dpi / 72
  let w = Int(r.width * s), h = Int(r.height * s)
  guard let ctx = CGContext(data: nil, width: w, height: h, bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpaceCreateDeviceRGB(),
                            bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue) else { return nil }
  ctx.setFillColor(CGColor(gray: 1, alpha: 1)); ctx.fill(CGRect(x: 0, y: 0, width: w, height: h))
  ctx.scaleBy(x: s, y: s); page.draw(with: .mediaBox, to: ctx)
  return ctx.makeImage()
}

@main struct OCR {
  static func main() async {
    var args = Array(CommandLine.arguments.dropFirst())
    let json = args.contains("--json"), para = args.contains("--paragraf")
    args.removeAll { $0 == "--json" || $0 == "--paragraf" }
    guard let path = args.first else { print("kullanim: ocr [--json] [--paragraf] <dosya> [maxsayfa]"); exit(1) }
    let maxPages = args.count > 1 ? Int(args[1]) ?? 3 : 3
    let url = URL(fileURLWithPath: path), isPDF = path.lowercased().hasSuffix(".pdf")
    var images: [CGImage] = [], head = "[OCR gorsel]"
    if isPDF {
      guard let doc = PDFDocument(url: url) else { print("ERR: pdf acilamadi"); exit(1) }
      let n = min(doc.pageCount, maxPages)
      head = "[OCR pdf, \(doc.pageCount) sayfadan ilk \(n)]"
      for i in 0..<n { if let p = doc.page(at: i), let cg = render(p) { images.append(cg) } }
    } else {
      guard let src = CGImageSourceCreateWithURL(url as CFURL, nil), let cg = CGImageSourceCreateImageAtIndex(src, 0, nil)
      else { print("ERR: gorsel acilamadi"); exit(1) }
      images = [cg]
    }
    var pages: [Page] = []
    for (i, img) in images.enumerated() {
      let lines = readLines(img)
      pages.append(Page(page: i + 1, width: Double(img.width), height: Double(img.height), lines: lines,
                        paragraphs: para ? await paragraphs(img, lines) : nil))
    }
    if json {
      let e = JSONEncoder(); e.outputFormatting = [.withoutEscapingSlashes]
      print(String(data: try! e.encode(["pages": pages]), encoding: .utf8)!)
      return
    }
    print(head)
    for p in pages {
      if isPDF { print("--- sayfa \(p.page) ---") }
      print(p.paragraphs.map { $0.map(\.t).joined(separator: "\n\n") } ?? p.lines.map(\.t).joined(separator: "\n"))
    }
  }
}
