// Store.swift - settings.json (shared with the worker and the quick actions), Keychain, localisation helper.
import Foundation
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
  var engine = "groq"
  var audio = "none"          // none | mac | microsoft
  var terms = false
  var output = "source"       // source | downloads | <absolute folder>
  var punctuate: Bool?        // YouTube automatic captions: fix punctuation first (nil = yes)
  var pictureText: Bool?      // PDF: read text in pictures on pages with text (nil = yes)
  var audioOff: [String]?     // languages without recorded audio (nil = every language gets audio)
}

/// settings.json in ~/Library/Application Support/com.myilm.okumadosyasi/. Unknown keys are kept (written by newer
/// versions or by the worker); every write is atomic (temporary file + rename).
final class Store: ObservableObject {
  static let shared = Store()
  let url: URL
  private var raw: [String: Any] = [:]

  @Published var last = Choices()
  @Published var defaults = Choices()
  @Published var targetOrder = ["de", "tr"]        // default target: 1st, or 2nd when the source is the 1st
  @Published var fallback = ["apple"]
  @Published var claudeHost = "giesing"            // "" = this Mac
  @Published var groqModel = "openai/gpt-oss-120b"
  @Published var openAfter = "browser"             // browser | finder | none
  @Published var recentFolders: [String] = []
  @Published var skippedComponents: [String] = []   // shown as "Skipped"; still asked again when a job needs one
  @Published var componentsShown = false             // the Components sheet opens once, on the first launch
  @Published var useAsDefault = false               // "Use as default for the shortcuts" stays on between launches
  @Published var macVoices: [String: String] = [:]     // lang -> Mac voice ("" or missing = Auto)
  @Published var msVoices: [String: String] = [:]      // lang -> Microsoft voice ("" or missing = Auto)
  @Published var workerPython = AppPaths.python
  @Published var workerScript = AppPaths.script
  @Published var groqKeychainService = "Dosya-Adlandirma-Groq"

  init() {
    let dir = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
      .appendingPathComponent("com.myilm.okumadosyasi")
    try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
    // OKUMA_SETTINGS: tests and the off-screen renderer use their own file, never the user's settings
    url = ProcessInfo.processInfo.environment["OKUMA_SETTINGS"].map { URL(fileURLWithPath: $0) } ?? dir.appendingPathComponent("settings.json")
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
    let g = raw["general"] as? [String: Any] ?? [:]
    targetOrder = g["targetOrder"] as? [String] ?? targetOrder
    fallback = g["fallback"] as? [String] ?? fallback
    claudeHost = g["claudeHost"] as? String ?? claudeHost
    groqModel = g["groqModel"] as? String ?? groqModel
    openAfter = g["openAfter"] as? String ?? openAfter
    recentFolders = g["recentFolders"] as? [String] ?? []
    skippedComponents = g["skippedComponents"] as? [String] ?? []
    componentsShown = g["componentsShown"] as? Bool ?? false
    useAsDefault = g["useAsDefault"] as? Bool ?? false
    macVoices = g["macVoices"] as? [String: String] ?? [:]
    msVoices = g["msVoices"] as? [String: String] ?? [:]
    // a saved path counts only when it was set in Settings (not a default) and still exists
    if let p = g["workerPython"] as? String, p != AppPaths.devPython, FileManager.default.fileExists(atPath: p) { workerPython = p }
    if let p = g["workerScript"] as? String, p != AppPaths.devScript, FileManager.default.fileExists(atPath: p) { workerScript = p }
    groqKeychainService = g["groqKeychainService"] as? String ?? groqKeychainService
  }

  func save() {
    raw["version"] = 1
    raw["last"] = encode(last)
    raw["default"] = encode(defaults)
    var g = raw["general"] as? [String: Any] ?? [:]
    g["targetOrder"] = targetOrder; g["fallback"] = fallback; g["claudeHost"] = claudeHost; g["groqModel"] = groqModel
    g["openAfter"] = openAfter; g["recentFolders"] = recentFolders
    g["skippedComponents"] = skippedComponents; g["componentsShown"] = componentsShown; g["useAsDefault"] = useAsDefault
    g["macVoices"] = macVoices; g["msVoices"] = msVoices; g.removeValue(forKey: "voices")
    g["workerPython"] = workerPython == AppPaths.python ? nil : workerPython
    g["workerScript"] = workerScript == AppPaths.script ? nil : workerScript
    g["groqKeychainService"] = groqKeychainService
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
  static func hasKey(service: String) -> Bool {
    let q: [String: Any] = [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: service,
                            kSecReturnAttributes as String: true, kSecMatchLimit as String: kSecMatchLimitOne]
    return SecItemCopyMatching(q as CFDictionary, nil) == errSecSuccess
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
/// build_app.sh) when it carries them, else the development layout on this Mac. A path set in Settings overrides both.
enum AppPaths {
  static let resources = Bundle.main.resourcePath ?? ""
  static let devPython = NSHomeDirectory() + "/Agent-Works/00_Ortak/python3"
  static let devScript = NSHomeDirectory() + "/Agent-Works/41_Okuma-Dosyasi-Hizli-Islem/make_reader.py"
  static var bundled: Bool {
    FileManager.default.isExecutableFile(atPath: resources + "/python/bin/python3")
      && FileManager.default.fileExists(atPath: resources + "/scripts/make_reader.py")
  }
  static var python: String { bundled ? resources + "/python/bin/python3" : devPython }
  static var script: String { bundled ? resources + "/scripts/make_reader.py" : devScript }
  /// The icerik-cikarma skill's ocr tool: the app's copy, else the skill on this Mac
  static var ocr: String {
    let b = resources + "/scripts/bin/ocr"
    return FileManager.default.isExecutableFile(atPath: b) ? b : NSHomeDirectory() + "/.agent-skills/icerik-cikarma/scripts/ocr"
  }
  /// The worker's log (app_paths.py LOG): outside the app when the script is inside it, else next to the script
  static func log(script: String) -> String {
    script.contains(".app/Contents/Resources/") ? NSHomeDirectory() + "/Library/Logs/com.myilm.okumadosyasi/gunluk.tsv"
      : (script as NSString).deletingLastPathComponent + "/gunluk.tsv"
  }
}
