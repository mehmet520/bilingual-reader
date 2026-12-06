// EngineSettings.swift - the translation engines' settings: the providers of the OpenAI-compatible engine
// (api_presets.json, shared with translate_engines.py), the status of the CLI engines (Claude Code, Codex) and the
// Test buttons. The checks run translate_engines.py with the worker's Python: one answer for the window and the worker.
import SwiftUI

/// One provider of the OpenAI-compatible engine
struct APIPreset: Decodable, Identifiable, Equatable {
  let id: String
  let name: String
  let url: String
  let model: String
  let key: Bool                  // a key is required
  var local: Bool? = nil         // runs on this computer (Ollama, LM Studio): the text stays here
  var keyPage: String? = nil     // where to get a key, or the download page of a local server

  static let all: [APIPreset] = {
    let dir = (Store.shared.workerScript as NSString).deletingLastPathComponent
    for p in [dir + "/api_presets.json", Bundle.main.resourcePath.map { $0 + "/scripts/api_presets.json" } ?? ""] {
      if let d = FileManager.default.contents(atPath: p), let a = try? JSONDecoder().decode([APIPreset].self, from: d), !a.isEmpty { return a }
    }
    return [APIPreset(id: "groq", name: "Groq", url: "https://api.groq.com/openai/v1", model: "openai/gpt-oss-120b", key: true)]
  }()
  static func get(_ id: String) -> APIPreset { all.first { $0.id == id } ?? all[0] }
  /// Keychain service of the provider's key (Groq keeps the name it always had)
  var service: String { "bilingual-reader-" + id }
  var isLocal: Bool { local ?? false }
}

extension Store {
  var preset: APIPreset { APIPreset.get(apiPreset) }
  var apiURL: String { let u = apiURLs[apiPreset] ?? ""; return u.isEmpty ? preset.url : u }
  var apiModel: String { let m = apiModels[apiPreset] ?? ""; return m.isEmpty ? preset.model : m }
  /// The chosen provider can be used: a key when it needs one, a URL and a model
  var apiReady: Bool { (!preset.key || Keychain.hasKey(service: preset.service)) && !apiURL.isEmpty && !apiModel.isEmpty }
}

/// Status of the CLI engines and the result of the API test; checked when the Translation settings open, when "This Mac"
/// or a host is chosen, and with Test
final class EngineStatus: ObservableObject {
  static let shared = EngineStatus()
  @Published var cli: [String: (state: String, detail: String)] = [:]   // claude | codex -> active, login, missing, unreachable, error, checking
  @Published var api: (state: String, detail: String) = ("", "")
  var frozen = false                                                    // the off-screen renderer sets the status itself

  private func run(_ args: [String]) -> [String: String] {
    let p = Process(); let o = Pipe(); p.standardOutput = o; p.standardError = Pipe()
    p.executableURL = URL(fileURLWithPath: Store.shared.workerPython)
    p.arguments = ["-B", (Store.shared.workerScript as NSString).deletingLastPathComponent + "/translate_engines.py"] + args
    guard (try? p.run()) != nil else { return ["state": "error", "detail": L("The worker's Python could not be started")] }
    let d = o.fileHandleForReading.readDataToEndOfFile(); p.waitUntilExit()
    return (try? JSONSerialization.jsonObject(with: d)) as? [String: String] ?? ["state": "error", "detail": String(decoding: d, as: UTF8.self)]
  }

  func check(_ name: String, host: String) {
    if frozen { return }
    cli[name] = ("checking", "")
    DispatchQueue.global().async {
      let r = self.run(["status", name] + (host.isEmpty ? [] : ["--host", host]))
      DispatchQueue.main.async { self.cli[name] = (r["state"] ?? "error", r["detail"] ?? "") }
    }
  }

  func testAPI(_ s: Store) {
    if frozen { return }
    api = ("checking", "")
    let args = ["test", "openai", "--preset", s.apiPreset, "--url", s.apiURL, "--model", s.apiModel]
    DispatchQueue.global().async {
      let r = self.run(args)
      DispatchQueue.main.async { self.api = (r["state"] ?? "error", r["detail"] ?? "") }
    }
  }
}

/// Install pages of the CLI engines
let cliInstallPage = ["claude": "https://docs.anthropic.com/en/docs/claude-code/setup", "codex": "https://developers.openai.com/codex/cli"]

/// The status next to a CLI engine's title: Active, Login required (with the command), Not installed (with the install page)
struct EngineBadge: View {
  let name: String
  let state: (state: String, detail: String)?
  var body: some View {
    HStack(spacing: 6) {
      switch state?.state ?? "" {
      case "active": Label(L("Active"), systemImage: "checkmark.circle.fill").foregroundStyle(.green)
      case "login":
        Label(name == "codex" ? L("Login required – run `codex login` once in Terminal and sign in")
                              : L("Login required – run `claude` once in Terminal and sign in"), systemImage: "person.crop.circle.badge.exclamationmark")
          .foregroundStyle(.orange)
      case "missing":
        Label(L("Not installed"), systemImage: "xmark.circle").foregroundStyle(.orange)
        if let u = cliInstallPage[name] { Link(L("Install…"), destination: URL(string: u)!) }
      case "unreachable": Label(L("The computer can't be reached over SSH"), systemImage: "network.slash").foregroundStyle(.orange)
      case "checking": ProgressView().controlSize(.small); Text(L("Checking…")).foregroundStyle(.secondary)
      case "error": Label(LF("Error: %@", state?.detail ?? ""), systemImage: "exclamationmark.triangle").foregroundStyle(.orange)
      default: EmptyView()
      }
    }
    .font(.callout).textCase(nil).lineLimit(2)
  }
}

/// The result of the API Test button in words
func apiTestText(_ r: (state: String, detail: String), _ s: Store) -> String {
  switch r.state {
  case "ok": return LF("✓ Works: %@ answered", s.preset.name)
  case "wrong_key": return L("⚠ The key was refused. Save the right key.")
  case "no_key": return L("⚠ No key saved.")
  case "no_model": return LF("⚠ No model named %@.", s.apiModel.isEmpty ? "–" : s.apiModel)
  case "no_url": return L("⚠ No base URL.")
  case "not_running": return LF("⚠ No server at %@. Is it running?", s.apiURL)
  case "network": return L("⚠ Not reachable (network).")
  case "limit": return L("⚠ Limit reached; try again later.")
  case "checking", "": return ""
  default: return "⚠ " + r.detail
  }
}
