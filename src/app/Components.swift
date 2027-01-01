// Components.swift - the external programs the worker needs (pandoc, Poppler, yt-dlp, edge-tts, Node.js, Chrome or Edge,
// Claude Code, Codex CLI): where each was found, and installing one. The lookup itself is in app_paths.py (components.py status);
// installing is components.py install. Nothing is installed without the user's click. What the user sees of them: ComponentsView.swift.
import AppKit
import SwiftUI

struct ComponentInfo: Identifiable {
  let id: String
  let name: String
  let purpose: String
  let without: String
  let required: Bool                    // without it the job can't be made at all (else it is made with less)
  var installable: Bool { !["browser", "codex", "arabic-font", "level-lists"].contains(id) }
  /// Download pages of the components the app can't install
  var links: [(String, String)] { id == "codex" ? [("Install Codex CLI", cliInstallPage["codex"]!)] : Components.browserLinks }
  var action: String { ["poppler", "claude"].contains(id) ? L("Install") : L("Download") }
  var actionHelp: String {
    switch id {
    case "poppler": return L("Installs Poppler with Homebrew")
    case "claude": return L("Downloads Claude Code from Anthropic (about 320 MB), checks its checksum and signature and installs it into your home folder (~/.local); no password needed")
    default: return L("Downloads it into the app's own folder; no password needed")
    }
  }
}

final class Components: ObservableObject {
  static let shared = Components()
  @Published var paths: [String: String] = [:]      // component -> path where it was found
  @Published var homebrew = ""
  @Published var versions: [String: String] = [:]    // component -> version of the found copy
  @Published var appCopies: Set<String> = []          // components found as the copy the app downloaded (tools folder)
  /// The word meanings module's level lists (components.py status "levels"): {"dir", "poppler", "sources": [{id, lang, name,
  /// levels, ships, installed, size, page}]}
  @Published var levels: [String: Any] = [:]
  /// The latest official release of the app's own copies (pandoc, Node.js), from the weekly check (check-updates)
  @Published var latest: [String: String] = UserDefaults.standard.dictionary(forKey: "componentsLatest") as? [String: String] ?? [:]
  @Published var loaded = false
  @Published var busy = ""                          // component being installed
  @Published var progress = ""
  @Published var fraction: Double?                  // the download's share done (the progress bar), nil while unknown
  private var installing: Process?                  // the running install (Cancel interrupts it)
  private var cancelled = false
  @Published var message = ""                       // last result of an installation, shown under its row
  @Published var lastID = ""                        // the component the message belongs to
  var frozen = false                                // the off-screen renderer sets the status itself

  let all: [ComponentInfo] = [
    ComponentInfo(id: "pandoc", name: "pandoc", purpose: L("Reads .docx files."), without: L("Without it, .docx files can't be read."), required: true),
    ComponentInfo(id: "poppler", name: "Poppler", purpose: L("Reads the text of PDF files."), without: L("Without it, PDF files can't be read."), required: true),
    ComponentInfo(id: "yt-dlp", name: "yt-dlp", purpose: L("Gets the subtitles of YouTube videos."), without: L("Without it, YouTube links can't be used."), required: true),
    ComponentInfo(id: "trafilatura", name: "trafilatura", purpose: L("Takes the main text of web pages, without menus and adverts."), without: L("Without it, links to web pages can't be used; YouTube links and copied text work."), required: false),
    ComponentInfo(id: "edge-tts", name: "edge-tts", purpose: L("Records audio with Microsoft's natural voices."), without: L("Without it, the Mac voice is used."), required: false),
    ComponentInfo(id: "node", name: "Node.js", purpose: L("Needed to record audio into the reading file with a natural voice, so it can be read aloud with the screen locked."),
                  without: L("Without it, no audio is recorded; the browser still reads the file aloud, but not with a natural voice and not while the screen is locked."), required: false),
    ComponentInfo(id: "browser", name: L("Chrome or Edge"), purpose: L("Needed to record audio: it reads the page the way the browser will read it aloud."),
                  without: L("Recorded audio can't be made. The browser still reads the file aloud, but not with a natural voice and not while the screen is locked. Install Chrome or Edge and the next reading file gets recorded audio too."), required: false),
    ComponentInfo(id: "arabic-font", name: L("Arabic font (Shaikh Hamdullah Mushaf)"),
                  purpose: L("The mushaf script for Arabic text in reading files. You download it from its publisher for your own use; the app carries Amiri."),
                  without: L("Amiri in use (built in)"), required: false),
    ComponentInfo(id: "level-lists", name: L("Level Lists"),
                  purpose: L("Word meanings leave out the words a reader at the chosen word level already knows: an English or German word that these lists put below that level. The lists come from their publishers for your own use and are not passed on."),
                  without: L("Without them, English words are checked only against the built-in CEFR-J list (A1–B2) and German words are not checked."), required: false),
    ComponentInfo(id: "claude", name: "Claude Code", purpose: L("The Claude translation engine: translates with your Claude login, no API key."),
                  without: L("Without it, the Claude engine can't be used; the other engines work."), required: false),
    ComponentInfo(id: "codex", name: "Codex CLI", purpose: L("The Codex translation engine: translates with your ChatGPT login, no API key."),
                  without: L("Without it, the Codex engine can't be used; the other engines work."), required: false),
  ]
  static let browserLinks: [(String, String)] = [("Get Chrome", "https://www.google.com/chrome/"), ("Get Edge", "https://www.microsoft.com/edge/download")]

