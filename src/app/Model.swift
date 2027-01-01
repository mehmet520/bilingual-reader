// Model.swift - what the main window shows: source, languages, engine, audio, output; builds the worker command.
import AppKit
import Combine
import NaturalLanguage
import PDFKit
import Translation

enum SourceKind: String, CaseIterable { case file, clipboard, text }

final class Model: ObservableObject {
  let store = Store.shared
  private var orderSub: AnyCancellable?           // the window's model follows the stored engine order (followOrder)
  @Published var kind: SourceKind = .text { didSet { analyse() } }
  @Published var files: [URL] = [] {
    didSet {
      // a reading file's folder (the folder layout: <name>.html with meta.json) stands for its reading file
      if !normalizing { let n = Model.normalize(files); if n != files { normalizing = true; files = n; normalizing = false } }
      if files.first != editOf { editFolder = nil; editOf = nil }; analyse()
    }
  }
  private var normalizing = false
  static func isFolder(_ u: URL) -> Bool { (try? u.resourceValues(forKeys: [.isDirectoryKey]))?.isDirectory == true }
  static func normalize(_ fs: [URL]) -> [URL] { fs.map { isFolder($0) ? (readingPage(in: $0) ?? $0) : $0 } }
  /// The reading file in a folder of the folder layout: meta.json's name + .html, else the folder's one .html page
  static func readingPage(in dir: URL) -> URL? {
    let fm = FileManager.default
    guard fm.fileExists(atPath: dir.appendingPathComponent("meta.json").path) else { return nil }
    let meta = (try? JSONSerialization.jsonObject(with: Data(contentsOf: dir.appendingPathComponent("meta.json")))) as? [String: Any]
    let pages = ((try? fm.contentsOfDirectory(atPath: dir.path)) ?? []).filter { $0.lowercased().hasSuffix(".html") }.sorted()
    let named = (meta?["name"] as? String).map { $0 + ".html" }
    return (named.flatMap { pages.contains($0) ? $0 : nil } ?? (pages.count == 1 ? pages[0] : nil)).map { dir.appendingPathComponent($0) }
  }
  /// Why the job can't start yet (shown under the form, the button is off), nil when it can
  var startBlocker: String? {
    if kind == .file, let d = files.first(where: Model.isFolder) {
      return LF("%@ is a folder. Choose a file in it, or a reading file's .html (or its folder with meta.json).", d.lastPathComponent)
    }
    return nil
  }
  @Published var editFolder: URL?                    // Edit Text…: the reading file's text as Markdown, fixed by hand
  @Published var editOf: URL?                        // the reading file that text came from
  @Published var retranslate: RetranslateRequest?   // the sheet for flagged paragraphs (Retranslate.swift)
  @Published var cards: WordCardsRequest?           // the sheet for words picked on a page (WordCards.swift)
  var retranslateKeys: String?                      // a retranslate job: only these flagged paragraphs (--retranslate)
  var engineChain: [String]?                        // the Retranslate sheet's engines in order (else engine + Settings' order)
  var checkWith: String?                            // a second engine checks the translations (--check-with; the sheet)
  var checkKeys: String?                            // only these flagged paragraphs are checked (--check-keys)
  var editsFile: String?                            // the page's corrections (--edits; page_edits.py)
  @Published var editorOpen = false                  // the text editor sheet (Settings: Edit text in Bilingual Reader)
  @Published var typed = "" { didSet { if kind == .text { analyse() } } }
  @Published var clip = ""
  @Published var sample = ""                  // first lines for the preview
  @Published var words = 0
  @Published var detected = ""                // language code found in the text
  @Published var manualLang = "auto" { didSet { syncTargets() } }
  @Published var targets: [String] = [] { didSet { choicesChanged() } }
  @Published var engine = "api:groq" { didSet { choicesChanged() } }
  @Published var audio = "none" { didSet { choicesChanged() } }
  @Published var terms = false { didSet { choicesChanged() } }
  @Published var output = "source" { didSet { choicesChanged() } }
  /// "Use These Settings for the Shortcuts" was pressed and nothing changed since: the window says it was saved
  @Published var savedAsDefaults = false
  @Published var applePairs: [String: LanguageAvailability.Status] = [:]   // target -> Apple's language pack from the source: installed, supported (to download), unsupported
  @Published var apiReady = false             // the API engine's provider has its key, URL and model
  @Published var ytURL = ""                    // YouTube link in the clipboard or the text box
  @Published var webURL = ""                   // a link to a web page (not YouTube): its main text is the source (web_source.py)
  @Published var browserPage: BrowserPage?     // the browser's front tab (⌃⌥⌘R / ⌃⌥⇧T with nothing selected)
  @Published var selectionNote = ""            // ⌃⌥⌘R in an app with nothing selected: said under Source until there is a source
  @Published var yt: YTInfo?
  @Published var ytLoading = false
  @Published var ytError = ""
  @Published var ytMissing = false             // yt-dlp is missing: the YouTube box offers to download it
  @Published var punctuate = true { didSet { choicesChanged() } }
  @Published var pictureText = true { didSet { choicesChanged() } }   // PDF: also read text in pictures on pages that have text
  @Published var clipImage: URL?               // image in the clipboard, saved as a temporary PNG
  @Published var ocrBusy: Set<String> = []     // images being read for the preview
  @Published var ocrSlow: Set<String> = []     // of these, the ones that take longer than ocrSlowAfter: the preview says why
  static let ocrSlowAfter = Double(ProcessInfo.processInfo.environment["OKUMA_OCR_SLOW"] ?? "") ?? 10   // seconds; the tests take less
  var clipChange = -1
  var ocrCache: [String: String] = [:]
  @Published var documentBusy: Set<String> = []     // books and presentations being read for the preview (Documents.swift)
  var documentCache: [String: DocumentPreview] = [:]
  var ocrUnread: Set<String> = []             // images the text recognition gave no answer for (not "no text")
  /// About the image in the preview, not about another one that is still being read
  private func previewed(_ s: Set<String>) -> Bool { (kind == .clipboard ? clipImage : files.first).map { s.contains($0.path) } ?? false }
  var ocrLoading: Bool { previewed(ocrBusy) }
  var imageSlow: Bool { previewed(ocrSlow) }
  var imageUnread: Bool { previewed(ocrUnread) }
  @Published var audioOff: Set<String> = [] { didSet { choicesChanged() } }   // languages of the job without recorded audio
  @Published var page: PageInfo?                      // a reading file given again (one .html): how it was made
  private var pageApplied: URL?                       // its settings went into the window once; then the user's choice counts
  private var beforePage: (choices: Choices, manualLang: String)?   // the window's choices before; back when the file goes

