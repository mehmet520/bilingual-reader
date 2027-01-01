// Worker.swift - runs make_reader.py --events and turns its NDJSON lines into state for the window.
import AppKit

struct LangProgress: Identifiable { let id: String; var done = 0; var total = 0; var engine = "" }
struct FileResult: Identifiable { let id = UUID(); let html: String; let folder: String; var source = ""; var langs: [String] = []; var report: [String: Any] = [:] }
struct FileError: Identifiable { let id = UUID(); let source: String; let detail: String }

enum Phase: Equatable { case idle, running, done, failed, stopped }

final class Worker: ObservableObject {
  @Published var phase: Phase = .idle
  @Published var stopping = false               // Stop was pressed; the process has not ended yet
  @Published var startedAt = Date()             // the progress shows the time since
  @Published var waiting = ""                   // why the job waits (a provider's limit, macOS's text recognition), until the next progress
  /// ÖNERİ-275: while a limit makes the job wait, the engines after the waiting one (name, label): "Continue with …" sends
  /// the rest to one of them at once (a "skip" line in the control file the worker reads); "Wait" hides the choice
  struct WaitEngine: Identifiable { let name: String; let label: String; var id: String { name } }
  @Published var waitNext: [WaitEngine] = []
  @Published var waitChosen = false
  private var controlFile: URL?
  func continueWith(_ name: String) {
    guard let f = controlFile else { return }
    try? Data("skip \(name)\n".utf8).write(to: f)
    waitChosen = true
  }
  func keepWaiting() { waitChosen = true }
  @Published var source = ""                    // the job's source, for the progress title
  @Published var stage = ""                     // the window's steps: split | translate | check | page (read, language -> split; audio -> page)
  @Published var step = ""                      // the worker's own stage: read | language | split | translate | check | audio | page
  @Published var steps: [String] = []           // the stages in the order they came (the panel lists them)
  @Published var langs: [String: LangProgress] = [:]
  @Published var langOrder: [String] = []
  @Published var warnings: [String] = []
  @Published var error = ""
  @Published var errorCode = ""                 // an engine's error has one (no_engine, limit …): the window shows the button to the engines' settings
  @Published var resultHTML = ""
  @Published var resultFolder = ""
  @Published var report: [String: Any] = [:]
  @Published var seconds = 0.0
  @Published var punctDone = 0
  @Published var punctTotal = 0
  @Published var punctSkipped = false          // YouTube had already punctuated the captions
  @Published var missing: [String] = []         // components the job did not find ("missing" events); the window asks
  @Published var results: [FileResult] = []    // every reading file the job made (file_done events)
  @Published var fileErrors: [FileError] = []   // every source that failed (file_error events)
  /// Called exactly once when the job has ended, whatever the end: done, failed, stopped or a worker that never started
  var onFinish: ((Worker) -> Void)?
  private var proc: Process?
  private var buffer = Data()
  private var runID = UUID()                    // the process callbacks belong to this run; a late one of an old run is ignored
  private var ended = true
  private var stopRequested = false
  private var finished: (ok: Int, failed: Int)?

