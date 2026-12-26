// Store.swift - settings.json (shared with the worker and the quick actions), Keychain, localisation helper.
import Foundation
import os
import Security

func L(_ key: String) -> String { NSLocalizedString(key, bundle: UILang.shared.bundle, comment: "") }
func LF(_ key: String, _ args: CVarArg...) -> String { String(format: NSLocalizedString(key, bundle: UILang.shared.bundle, comment: ""), arguments: args) }

/// The interface language chosen in Settings > General, applied at once: L() reads that language's strings and the
/// window, Settings and the app's own menu commands are drawn again (their .id is the version). The menu items macOS
/// itself adds (About, Hide, Quit, Services, Edit and Window menus) keep the language the app started with until a restart.
final class UILang: ObservableObject {
  static let shared = UILang()
  @Published private(set) var version = 0
  @Published private(set) var needsRestart = false
  private(set) var bundle = Bundle.main
  private(set) var current: String?              // nil: as the app started (Bundle.main's language)
  /// "system", "en", "de" or "tr"
  func set(_ v: String) {
    if v == "system" { UserDefaults.standard.removeObject(forKey: "AppleLanguages") }   // the Mac's language (en, de, tr; else English)
    else { UserDefaults.standard.set([v], forKey: "AppleLanguages") }
    let lang = v == "system" ? (Bundle.preferredLocalizations(from: Bundle.main.localizations, forPreferences: Locale.preferredLanguages).first ?? "en") : v
    bundle = Bundle.main.path(forResource: lang, ofType: "lproj").flatMap { Bundle(path: $0) } ?? Bundle.main
    current = String(lang.prefix(2)); needsRestart = true; version += 1
  }
}

/// The languages the user works with (Settings > Languages): the window's language chips, the voices, the language packs
var allLangs: [String] { Store.shared.languages }
/// A language's name in the interface language (languages.json)
func langName(_ code: String) -> String {
  let ui = String((Bundle.main.preferredLocalizations.first ?? "en").prefix(2))
  let n = LanguageTable.info(code)?.name
  return n?[ui] ?? n?["en"] ?? code
}

/// One language a reading file can have (the bilingual-reader skill's languages.json, shared with the worker and the page)
struct LanguageInfo: Decodable, Equatable {
  let code: String
  let locale: String
  let name: [String: String]
  let native: String
  let script: String
}

extension AppPaths {
  /// The bilingual-reader skill's scripts the worker uses (inside the app, the developer folder's vendor/, the skill)
  static var readerDir: String {
    var dirs = [resources + "/scripts/bilingual-reader/scripts"]
    if let d = devScripts { dirs.insert(d + "/vendor/bilingual-reader/scripts", at: 0) }
    if let r = ProcessInfo.processInfo.environment["OKUMA_READER"] { dirs.insert(r, at: 0) }
    dirs.append(NSHomeDirectory() + "/.agent-skills/bilingual-reader/scripts")
    return dirs.first { FileManager.default.fileExists(atPath: $0 + "/build_reader.py") } ?? dirs[0]
  }
}

enum LanguageTable {
  /// Every language, in the table's order. Found next to the worker's scripts (inside the app, the developer folder's
  /// vendor/, the skill on this Mac); the six of the first versions if none is found.
  static let all: [LanguageInfo] = {
    var dirs = [AppPaths.resources + "/scripts/bilingual-reader/scripts"]
    if let d = AppPaths.devScripts { dirs.append(d + "/vendor/bilingual-reader/scripts") }
    if let r = ProcessInfo.processInfo.environment["OKUMA_READER"] { dirs.insert(r, at: 0) }
    dirs.append(NSHomeDirectory() + "/.agent-skills/bilingual-reader/scripts")
    for d in dirs {
      if let data = FileManager.default.contents(atPath: d + "/languages.json"),
         let a = try? JSONDecoder().decode([LanguageInfo].self, from: data), !a.isEmpty { return a }
    }
    let six: [(String, String, String, String, String)] = [("de", "German", "Deutsch", "Almanca", "Deutsch"), ("tr", "Turkish", "Türkisch", "Türkçe", "Türkçe"),
      ("en", "English", "Englisch", "İngilizce", "English"), ("es", "Spanish", "Spanisch", "İspanyolca", "Español"),
      ("nl", "Dutch", "Niederländisch", "Hollandaca", "Nederlands"), ("ar", "Arabic", "Arabisch", "Arapça", "العربية")]
    return six.map { LanguageInfo(code: $0.0, locale: $0.0, name: ["en": $0.1, "de": $0.2, "tr": $0.3], native: $0.4, script: $0.0 == "ar" ? "Arab" : "Latn") }
  }()
  static func info(_ code: String) -> LanguageInfo? { all.first { $0.code == code } }
}