  @Published var level = "" { didSet { choicesChanged() } }            // "" none, A1 … C2, conv (--level)
  @Published var levelMode = "translate" { didSet { choicesChanged() } } // translate | simplify (--level-mode)
  /// The window's Words row: word meanings on (a reading file without them gets them when it is made again)
  var wordsShown: Bool { store.wordMeanings }
  /// Word meanings need a translation language and an AI engine (Apple writes none)
  var wordsPossible: Bool { !targets.isEmpty && levelPossible }
  /// A level needs an AI engine switched on (Apple translates without one)
  var levelPossible: Bool { store.chain.contains { $0 != "apple" } }

  init() {
    let c = store.last
    engine = c.engine; audio = c.audio; terms = c.terms; output = c.output; targets = c.targets
    level = c.level ?? ""; levelMode = c.levelMode ?? "translate"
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
            pictureText: pictureText, audioOff: audioOff.sorted(), level: level.isEmpty ? nil : level, levelMode: levelMode)
  }
  /// The button "Use These Settings for the Shortcuts": the current choices become the shortcuts' defaults
  func useForShortcuts() {
    store.defaults = choices; store.save(); savedAsDefaults = true
  }
  /// Any change in the window: the "saved" line goes, it no longer describes what is on screen
  func choicesChanged() { if ready && savedAsDefaults { savedAsDefaults = false } }

  var source: String { page?.source ?? (manualLang == "auto" ? detected : manualLang) }   // a reading file: its own source language
  var hasInput: Bool {
    switch kind {
    case .file: return !files.isEmpty
    case .clipboard, .text:
      if !ytURL.isEmpty { return yt.map { $0.supported && $0.captions != "none" } ?? false }
      return words > 0 || !webURL.isEmpty
    }
  }
  /// A file whose language the preview could not find (a scanned PDF without a text layer) can start too: the worker
  /// reads it with OCR and detects the language itself
  var canStart: Bool { hasInput && (!source.isEmpty || kind == .file || !webURL.isEmpty) && startBlocker == nil && !unreadable }
  /// The one chosen file can't be read; the reason stands under its name (Documents.swift)
  private var unreadable: Bool { files.count == 1 && !documentError.isEmpty }
  /// Under the form: why the button is off. A file or a web page without a known language can start, so nothing asks for the language then
  var startNote: String { startBlocker ?? (hasInput && !canStart && !unreadable ? L("Choose the text language.") : "") }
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

  /// Text for preview, language detection and the number of words. Files are read like the worker does.
  func previewText() -> String {
    switch kind {
    case .text: return typed
    case .clipboard: return clipImage.map { ocrText($0) } ?? clip
    case .file:
      guard let u = files.first else { return "" }
      switch u.pathExtension.lowercased() {
      case "pdf": return PDFDocument(url: u)?.string ?? ""
      case "docx":
        let s = try? NSAttributedString(url: u, options: [.documentType: NSAttributedString.DocumentType.officeOpenXML],
                                        documentAttributes: nil)
        return s?.string ?? ""
      case let e where documentExts.contains(e): return documentPreview(u)?.text ?? ""
      case let e where imageExts.contains(e): return ocrText(u)
      default:
        return (try? Data(contentsOf: u)).map(plainText) ?? ""
      }
    }
  }

  /// The language the window shows (its own choice in Settings, or the first of the Mac's languages it has: en, de, tr):
  /// the worker's messages use the same one. The Mac's first language alone was wrong for "System Default" with e.g.
  /// French, German (window German, worker English).
  static var uiLanguage: String {
    let l = UILang.shared.current ?? String((Bundle.main.preferredLocalizations.first ?? "en").prefix(2))
    return ["en", "de", "tr"].contains(l) ? l : "en"
  }

  /// A reading file given again (one .html made by this app): its source language and languages, else nil
  var readingFile: (source: String, langs: [String])? { page.map { ($0.source, $0.langs) } }

  /// The reading file's own settings into the window, once per file: exactly its languages, its recorded audio (type and
  /// languages), terms and engine when the page says so (buildinfo); the window's earlier choices come back when it goes
  /// A reading file with recorded audio and None chosen: the warning that the new version has no recorded audio, else nil
  var audioDropped: String? {
    guard let p = page, p.audio != "none", !p.audioLangs.isEmpty, audio == "none" else { return nil }
    return LF("The recorded audio in this file (%@ · %@) will not be in the new version.",
              p.audioLangs.map { langName($0) }.joined(separator: ", "), p.audio == "microsoft" ? "Microsoft" : "Mac")
  }

  func applyPage(_ p: PageInfo) {
    if beforePage == nil { beforePage = (choices, manualLang) }
    pageApplied = files.first
    manualLang = "auto"
    targets = Array(p.langs.dropFirst())
    level = p.level; levelMode = p.levelMode          // the page's level (a simplified source is not simplified again)
    audio = p.audio
    audioOff = p.audio == "none" ? [] : Set(p.langs.filter { !p.audioLangs.contains($0) })
    audioTouched = false
    if let t = p.terms { terms = t }
    if let e = p.engines.first, store.engineOrder.contains(e) { engine = e }
  }

  func analyse() {
    page = kind == .file && files.count == 1 ? PageInfo.read(files[0]) : nil
    if let rf = page {                                // the page's own languages: source and the translations it has
      if pageApplied != files[0] {
        applyPage(rf)
        // a copy saved with its corrections and flags (the page's Save Copy with Corrections…): the window offers to apply them
        if AppDelegate.model === self && (PageEdit.any(rf.edits) || !rf.flags.isEmpty) {
          retranslate = RetranslateRequest(page: files[0], keys: rf.flags, mode: PageEdit.any(rf.edits) ? .edit : .retranslate, edits: rf.edits)
        }
      }
      detected = rf.source; sample = LF("Reading file in %@", rf.langs.map { $0.uppercased() }.joined(separator: " · "))
      // the words of one language (the page holds every language): the time estimate and the word count
      let page = (try? String(contentsOf: files[0], encoding: .utf8)) ?? ""
      let text = page.replacingOccurrences(of: "<script[^>]*>[\\s\\S]*?</script>|<style[^>]*>[\\s\\S]*?</style>|<[^>]+>", with: " ", options: .regularExpression)
      words = text.split(whereSeparator: \.isWhitespace).count / max(1, rf.langs.count)
      syncTargets(); targets.sort { (allLangs.firstIndex(of: $0) ?? Int.max) < (allLangs.firstIndex(of: $1) ?? Int.max) }
      return
    }
    if let b = beforePage {                           // the reading file went: the window's choices from before it
      beforePage = nil; pageApplied = nil
      manualLang = b.manualLang; targets = b.choices.targets; engine = b.choices.engine; audio = b.choices.audio
      terms = b.choices.terms; audioOff = Set(b.choices.audioOff ?? [])
      level = b.choices.level ?? ""; levelMode = b.choices.levelMode ?? "translate"
    }
    let t = previewText()
    let lines = t.prefix(8000).split(whereSeparator: \.isNewline).map { $0.trimmingCharacters(in: .whitespaces) }.filter { !$0.isEmpty }
    sample = lines.prefix(2).joined(separator: "\n")
    words = t.split(whereSeparator: { $0.isWhitespace }).count
    if kind == .file, let u = files.first, documentExts.contains(u.pathExtension.lowercased()) { words = documentPreview(u)?.words ?? 0 }
    let r = NLLanguageRecognizer()
    r.languageConstraints = LanguageTable.all.map { NLLanguage(rawValue: $0.code) }   // the text may be in any of them
    r.processString(String(t.prefix(8000)))
    let best = r.languageHypotheses(withMaximum: 1).first
    detected = (best?.value ?? 0) >= 0.5 ? (best?.key.rawValue ?? "") : ""
    checkYouTube(kind == .file ? "" : t)
    // one link to a web page: the worker reads the page; its language is found from the page's text, not from the link
    let link = t.trimmingCharacters(in: .whitespacesAndNewlines)
    webURL = kind != .file && ytURL.isEmpty && link.count < 2000 && link.range(of: #"^https?://[^\s<>"]+$"#, options: [.regularExpression, .caseInsensitive]) != nil ? link : ""
    if !webURL.isEmpty { words = 0; detected = "" }
    if !ytURL.isEmpty {                                // the video decides, not the text of the link
      words = yt.map { max(1, ($0.seconds ?? 0) * 13 / 6) } ?? 0
      detected = yt.map { $0.supported ? $0.lang : "" } ?? ""
    }
    syncTargets()
  }

  /// Source is never a target. No target is allowed: the job makes a reading page of the source only.
  func syncTargets() {
    targets.removeAll { $0 == source || !allLangs.contains($0) }   // a language taken out of Settings > Languages goes too
    checkApple()
  }

  /// Edit Text…: the reading file's languages as Markdown (the skill's from_html.py, pandoc) in the app's cache; the source
  /// language's file opens in the default editor; Make Reading File then builds from the fixed text
  func editText() -> String? {
    guard let page = files.first, let rf = readingFile else { return nil }
    let dir = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0]
      .appendingPathComponent(AppPaths.appID + "/edit/" + page.deletingPathExtension().lastPathComponent)
    try? FileManager.default.trashItem(at: dir, resultingItemURL: nil)
    if let e = fromHTML(page, dir) { return e }
    editFolder = dir; editOf = page
    if store.editIn == "external" { NSWorkspace.shared.open(dir.appendingPathComponent(rf.source + ".md")) }
    else { editorOpen = true }                        // the editor in the window (TextEditorSheet)
    return nil
  }

  /// Export Markdown…: the reading file's languages as Markdown with meta.json (how it was made) into <folder>/<page name>/
  /// (-2, -3 … when that exists), shown in Finder; nothing is translated. nil, or the error
  func exportMarkdown(to folder: URL) -> String? {
    guard let page = files.first, readingFile != nil else { return nil }
    let stem = page.deletingPathExtension().lastPathComponent
    var dir = folder.appendingPathComponent(stem), n = 2
    while FileManager.default.fileExists(atPath: dir.path) { dir = folder.appendingPathComponent("\(stem)-\(n)"); n += 1 }
    if let e = fromHTML(page, dir) { return e }
    NSWorkspace.shared.activateFileViewerSelecting([dir])
    return nil
  }

  /// The skill's from_html.py (pandoc): <dir>/<lang>.md for every language of the page and meta.json. nil, or the error
  func fromHTML(_ page: URL, _ dir: URL) -> String? {
    let p = Process(); let err = Pipe(); p.standardError = err; p.standardOutput = Pipe()
    p.executableURL = URL(fileURLWithPath: store.workerPython)
    p.arguments = ["-B", AppPaths.readerDir + "/from_html.py", page.path, dir.path]
    var env = ProcessInfo.processInfo.environment
    if let pd = Components.shared.paths["pandoc"] { env["READER_PANDOC"] = pd }
    p.environment = env
    guard (try? p.run()) != nil else { return L("The worker's Python could not be started") }
    p.waitUntilExit()
    guard p.terminationStatus == 0 else {
      return String(decoding: err.fileHandleForReading.readDataToEndOfFile(), as: UTF8.self).trimmingCharacters(in: .whitespacesAndNewlines)
    }
    return nil
  }

  func toggle(_ l: String) {
    if l == source { return }
    if let i = targets.firstIndex(of: l) { targets.remove(at: i) } else { targets.append(l) }
    targets.sort { (allLangs.firstIndex(of: $0) ?? Int.max) < (allLangs.firstIndex(of: $1) ?? Int.max) }
  }

  var applePairsFixed = false                     // the off-screen renderer and the tests set the packs themselves
  func checkApple() {
    let src = source, tg = targets
    guard !src.isEmpty else { if !applePairs.isEmpty { applePairs = [:] }; return }
    Task { @MainActor in
      var r: [String: LanguageAvailability.Status] = [:]
      for t in tg {
        r[t] = await LanguageAvailability().status(from: Locale.Language(identifier: src), to: Locale.Language(identifier: t))
      }
      if src == self.source && !self.applePairsFixed { self.applePairs = r }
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
  /// With an audio type chosen every language of the file is recorded unless the user switched it off. A saved choice that
  /// switches off every language of this job (left from an earlier job) counts as no choice; one language (source only,
  /// no chips shown) is always recorded. The warning shows only when the user switched all off in this window.
  var audioLangs: [String] {
    if jobLangs.count < 2 { return jobLangs }
    let on = jobLangs.filter { !audioOff.contains($0) }
    return on.isEmpty && !audioTouched ? jobLangs : on
  }
  @Published var audioTouched = false             // the user clicked an audio chip in this window
  /// A chip click: the state shown (audioLangs) becomes the saved choice, then the language flips
  func toggleAudio(_ l: String) {
    var off = audioOff.subtracting(jobLangs).union(jobLangs.filter { !audioLangs.contains($0) })
    if off.contains(l) { off.remove(l) } else { off.insert(l) }
    audioTouched = true; audioOff = off
  }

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
    switch firstTranslator {
    case "claude": return Int(10 + batches * 4)
    case "codex": return Int(5 + batches * 2.5)     // 4-6 s per call of 60 sentences (measured)
    case "apple": return Int(1 + batches * 0.5)
    default: return Int(1 + batches * 1.0)
    }
  }

  /// The effective output folder name for the menu label.
  var outputLabel: String {
    switch output {
    case "source": return hasSourceFolder ? L("Next to the Source File") : Store.brFolderName
    case "brfiles": return Store.brFolderName
    case "downloads": return L("Downloads")
    default: return (output as NSString).lastPathComponent
    }
  }

  /// Worker command (python, arguments) and the targets, or nil with a reason.
  func command() -> (String, [String])? {
    var a = [store.workerScript]
    switch kind {
    case .file:
      // Edit Text…: the fixed Markdown of the reading file instead of the page; the result goes next to the page
      if let d = editFolder, let src = readingFile?.source, files.first == editOf { a.append(d.appendingPathComponent(src + ".md").path) }
      else { a += files.map { $0.path } }
    case .clipboard where clipImage != nil:
      // a fresh copy per job: the worker moves its input to the Trash
      let tmp = FileManager.default.temporaryDirectory.appendingPathComponent("okuma-\(UUID().uuidString).png")
      guard (try? FileManager.default.copyItem(at: clipImage!, to: tmp)) != nil else { return nil }
      a += ["--pano-resim", tmp.path]
    case .clipboard where !ytURL.isEmpty, .text where !ytURL.isEmpty:
      a += [ytURL, "--punctuate", punctuate && punctuationEngine != nil ? "on" : "off"]
    case .clipboard where !webURL.isEmpty, .text where !webURL.isEmpty:
      a.append(webURL)                                // web_source.py reads the page
      if let p = pageFromBrowser, p.url == webURL { a += ["--page-html", p.file] }   // as the browser showed it
      else { a.append("--tabs") }                     // the same page open in a browser tab is read from there (browser_page.find)
      if store.cleanWeb { a.append("--clean-web") }   // Settings > Translation: an engine names the parts that are not the article
    case .clipboard, .text:
      let t = kind == .text ? typed : clip
      let tmp = FileManager.default.temporaryDirectory.appendingPathComponent("okuma-\(UUID().uuidString).txt")
      guard (try? t.write(to: tmp, atomically: true, encoding: .utf8)) != nil else { return nil }
      a += ["--metin", tmp.path]                      // the worker deletes the temporary file
    }
    a += ["--layout", store.outputLayout, "--source-info", store.sourceInfo]   // Settings > General: Source details
    let order = engineChain ?? ([engine] + store.fallback.filter { $0 != engine })
    a += ["--langs", targets.joined(separator: ","), "--engine", order.first ?? engine,
          "--fallback", order.count > 1 ? order.dropFirst().joined(separator: ",") : "none",
          // a source whose language is not known yet (found by the worker) is recorded too: no chip, nothing switched off
          "--audio", (audioLangs.isEmpty && !jobLangs.isEmpty) || !Components.shared.audioReady ? "none" : audio, "--claude-host", store.claudeHost]
    // the second engine's check: the sheet's choice, or Settings > Translation > Check translations while making
    // (only for a new translation: a reading file rebuilt, retranslated or edited is checked only when its sheet asks)
    let checker = checkWith ?? (store.checkWhileMaking && !targets.isEmpty && page == nil ? store.checker(for: order) : nil)
    let chain = order + (checker.map { [$0] } ?? [])
    if chain.contains(where: { $0.hasPrefix("api:") }) { a += ["--api-config", store.apiConfig(chain)] }   // each provider's URL and model
    if let c = checker, !c.isEmpty { a += ["--check-with", c] }
    if let k = checkKeys, !k.isEmpty { a += ["--check-keys", k] }
    if let e = editsFile { a += ["--edits", e] }
    // the language level (only with an AI engine in the order; the worker leaves Apple out then)
    // word meanings for the page's word window: a new translation, a page that has them (its changed paragraphs get new ones) or
    // one made without them (all its paragraphs are asked: one more engine request)
    if store.wordMeanings && !targets.isEmpty && order.contains(where: { $0 != "apple" }) {
      // Show meanings of selected words in the text: the kinds asked and marked (abbreviations in the same request as the words: reader_words.py)
      let kinds = [store.abbreviations ? "abbr" : "", store.termsOn ? "term" : "", store.wordsOn ? "word" : ""].filter { !$0.isEmpty }
      a += ["--word-kinds", kinds.joined(separator: ",")]
      if !store.wordTextLangs.isEmpty { a += ["--word-text-langs", store.wordTextLangs.joined(separator: ",")] }   // Show meanings for texts in
      a += ["--word-meanings", "--word-level", store.wordLevel, "--text-type", store.textType, "--word-show", store.wordShow, "--word-pos", store.wordPos,
            "--word-range", "\(store.wordRange[0])-\(store.wordRange[1])", "--term-range", "\(store.termRange[0])-\(store.termRange[1])",
            "--word-candidates", "\(store.wordCands)", "--term-candidates", "\(store.termCands)"]
      if !store.wordLang.isEmpty { a += ["--word-lang", store.wordLang] }   // Explanation languages ("tr" or "tr,en"); otherwise the first translation language
    }
    if order.contains(where: { $0 != "apple" }) && !targets.isEmpty {   // Show the Original's Structure (one setting: Settings and the window)
      a.append(store.structure ? "--structure" : "--no-structure")
    }
    if !level.isEmpty && order.contains(where: { $0 != "apple" }) && (levelMode == "simplify" || !targets.isEmpty) {
      a += ["--level", level, "--level-mode", levelMode]
    }
    if !store.pageColors.argument.isEmpty { a += ["--colors", store.pageColors.argument] }   // Settings > Reading Page: the selected palette
    if !store.palettesArgument.isEmpty { a += ["--palettes", store.palettesArgument] }      // and the others, for the page's palette list
    if chain.contains("codex") && !store.codexHost.isEmpty { a += ["--codex-host", store.codexHost] }
    if audio != "none" && audioLangs.count < jobLangs.count && !audioLangs.isEmpty { a += ["--audio-langs", audioLangs.joined(separator: ",")] }
    // the language shown in the window, also when detected: the worker reads pictures too and could decide otherwise
    // several files with "Detect Automatically": the worker finds each file's language itself
    if !source.isEmpty && !(kind == .file && files.count > 1 && manualLang == "auto") { a += ["--source-lang", source] }
    // the worker's messages in the window's interface language (the same setting as in SettingsView)
    a += ["--ui-lang", Model.uiLanguage]
    if hasPDF && !pictureText { a.append("--no-picture-text") }
    if terms && termsAvailable { a.append("--terms") }
    if store.checkBreaks { a.append("--check-breaks") }
    if let k = retranslateKeys { a += ["--retranslate", k] }   // flagged paragraphs only (Retranslate.swift)     // Settings > Translation: paragraph breaks checked by the engines
    var chosen = audio == "microsoft" ? store.msVoices : store.macVoices   // Auto: no --voice, reader_audio.py decides
    // a reading file with the same audio type: its own voices, so its recordings are reused (only new sentences are recorded)
    if let p = page, audio == p.audio { chosen.merge(p.voices.filter { !$0.value.isEmpty }) { _, page in page } }
    if audio != "none" { for l in [source] + targets { if let v = chosen[l], !v.isEmpty { a += ["--voice", "\(l)=\(v)"] } } }
    let downloads = FileManager.default.urls(for: .downloadsDirectory, in: .userDomainMask)[0].path
    switch output {
    case "source":
      if !hasSourceFolder { a += ["--hedef", Store.makeBRFolder()] }
      else if editFolder != nil, let o = editOf { a += ["--hedef", o.deletingLastPathComponent().path] }
    case "brfiles": a += ["--hedef", Store.makeBRFolder()]
    case "downloads": a += ["--hedef", downloads]
    default: a += ["--hedef", output]
    }
    return (store.workerPython, a)
  }

  func remember() {
    let c = choices
    store.last = c
    if !["source", "downloads", "brfiles"].contains(output) { store.rememberFolder(output) }
    store.save()
  }

  /// Finder's selection, read with Apple Events (asked once by macOS). Used when ⌃⌥⌘R is pressed in Finder.
  /// ⌃⌥⌘R in another app: the selected text (a YouTube or web link in it is recognised as for typed text) becomes the source
  func takeText(_ t: String) { kind = .text; typed = t; browserPage = nil; selectionNote = "" }
  /// ⌃⌥⌘R in a browser with nothing selected: its front tab as the browser shows it (the link stays in the text box)
  func takeBrowserPage(_ p: BrowserPage) { browserPage = p; kind = .text; typed = p.url; selectionNote = "" }
  /// The front tab read from the browser, while the text box still holds its link (an edited link is downloaded instead)
  var pageFromBrowser: BrowserPage? { browserPage.flatMap { kind != .file && typed.trimmingCharacters(in: .whitespacesAndNewlines) == $0.url ? $0 : nil } }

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
    if !urls.isEmpty { files = urls; kind = .file; selectionNote = "" }
    else if r.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty { selectionNote = LF("Nothing was selected in %@.", "Finder") }
  }
}