  func start(python: String, arguments: [String], targets: [String]) {
    phase = .running; stage = ""; step = ""; steps = []; missing = []; results = []; fileErrors = []
    ended = false; stopRequested = false; stopping = false; waiting = ""; startedAt = Date(); finished = nil; seconds = 0; runID = UUID(); let id = runID; punctDone = 0; punctTotal = 0; punctSkipped = false; warnings = []; error = ""; errorCode = ""; resultHTML = ""; resultFolder = ""; report = [:]
    langOrder = targets; langs = Dictionary(uniqueKeysWithValues: targets.map { ($0, LangProgress(id: $0)) })
    buffer = Data()
    let p = Process()
    p.executableURL = URL(fileURLWithPath: python)
    p.arguments = arguments + ["--events"]
    var env = ProcessInfo.processInfo.environment
    env["PATH"] = "/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin"
    env["PYTHONDONTWRITEBYTECODE"] = "1"          // never write __pycache__ into the signed app
    env["OKUMA_SESSIZ"] = "1"                     // the window reports; no notification, no Finder window
    env["OKUMA_T0"] = String(Date().timeIntervalSince1970)   // the job log's step times start here
    let cf = FileManager.default.temporaryDirectory.appendingPathComponent("bilingual-reader-control-\(id.uuidString)")
    FileManager.default.createFile(atPath: cf.path, contents: Data()); controlFile = cf; waitNext = []; waitChosen = false
    env["OKUMA_CONTROL"] = cf.path                // ÖNERİ-275: "Continue with …" while a limit makes the job wait
    p.environment = env
    let out = Pipe(); p.standardOutput = out
    // stderr into the log folder, never into an unread pipe (a full pipe would block the worker)
    p.standardError = Worker.stderrFile()
    out.fileHandleForReading.readabilityHandler = { [weak self] h in
      let d = h.availableData
      if d.isEmpty { return }
      DispatchQueue.main.async { guard let self, self.runID == id else { return }; self.consume(d) }
    }
    p.terminationHandler = { [weak self] pr in
      out.fileHandleForReading.readabilityHandler = nil
      // the last lines may still be in the pipe: read them before finishing
      let rest = out.fileHandleForReading.readDataToEndOfFile()
      DispatchQueue.main.async {
        guard let self, self.runID == id else { return }   // a late end of an older job changes nothing
        if !rest.isEmpty { self.consume(rest) }
        self.consume(Data("\n".utf8))
        self.proc = nil
        self.finish(exitCode: pr.terminationStatus)
      }
    }
    do { try p.run(); proc = p } catch {
      self.error = error.localizedDescription
      finish(exitCode: -1)
    }
  }

  /// The one place that decides how a job ended and tells onFinish, once: stopped by the user; done when at least one
  /// reading file was made (the "finished" event or the files themselves; failed sources are listed); else failed.
  private func finish(exitCode: Int32) {
    guard !ended else { return }
    ended = true; stopping = false; waiting = ""
    if stopRequested && exitCode != 0 { phase = .stopped }   // 0: Stop came when the last file was already in its place
    else if !results.isEmpty && (finished?.ok ?? results.count) > 0 {
      phase = .done
      for f in fileErrors { warnings.append(LF("%@: %@", (f.source as NSString).lastPathComponent, f.detail)) }
    } else {
      phase = .failed
      if error.isEmpty { error = fileErrors.first?.detail ?? L("The worker stopped without a result.") }
    }
    onFinish?(self)
  }

  /// The worker's stderr: ~/Library/Logs/<bundle id>/worker-stderr.log, else nowhere
  static func stderrFile() -> FileHandle {
    let dir = NSHomeDirectory() + "/Library/Logs/" + AppPaths.appID, path = dir + "/worker-stderr.log"
    try? FileManager.default.createDirectory(atPath: dir, withIntermediateDirectories: true)
    if !FileManager.default.fileExists(atPath: path) { FileManager.default.createFile(atPath: path, contents: nil) }
    guard let h = FileHandle(forWritingAtPath: path) else { return FileHandle.nullDevice }
    h.seekToEndOfFile()
    return h
  }

  /// Two reports of the same job (one per file): the engine counts and untranslated sentences add up per language
  static func merge(_ a: [String: Any], _ b: [String: Any]) -> [String: Any] {
    var langs = a["langs"] as? [String: Any] ?? [:]
    for (l, v) in b["langs"] as? [String: Any] ?? [:] {
      let x = langs[l] as? [String: Any] ?? [:], y = v as? [String: Any] ?? [:]
      var eng = x["engines"] as? [String: Int] ?? [:]
      for (k, n) in y["engines"] as? [String: Int] ?? [:] { eng[k, default: 0] += n }
      langs[l] = ["engines": eng, "untranslated": (x["untranslated"] as? Int ?? 0) + (y["untranslated"] as? Int ?? 0)]
    }
    var out = a; out["langs"] = langs
    return out
  }
  /// Sentences that stayed in the source language, over every target language
  var untranslated: Int { (report["langs"] as? [String: Any] ?? [:]).values.reduce(0) { $0 + (($1 as? [String: Any])?["untranslated"] as? Int ?? 0) } }

  /// How long a job may take to end after Stop (its clean-up takes a second or two); then it is ended by force. The tests take less.
  static let stopGrace = Double(ProcessInfo.processInfo.environment["OKUMA_STOP_GRACE"] ?? "") ?? 15

