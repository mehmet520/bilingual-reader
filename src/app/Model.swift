// Model.swift - what the main window shows: source, languages, engine, audio, output; builds the worker command.
import AppKit
import NaturalLanguage
import PDFKit
import Translation

enum SourceKind: String, CaseIterable { case file, clipboard, text }

final class Model: ObservableObject {
  let store = Store.shared
  @Published var kind: SourceKind = .text { didSet { analyse() } }
  @Published var files: [URL] = [] { didSet { analyse() } }
  @Published var typed = "" { didSet { if kind == .text { analyse() } } }
  @Published var clip = ""
  @Published var sample = ""                  // first lines for the preview
  @Published var words = 0
  @Published var detected = ""                // language code found in the text
  @Published var manualLang = "auto" { didSet { syncTargets() } }
  @Published var targets: [String] = []
  @Published var engine = "groq"
  @Published var audio = "none"
  @Published var terms = false
  @Published var output = "source"
  @Published var makeDefault = false
  @Published var appleReady: [String: Bool] = [:]   // target -> pack installed (for the current source)
  @Published var groqKey = false

  init() {
    let c = store.last
    engine = c.engine; audio = c.audio; terms = c.terms; output = c.output; targets = c.targets
    groqKey = Keychain.hasKey(service: store.groqKeychainService)
    refreshClipboard()
    kind = clip.isEmpty ? .text : .clipboard
    analyse()
  }

  var source: String { manualLang == "auto" ? detected : manualLang }
  var hasInput: Bool {
    switch kind { case .file: return !files.isEmpty; case .clipboard: return words > 0; case .text: return words > 0 }
  }
  var canStart: Bool { hasInput && !source.isEmpty }
  var hasSourceFolder: Bool { kind == .file && !files.isEmpty }

  func refreshClipboard() {
    let pb = NSPasteboard.general
    if let urls = pb.readObjects(forClasses: [NSURL.self], options: [.urlReadingFileURLsOnly: true]) as? [URL], !urls.isEmpty {
      files = urls; kind = .file; clip = ""; return
    }
    clip = pb.string(forType: .string) ?? ""
    if kind == .clipboard { analyse() }
  }

  /// Text for preview and language detection. Files are read like the worker does, but only the beginning.
  func previewText() -> String {
    switch kind {
    case .text: return typed
    case .clipboard: return clip
    case .file:
      guard let u = files.first else { return "" }
      switch u.pathExtension.lowercased() {
      case "pdf": return String((PDFDocument(url: u)?.string ?? "").prefix(8000))
      case "docx":
        let s = try? NSAttributedString(url: u, options: [.documentType: NSAttributedString.DocumentType.officeOpenXML],
                                        documentAttributes: nil)
        return String((s?.string ?? "").prefix(8000))
      default:
        guard let d = try? Data(contentsOf: u) else { return "" }
        return String((String(data: d.prefix(16000), encoding: .utf8) ?? String(decoding: d.prefix(16000), as: UTF8.self)).prefix(8000))
      }
    }
  }

  func analyse() {
    let t = previewText()
    let lines = t.split(whereSeparator: \.isNewline).map { $0.trimmingCharacters(in: .whitespaces) }.filter { !$0.isEmpty }
    sample = lines.prefix(2).joined(separator: "\n")
    words = t.split(whereSeparator: { $0.isWhitespace }).count
    let r = NLLanguageRecognizer()
    r.languageConstraints = allLangs.map { NLLanguage(rawValue: $0) }
    r.processString(String(t.prefix(8000)))
    let best = r.languageHypotheses(withMaximum: 1).first
    detected = (best?.value ?? 0) >= 0.5 ? (best?.key.rawValue ?? "") : ""
    syncTargets()
  }

  /// Source is never a target; when nothing is left, the default order decides (1st, or 2nd if source is 1st).
  func syncTargets() {
    targets.removeAll { $0 == source }
    if targets.isEmpty, !source.isEmpty { targets = store.defaultTargets(source: source) }
    checkApple()
  }

  func toggle(_ l: String) {
    if l == source { return }
    if let i = targets.firstIndex(of: l) { targets.remove(at: i) } else { targets.append(l) }
    targets.sort { allLangs.firstIndex(of: $0)! < allLangs.firstIndex(of: $1)! }
  }

