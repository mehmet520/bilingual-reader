// Store.swift - settings.json (shared with the worker and the quick actions), Keychain, localisation helper.
import Foundation
import os
import Security

func L(_ key: String) -> String { NSLocalizedString(key, comment: "") }
func LF(_ key: String, _ args: CVarArg...) -> String { String(format: NSLocalizedString(key, comment: ""), arguments: args) }

let allLangs = ["de", "tr", "en", "es", "nl", "ar"]
func langName(_ code: String) -> String {
  ["de": L("German"), "tr": L("Turkish"), "en": L("English"), "es": L("Spanish"), "nl": L("Dutch"), "ar": L("Arabic")][code] ?? code
}

/// Choices for one reading file. Stored as "last" (every start) and "default" (used by ⌃⌥⇧R / ⌃⌥⇧T).
struct Choices: Codable, Equatable {
  var targets: [String] = []      // empty = Store.defaultTargets(source:)
  var engine = "openai"          // openai (OpenAI-compatible API: Groq ...) | claude | codex | apple
  var audio = "none"          // none | mac | microsoft
  var terms = false
  var output = "source"       // source | downloads | <absolute folder>
  var punctuate: Bool?        // YouTube automatic captions: fix punctuation first (nil = yes)
  var pictureText: Bool?      // PDF: read text in pictures on pages with text (nil = yes)
  var audioOff: [String]?     // languages without recorded audio (nil = every language gets audio)
}

/// settings.json in ~/Library/Application Support/<bundle id>/. Unknown keys are kept (written by newer
/// versions or by the worker); every write is atomic (temporary file + rename).
final class Store: ObservableObject {
  static let shared = Store()
  let url: URL
  private var raw: [String: Any] = [:]

  @Published var last = Choices()
  @Published var defaults = Choices()
  @Published var targetOrder = ["de", "tr"]        // default target: 1st, or 2nd when the source is the 1st
  @Published var fallback = ["apple"]
  @Published var claudeHost = ""                   // "" = this Mac; else an SSH host with Claude Code
  @Published var codexHost = ""                    // "" = this Mac; else an SSH host with the Codex CLI
  @Published var apiPreset = "groq"                // provider of the OpenAI-compatible engine (api_presets.json)
  @Published var apiModels: [String: String] = [:] // provider -> model ("" or missing = the preset's)
  @Published var apiURLs: [String: String] = [:]   // provider -> base URL ("" or missing = the preset's)
  @Published var openAfter = "browser"             // browser | finder | none
  @Published var recentFolders: [String] = []
  @Published var skippedComponents: [String] = []   // shown as "Skipped"; still asked again when a job needs one
  @Published var componentsShown = false             // the Components sheet opens once, on the first launch
  @Published var globalHotkey = false             // ⌃⌥⇧T in every app (SelectionHotKey): menu-bar icon, login item
  @Published var useAsDefault = false               // "Use as default for the shortcuts" stays on between launches
  @Published var macVoices: [String: String] = [:]     // lang -> Mac voice ("" or missing = Auto)
  @Published var msVoices: [String: String] = [:]      // lang -> Microsoft voice ("" or missing = Auto)
  @Published var workerPython = AppPaths.python
  @Published var workerScript = AppPaths.script

  init() {
    let dir = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
      .appendingPathComponent(AppPaths.appID)
    // OKUMA_SETTINGS: tests and the off-screen renderer use their own file, never the user's settings
    let test = ProcessInfo.processInfo.environment["OKUMA_SETTINGS"]
    if test == nil { AppPaths.migrate(home: NSHomeDirectory()) }   // folders of the first version (old bundle id)
    try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
    url = test.map { URL(fileURLWithPath: $0) } ?? dir.appendingPathComponent("settings.json")
    load()
  }

  private func decode(_ v: Any?) -> Choices? {
    guard let v, let d = try? JSONSerialization.data(withJSONObject: v) else { return nil }
    return try? JSONDecoder().decode(Choices.self, from: d)
  }
  private func encode(_ c: Choices) -> Any {
    (try? JSONSerialization.jsonObject(with: JSONEncoder().encode(c))) ?? [:]
  }