/// Choices for one reading file. Stored as "last" (every start) and "default" (used by ⌃⌥⇧R / ⌃⌥⇧T).
struct Choices: Codable, Equatable {
  var targets: [String] = []      // empty = a reading page of the source only (no translation)
  var engine = "api:groq"        // api:<provider> (OpenAI-compatible API: Groq, Gemini …) | claude | codex | apple
  var audio = "none"          // none | mac | microsoft
  var terms = false
  var output = "brfiles"      // brfiles (~/Downloads/00 BR Files) | source | downloads | <absolute folder>
  var punctuate: Bool?        // YouTube automatic captions: fix punctuation first (nil = yes)
  var pictureText: Bool?      // PDF: read text in pictures on pages with text (nil = yes)
  var audioOff: [String]?     // languages without recorded audio (nil = every language gets audio)
  var level: String?          // A1 … C2, conv (everyday spoken language); nil or "" = none (--level)
  var levelMode: String?      // translate (the translation at the level) | simplify (the source rewritten, then translated)
}

/// Language levels (translate_engines.py LEVELS): CEFR A1–C2 and everyday spoken language
let levelCodes = ["A1", "A2", "B1", "B2", "C1", "C2", "conv"]
/// A min–max pair as stored or read from a page ([10, 15]); nil when it is not one
func validRange(_ v: Any?) -> [Int]? {
  guard let a = v as? [Any], a.count == 2, let x = (a[0] as? NSNumber)?.intValue, let y = (a[1] as? NSNumber)?.intValue,
        min(x, y) >= 0, max(x, y) <= 1000 else { return nil }
  return [min(x, y), max(x, y)]                  // a reversed pair (saved before the field swapped it) is the same range
}
let wordLevelCodes = ["A2", "B1", "B2", "C1", "C2"]   // Settings > Translation > Word level (word_meanings.WORD_LEVELS)
func levelName(_ c: String) -> String { c == "conv" ? L("Conversational") : c }

/// settings.json in ~/Library/Application Support/<bundle id>/. Unknown keys are kept (written by newer
/// versions or by the worker); every write is atomic (temporary file + rename).
final class Store: ObservableObject {
  static let shared = Store()
  let url: URL
  private var raw: [String: Any] = [:]