  func info(_ id: String) -> ComponentInfo? { all.first { $0.id == id } }
  /// Recorded audio needs Node.js and a browser; while one is missing the audio choices are dimmed (true until the status is known)
  var audioReady: Bool { !loaded || (paths["node"] != nil && paths["browser"] != nil) }
  var skipped: Set<String> { Set(Store.shared.skippedComponents) }

  func python(_ args: [String], started: ((Process) -> Void)? = nil, line: ((String) -> Void)? = nil) -> Data {
    let p = Process(); let o = Pipe(); p.standardOutput = o; p.standardError = Pipe()
    p.executableURL = URL(fileURLWithPath: Store.shared.workerPython)
    p.arguments = ["-B", (Store.shared.workerScript as NSString).deletingLastPathComponent + "/components.py"] + args
    guard (try? p.run()) != nil else { return Data() }
    started?(p)
    var all = Data()
    if let line {
      let h = o.fileHandleForReading
      var buf = Data()
      while case let d = h.availableData, !d.isEmpty {
        all.append(d); buf.append(d)
        while let nl = buf.firstIndex(of: 0x0A) {
          let s = String(decoding: buf[buf.startIndex..<nl], as: UTF8.self); buf.removeSubrange(buf.startIndex...nl); line(s)
        }
      }
    } else { all = o.fileHandleForReading.readDataToEndOfFile() }
    p.waitUntilExit()
    return all
  }

  /// Looks for every component again (the window, a finished installation, coming back to the app)
  func refresh(done: (() -> Void)? = nil) {
    if frozen { done?(); return }
    DispatchQueue.global().async {
      let o = (try? JSONSerialization.jsonObject(with: self.python(["status"]))) as? [String: Any] ?? [:]
      DispatchQueue.main.async {
        self.paths = o.compactMapValues { $0 as? String }.filter { $0.key != "homebrew" }
        self.versions = o["versions"] as? [String: String] ?? [:]
        self.appCopies = Set(o["app_copies"] as? [String] ?? [])
        self.levels = o["levels"] as? [String: Any] ?? [:]
        self.checkUpdatesWeekly()
        self.homebrew = o["homebrew"] as? String ?? ""; self.loaded = !o.isEmpty
        done?()
      }
    }
  }

  /// Downloads or installs one component; done(true) when it is found afterwards
  func install(_ id: String, done: @escaping (Bool) -> Void) {
    busy = id; progress = ""; message = ""; fraction = nil; cancelled = false
    DispatchQueue.global().async {
      var ok = false, msg = ""
      _ = self.python(["install", id], started: { p in DispatchQueue.main.async { self.installing = p } }) { s in
        guard let e = (try? JSONSerialization.jsonObject(with: Data(s.utf8))) as? [String: Any] else { return }
        switch e["event"] as? String {
        case "progress": DispatchQueue.main.async { self.progress = e["detail"] as? String ?? ""; self.fraction = e["fraction"] as? Double }
        case "done": ok = true
        case "opened": msg = L("Homebrew's installer is open: enter your password there, then press Install again.")
        case "error": msg = LF("It could not be installed: %@", e["detail"] as? String ?? "")
        case "warning": msg = e["detail"] as? String ?? ""            // installed, with something to check (Claude Code's signature)
        default: break
        }
      }
      DispatchQueue.main.async {
        if self.cancelled { msg = L("Cancelled; nothing was installed.") }
        self.busy = ""; self.progress = ""; self.fraction = nil; self.installing = nil; self.message = msg
        if ok { self.unskip(id) }
        if ok && id == "claude" { EngineStatus.shared.check(id, host: Store.shared.claudeHost) }   // Settings > Translation and the row: Login required
        self.refresh { done(ok) }
      }
    }
  }

  /// Cancel: the download stops (SIGINT: components.py leaves its temporary folder clean), nothing is installed
  func cancelInstall() { cancelled = true; installing?.interrupt() }

  /// Once a week, when the app uses copies it downloaded (pandoc, Node.js): their latest official release (check-updates);
  /// a failed check (offline) is tried again at the next refresh
  func checkUpdatesWeekly(now: Date = Date()) {
    let d = UserDefaults.standard
    guard !appCopies.isEmpty, now.timeIntervalSince(d.object(forKey: "componentsCheckedAt") as? Date ?? .distantPast) > 7 * 86400 else { return }
    DispatchQueue.global().async {
      let o = (try? JSONSerialization.jsonObject(with: self.python(["check-updates"]))) as? [String: [String: Any]] ?? [:]
      let found = o.compactMapValues { $0["latest"] as? String }
      DispatchQueue.main.async {
        guard !found.isEmpty else { return }
        self.latest.merge(found) { $1 }
        d.set(self.latest, forKey: "componentsLatest"); d.set(now, forKey: "componentsCheckedAt")
      }
    }
  }
  /// "Update to 3.15" when the weekly check found a newer release of the app's own copy; installing it is the same checked
  /// download (checksum) as Download
  func update(_ id: String) -> String? {
    guard appCopies.contains(id), let new = latest[id], let have = versions[id], Components.newer(new, than: have) else { return nil }
    return new
  }
  static func newer(_ a: String, than b: String) -> Bool {
    let n = { (s: String) in s.split(whereSeparator: { !$0.isNumber }).compactMap { Int($0) } }
    return n(a).lexicographicallyPrecedes(n(b)) == false && n(a) != n(b)
  }

  func skip(_ id: String) {
    var s = Store.shared.skippedComponents; if !s.contains(id) { s.append(id) }
    Store.shared.skippedComponents = s; Store.shared.save()
  }
  func unskip(_ id: String) { Store.shared.skippedComponents.removeAll { $0 == id }; Store.shared.save() }
}
