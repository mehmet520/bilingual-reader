// apple_text.swift - on-device text helper for the reading-file worker (macOS 26+).
//   apple-text status SRC TGT          -> installed | supported | unsupported
//   apple-text split   < {"lang":"de","paras":["...", ...]}            -> [["sentence", ...], ...]
//   apple-text translate < {"src":"de","tgt":"tr","items":[{"id":"a","t":"..."}]} -> {"items":[{"id":"a","t":"..."}]}
//   apple-text voices                 -> "<name as in say -v ?>\t<male|female|unspecified>" per installed voice
//   apple-text punctuate LANG < {"t":"...","instructions":"..."}  -> {"t":"..."} (Apple Intelligence, on this Mac)
//   apple-text ocr IMAGE              -> {"width":W,"height":H,"lines":[{"t":"...","x":..,"y":..,"w":..,"h":..,"arabic":bool}]}
//     Apple Vision: Latin languages (de tr en es nl) first. An Arabic pass follows only if a line came back with confidence
//     < 0.5 (Arabic read as Latin: 0.30, Latin text: 1.00) or Vision's text-box detection (no language) finds text that no
//     Latin line covers (at 150 and 250 dpi Arabic lines came back neither as text nor as low-confidence lines); Arabic
//     lines are taken from that pass. One pass for both spoils one of them; the Arabic pass took 8.5 s on a narrow German
//     screenshot (measured 04.12.2026).
//     Lines in Vision's reading order (by height when Arabic lines are merged in). Boxes in pixels, origin top left;
//     png jpg heic tiff webp.
// Errors: {"error":"..."} on stdout, exit 1. Build: swiftc -O -target arm64-apple-macos26.0 apple_text.swift -o bin/apple-text
import Foundation
import NaturalLanguage
import Translation
import AVFoundation
import FoundationModels
import Vision
import ImageIO

struct Item: Codable { let id: String; let t: String }
struct TranslateIn: Codable { let src: String; let tgt: String; let items: [Item] }
struct SplitIn: Codable { let lang: String?; let paras: [String] }
struct PunctIn: Codable { let t: String; let instructions: String }

func out<T: Encodable>(_ v: T) {
  let e = JSONEncoder(); e.outputFormatting = [.withoutEscapingSlashes]
  FileHandle.standardOutput.write(try! e.encode(v)); FileHandle.standardOutput.write("\n".data(using: .utf8)!)
}
func fail(_ m: String) -> Never { out(["error": m]); exit(1) }
func stdinData() -> Data { FileHandle.standardInput.readDataToEndOfFile() }

let args = CommandLine.arguments
guard args.count >= 2 else { fail("usage: apple-text status|split|translate|voices|punctuate|ocr") }