  @Published var last = Choices()
  @Published var defaults = Choices()
  @Published var fallback = ["api:groq", "apple"]  // the switched-on engines of engineOrder, in its order: the first translates, the others take over
  @Published var engineOrder = ["api:groq"] + Store.cliEngines      // Settings > Translation: every engine, dragged into the wanted order
  static let cliEngines = ["claude", "codex", "apple"]   // the engines besides the API providers (api:<provider>)
  @Published var claudeHost = ""                   // "" = this Mac; else an SSH host with Claude Code
  @Published var codexHost = ""                    // "" = this Mac; else an SSH host with the Codex CLI
  @Published var apiPreset = "groq"                // provider of the OpenAI-compatible engine (api_presets.json)
  @Published var apiModels: [String: String] = [:] // provider -> model ("" or missing = the preset's)
  @Published var apiURLs: [String: String] = [:]   // provider -> base URL ("" or missing = the preset's)
  @Published var recentFolders: [String] = []
  @Published var languages = Store.defaultLanguages  // Settings > Languages: the languages to choose from, in this order
  static let defaultLanguages = ["en", "de", "tr", "ar"]
  @Published var outputLayout = "file"               // Settings > General > Output: "file" (.html only) or "folder"
  @Published var hotkeyKey = "^~$t"                  // the key of "selected text in every app" (Carbon hotkey), Change…
  @Published var editIn = "app"                      // Edit Text…: "app" (the editor in Bilingual Reader) or "external" (.md app)
  @Published var palettes: [Palette] = []           // Settings > Reading Page: the colour palettes besides Original, in list order
  @Published var paletteID = Palette.defaultID       // the selected palette: its colours go into new reading pages
  @Published var showMarks = true                   // Settings > General: marks besides colours (✓ on chosen chips)
  @Published var recentFiles: [RecentFile] = []      // the last reading files made (the main window lists them)
  @Published var skippedComponents: [String] = []   // shown as "Skipped"; still asked again when a job needs one
  @Published var componentsShown = false             // the Components sheet opens once, on the first launch
  @Published var globalHotkey = false             // ⌃⌥⇧T in every app (SelectionHotKey): menu-bar icon, login item
  @Published var checkBreaks = true               // Join split sentences: the engines check paragraph breaks inside a sentence (boundaries.py)
  @Published var sourceInfo = "none"              // Settings > General > Source details: none | top | end (--source-info)
  @Published var wordMeanings = false              // the AI engine writes the meanings of the important words (--word-meanings)
  @Published var abbreviations = true              // Show meanings of selected words in the text: abbreviations a reader may not know (--word-kinds abbr)
  @Published var wordsOn = true                    // Show meanings of selected words in the text: words (--word-kinds word)
  @Published var termsOn = true                    // Show meanings of selected words in the text: technical terms, in a technical text (--word-kinds term)
  @Published var wordTextLangs: [String] = []      // Show meanings for texts in: the text languages marked, "src" the source; [] the source only (--word-text-langs)
  @Published var wordLevel = "B1"                  // the word meanings' level: words at it or above (--word-level), not the translation's
  @Published var wordLang = ""                     // Explanation language: "" the first translation language, else codes in order, "tr" or "tr,en" (--word-lang)
  @Published var wordRange = [20, 30]              // Settings > Words and the window: words per 1000 words, min and max (--word-range)
  @Published var termRange = [10, 15]              // technical terms per 1000 words, min and max (--term-range)
  @Published var wordCandidates = 0                // ranked word candidates per 1000 words; never below the range's maximum (--word-candidates)
  @Published var termCandidates = 0                // the same for technical terms (--term-candidates)
  /// The candidates the engine writes: the reader's number, never below the range's maximum
  var wordCands: Int { max(wordRange[1], wordCandidates) }
  var termCands: Int { max(termRange[1], termCandidates) }
  @Published var structure = false                 // Show the Original's Structure: the translation and the meanings (--structure)
  @Published var wordShow = "hover"                // Show Meaning on the page: hover, alt (hover with ⌥), dblclick (--word-show)
  @Published var wordPos = "auto"                  // Word box position on the page: auto, below, above (--word-pos)
  @Published var textType = "auto"                 // Text Type: auto (the AI engine decides), technical, general (--text-type)
  @Published var wordLists: [String: String] = [:] // language -> the word list (Markdown) cards from reading pages go into
  @Published var cleanWeb = false                 // an engine names the parts of a web page that are not the article (--clean-web)
  @Published var checkWhileMaking = false         // a second engine checks every new translation (--check-with)
  @Published var checkEngine = ""                 // the checker; "" = the first engine with a free prompt after the translator
  var palettesSeen: [String] = []                 // the shipped palettes already offered (a later version adds its new ones once)

  /// The default output folder: ~/Downloads/00 BR Files (the user, 19.12.2026)
  static let brFolderName = "00 BR Files"
  static var brFolder: String {     // OKUMA_BR_FOLDER: tests (no folder in the real Downloads)
    ProcessInfo.processInfo.environment["OKUMA_BR_FOLDER"]
      ?? FileManager.default.urls(for: .downloadsDirectory, in: .userDomainMask)[0].appendingPathComponent(brFolderName).path
  }
  /// The folder for a job: created when missing (the worker writes into it)
  static func makeBRFolder() -> String {
    try? FileManager.default.createDirectory(atPath: brFolder, withIntermediateDirectories: true); return brFolder
  }
  /// The first launch of a version (a new install or an update) creates the folder when it is missing; a folder the user
  /// deleted is not made again at every launch (the Output menu, or a job that writes there, makes it)
  func makeBRFolderOncePerVersion() {
    let v = (Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? "dev") + "-" + (Bundle.main.infoDictionary?["CFBundleVersion"] as? String ?? "")
    var g = raw["general"] as? [String: Any] ?? [:]
    if g["brFolderVersion"] as? String == v { return }
    _ = Store.makeBRFolder()
    g["brFolderVersion"] = v; raw["general"] = g; save()
  }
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