  /// Stops the whole process group (worker, claude/ssh, build_reader). The worker removes its temporary files.
  func stop() {
    guard let p = proc, p.isRunning else { return }
    stopRequested = true
    kill(-p.processIdentifier, SIGTERM)
    p.terminate()
    stopping = true                               // phase becomes .stopped in finish(), when the process has ended
    let id = runID
    DispatchQueue.main.asyncAfter(deadline: .now() + Worker.stopGrace) { [weak self] in
      guard let self, self.runID == id, self.stopping else { return }
      if p.isRunning { kill(-p.processIdentifier, SIGKILL); kill(p.processIdentifier, SIGKILL) }
      // ended, but a helper of it still holds its output open: the last lines are not waited for
      DispatchQueue.main.asyncAfter(deadline: .now() + 2) { [weak self] in
        guard let self, self.runID == id, self.stopping else { return }
        self.proc = nil; self.finish(exitCode: 143)
      }
    }
  }

  private func consume(_ d: Data) {
    buffer.append(d)
    while let nl = buffer.firstIndex(of: 0x0A) {
      let line = buffer[buffer.startIndex..<nl]
      buffer.removeSubrange(buffer.startIndex...nl)
      guard !line.isEmpty, let o = try? JSONSerialization.jsonObject(with: line) as? [String: Any] else { continue }
      handle(o)
    }
  }

  /// The engine an event names, as the screen names it (the worker sends both: "groq" and "Groq"); prefix "next_": the one that took over
  private static func name(_ e: [String: Any], _ prefix: String = "") -> String {
    e[prefix + "label"] as? String ?? e[prefix.isEmpty ? "engine" : "next"] as? String ?? ""
  }