switch args[1] {
case "status":
  guard args.count >= 4 else { fail("usage: apple-text status SRC TGT") }
  let s = await LanguageAvailability().status(from: Locale.Language(identifier: args[2]), to: Locale.Language(identifier: args[3]))
  switch s {
  case .installed: print("installed")
  case .supported: print("supported")
  case .unsupported: print("unsupported")
  @unknown default: print("unknown")
  }
case "split":
  guard let req = try? JSONDecoder().decode(SplitIn.self, from: stdinData()) else { fail("bad split input") }
  var result: [[String]] = []
  for p in req.paras {
    let tok = NLTokenizer(unit: .sentence); tok.string = p
    if let l = req.lang { tok.setLanguage(NLLanguage(rawValue: l)) }
    var s: [String] = []
    tok.enumerateTokens(in: p.startIndex..<p.endIndex) { r, _ in
      let x = p[r].trimmingCharacters(in: .whitespacesAndNewlines); if !x.isEmpty { s.append(x) }; return true
    }
    result.append(s.isEmpty ? [p] : s)
  }
  out(result)
case "translate":
  guard let req = try? JSONDecoder().decode(TranslateIn.self, from: stdinData()) else { fail("bad translate input") }
  let src = Locale.Language(identifier: req.src), tgt = Locale.Language(identifier: req.tgt)
  let st = await LanguageAvailability().status(from: src, to: tgt)
  guard st == .installed else { fail("not installed: \(req.src)>\(req.tgt)") }
  do {
    let ses = TranslationSession(installedSource: src, target: tgt)
    let rs = try await ses.translations(from: req.items.map { TranslationSession.Request(sourceText: $0.t, clientIdentifier: $0.id) })
    out(["items": rs.map { Item(id: $0.clientIdentifier ?? "", t: $0.targetText) }])
  } catch { fail("\(error)") }
case "punctuate":
  guard let req = try? JSONDecoder().decode(PunctIn.self, from: stdinData()) else { fail("bad punctuate input") }
  let model = SystemLanguageModel.default
  guard case .available = model.availability else { fail("Apple Intelligence not available (\(model.availability))") }
  if args.count >= 3, !model.supportsLocale(Locale(identifier: args[2])) { fail("language not supported: \(args[2])") }
  do {
    let r = try await LanguageModelSession(instructions: req.instructions).respond(to: req.t)
    out(["t": r.content])
  } catch { fail("\(error)") }
case "ocr":
  guard args.count >= 3, let src = CGImageSourceCreateWithURL(URL(fileURLWithPath: args[2]) as CFURL, nil),
        let img = CGImageSourceCreateImageAtIndex(src, 0, nil) else { fail("cannot read image") }
  let W = Double(img.width), H = Double(img.height)
  struct Line: Codable { let t: String; let x: Double; let y: Double; let w: Double; let h: Double; let arabic: Bool; let c: Float }
  func isArabic(_ s: String) -> Bool {
    let letters = s.unicodeScalars.filter { CharacterSet.letters.contains($0) }
    let ar = letters.filter { (0x0600...0x06FF).contains($0.value) || (0x0750...0x077F).contains($0.value) || (0xFB50...0xFEFF).contains($0.value) }
    return !letters.isEmpty && ar.count * 2 > letters.count
  }
  func pass(_ langs: [String]) -> [Line] {
    let r = VNRecognizeTextRequest(); r.recognitionLevel = .accurate; r.recognitionLanguages = langs; r.usesLanguageCorrection = true
    try? VNImageRequestHandler(cgImage: img).perform([r])
    return (r.results ?? []).compactMap { o in
      guard let top = o.topCandidates(1).first, !top.string.trimmingCharacters(in: .whitespaces).isEmpty else { return nil }
      let b = o.boundingBox, s = top.string
      return Line(t: s, x: b.minX * W, y: (1 - b.maxY) * H, w: b.width * W, h: b.height * H, arabic: isArabic(s), c: top.confidence)
    }
  }
  func overlaps(_ a: Line, _ b: Line) -> Bool {
    let ix = max(0, min(a.x + a.w, b.x + b.w) - max(a.x, b.x)), iy = max(0, min(a.y + a.h, b.y + b.h) - max(a.y, b.y))
    return ix * iy > 0.3 * min(a.w * a.h, b.w * b.h)
  }
  let latinAll = pass(["tr-TR", "de-DE", "en-US", "es-ES", "nl-NL"])
  func uncoveredText() -> Bool {
    let r = VNDetectTextRectanglesRequest()
    try? VNImageRequestHandler(cgImage: img).perform([r])
    let good = latinAll.filter { $0.c >= 0.5 }
    return (r.results ?? []).contains { o in
      let b = o.boundingBox
      let box = Line(t: "", x: b.minX * W, y: (1 - b.maxY) * H, w: b.width * W, h: b.height * H, arabic: false, c: 1)
      return box.w * box.h > 0.0005 * W * H && !good.contains { overlaps($0, box) }
    }
  }
  let arabic = latinAll.contains { $0.c < 0.5 } || uncoveredText() ? pass(["ar-SA"]).filter { $0.arabic } : []
  let latin = latinAll.filter { l in !l.arabic && !arabic.contains { overlaps($0, l) } }
  struct OcrOut: Codable { let width: Double; let height: Double; let lines: [Line] }
  // Vision's own order keeps columns and blocks together (a form: logo block, then address); sorting by height mixed the
  // columns (measured 04.12.2026). Only when Arabic lines join are both passes merged by height.
  out(OcrOut(width: W, height: H, lines: arabic.isEmpty ? latin : (arabic + latin).sorted { ($0.y, $0.x) < ($1.y, $1.x) }))
case "voices":
  for v in AVSpeechSynthesisVoice.speechVoices() {
    print("\(v.name)\t\(v.gender == .male ? "male" : v.gender == .female ? "female" : "unspecified")")
  }
default:
  fail("unknown mode \(args[1])")
}
