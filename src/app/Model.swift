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
  @Published var targets: [String] = [] { didSet { choicesChanged() } }
  @Published var engine = "openai" { didSet { choicesChanged() } }
  @Published var audio = "none" { didSet { choicesChanged() } }
  @Published var terms = false { didSet { choicesChanged() } }
  @Published var output = "source" { didSet { choicesChanged() } }
  /// "Use these settings for the shortcuts" was pressed and nothing changed since: the window says it was saved
  @Published var savedAsDefaults = false
  @Published var appleReady: [String: Bool] = [:]   // target -> pack installed (for the current source)
  @Published var apiReady = false             // the API engine's provider has its key, URL and model
  @Published var ytURL = ""                    // YouTube link in the clipboard or the text box
  @Published var yt: YTInfo?
  @Published var ytLoading = false
  @Published var ytError = ""
  @Published var ytMissing = false             // yt-dlp is missing: the YouTube box offers to download it
  @Published var punctuate = true { didSet { choicesChanged() } }
  @Published var pictureText = true { didSet { choicesChanged() } }   // PDF: also read text in pictures on pages that have text
  @Published var clipImage: URL?               // image in the clipboard, saved as a temporary PNG
  @Published var ocrLoading = false
  var clipChange = -1
  var ocrCache: [String: String] = [:]
  var ocrBusy: Set<String> = []
  @Published var audioOff: Set<String> = [] { didSet { choicesChanged() } }   // languages of the job without recorded audio

  init() {
    let c = store.last
    engine = c.engine; audio = c.audio; terms = c.terms; output = c.output; targets = c.targets
    punctuate = c.punctuate ?? true
    pictureText = c.pictureText ?? true
    audioOff = Set(c.audioOff ?? [])
    apiReady = store.apiReady
    refreshClipboard()
    kind = clip.isEmpty && clipImage == nil ? .text : .clipboard
    analyse()
    ready = true
  }

  private var ready = false                       // set at the end of init: loading the last choices saves nothing
  var choices: Choices {
    Choices(targets: targets, engine: engine, audio: audio, terms: terms, output: output, punctuate: punctuate,
            pictureText: pictureText, audioOff: audioOff.sorted())
  }
  /// The button "Use these settings for the shortcuts": the current choices become the shortcuts' defaults
  func useForShortcuts() {
    store.defaults = choices; store.save(); savedAsDefaults = true
  }
  /// Any change in the window: the "saved" line goes, it no longer describes what is on screen
  func choicesChanged() { if ready && savedAsDefaults { savedAsDefaults = false } }

  var source: String { manualLang == "auto" ? detected : manualLang }
  var hasInput: Bool {
    switch kind {
    case .file: return !files.isEmpty
    case .clipboard, .text:
      if !ytURL.isEmpty { return yt.map { $0.supported && $0.captions != "none" } ?? false }
      return words > 0
    }
  }
  /// A file whose language the preview could not find (a scanned PDF without a text layer) can start too: the worker
  /// reads it with OCR and detects the language itself
  var canStart: Bool { hasInput && (!source.isEmpty || kind == .file) }
  var hasPDF: Bool { kind == .file && files.contains { $0.pathExtension.lowercased() == "pdf" } }
  var hasSourceFolder: Bool { kind == .file && !files.isEmpty }

  func refreshClipboard() {
    let pb = NSPasteboard.general
    if let urls = pb.readObjects(forClasses: [NSURL.self], options: [.urlReadingFileURLsOnly: true]) as? [URL], !urls.isEmpty {
      files = urls; kind = .file; clip = ""; return
    }
    clip = pb.string(forType: .string) ?? ""
    if clip.isEmpty { _ = takeClipboardImage(pb) } else { clipImage = nil }
    if kind == .clipboard { analyse() }
  }

  /// Text for preview and language detection. Files are read like the worker does, but only the beginning.
  func previewText() -> String {
    switch kind {
    case .text: return typed
    case .clipboard: return clipImage.map { ocrText($0) } ?? clip
    case .file:
      guard let u = files.first else { return "" }
      switch u.pathExtension.lowercased() {
      case "pdf": return String((PDFDocument(url: u)?.string ?? "").prefix(8000))
      case "docx":
        let s = try? NSAttributedString(url: u, options: [.documentType: NSAttributedString.DocumentType.officeOpenXML],
                                        documentAttributes: nil)
        return String((s?.string ?? "").prefix(8000))
      case let e where imageExts.contains(e): return ocrText(u)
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
    checkYouTube(kind == .file ? "" : t)
    if !ytURL.isEmpty {                                // the video decides, not the text of the link
      words = yt.map { max(1, ($0.seconds ?? 0) * 13 / 6) } ?? 0
      detected = yt.map { $0.supported ? $0.lang : "" } ?? ""
    }
    syncTargets()
  }

  /// Source is never a target. No target is allowed: the job makes a reading page of the source only.
  func syncTargets() {
    targets.removeAll { $0 == source }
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

  /// Languages of the reading file (source first) and those that get recorded audio.
  var jobLangs: [String] { ([source] + targets).filter { !$0.isEmpty } }
  var audioLangs: [String] { jobLangs.filter { !audioOff.contains($0) } }

  var termsAvailable: Bool { ([source] + targets).contains("de") }
  var sentencesEstimate: Int { max(1, words / 15) }
  var secondsEstimate: Int {
    // YouTube: about 5 s for the captions, punctuation about 1 s per 50 words (Apple Intelligence)
    let yt = ytURL.isEmpty ? 0 : 5 + (self.yt?.captions == "auto" && punctuate ? words / 50 : 0)
    return yt + translationSeconds
  }
  var translationSeconds: Int {
    if targets.isEmpty { return 1 }                  // source only: no translation
    let batches = Double(sentencesEstimate) / 20.0 * Double(targets.count)
    switch engine {
    case "claude": return Int(10 + batches * 4)
    case "codex": return Int(5 + batches * 2.5)     // 4-6 s per call of 60 sentences (measured)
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
    case .clipboard where clipImage != nil:
      // a fresh copy per job: the worker moves its input to the Trash
      let tmp = FileManager.default.temporaryDirectory.appendingPathComponent("okuma-\(UUID().uuidString).png")
      guard (try? FileManager.default.copyItem(at: clipImage!, to: tmp)) != nil else { return nil }
      a += ["--pano-resim", tmp.path]
    case .clipboard where !ytURL.isEmpty, .text where !ytURL.isEmpty:
      a += [ytURL, "--punctuate", punctuate && punctuationEngine != nil ? "on" : "off"]
    case .clipboard, .text:
      let t = kind == .text ? typed : clip
      let tmp = FileManager.default.temporaryDirectory.appendingPathComponent("okuma-\(UUID().uuidString).txt")
      guard (try? t.write(to: tmp, atomically: true, encoding: .utf8)) != nil else { return nil }
      a += ["--metin", tmp.path]                      // the worker moves the temporary file to the Trash
    }
    a += ["--langs", targets.joined(separator: ","), "--engine", engine,
          "--fallback", store.fallback.filter { $0 != engine }.joined(separator: ",").isEmpty ? "none" : store.fallback.filter { $0 != engine }.joined(separator: ","),
          "--audio", audioLangs.isEmpty || !Components.shared.audioReady ? "none" : audio, "--claude-host", store.claudeHost]
    if engine == "openai" || store.fallback.contains("openai") {
      a += ["--api-preset", store.apiPreset, "--api-url", store.apiURL, "--api-model", store.apiModel]
    }
    if engine == "codex" && !store.codexHost.isEmpty { a += ["--codex-host", store.codexHost] }
    if audio != "none" && audioLangs.count < jobLangs.count && !audioLangs.isEmpty { a += ["--audio-langs", audioLangs.joined(separator: ",")] }
    // the language shown in the window, also when detected: the worker reads pictures too and could decide otherwise
    if !source.isEmpty { a += ["--source-lang", source] }
    // the worker's messages in the window's interface language (the same setting as in SettingsView)
    a += ["--ui-lang", (UserDefaults.standard.array(forKey: "AppleLanguages") as? [String])?.first.map { String($0.prefix(2)) } ?? "en"]
    if hasPDF && !pictureText { a.append("--no-picture-text") }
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
    let c = choices
    store.last = c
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
      .filter { sourceExts.contains($0.pathExtension.lowercased()) }
    if !urls.isEmpty { files = urls; kind = .file }
  }
}

extension Model {
  /// One line under the toggle: what ⌃⌥⇧R and ⌃⌥⇧T will use (the saved defaults)
  var shortcutSummary: String {
    let d = store.defaults
    let langs = d.targets.isEmpty ? L("source only") : d.targets.map { $0.uppercased() }.joined(separator: ", ")
    let engine = ["openai": store.preset.name, "claude": "Claude", "codex": "Codex", "apple": "Apple"][d.engine] ?? d.engine
    let audio = d.audio == "mac" ? L("Mac voice") : d.audio == "microsoft" ? L("Microsoft voice") : L("no audio")
    let out = d.output == "source" ? L("next to the source") : d.output == "downloads" ? L("in Downloads") : (d.output as NSString).lastPathComponent
    return LF("Shortcuts use: %@", (d.targets.isEmpty ? [langs, audio, out] : [langs, engine, audio, out]).joined(separator: " · "))
  }
}