    let g = raw["general"] as? [String: Any] ?? [:]
    fallback = g["fallback"] as? [String] ?? fallback
    claudeHost = g["claudeHost"] as? String ?? claudeHost
    codexHost = g["codexHost"] as? String ?? codexHost
    apiPreset = g["apiPreset"] as? String ?? apiPreset
    // One API slot became one engine per provider: "openai" (and the older "groq") is the provider that was chosen
    let api = "api:" + apiPreset, up = { (e: String) in e == "openai" || e == "groq" ? api : e }
    last.engine = up(last.engine); defaults.engine = up(defaults.engine)
    var order: [String] = []
    for e in (g["engineOrder"] as? [String] ?? []).map(up) + [api] + Store.cliEngines
      where (e.hasPrefix("api:") || Store.cliEngines.contains(e)) && !order.contains(e) { order.append(e) }
    engineOrder = order
    fallback = engineOrder.filter { fallback.map(up).contains($0) }
    // the engine chosen in the window was not in the list of switched-on engines: it joins it, first
    if g["chainHasFirst"] as? Bool != true && !fallback.contains(last.engine) && engineOrder.contains(last.engine) {
      engineOrder = [last.engine] + engineOrder.filter { $0 != last.engine }
      fallback = engineOrder.filter { $0 == last.engine || fallback.contains($0) }
    }
    apiModels = g["apiModels"] as? [String: String] ?? [:]
    apiURLs = g["apiURLs"] as? [String: String] ?? [:]
    if apiModels["groq"] == nil, let m = g["groqModel"] as? String, m != "openai/gpt-oss-120b", !m.isEmpty { apiModels["groq"] = m }
    recentFolders = g["recentFolders"] as? [String] ?? []
    // the language list; before it existed, every language of the first versions was offered: the ones in use stay
    let known = Set(LanguageTable.all.map(\.code))
    if let l = g["languages"] as? [String], !l.isEmpty {
      languages = l.filter { known.contains($0) }
      if languages == ["en", "de", "tr"] { languages.append("ar") }   // the earlier default list, never changed: Arabic joins it
    } else { languages = Store.defaultLanguages + ["es", "nl"].filter { (last.targets + defaults.targets).contains($0) } }
    if languages.isEmpty { languages = Store.defaultLanguages }
    outputLayout = g["outputLayout"] as? String == "folder" ? "folder" : "file"
    hotkeyKey = (g["hotkeyKey"] as? String).flatMap { $0.isEmpty ? nil : $0 } ?? "^~$t"
    editIn = g["editIn"] as? String == "external" ? "external" : "app"
    recentFiles = (g["recentFiles"] as? [[String: Any]] ?? []).compactMap(RecentFile.init)
    loadPalettes(g)
    showMarks = g["showMarks"] as? Bool ?? true
    skippedComponents = g["skippedComponents"] as? [String] ?? []
    componentsShown = g["componentsShown"] as? Bool ?? false
    globalHotkey = g["globalHotkey"] as? Bool ?? false
    // Join split sentences is on by default (the user, 19.12.2026); a setting saved before that (always false) is switched on once
    checkBreaks = g["checkBreaksOn"] == nil ? true : g["checkBreaks"] as? Bool ?? true
    sourceInfo = ["top", "end"].contains(g["sourceInfo"] as? String ?? "") ? g["sourceInfo"] as! String : "none"
    cleanWeb = g["cleanWeb"] as? Bool ?? false
    wordLists = g["wordLists"] as? [String: String] ?? [:]
    wordMeanings = g["wordMeanings"] as? Bool ?? false
    abbreviations = g["abbreviations"] as? Bool ?? true
    wordsOn = g["wordsOn"] as? Bool ?? true; termsOn = g["termsOn"] as? Bool ?? true
    wordTextLangs = (g["wordTextLangs"] as? [String] ?? []).filter { $0 == "src" || $0.range(of: "^[a-z]{2,3}$", options: .regularExpression) != nil }
    wordLevel = wordLevelCodes.contains(g["wordLevel"] as? String ?? "") ? g["wordLevel"] as! String : "B1"
    wordLang = g["wordLang"] as? String ?? ""
    wordPos = ["auto", "below", "above"].contains(g["wordPos"] as? String ?? "") ? g["wordPos"] as! String : "auto"
    wordShow = ["hover", "alt", "dblclick"].contains(g["wordShow"] as? String ?? "") ? g["wordShow"] as! String : "hover"
    // per 1000 words (rangeUnit); numbers saved per file before are not carried over
    let per1000 = g["rangeUnit"] as? String == "per1000"
    wordRange = (per1000 ? validRange(g["wordRange"]) : nil) ?? [20, 30]; termRange = (per1000 ? validRange(g["termRange"]) : nil) ?? [10, 15]
    structure = g["structure"] as? Bool ?? false
    wordCandidates = g["wordCandidates"] as? Int ?? 0; termCandidates = g["termCandidates"] as? Int ?? 0
    textType = ["auto", "technical", "general"].contains(g["textType"] as? String ?? "") ? g["textType"] as! String : "auto"
    checkWhileMaking = g["checkWhileMaking"] as? Bool ?? false
    checkEngine = g["checkEngine"] as? String ?? ""
    macVoices = g["macVoices"] as? [String: String] ?? [:]
    msVoices = g["msVoices"] as? [String: String] ?? [:]
    // a saved path counts only when it was set in Settings (not a default) and still exists
    if let p = g["workerPython"] as? String, p != AppPaths.python, FileManager.default.fileExists(atPath: p) { workerPython = p }
    if let p = g["workerScript"] as? String, p != AppPaths.script, FileManager.default.fileExists(atPath: p) { workerScript = p }
  }

  /// Settings > General > Reset All Settings…: every choice back to its default. What the user made or set up stays:
  /// palettes, the recent files and folders, the API providers' addresses and models (their keys are in the Keychain),
  /// installed components and the shortcut keys (they are registered with macOS).
  func resetAll() {
    let keep: Set<String> = ["palettes", "palette", "palettesSeen", "recentFiles", "recentFolders", "apiModels", "apiURLs", "apiPreset", "wordLists",
                             "componentsShown", "brFolderVersion", "checkBreaksOn", "chainHasFirst", "globalHotkey", "hotkeyKey",
                             "workerPython", "workerScript"]
    let g = (raw["general"] as? [String: Any] ?? [:]).filter { keep.contains($0.key) }
    var fresh: [String: Any] = ["version": 1, "general": g]
    for (k, v) in raw where !["last", "default", "general", "version"].contains(k) { fresh[k] = v }
    if let d = try? JSONSerialization.data(withJSONObject: fresh, options: [.prettyPrinted, .sortedKeys]) { try? d.write(to: url, options: .atomic) }
    last = Choices(); defaults = Choices()
    load(); save()
  }

  func save() {
    raw["version"] = 1
    raw["last"] = encode(last)
    raw["default"] = encode(defaults)
    var g = raw["general"] as? [String: Any] ?? [:]
    g.removeValue(forKey: "targetOrder")              // an invented default target is gone: no target = source only
    g["fallback"] = fallback; g["chainHasFirst"] = true; g["engineOrder"] = engineOrder; g["claudeHost"] = claudeHost; g["codexHost"] = codexHost
    g["apiPreset"] = apiPreset; g["apiModels"] = apiModels; g["apiURLs"] = apiURLs
    g.removeValue(forKey: "groqModel"); g.removeValue(forKey: "groqKeychainService")
    g.removeValue(forKey: "openAfter")                // a window or panel always shows the result: no automatic opening
    g["recentFolders"] = recentFolders
    g["languages"] = languages; g["outputLayout"] = outputLayout; g["hotkeyKey"] = hotkeyKey; g["editIn"] = editIn
    g["recentFiles"] = recentFiles.map(\.dict)
    g["palettes"] = (try? JSONSerialization.jsonObject(with: JSONEncoder().encode(palettes))) ?? []
    g["palette"] = paletteID
    g.removeValue(forKey: "pageColors"); g.removeValue(forKey: "pageColorsMine")   // became palettes (loadPalettes)
    g["showMarks"] = showMarks
    g["skippedComponents"] = skippedComponents; g["componentsShown"] = componentsShown; g.removeValue(forKey: "useAsDefault"); g["globalHotkey"] = globalHotkey
    g["checkBreaks"] = checkBreaks; g["checkBreaksOn"] = true; g["sourceInfo"] = sourceInfo
    g["wordLists"] = wordLists; g["wordMeanings"] = wordMeanings; g["abbreviations"] = abbreviations; g["wordsOn"] = wordsOn; g["termsOn"] = termsOn; g["wordTextLangs"] = wordTextLangs; g["wordLevel"] = wordLevel; g["wordLang"] = wordLang; g["wordShow"] = wordShow; g["wordPos"] = wordPos; g["wordRange"] = wordRange; g["termRange"] = termRange; g["rangeUnit"] = "per1000"; g["wordCandidates"] = wordCandidates; g["termCandidates"] = termCandidates; g["structure"] = structure; g["textType"] = textType; g["cleanWeb"] = cleanWeb; g["checkWhileMaking"] = checkWhileMaking; g["checkEngine"] = checkEngine; g["palettesSeen"] = palettesSeen
    g["macVoices"] = macVoices; g["msVoices"] = msVoices; g.removeValue(forKey: "voices")
    g["workerPython"] = workerPython == AppPaths.python ? nil : workerPython
    g["workerScript"] = workerScript == AppPaths.script ? nil : workerScript
    raw["general"] = g
    guard let d = try? JSONSerialization.data(withJSONObject: raw, options: [.prettyPrinted, .sortedKeys]) else { return }
    let tmp = url.deletingLastPathComponent().appendingPathComponent(".settings.\(getpid()).tmp")
    if (try? d.write(to: tmp)) != nil { _ = try? FileManager.default.replaceItemAt(url, withItemAt: tmp) }
    if !FileManager.default.fileExists(atPath: url.path) { try? FileManager.default.moveItem(at: tmp, to: url) }
  }

  // MARK: Colour palettes (Settings > Reading Page, ÖNERİ-290)

  /// Original first (locked), then the others in list order
  var allPalettes: [Palette] { [Palette.original] + palettes }
  var selectedPalette: Palette { allPalettes.first { $0.id == paletteID } ?? .original }
  /// The colours of new reading pages: the selected palette's. A change is saved in it at once; a change to Original goes into
  /// a new copy ("Original copy"), which becomes the selected palette, and Original stays as it is.
  var pageColors: PageColors {
    get { selectedPalette.colors }
    set {
      guard newValue != selectedPalette.colors else { return }
      if let i = palettes.firstIndex(where: { $0.id == paletteID }) { palettes[i].colors = newValue }
      else { let c = Palette(id: UUID().uuidString, name: copyName(selectedPalette.title), colors: newValue); palettes.append(c); paletteID = c.id }
      save()
    }
  }
  /// The palettes for the reading file (--palettes): every palette besides Original, which every page has on its own
  var palettesArgument: String {
    guard !palettes.isEmpty, let d = try? JSONSerialization.data(withJSONObject: palettes.map(\.page), options: .sortedKeys) else { return "" }
    return String(decoding: d, as: UTF8.self)
  }
  /// A name no other palette has: "Pastel copy", "Pastel copy 2" … (Finder)
  func uniqueName(_ base: String, except id: String? = nil) -> String {
    let used = Set(allPalettes.filter { $0.id != id }.map(\.title))
    if !used.contains(base) { return base }
    var n = 2; while used.contains("\(base) \(n)") { n += 1 }
    return "\(base) \(n)"
  }
  /// The name of a copy: "Pastel copy"; a copy of "Pastel copy" is "Pastel copy 2" (Finder)
  func copyName(_ name: String) -> String {
    let suffix = LF("%@ copy", ""), base = name.replacingOccurrences(of: #" [0-9]+$"#, with: "", options: .regularExpression)
    return uniqueName(base.hasSuffix(suffix) && base.count > suffix.count ? base : name + suffix)
  }
  func selectPalette(_ id: String) { guard allPalettes.contains(where: { $0.id == id }) else { return }; paletteID = id; save() }
  /// + and Duplicate Palette: a copy of the palette right after it, selected
  @discardableResult func duplicatePalette(_ id: String) -> Palette? {
    guard let p = allPalettes.first(where: { $0.id == id }) else { return nil }
    let c = Palette(id: UUID().uuidString, name: copyName(p.title), colors: p.colors)
    palettes.insert(c, at: (palettes.firstIndex { $0.id == id }).map { $0 + 1 } ?? 0)
    paletteID = c.id; save(); return c
  }
  /// − (after asking): the next palette in the list is selected when the removed one was
  func removePalette(_ id: String) {
    guard let i = palettes.firstIndex(where: { $0.id == id }) else { return }
    palettes.remove(at: i)
    if paletteID == id { paletteID = (palettes.indices.contains(i) ? palettes[i] : palettes.last ?? .original).id }
    save()
  }
  /// Rename in place: false when the name is empty or another palette has it
  func renamePalette(_ id: String, to name: String) -> Bool {
    let n = name.trimmingCharacters(in: .whitespacesAndNewlines)
    guard !n.isEmpty, let i = palettes.firstIndex(where: { $0.id == id }) else { return false }
    if n == palettes[i].title { return true }
    if allPalettes.contains(where: { $0.id != id && $0.title == n }) { return false }
    palettes[i].name = n; save(); return true
  }
  /// The palettes of settings.json; the first time the shipped ones, and the colours of earlier versions become palettes:
  /// Save as My Defaults ("pageColorsMine") and the colours in use ("pageColors", then selected)
  private func loadPalettes(_ g: [String: Any]) {
    let dec = { (v: Any?) -> PageColors? in
      guard let v, let d = try? JSONSerialization.data(withJSONObject: v), var c = try? JSONDecoder().decode(PageColors.self, from: d) else { return nil }
      if c.light.count != 12 { c.light = PageColors.defaultLight }
      if c.dark.count != 12 { c.dark = PageColors.defaultDark }
      return c
    }
    if let a = g["palettes"], let d = try? JSONSerialization.data(withJSONObject: a), let p = try? JSONDecoder().decode([Palette].self, from: d) {
      palettes = p.filter { !$0.locked && $0.colors.light.count == 12 && $0.colors.dark.count == 12 }
      // a palette shipped by a later version (Bright) joins the user's list once, after the last shipped one; one the
      // user removed stays removed. Settings from before "palettesSeen": Pastel, High Contrast and Warm were offered.
      let seen = g["palettesSeen"] as? [String] ?? ["pastel", "highContrast", "warm"]
      for n in Palette.shipped where !seen.contains(n.id) && !palettes.contains(where: { $0.id == n.id }) {
        let after = palettes.lastIndex { p in Palette.shipped.contains { $0.id == p.id } }
        palettes.insert(n, at: after.map { $0 + 1 } ?? palettes.count)
      }
    } else {
      palettes = Palette.shipped
      var mineID: String?
      if let mine = dec(g["pageColorsMine"]), mine != PageColors() {
        let p = Palette(id: UUID().uuidString, name: uniqueName(L("My Default Colors")), colors: mine); palettes.append(p); mineID = p.id
      }
      if let cur = dec(g["pageColors"]), cur != PageColors() {
        if let m = palettes.first(where: { $0.colors == cur }) { paletteID = m.id }
        else { let p = Palette(id: UUID().uuidString, name: uniqueName(L("My Colors")), colors: cur); palettes.append(p); paletteID = p.id }
      } else if mineID == nil { paletteID = Palette.defaultID }
    }
    if let id = g["palette"] as? String, allPalettes.contains(where: { $0.id == id }) { paletteID = id }
    if !allPalettes.contains(where: { $0.id == paletteID }) { paletteID = allPalettes.contains(where: { $0.id == Palette.defaultID }) ? Palette.defaultID : Palette.originalID }
    palettesSeen = Palette.shipped.map(\.id)
  }

  /// A finished job's reading files go to the top of the recent list (10 at most, each file once)
  func addRecent(_ results: [FileResult], now: Date = Date()) {
    guard !results.isEmpty else { return }
    for r in results.reversed() {
      recentFiles.removeAll { $0.html == r.html }
      recentFiles.insert(RecentFile(html: r.html, title: RecentFile.title(of: r.html), langs: r.langs, date: now), at: 0)
    }
    recentFiles = Array(recentFiles.prefix(10)); save()
  }
  /// The recent reading files whose file is still there (one that was moved or deleted drops out)
  var existingRecent: [RecentFile] { recentFiles.filter { FileManager.default.fileExists(atPath: $0.html) } }

  /// A dragged row dropped on another one takes its place (Settings > Translation, Settings > Languages)
  func moveEngine(_ e: String, to target: String) {
    engineOrder = Store.move(e, to: target, in: engineOrder)
    fallback = engineOrder.filter { fallback.contains($0) }; save()
  }
  func moveLanguage(_ l: String, to target: String) { languages = Store.move(l, to: target, in: languages); save() }
  static func move(_ x: String, to target: String, in list: [String]) -> [String] {
    guard x != target, let from = list.firstIndex(of: x), let to = list.firstIndex(of: target) else { return list }
    var l = list; l.remove(at: from); l.insert(x, at: to); return l
  }

  func rememberFolder(_ path: String) {
    recentFolders.removeAll { $0 == path }
    recentFolders.insert(path, at: 0)
    recentFolders = Array(recentFolders.prefix(3))
  }
}