  private func handle(_ e: [String: Any]) {
    switch e["event"] as? String {
    case "waiting" where e["reason"] as? String == "ocr":   // one picture takes longer than 10 s to read (make_reader.py read_picture)
      waiting = L("macOS is preparing its text recognition; this can take a few minutes."); waitNext = []
    case "waiting":                               // a provider's limit: the job waits as long as the provider says
      waiting = LF("%@ limit: waiting %d s", e["engine"] as? String ?? "", Int(e["seconds"] as? Double ?? 0))
      waitNext = (e["next"] as? [[String: Any]] ?? []).compactMap { x in (x["name"] as? String).map { WaitEngine(name: $0, label: x["label"] as? String ?? $0) } }
      waitChosen = false
    case "progress":
      waiting = ""; waitNext = []
      step = e["stage"] as? String ?? step
      if !step.isEmpty && steps.last != step { steps.append(step) }
      stage = ["read": "split", "language": "split", "breaks": "split", "audio": "page"][step] ?? step
      if stage == "punctuate" && e["skipped"] != nil { punctSkipped = true }
      if stage == "punctuate" { punctDone = e["done"] as? Int ?? punctDone; punctTotal = e["total"] as? Int ?? punctTotal }
      if stage == "translate", let l = e["lang"] as? String {
        var p = langs[l] ?? LangProgress(id: l)
        p.done = e["done"] as? Int ?? p.done; p.total = e["total"] as? Int ?? p.total; p.engine = Worker.name(e).isEmpty ? p.engine : Worker.name(e)
        langs[l] = p
      }
    case "warning":
      let lang = (e["lang"] as? String).map { langName($0) } ?? "", why = e["reason"] as? String ?? e["detail"] as? String ?? ""
      switch e["code"] as? String {
      case "untranslated_sentences":
        warnings.append(LF("%@: %d sentences stayed in the source language.", lang, e["count"] as? Int ?? 0))
      case "punctuation_engine_failed":
        warnings.append(LF("Punctuation: %@ failed (%@); trying the next model.", Worker.name(e), why))
      case "punctuation_skipped":
        warnings.append(L("Punctuation could not be fixed; the captions are used as they are."))
      case "audio_skipped":
        let ls = (e["langs"] as? [String] ?? []).map { langName($0) }.joined(separator: ", ")
        warnings.append(LF("No recorded audio for %@; the page reads it with the browser's voice.", ls))
      case "engine_failed":
        let next = Worker.name(e, "next_")
        warnings.append(next.isEmpty ? LF("%@: %@ failed (%@); no other engine was left.", lang, Worker.name(e), why)
                                     : LF("%@: %@ failed (%@); %@ took over.", lang, Worker.name(e), why, next))
      case "engine_skipped":
        warnings.append(LF("%@: %@ was not waited for (its limit); %@ took over.", lang, Worker.name(e), Worker.name(e, "next_")))
      case "words_failed":                        // one message however many parts failed; the engine's text is in the log
        let t = L("Some word meanings could not be added. Check the engine in Settings > Translation and make the file again.")
        if !warnings.contains(t) { warnings.append(t) }
      case "check_failed":                        // the second engine's check could not run; the translation stands
        warnings.append(L("The second engine could not check the translation; the translation is kept as it is. Check the engine in Settings > Translation and check again from the reading page."))
      case "breaks_check_failed":
        warnings.append(L("The engines could not check the paragraph breaks; the paragraphs are kept as they are in the source."))
      case "breaks_not_applied":
        warnings.append(L("Joined paragraphs were not applied: the reading file's kept translations have other paragraphs than the source."))
      case "web_clean_failed":
        warnings.append(L("The engine could not remove the parts that are not the article; the whole extracted text is used."))
      case "level_needs_ai":
        warnings.append(L("The language level needs an AI engine; the text was translated without the level."))
      case "words_type":
        warnings.append(L("The AI did not say whether the text is technical, so only words got meanings. Settings > Words > Text type can set it."))
      case "ocr_pages", "ocr_partial", "ocr_pictures":   // what the text recognition of macOS left out (make_reader.py OCR_GAPS)
        let ps = (e["pages"] as? [Int] ?? []).map(String.init).joined(separator: ", ")
        warnings.append(ps.isEmpty ? L("Some lines of the image may be missing. Compare the reading file with the original.")
          : e["code"] as? String == "ocr_pages" ? LF("Missing from the reading file: page %@. macOS text recognition gave no answer; make the file again in a few minutes.", ps)
          : e["code"] as? String == "ocr_partial" ? LF("Some lines may be missing (page %@). Compare the reading file with the original.", ps)
          : LF("The text in the pictures of page %@ could not be read; the page's own text is complete.", ps))
      case "missing_slides":                      // a presentation: what it shows there is a picture (document_source.py)
        warnings.append(LF("Not in the reading file: slide %@, because it shows only pictures. To have the text in the pictures read, save the presentation as PDF and choose the PDF.",
                           (e["pages"] as? [Int] ?? []).map(String.init).joined(separator: ", ")))
      case "missing_parts":
        warnings.append(LF("The book file is damaged. Number of missing parts, in the reading file too: %d.", (e["pages"] as? [Int] ?? []).count))
      case "engine_slow":
        warnings.append(LF("%@: %@ was slow; %@ took over the rest.", lang, Worker.name(e), Worker.name(e, "next_")))
      default:
        warnings.append(e["detail"] as? String ?? "\(e)")
      }
    case "file_done":                             // one source made; the job may go on with the next
      let html = e["html"] as? String ?? "", folder = e["folder"] as? String ?? ""
      let r = e["report"] as? [String: Any] ?? [:]
      results.append(FileResult(html: html, folder: folder, source: e["source"] as? String ?? "", langs: e["langs"] as? [String] ?? [], report: r))
      if resultHTML.isEmpty { resultHTML = html; resultFolder = folder }
      seconds += e["seconds"] as? Double ?? 0; report = Worker.merge(report, r)   // every file's engines and untranslated sentences
    case "file_error", "error":
      let d = e["detail"] as? String ?? ""
      fileErrors.append(FileError(source: e["source"] as? String ?? "", detail: d))
      if error.isEmpty { error = d; errorCode = e["code"] as? String ?? "" }
    case "finished":
      finished = (e["ok"] as? Int ?? 0, e["failed"] as? Int ?? 0)
    case "missing":
      if let c = e["component"] as? String, !missing.contains(c) { missing.append(c) }
    case "stopped":
      stopRequested = true
    default: break
    }
  }
}
