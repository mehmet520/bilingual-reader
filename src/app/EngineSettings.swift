// EngineSettings.swift - the translation engines' settings: the providers of the OpenAI-compatible engine
// (providers.json of the shared module ai_engines), the status of the CLI engines (Claude Code, Codex) and the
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
  var api: String? = nil         // another API than OpenAI's: "ollama", "anthropic" (not offered here: Claude works with the subscription)
  var candidates: [String]? = nil   // Auto: the rules of the short list (regexes in order of preference)
  /// Auto ("the fastest that answers") for a preset with a candidate list, else its model
  var defaultModel: String { candidates != nil ? "auto" : model }
  /// The listed models the Auto rules pick, in their order (the picker shows these first)
  func preferred(_ ids: [String]) -> [String] {
    var out: [String] = []
    let num = { (s: String) in s.split(whereSeparator: { !$0.isNumber }).compactMap { Int($0) } }
    for rx in candidates ?? [] {
      let m = ids.filter { $0.range(of: rx, options: .regularExpression) != nil && !out.contains($0) }
        .sorted { num($0).lexicographicallyPrecedes(num($1)) == false && num($0) != num($1) }
      out += m
    }
    return out
  }

  static let all: [APIPreset] = {
    let dir = (Store.shared.workerScript as NSString).deletingLastPathComponent
    let file = "/yapay-zeka-motorlari-modulu/scripts/ai_engines/providers.json"     // beside the scripts in the app, in vendor/ of the repository
    for p in [dir + file, dir + "/vendor" + file, Bundle.main.resourcePath.map { $0 + "/scripts" + file } ?? ""] {
      if let d = FileManager.default.contents(atPath: p), let a = try? JSONDecoder().decode([APIPreset].self, from: d), !a.isEmpty { return a.filter { $0.api != "anthropic" } }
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
  /// A provider is set up: its key in the Keychain (or, without a key, a chosen model or a custom address)
  func configured(_ p: APIPreset) -> Bool {
    if p.id == "custom" { return !(apiURLs["custom"] ?? "").isEmpty }
    return p.key ? Keychain.hasKey(service: p.service) : !(apiModels[p.id] ?? "").isEmpty
  }
  /// The engines to choose from, in the order of the fallback chain: every set-up API provider (one engine each), the
  /// provider shown in Settings, Claude, Codex, Apple; one chosen in the window stays even when not set up yet
  var engineList: [String] {
    let ok = Set(APIPreset.all.filter { configured($0) || $0.id == apiPreset }.map { "api:" + $0.id } + Store.cliEngines)
    let base = engineOrder.filter { ok.contains($0) }
    return base + ok.sorted().filter { !base.contains($0) }
  }
  /// The switched-on engines in order: the first translates (the window's engine), the others take over what it can't
  var chain: [String] { engineList.filter { fallback.contains($0) } }
  /// Engines that can check a translation (a free prompt: every engine but Apple's)
  var checkers: [String] { engineList.filter { $0 != "apple" } }
  /// The second engine for a translation made with this order: the chosen one, else the first checker that is not the translator
  func checker(for order: [String]) -> String? {
    if checkers.contains(checkEngine) && checkEngine != order.first { return checkEngine }
    return checkers.first { $0 != order.first && chain.contains($0) } ?? checkers.first { $0 != order.first }
  }
  /// Switches an engine on or off; false (nothing changes) when it is the last one on
  @discardableResult func setEngine(_ e: String, on: Bool) -> Bool {
    let next = engineList.filter { $0 == e ? on : fallback.contains($0) }
    guard !next.isEmpty else { return false }
    engineOrder = engineList + engineOrder.filter { !engineList.contains($0) }; fallback = next; save(); return true
  }
  func provider(_ e: String) -> APIPreset? { e.hasPrefix("api:") ? APIPreset.get(String(e.dropFirst(4))) : nil }
  func engineName(_ e: String) -> String {
    if let p = provider(e) { return p.id == "custom" ? L("Custom") : p.name }
    return ["claude": "Claude", "codex": "Codex", "apple": "Apple"][e] ?? e
  }
  func apiURL(for id: String) -> String { let u = apiURLs[id] ?? ""; return u.isEmpty ? APIPreset.get(id).url : u }
  func apiModel(for id: String) -> String { let m = apiModels[id] ?? ""; return m.isEmpty ? APIPreset.get(id).defaultModel : m }
  /// The text stays on this computer: a server at this address, and not a model that Ollama runs on its own servers ("gpt-oss:120b-cloud")
  func apiIsLocal(for id: String) -> Bool {
    ["localhost", "127.0.0.1", "::1"].contains(URL(string: apiURL(for: id))?.host?.lowercased() ?? "")
      && !apiModelInCloud(for: id)
  }
  func apiModelInCloud(for id: String) -> Bool { apiModel(for: id).range(of: "[:-]cloud$", options: .regularExpression) != nil }
  func apiReady(for id: String) -> Bool {
    let p = APIPreset.get(id)
    return (!p.key || Keychain.hasKey(service: p.service)) && !apiURL(for: id).isEmpty && !apiModel(for: id).isEmpty
  }
  /// The URL and model of every API provider in a chain, for the worker (--api-config)
  func apiConfig(_ engines: [String]) -> String {
    var d: [String: [String: String]] = [:]
    for e in engines { if let p = provider(e) { d[p.id] = ["url": apiURL(for: p.id), "model": apiModel(for: p.id)] } }
    return String(data: (try? JSONSerialization.data(withJSONObject: d, options: [.sortedKeys])) ?? Data(), encoding: .utf8) ?? "{}"
  }
  var apiURL: String { let u = apiURLs[apiPreset] ?? ""; return u.isEmpty ? preset.url : u }
  /// The API engine's server is on this computer (its address, not only the preset: a changed URL may point elsewhere)
  var apiIsLocal: Bool { apiIsLocal(for: apiPreset) }
  /// Where an engine sends the text, nil when it stays on this computer
  func destination(_ e: String) -> String? {
    if let p = provider(e) { return apiIsLocal(for: p.id) ? nil : (p.id == "custom" ? (URL(string: apiURL(for: p.id))?.host ?? "custom") : p.name) }
    switch e {
    case "apple": return nil
    case "openai": return apiIsLocal ? nil : (apiPreset == "custom" ? (URL(string: apiURL)?.host ?? apiURL) : preset.name)
    case "claude": return "Anthropic"
    case "codex": return "OpenAI"
    default: return e
    }
  }
  var apiModel: String { let m = apiModels[apiPreset] ?? ""; return m.isEmpty ? preset.defaultModel : m }
  /// The chosen provider can be used: a key when it needs one, a URL and a model
  var apiReady: Bool { (!preset.key || Keychain.hasKey(service: preset.service)) && !apiURL.isEmpty && !apiModel.isEmpty }
}

/// Status of the CLI engines and the result of the API test; checked when the Translation settings open, when "This Mac"
/// or a host is chosen, and with Test
final class EngineStatus: ObservableObject {
  static let shared = EngineStatus()
  @Published var cli: [String: (state: String, detail: String)] = [:]   // claude | codex -> active, login, missing, unreachable, error, checking
  @Published var loginCommand: [String: String] = [:]   // claude -> what to run in Terminal to sign in ("~/.local/bin/claude")
  @Published var api: (state: String, detail: String) = ("", "")
  @Published var apiRows: [APITestRow] = []        // Test with Auto: every model tried, with its seconds or why it gave no answer
  @Published var models: [String: [String]] = [:]       // "<preset>|<url>" -> the server's model names (GET /models)
  @Published var modelsError: [String: String] = [:]    // the same key -> why the list could not be read
  @Published var loadingModels = ""
  var frozen = false                                                    // the off-screen renderer sets the status itself

  private func run(_ args: [String]) -> [String: String] { runAll(args).compactMapValues { $0 as? String } }
  private func runAll(_ args: [String]) -> [String: Any] {
    let p = Process(); let o = Pipe(); p.standardOutput = o; p.standardError = Pipe()
    p.executableURL = URL(fileURLWithPath: Store.shared.workerPython)
    p.arguments = ["-B", (Store.shared.workerScript as NSString).deletingLastPathComponent + "/translate_engines.py"] + args
    guard (try? p.run()) != nil else { return ["state": "error", "detail": L("The worker's Python could not be started")] }
    let d = o.fileHandleForReading.readDataToEndOfFile(); p.waitUntilExit()
    // the answer may carry lists too ("models"): only its text fields are read here
    guard let o = (try? JSONSerialization.jsonObject(with: d)) as? [String: Any] else { return ["state": "error", "detail": String(decoding: d, as: UTF8.self)] }
    return o
  }

  func check(_ name: String, host: String) {
    if frozen { return }
    cli[name] = ("checking", "")
    DispatchQueue.global().async {
      let r = self.run(["status", name] + (host.isEmpty ? [] : ["--host", host]))
      DispatchQueue.main.async { self.loginCommand[name] = r["command"]; self.cli[name] = (r["state"] ?? "error", r["detail"] ?? "") }
    }
  }

  /// The provider's model list for the Model picker (translate_engines.py models; the key never leaves the worker)
  func loadModels(_ s: Store) {
    if frozen { return }
    let k = s.apiPreset + "|" + s.apiURL, preset = s.apiPreset, url = s.apiURL
    loadingModels = k
    DispatchQueue.global().async {
      let p = Process(); let o = Pipe(); p.standardOutput = o; p.standardError = Pipe()
      p.executableURL = URL(fileURLWithPath: Store.shared.workerPython)
      p.arguments = ["-B", (Store.shared.workerScript as NSString).deletingLastPathComponent + "/translate_engines.py",
                     "models", "openai", "--preset", preset, "--url", url]
      var r: [String: Any] = [:]
      if (try? p.run()) != nil {
        let d = o.fileHandleForReading.readDataToEndOfFile(); p.waitUntilExit()
        r = (try? JSONSerialization.jsonObject(with: d)) as? [String: Any] ?? [:]
      }
      DispatchQueue.main.async {
        if self.loadingModels == k { self.loadingModels = "" }
        if let m = r["models"] as? [String] { self.models[k] = m; self.modelsError[k] = nil }
        else { self.models[k] = nil; self.modelsError[k] = r["detail"] as? String ?? L("The worker's Python could not be started") }
      }
    }
  }

  func testAPI(_ s: Store) {
    if frozen { return }
    api = ("checking", ""); apiRows = []
    let args = ["test", "openai", "--preset", s.apiPreset, "--url", s.apiURL, "--model", s.apiModel]
    DispatchQueue.global().async {
      let r = self.runAll(args)
      DispatchQueue.main.async {
        self.api = (r["state"] as? String ?? "error", r["detail"] as? String ?? "")
        self.apiRows = (r["rows"] as? [[String: Any]] ?? []).compactMap(APITestRow.init)
      }
    }
  }
}

/// Install pages of the CLI engines
let cliInstallPage = ["claude": "https://code.claude.com/docs/en/setup", "codex": "https://developers.openai.com/codex/cli"]

/// The status next to a CLI engine's title: Active, Login required (with the command), Not installed (with the install page)
struct EngineBadge: View {
  let name: String
  let state: (state: String, detail: String)?
  var local = true                                  // on this Mac (else an SSH host, which the app can't install on)
  var onInstall: () -> Void = {}                    // Install… goes to Components: the engine's sheet closes
  var body: some View {
    HStack(spacing: 6) {
      switch state?.state ?? "" {
      case "active": Label(L("Active"), systemImage: "checkmark.circle.fill").foregroundStyle(Color.okGreen)
      case "login":
        WarnLabel(name == "codex" ? L("Login required – run `codex login` once in Terminal and sign in")
                                  : LF("Login required – run `%@` once in Terminal and sign in", EngineStatus.shared.loginCommand[name] ?? "claude"), symbol: "person.crop.circle.badge.exclamationmark")
      case "missing":
        WarnLabel(L("Not installed"), symbol: "xmark.circle")
        if name == "claude" && local {                  // the app installs it: Components has the button
          Button(L("Install…")) { UserDefaults.standard.set("components", forKey: "settingsTab"); onInstall() }.controlSize(.small)
            .help(L("Opens Settings > Components, where it can be installed"))
        } else if let u = cliInstallPage[name] { Link(L("Install…"), destination: URL(string: u)!) }
      case "unreachable": WarnLabel(L("The computer can't be reached over SSH"), symbol: "network.slash")
      case "checking": ProgressView().controlSize(.small); Text(L("Checking…")).foregroundStyle(Color.subtle)
      case "error": WarnLabel(LF("Error: %@", state?.detail ?? ""), symbol: "exclamationmark.triangle")
      default: EmptyView()
      }
    }
    .font(.callout).textCase(nil).lineLimit(2)
  }
}

/// One model of the Auto Test: it answered in `seconds`, or it gave no answer (`error`: an engine error code)
struct APITestRow: Hashable {
  let model: String, seconds: Double?, error: String?
  init(model: String, seconds: Double? = nil, error: String? = nil) { self.model = model; self.seconds = seconds; self.error = error }
  init?(_ d: [String: Any]) {
    guard let m = d["model"] as? String else { return nil }
    self.init(model: m, seconds: (d["seconds"] as? NSNumber)?.doubleValue, error: d["error"] as? String)
  }
  /// The time ("21.4 s") or the short reason ("rate limit")
  var result: String {
    if let s = seconds { return String(format: "%.1f s", s) }
    switch error ?? "" {
    case "limit": return L("rate limit")
    case "timeout": return L("no answer in 30 s")
    case "no_model": return L("not offered")
    case "wrong_key", "no_key": return L("key refused")
    case "network", "not_running": return L("not reachable")
    case "empty": return L("empty answer")
    default: return L("server error")
    }
  }
}

/// The Auto Test result: one line per model, the name left, the time (or the reason) right-aligned
struct APITestRows: View {
  let rows: [APITestRow]
  var body: some View {
    Grid(alignment: .leading, horizontalSpacing: 16, verticalSpacing: 3) {
      ForEach(rows, id: \.self) { r in
        GridRow {
          Text(r.model).foregroundStyle(r.seconds == nil ? Color.subtle : Color.primary).lineLimit(1).truncationMode(.middle)
          Group { if r.seconds == nil { WarnLabel(r.result) } else { Text(r.result).monospacedDigit().foregroundStyle(Color.subtle) } }
            .gridColumnAlignment(.trailing)
        }
        .accessibilityElement(children: .combine)
      }
    }
    .font(.callout)
  }
}

/// The result of the API Test button in words
func apiTestText(_ r: (state: String, detail: String), _ s: Store) -> String {
  // what happened and what to do; the provider's own words on a second line
  let more = r.detail.isEmpty ? "" : "\n" + r.detail
  switch r.state {
  case "ok": return s.apiModel == "auto" ? L("✓ Answered, fastest first:") : LF("✓ Works: %@ answered", s.preset.name)
  case "wrong_key": return L("⚠ The provider refused the key. Paste the right key and click Save.")
  case "no_key": return L("⚠ No key is saved for this provider. Paste its key and click Save.")
  case "no_model": return L("⚠ The provider does not offer this model. Choose another model in the list.") + more
  case "limit": return L("⚠ The provider's rate limit is reached. Wait a minute and test again, or use another engine.") + more
  case "timeout": return L("⚠ The provider did not answer within 30 seconds. Test again later or choose a faster model.") + more
  case "http": return L("⚠ The provider answered with an error. Check the base URL and the model.") + more
  case "no_url": return L("⚠ No base URL is set. Enter the provider's address under Server Address.")
  case "not_running": return LF("⚠ No server answers at %@. Start the program and load a model, then test again.", s.apiURL)
  case "network": return L("⚠ The provider cannot be reached. Check the internet connection and test again.")
  case "checking", "": return ""
  default: return L("⚠ The test failed.") + more
  }
}

/// Which engine translated how many sentences, from the job's report ({"langs": {tr: {"engines": {"groq": 38,
/// "groq (cache)": 2, "apple": 1, "kept": 3}}}}): "Translated by: Groq 40 · Apple 1" ("" without translation). Sentences
/// already in the target language ("kept") are not counted; cached ones count for their engine.
func engineSummary(_ report: [String: Any]) -> String {
  var count: [String: Int] = [:], order: [String] = []
  for (_, v) in (report["langs"] as? [String: Any] ?? [:]).sorted(by: { $0.key < $1.key }) {
    for (name, n) in ((v as? [String: Any])?["engines"] as? [String: Any] ?? [:]).sorted(by: { $0.key < $1.key }) {
      let base = name.replacingOccurrences(of: " (cache)", with: "")
      guard base != "kept", let n = n as? Int else { continue }
      if count[base] == nil { order.append(base) }
      count[base, default: 0] += n
    }
  }
  guard !order.isEmpty else { return "" }
  let label = { (e: String) -> String in
    if let c = e.firstIndex(of: ":") { return modelName(String(e[e.index(after: c)...])) }   // Auto: the model that translated
    return ["claude": "Claude", "codex": "Codex", "apple": "Apple", "mock": "Mock"][e] ?? (APIPreset.all.first { $0.id == e }?.name ?? e) }
  let parts = order.sorted { count[$0]! > count[$1]! }.map { "\(label($0)) \(count[$0]!)" }
  return LF("Translated by: %@", parts.joined(separator: " · "))
}

/// A model's name for people: "gemini-3.6-flash" -> "Gemini 3.6 Flash", "openai/gpt-oss-120b" -> "gpt-oss-120b"
func modelName(_ id: String) -> String {
  let m = id.split(separator: "/").last.map(String.init) ?? id
  guard m.hasPrefix("gemini-") || m.hasPrefix("gemma-") else { return m }
  return m.split(separator: "-").map { $0.prefix(1).uppercased() + $0.dropFirst() }.joined(separator: " ")
}