extension Model {
  /// One line under the toggle: what ⌃⌥⇧R and ⌃⌥⇧T will use (the saved defaults)
  var shortcutSummary: String {
    let d = store.defaults
    let langs = d.targets.isEmpty ? L("source only") : d.targets.map { $0.uppercased() }.joined(separator: ", ")
    let engine = store.engineName(d.engine)
    let audio = d.audio == "mac" ? L("Mac voice") : d.audio == "microsoft" ? L("Microsoft voice") : L("no audio")
    let out = d.output == "source" ? L("next to the source") : d.output == "downloads" ? L("in Downloads") : d.output == "brfiles" ? Store.brFolderName : (d.output as NSString).lastPathComponent
    return LF("Shortcuts use: %@", (d.targets.isEmpty ? [langs, audio, out] : [langs, engine, audio, out]).joined(separator: " · "))
  }
}

// Engine chips (main window): one stored order, shown here as chips and in Settings > Translation as a list.
// The switched-on engines translate in this order: the first one (chip 1) translates, the next ones take over what it can't.
extension Model {
  var chipOrder: [String] { store.engineList }
  /// Click on a chip: switches it on or off; false when it is the last one on (one engine must translate)
  @discardableResult func toggleChip(_ e: String) -> Bool { store.setEngine(e, on: !store.fallback.contains(e)) }
  func moveChip(_ e: String, by d: Int) {
    let l = chipOrder
    guard let i = l.firstIndex(of: e), l.indices.contains(i + d) else { return }
    store.engineOrder = l; store.moveEngine(e, to: l[i + d])
  }
  func dropChip(_ e: String, on target: String) { store.engineOrder = chipOrder; store.moveEngine(e, to: target) }
  /// Translate First: to the front, switched on
  func translateFirst(_ e: String) {
    if let f = chipOrder.first, f != e { dropChip(e, on: f) }
    store.setEngine(e, on: true)
  }
  /// The window's model only: its engine is the first switched-on engine of the stored order (also after a change in Settings)
  func followOrder() {
    guard orderSub == nil else { return }
    if let f = store.chain.first, f != engine { engine = f }
    orderSub = store.$engineOrder.combineLatest(store.$fallback).sink { [weak self] o, on in
      guard let self else { return }
      let ok = Set(self.store.engineList)
      if let f = o.first(where: { ok.contains($0) && on.contains($0) }), f != self.engine { self.engine = f }
    }
  }
}