  func load() {
    if let d = try? Data(contentsOf: url), let o = try? JSONSerialization.jsonObject(with: d) as? [String: Any] { raw = o }
    if let c = decode(raw["last"]) { last = c }
    if let c = decode(raw["default"]) { defaults = c } else { defaults = last }
    // Groq became a preset of the OpenAI-compatible engine: an older "groq" choice is that engine with the Groq preset
    if last.engine == "groq" { last.engine = "openai" }
    if defaults.engine == "groq" { defaults.engine = "openai" }
    let g = raw["general"] as? [String: Any] ?? [:]
    targetOrder = g["targetOrder"] as? [String] ?? targetOrder
    fallback = g["fallback"] as? [String] ?? fallback
    claudeHost = g["claudeHost"] as? String ?? claudeHost
    codexHost = g["codexHost"] as? String ?? codexHost
    apiPreset = g["apiPreset"] as? String ?? apiPreset
    apiModels = g["apiModels"] as? [String: String] ?? [:]
    apiURLs = g["apiURLs"] as? [String: String] ?? [:]
    if apiModels["groq"] == nil, let m = g["groqModel"] as? String, m != "openai/gpt-oss-120b", !m.isEmpty { apiModels["groq"] = m }
    openAfter = g["openAfter"] as? String ?? openAfter
    recentFolders = g["recentFolders"] as? [String] ?? []
    skippedComponents = g["skippedComponents"] as? [String] ?? []
    componentsShown = g["componentsShown"] as? Bool ?? false
    useAsDefault = g["useAsDefault"] as? Bool ?? false
    globalHotkey = g["globalHotkey"] as? Bool ?? false
    macVoices = g["macVoices"] as? [String: String] ?? [:]
    msVoices = g["msVoices"] as? [String: String] ?? [:]
    // a saved path counts only when it was set in Settings (not a default) and still exists
    if let p = g["workerPython"] as? String, p != AppPaths.python, FileManager.default.fileExists(atPath: p) { workerPython = p }
    if let p = g["workerScript"] as? String, p != AppPaths.script, FileManager.default.fileExists(atPath: p) { workerScript = p }
  }

  func save() {
    raw["version"] = 1
    raw["last"] = encode(last)
    raw["default"] = encode(defaults)
    var g = raw["general"] as? [String: Any] ?? [:]
    g["targetOrder"] = targetOrder; g["fallback"] = fallback; g["claudeHost"] = claudeHost; g["codexHost"] = codexHost
    g["apiPreset"] = apiPreset; g["apiModels"] = apiModels; g["apiURLs"] = apiURLs
    g.removeValue(forKey: "groqModel"); g.removeValue(forKey: "groqKeychainService")
    g["openAfter"] = openAfter; g["recentFolders"] = recentFolders
    g["skippedComponents"] = skippedComponents; g["componentsShown"] = componentsShown; g["useAsDefault"] = useAsDefault; g["globalHotkey"] = globalHotkey
    g["macVoices"] = macVoices; g["msVoices"] = msVoices; g.removeValue(forKey: "voices")
    g["workerPython"] = workerPython == AppPaths.python ? nil : workerPython
    g["workerScript"] = workerScript == AppPaths.script ? nil : workerScript
    raw["general"] = g
    guard let d = try? JSONSerialization.data(withJSONObject: raw, options: [.prettyPrinted, .sortedKeys]) else { return }
    let tmp = url.deletingLastPathComponent().appendingPathComponent(".settings.\(getpid()).tmp")
    if (try? d.write(to: tmp)) != nil { _ = try? FileManager.default.replaceItemAt(url, withItemAt: tmp) }
    if !FileManager.default.fileExists(atPath: url.path) { try? FileManager.default.moveItem(at: tmp, to: url) }
  }

  func rememberFolder(_ path: String) {
    recentFolders.removeAll { $0 == path }
    recentFolders.insert(path, at: 0)
    recentFolders = Array(recentFolders.prefix(3))
  }

  /// Default targets for a source language: the first of the order, or the second when the source is the first.
  func defaultTargets(source: String) -> [String] {
    if let first = targetOrder.first(where: { $0 != source }) { return [first] }
    return ["en"]
  }
}

