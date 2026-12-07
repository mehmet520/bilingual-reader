// Worker.swift - runs make_reader.py --events and turns its NDJSON lines into state for the window.
import AppKit

struct LangProgress: Identifiable { let id: String; var done = 0; var total = 0; var engine = "" }

enum Phase: Equatable { case idle, running, done, failed, stopped }

final class Worker: ObservableObject {
  @Published var phase: Phase = .idle
  @Published var stage = ""                     // the window's steps: split | translate | check | page (read, language -> split; audio -> page)
  @Published var step = ""                      // the worker's own stage: read | language | split | translate | check | audio | page
  @Published var langs: [String: LangProgress] = [:]
  @Published var langOrder: [String] = []
  @Published var warnings: [String] = []
  @Published var error = ""
  @Published var resultHTML = ""
  @Published var resultFolder = ""
  @Published var report: [String: Any] = [:]
  @Published var seconds = 0.0
  @Published var punctDone = 0
  @Published var punctTotal = 0
  @Published var punctSkipped = false          // YouTube had already punctuated the captions
  @Published var missing: [String] = []         // components the job did not find ("missing" events); the window asks
  var onFinish: ((Worker) -> Void)?             // called once when the job has ended (done or failed): notification
  private var proc: Process?
  private var buffer = Data()

  func start(python: String, arguments: [String], targets: [String]) {
    phase = .running; stage = ""; step = ""; missing = []; punctDone = 0; punctTotal = 0; punctSkipped = false; warnings = []; error = ""; resultHTML = ""; resultFolder = ""; report = [:]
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
    p.environment = env
    let out = Pipe(); p.standardOutput = out; p.standardError = Pipe()
    out.fileHandleForReading.readabilityHandler = { [weak self] h in
      let d = h.availableData
      if d.isEmpty { return }
      DispatchQueue.main.async { self?.consume(d) }
    }
    p.terminationHandler = { [weak self] pr in
      out.fileHandleForReading.readabilityHandler = nil
      // the last lines may still be in the pipe (OrtakPencere tuzagi): read them before finishing
      let rest = out.fileHandleForReading.readDataToEndOfFile()
      DispatchQueue.main.async {
        guard let self else { return }
        if !rest.isEmpty { self.consume(rest) }
        self.consume(Data("\n".utf8))
        if self.phase == .running {
          if pr.terminationStatus == 0 && !self.resultHTML.isEmpty { self.phase = .done }
          else { self.phase = .failed; if self.error.isEmpty { self.error = L("The worker stopped without a result.") } }
        }
        self.proc = nil
        if self.phase == .done || self.phase == .failed { self.onFinish?(self) }
      }
    }
    do { try p.run(); proc = p } catch { phase = .failed; self.error = error.localizedDescription }
  }

  /// Stops the whole process group (worker, claude/ssh, build_reader). The worker removes its temporary files.
  func stop() {
    guard let p = proc, p.isRunning else { return }
    kill(-p.processIdentifier, SIGTERM)
    p.terminate()
    phase = .stopped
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

  private func handle(_ e: [String: Any]) {
    switch e["event"] as? String {
    case "progress":
      step = e["stage"] as? String ?? step
      stage = ["read": "split", "language": "split", "audio": "page"][step] ?? step
      if stage == "punctuate" && e["skipped"] != nil { punctSkipped = true }
      if stage == "punctuate" { punctDone = e["done"] as? Int ?? punctDone; punctTotal = e["total"] as? Int ?? punctTotal }
      if stage == "translate", let l = e["lang"] as? String {
        var p = langs[l] ?? LangProgress(id: l)
        p.done = e["done"] as? Int ?? p.done; p.total = e["total"] as? Int ?? p.total; p.engine = e["engine"] as? String ?? p.engine
        langs[l] = p
      }
    case "warning":
      let lang = (e["lang"] as? String).map { langName($0) } ?? ""
      switch e["code"] as? String {
      case "untranslated_sentences":
        warnings.append(LF("%@: %d sentences stayed in the source language.", lang, e["count"] as? Int ?? 0))
      case "punctuation_engine_failed":
        warnings.append(LF("Punctuation: %@ failed (%@); trying the next model.", e["engine"] as? String ?? "", e["detail"] as? String ?? ""))
      case "punctuation_skipped":
        warnings.append(L("Punctuation could not be fixed; the captions are used as they are."))
      case "engine_failed":
        warnings.append(LF("%@: %@ failed (%@); the next engine took over.", lang, e["engine"] as? String ?? "", e["detail"] as? String ?? ""))
      default:
        warnings.append(e["detail"] as? String ?? "\(e)")
      }
    case "summary":
      resultHTML = e["html"] as? String ?? ""; resultFolder = e["folder"] as? String ?? ""
      seconds = e["seconds"] as? Double ?? 0; report = e["report"] as? [String: Any] ?? [:]
      phase = .done
    case "error":
      error = e["detail"] as? String ?? ""; phase = .failed
    case "missing":
      if let c = e["component"] as? String, !missing.contains(c) { missing.append(c) }
    case "stopped":
      phase = .stopped
    default: break
    }
  }
}


extension Worker {
  /// "When finished" (Settings > General): open the reading file in the browser, show it in Finder, or nothing.
  /// The window and the services (no window) both use this; the worker itself runs quietly and opens nothing.
  func openResult() {
    guard phase == .done, !resultHTML.isEmpty else { return }
    switch Store.shared.openAfter {
    case "browser": NSWorkspace.shared.open(URL(fileURLWithPath: resultHTML))
    case "finder": NSWorkspace.shared.activateFileViewerSelecting([URL(fileURLWithPath: resultHTML)])
    default: break
    }
  }
}
