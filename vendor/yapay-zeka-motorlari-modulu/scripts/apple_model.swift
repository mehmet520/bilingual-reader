// apple_model.swift - Apple's model on this Mac (FoundationModels, macOS 26+) for ai_engines/apple.py.
//   apple-model status [LANG]  -> {"state":"active"} or {"state":"missing","error":"..."}; no model call
//   apple-model ask < {"system":"...","prompt":"...","lang":"de"}  -> {"text":"..."} or {"error":"...","code":"missing|unsupported|too_long|refused|limit|error"}, exit 1
// Build: bash build_apple_model.sh
import Foundation
import FoundationModels

struct Question: Decodable { let system: String?; let prompt: String; let lang: String? }

func out(_ d: [String: String]) {
  let e = JSONEncoder(); e.outputFormatting = [.withoutEscapingSlashes, .sortedKeys]
  FileHandle.standardOutput.write(try! e.encode(d)); FileHandle.standardOutput.write(Data("\n".utf8))
}
func fail(_ m: String, _ code: String) -> Never { out(["error": m, "code": code]); exit(1) }

/// Why the model cannot answer in this language, nil when it can
func problem(_ lang: String?) -> (String, String)? {
  let model = SystemLanguageModel.default
  if case .unavailable(let why) = model.availability { return ("Apple Intelligence is not available (\(why))", "missing") }
  if let l = lang, !l.isEmpty, !model.supportsLocale(Locale(identifier: l)) { return ("language not supported: \(l)", "unsupported") }
  return nil
}

let args = CommandLine.arguments
switch args.count > 1 ? args[1] : "" {
case "status":
  if let p = problem(args.count > 2 ? args[2] : nil) { out(["state": "missing", "error": p.0]) } else { out(["state": "active"]) }
case "ask":
  guard let q = try? JSONDecoder().decode(Question.self, from: FileHandle.standardInput.readDataToEndOfFile()) else { fail("bad input", "error") }
  if let p = problem(q.lang) { fail(p.0, p.1) }
  do {
    let session = (q.system ?? "").isEmpty ? LanguageModelSession() : LanguageModelSession(instructions: q.system!)
    out(["text": try await session.respond(to: q.prompt).content])
  } catch let e as LanguageModelSession.GenerationError {
    switch e {
    case .exceededContextWindowSize: fail("the text is too long for the model", "too_long")
    case .guardrailViolation, .refusal: fail("the model declined to answer", "refused")
    case .unsupportedLanguageOrLocale: fail("language not supported", "unsupported")
    case .assetsUnavailable: fail("the model is not downloaded yet", "missing")
    case .rateLimited, .concurrentRequests: fail("the model is busy", "limit")
    default: fail("\(e)", "error")
    }
  } catch { fail("\(error)", "error") }
default:
  fail("usage: apple-model status [LANG] | ask", "error")
}