  func checkApple() {
    let src = source, tg = targets
    guard !src.isEmpty else { return }
    Task { @MainActor in
      var r: [String: Bool] = [:]
      for t in tg {
        r[t] = await LanguageAvailability().status(from: Locale.Language(identifier: src), to: Locale.Language(identifier: t)) == .installed
      }
      if src == self.source { self.appleReady = r }
    }
  }

  /// Mac voice: languages of this job that get no audio (no Premium/Enhanced voice and none chosen) or only a basic one.
  func macVoiceProblems(_ c: VoiceCatalog) -> [(lang: String, chosen: String?)] {
    guard audio == "mac", !c.langs.isEmpty else { return [] }
    return ([source] + targets).filter { !$0.isEmpty }.compactMap { l in
      if let v = store.macVoices[l], !v.isEmpty {
        return c.langs[l]?.mac.first(where: { $0.name == v })?.quality == "compact" ? (l, v) : nil
      }
      return c.langs[l]?.mac_good == false ? (l, nil) : nil
    }
  }

  var termsAvailable: Bool { ([source] + targets).contains("de") }
  var sentencesEstimate: Int { max(1, words / 15) }
  var secondsEstimate: Int {
    let batches = Double(sentencesEstimate) / 20.0 * Double(max(1, targets.count))
    switch engine {
    case "claude": return Int(10 + batches * 4)
    case "apple": return Int(1 + batches * 0.5)
    default: return Int(1 + batches * 1.0)
    }
  }

  /// The effective output folder name for the menu label.
  var outputLabel: String {
    switch output {
    case "source": return hasSourceFolder ? L("Next to the source file") : L("Downloads")
    case "downloads": return L("Downloads")
    default: return (output as NSString).lastPathComponent
    }
  }

  /// Worker command (python, arguments) and the targets, or nil with a reason.
  func command() -> (String, [String])? {
    var a = [store.workerScript]
    switch kind {
    case .file: a += files.map { $0.path }
    case .clipboard, .text:
      let t = kind == .text ? typed : clip
      let tmp = FileManager.default.temporaryDirectory.appendingPathComponent("okuma-\(UUID().uuidString).txt")
      guard (try? t.write(to: tmp, atomically: true, encoding: .utf8)) != nil else { return nil }
      a += ["--metin", tmp.path]                      // the worker moves the temporary file to the Trash
    }
    a += ["--langs", targets.joined(separator: ","), "--engine", engine,
          "--fallback", store.fallback.filter { $0 != engine }.joined(separator: ",").isEmpty ? "none" : store.fallback.filter { $0 != engine }.joined(separator: ","),
          "--audio", audio, "--claude-host", store.claudeHost]
    if manualLang != "auto" { a += ["--source-lang", manualLang] }
    if terms && termsAvailable { a.append("--terms") }
    let chosen = audio == "microsoft" ? store.msVoices : store.macVoices   // Auto: no --voice, reader_audio.py decides
    if audio != "none" { for l in [source] + targets { if let v = chosen[l], !v.isEmpty { a += ["--voice", "\(l)=\(v)"] } } }
    let downloads = FileManager.default.urls(for: .downloadsDirectory, in: .userDomainMask)[0].path
    switch output {
    case "source": if !hasSourceFolder { a += ["--hedef", downloads] }
    case "downloads": a += ["--hedef", downloads]
    default: a += ["--hedef", output]
    }
    return (store.workerPython, a)
  }

  func remember() {
    let c = Choices(targets: targets, engine: engine, audio: audio, terms: terms, output: output)
    store.last = c
    if makeDefault { store.defaults = c }
    if output != "source" && output != "downloads" { store.rememberFolder(output) }
    store.save()
  }

  /// Finder's selection, read with Apple Events (asked once by macOS). Used when ⌃⌥⌘R is pressed in Finder.
  func takeFinderSelection() {
    let src = """
    tell application "Finder"
      set out to ""
      repeat with a in (get selection as alias list)
        set out to out & POSIX path of a & linefeed
      end repeat
      return out
    end tell
    """
    var err: NSDictionary?
    guard let r = NSAppleScript(source: src)?.executeAndReturnError(&err).stringValue else { return }
    let urls = r.split(separator: "\n").map { URL(fileURLWithPath: String($0)) }
      .filter { ["md", "markdown", "txt", "text", "docx", "pdf"].contains($0.pathExtension.lowercased()) }
    if !urls.isEmpty { files = urls; kind = .file }
  }
}
