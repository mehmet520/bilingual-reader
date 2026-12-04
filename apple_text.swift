// apple_text.swift - on-device text helper for the reading-file worker (macOS 26+).
//   apple-text status SRC TGT          -> installed | supported | unsupported
//   apple-text split   < {"lang":"de","paras":["...", ...]}            -> [["sentence", ...], ...]
//   apple-text translate < {"src":"de","tgt":"tr","items":[{"id":"a","t":"..."}]} -> {"items":[{"id":"a","t":"..."}]}
//   apple-text detect < {"langs":["de","en"],"items":[{"id":"a","t":"..."}]} -> {"items":[{"id":"a","lang":"en","p":0.98}]}
//   apple-text voices                 -> "<name as in say -v ?>\t<male|female|unspecified>" per installed voice
//   apple-text punctuate LANG < {"t":"...","instructions":"..."}  -> {"t":"..."} (Apple Intelligence, on this Mac)
// Errors: {"error":"..."} on stdout, exit 1. Build: swiftc -O -target arm64-apple-macos26.0 apple_text.swift -o bin/apple-text
import Foundation
import NaturalLanguage
import Translation
import AVFoundation
import FoundationModels

struct Item: Codable { let id: String; let t: String }
struct TranslateIn: Codable { let src: String; let tgt: String; let items: [Item] }
struct SplitIn: Codable { let lang: String?; let paras: [String] }
struct PunctIn: Codable { let t: String; let instructions: String }
struct DetectIn: Codable { let langs: [String]; let items: [Item] }
struct Detected: Codable { let id: String; let lang: String; let p: Double }

func out<T: Encodable>(_ v: T) {
  let e = JSONEncoder(); e.outputFormatting = [.withoutEscapingSlashes]
  FileHandle.standardOutput.write(try! e.encode(v)); FileHandle.standardOutput.write("\n".data(using: .utf8)!)
}
func fail(_ m: String) -> Never { out(["error": m]); exit(1) }
func stdinData() -> Data { FileHandle.standardInput.readDataToEndOfFile() }

let args = CommandLine.arguments
guard args.count >= 2 else { fail("usage: apple-text status|split|translate|detect|voices|punctuate") }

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
case "detect":
  // language of each sentence, limited to the document's languages (NLLanguageRecognizer, on this Mac)
  guard let req = try? JSONDecoder().decode(DetectIn.self, from: stdinData()) else { fail("bad detect input") }
  let rec = NLLanguageRecognizer(), only = req.langs.map { NLLanguage(rawValue: $0) }
  var res: [Detected] = []
  for it in req.items {
    rec.reset(); rec.languageConstraints = only; rec.processString(it.t)   // reset() also clears the constraints
    if let (l, p) = rec.languageHypotheses(withMaximum: 1).first { res.append(Detected(id: it.id, lang: l.rawValue, p: p)) }
  }
  out(["items": res])
case "punctuate":
  guard let req = try? JSONDecoder().decode(PunctIn.self, from: stdinData()) else { fail("bad punctuate input") }
  let model = SystemLanguageModel.default
  guard case .available = model.availability else { fail("Apple Intelligence not available (\(model.availability))") }
  if args.count >= 3, !model.supportsLocale(Locale(identifier: args[2])) { fail("language not supported: \(args[2])") }
  do {
    let r = try await LanguageModelSession(instructions: req.instructions).respond(to: req.t)
    out(["t": r.content])
  } catch { fail("\(error)") }
case "voices":
  for v in AVSpeechSynthesisVoice.speechVoices() {
    print("\(v.name)\t\(v.gender == .male ? "male" : v.gender == .female ? "female" : "unspecified")")
  }
default:
  fail("unknown mode \(args[1])")
}