enum Keychain {
  /// Keys another tool of the user (File Namer) keeps: read when the app's own entry is missing; the worker copies such a
  /// key once into the app's entry (translate_engines.py LEGACY)
  static let legacy = ["bilingual-reader-groq": "Dosya-Adlandirma-Groq", "bilingual-reader-gemini": "Dosya-Adlandirma-Gemini"]
  static func hasKey(service: String) -> Bool {
    let found = { (s: String) -> Bool in
      let q: [String: Any] = [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: s,
                              kSecReturnAttributes as String: true, kSecMatchLimit as String: kSecMatchLimitOne]
      return SecItemCopyMatching(q as CFDictionary, nil) == errSecSuccess
    }
    return found(service) || legacy[service].map(found) == true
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

/// A reading file in the main window's recent list: its page, title, languages and when it was made
struct RecentFile: Identifiable, Equatable {
  var id: String { html }
  let html: String
  let title: String
  let langs: [String]
  let date: Date
  init(html: String, title: String, langs: [String], date: Date) { self.html = html; self.title = title; self.langs = langs; self.date = date }
  init?(_ d: [String: Any]) {
    guard let h = d["html"] as? String else { return nil }
    html = h; title = d["title"] as? String ?? (h as NSString).lastPathComponent
    langs = d["langs"] as? [String] ?? []; date = Date(timeIntervalSince1970: d["date"] as? Double ?? 0)
  }
  var dict: [String: Any] { ["html": html, "title": title, "langs": langs, "date": date.timeIntervalSince1970] }
  /// The page's <title>, else the file name
  static func title(of html: String) -> String {
    let head = (try? FileHandle(forReadingFrom: URL(fileURLWithPath: html)))?.readData(ofLength: 16_384) ?? Data()
    let s = String(decoding: head, as: UTF8.self)
    if let r = s.range(of: "<title>"), let e = s.range(of: "</title>", range: r.upperBound..<s.endIndex) {
      let t = String(s[r.upperBound..<e.lowerBound]).replacingOccurrences(of: "&amp;", with: "&").replacingOccurrences(of: "&lt;", with: "<")
        .replacingOccurrences(of: "&gt;", with: ">").replacingOccurrences(of: "&quot;", with: "\"").replacingOccurrences(of: "&#x27;", with: "'")
        .trimmingCharacters(in: .whitespacesAndNewlines)
      if !t.isEmpty { return t }
    }
    return ((html as NSString).lastPathComponent as NSString).deletingPathExtension
  }
}