enum Keychain {
  static let groqService = "bilingual-reader-groq"
  static let groqLegacy = "Dosya-Adlandirma-Groq"     // an older install kept the Groq key here; still read
  static func hasKey(service: String) -> Bool {
    let found = { (s: String) -> Bool in
      let q: [String: Any] = [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: s,
                              kSecReturnAttributes as String: true, kSecMatchLimit as String: kSecMatchLimitOne]
      return SecItemCopyMatching(q as CFDictionary, nil) == errSecSuccess
    }
    return found(service) || (service == groqService && found(groqLegacy))
  }
  @discardableResult
  static func setKey(service: String, value: String) -> Bool {
    let base: [String: Any] = [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: service]
    let data = Data(value.utf8)
    if SecItemUpdate(base as CFDictionary, [kSecValueData as String: data] as CFDictionary) == errSecSuccess { return true }
    var add = base; add[kSecValueData as String] = data; add[kSecAttrAccount as String] = NSUserName()
    return SecItemAdd(add as CFDictionary, nil) == errSecSuccess
  }
}

/// Where the worker's parts are: inside the app (Contents/Resources/python and Contents/Resources/scripts, put there by
/// build_app.sh). A build without them (tests, the off-screen renderer) takes the repository from OKUMA_DEV_SCRIPTS and
/// the Python from OKUMA_PYTHON (else /usr/bin/python3). A path set in Settings overrides both.
enum AppPaths {
  static let appID = "io.github.mehmet520.bilingual-reader"   // bundle id; the name of the app's folders in ~/Library
  static let oldID = "com.myilm.okumadosyasi"            // the first version's id: its folders move once
  static let resources = Bundle.main.resourcePath ?? ""
  static var bundled: Bool {
    FileManager.default.isExecutableFile(atPath: resources + "/python/bin/python3")
      && FileManager.default.fileExists(atPath: resources + "/scripts/make_reader.py")
  }
  static var python: String {
    bundled ? resources + "/python/bin/python3" : ProcessInfo.processInfo.environment["OKUMA_PYTHON"] ?? "/usr/bin/python3"
  }
  static var script: String { devScripts.map { $0 + "/make_reader.py" } ?? (bundled ? resources + "/scripts/make_reader.py" : "") }
  /// Developer mode, this Mac only: `defaults write <bundle id> devScripts <repo folder>` runs the worker scripts from the
  /// repository (the bundled Python stays); OKUMA_DEV_SCRIPTS overrides it in tests. A folder without make_reader.py is ignored.
  static var devScripts: String? {
    guard let d = ProcessInfo.processInfo.environment["OKUMA_DEV_SCRIPTS"] ?? UserDefaults.standard.string(forKey: "devScripts"), !d.isEmpty else { return nil }
    let dir = (d as NSString).expandingTildeInPath
    if FileManager.default.fileExists(atPath: dir + "/make_reader.py") { return dir }
    Logger(subsystem: appID, category: "paths").warning("devScripts ignored, no make_reader.py in \(dir, privacy: .public)")
    return nil
  }
  /// The icerik-cikarma skill's ocr tool: the app's copy, else the skill on this Mac
  static var ocr: String {
    let b = resources + "/scripts/bin/ocr"
    return FileManager.default.isExecutableFile(atPath: b) ? b : NSHomeDirectory() + "/.agent-skills/icerik-cikarma/scripts/ocr"
  }
  /// The worker's log (app_paths.py LOG): outside the app when the script is inside it, else next to the script
  static func log(script: String) -> String {
    script.contains(".app/Contents/Resources/") ? NSHomeDirectory() + "/Library/Logs/\(appID)/gunluk.tsv"
      : (script as NSString).deletingLastPathComponent + "/gunluk.tsv"
  }
}

extension AppPaths {
  /// Moves the first version's folders (old bundle id) to the new ones, once: settings.json and tools/ in Application
  /// Support, the caches (translations, Python download, voice list) and the log. An item that is already in the new
  /// folder stays; what is left of the old folder goes to the Trash.
  static func migrate(home: String) {
    let fm = FileManager.default
    for base in ["Library/Application Support", "Library/Caches", "Library/Logs"] {
      let old = URL(fileURLWithPath: home).appendingPathComponent(base).appendingPathComponent(oldID)
      let new = URL(fileURLWithPath: home).appendingPathComponent(base).appendingPathComponent(appID)
      guard fm.fileExists(atPath: old.path) else { continue }
      if !fm.fileExists(atPath: new.path) { try? fm.moveItem(at: old, to: new); continue }
      for item in (try? fm.contentsOfDirectory(atPath: old.path)) ?? [] where !fm.fileExists(atPath: new.appendingPathComponent(item).path) {
        try? fm.moveItem(at: old.appendingPathComponent(item), to: new.appendingPathComponent(item))
      }
      try? fm.trashItem(at: old, resultingItemURL: nil)
    }
  }
}