/// A reading file given again: how it was made. Its languages (the language blocks, source first); build_reader.py's
/// buildinfo (audio type, recorded languages, terms, engines); an older page without it: the recorded audio of its audmap
/// (a Microsoft voice ends in "Neural", the others are Mac voices).
struct PageInfo: Equatable {
  var source: String
  var langs: [String]
  var audio = "none"                       // none | mac | microsoft
  var audioLangs: [String] = []
  var terms: Bool?
  var engines: [String] = []
  var voices: [String: String] = [:]       // the recorded languages' voices
  var flags: [String] = []                 // flagged paragraphs written into a copy (Save Copy with Corrections…)
  var edits = ""                           // corrected sentences written into a copy (Save Copy with Corrections…), JSON
  var level = ""                           // the page's language level (buildinfo "level"); a rebuild keeps it
  var levelMode = "translate"
  var wordRange: [Int]?                    // the ranges its words were chosen with (buildinfo "words" "range")
  var termRange: [Int]?

  static func read(_ u: URL) -> PageInfo? {
    guard ["html", "htm"].contains(u.pathExtension.lowercased()), let d = try? Data(contentsOf: u, options: .mappedIfSafe) else { return nil }
    let s = String(decoding: d, as: UTF8.self)
    let re = try! NSRegularExpression(pattern: #"<div class="v" data-v="([a-z]{2,3})""#)
    var langs: [String] = []
    for m in re.matches(in: s, range: NSRange(s.startIndex..., in: s)) {
      if let r = Range(m.range(at: 1), in: s), !langs.contains(String(s[r])) { langs.append(String(s[r])) }
    }
    guard let first = langs.first else { return nil }
    var p = PageInfo(source: first, langs: langs)
    func json(_ id: String) -> [String: Any]? {
      guard let a = s.range(of: "<script type=\"application/json\" id=\"\(id)\">"),
            let b = s.range(of: "</script>", range: a.upperBound..<s.endIndex) else { return nil }
      return (try? JSONSerialization.jsonObject(with: Data(s[a.upperBound..<b.lowerBound].utf8))) as? [String: Any]
    }
    if let b = json("buildinfo") {
      p.audio = b["audio"] as? String ?? "none"; p.audioLangs = (b["audio_langs"] as? [String] ?? []).filter { langs.contains($0) }
      // terms only when the page really shows term equivalents: an older page could carry "terms": true without any
      p.terms = (b["terms"] as? Bool).map { $0 && s.contains("<span class=\"gl\"") }; p.engines = b["engines"] as? [String] ?? []; p.voices = b["voices"] as? [String: String] ?? [:]
      p.flags = b["flags"] as? [String] ?? []
      if let l = b["level"] as? [String: String] { p.level = l["level"] ?? ""; p.levelMode = l["mode"] ?? "translate" }
      if let r = (b["words"] as? [String: Any])?["range"] as? [String: Any] { p.wordRange = validRange(r["words"]); p.termRange = validRange(r["terms"]) }
      if let e = b["edits"], (e as? [Any])?.isEmpty == false || (e as? [String: Any])?.isEmpty == false,   // the list, or with the word list changes
         let d = try? JSONSerialization.data(withJSONObject: e) { p.edits = String(decoding: d, as: UTF8.self) }
    } else {
      p.terms = s.contains("<span class=\"gl\"") ? true : nil   // term equivalents in the text: built with terms
    }
    if json("buildinfo") == nil, let a = json("audmap") {
      let voices = a.compactMapValues { ($0 as? [String: Any])?["voice"] as? String }.filter { langs.contains($0.key) }
      if !voices.isEmpty {
        p.audio = voices.values.contains { $0.hasSuffix("Neural") } ? "microsoft" : "mac"
        p.audioLangs = langs.filter { voices[$0] != nil }; p.voices = voices
      }
    }
    if !["mac", "microsoft"].contains(p.audio) || p.audioLangs.isEmpty { p.audio = "none"; p.audioLangs = [] }
    return p
  }
}
