// Components.swift - the external programs the worker needs (pandoc, Poppler, yt-dlp, edge-tts, Node.js, Chrome or Edge,
// Claude Code, Codex CLI):
// their status, the Components window, and the question shown when a job finds one missing. The lookup itself is in
// app_paths.py (components.py status); installing is components.py install. Nothing is installed without the user's click.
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

/// One component: what it is for, its status, its button, what does not work without it
struct ComponentRow: View {
  @ObservedObject var c = Components.shared
  @ObservedObject var engines = EngineStatus.shared
  let info: ComponentInfo
  /// Just installed here and not signed in yet: the row names the next step (later Settings > Translation shows it)
  var needsLogin: Bool {
    info.id == "claude" && c.lastID == info.id && c.paths[info.id] != nil && Store.shared.claudeHost.isEmpty && engines.cli[info.id]?.state == "login"
  }
  var body: some View {
    if info.id == "arabic-font" { ArabicFontRow(info: info) } else if info.id == "level-lists" { LevelListsRow(info: info) } else { row }
  }
  var row: some View {
    VStack(alignment: .leading, spacing: 4) {
      HStack(alignment: .firstTextBaseline) {
        Text(info.name).fontWeight(.semibold)
        if c.paths[info.id] != nil {
          Label(c.versions[info.id].map { LF("Found · %@", $0) } ?? L("Found"), systemImage: "checkmark.circle.fill").foregroundStyle(Color.okGreen).font(.callout)
        } else if !c.loaded {
          Text(L("Checking…")).foregroundStyle(Color.subtle).font(.callout)
        } else {
          if c.skipped.contains(info.id) { Label(L("Skipped"), systemImage: "exclamationmark.circle").foregroundStyle(Color.subtle).font(.callout) }
          else { WarnLabel(L("Missing"), symbol: "exclamationmark.circle").font(.callout) }
        }
        Spacer()
        if c.loaded && c.paths[info.id] == nil { ComponentButtons(info: info) }
        if let v = c.update(info.id) {
          Button(LF("Update to %@", v)) { c.lastID = info.id; c.install(info.id) { _ in } }.disabled(!c.busy.isEmpty)
            .help(L("Downloads the latest official release and checks its checksum; the old copy goes to the Trash"))
        }
      }
      if let p = c.paths[info.id] {
        Text((c.appCopies.contains(info.id) ? L("The app's own copy: ") : "") + p)
          .font(.system(size: 11)).foregroundStyle(Color.pathBrown).lineLimit(1).truncationMode(.middle).textSelection(.enabled)
      }
      Text(info.purpose).font(.callout).fixedSize(horizontal: false, vertical: true)
      if c.paths[info.id] == nil && c.loaded {
        Text(info.without).font(.callout).foregroundStyle(Color.subtle).fixedSize(horizontal: false, vertical: true)
        if info.id == "poppler" && c.homebrew.isEmpty {
          Note(L("Poppler is installed with Homebrew, which is missing too: Install opens Homebrew's installer first (it asks for your password)."))
        }
      }
      if needsLogin { EngineBadge(name: info.id, state: engines.cli[info.id]) }
      if c.busy == info.id { InstallProgress() }
      if !c.message.isEmpty && c.busy.isEmpty && c.lastID == info.id && (c.paths[info.id] == nil || info.id == "claude") { Warn(c.message) }
    }
  }
}

/// Download / Install, or the browser links: the same buttons in the Components window and in the question during a job
struct ComponentButtons: View {
  @ObservedObject var c = Components.shared
  let info: ComponentInfo
  var after: ((Bool) -> Void)? = nil
  var body: some View {
    HStack {
      if info.installable {
        Button(info.action) { c.lastID = info.id; c.install(info.id) { ok in after?(ok) } }
          .disabled(!c.busy.isEmpty)
          .help(info.actionHelp)
      } else {
        ForEach(info.links, id: \.0) { l in
          Button(L(l.0)) { NSWorkspace.shared.open(URL(string: l.1)!) }.help(LF("Opens the download page: %@", l.1))
        }
      }
    }
  }
}

struct ComponentsView: View {
  @ObservedObject var c = Components.shared
  var header = true                                 // the Settings tab has its own label
  var body: some View {
    VStack(alignment: .leading, spacing: 12) {
      if header {
        HStack(spacing: 12) {
          Image(nsImage: NSApp.applicationIconImage).resizable().frame(width: 48, height: 48)
          Text(L("Components")).font(.title2.weight(.semibold))
        }
      }
      Text(L("Bilingual Reader uses these programs. Homebrew's and the system's copies come first; the app's own downloaded copy is used only when there is none. A missing one is asked for when a reading file needs it."))
        .font(.callout).foregroundStyle(Color.subtle).fixedSize(horizontal: false, vertical: true)
      ScrollView {
        VStack(alignment: .leading, spacing: 14) {
          ForEach(c.all) { i in ComponentRow(info: i); Divider() }
        }
      }
    }
    .padding(20)
    .frame(minWidth: 560, idealWidth: 620, minHeight: 520)
    .onAppear { c.refresh() }
    // the list looks again whenever the app or a window comes to the front (a program installed meanwhile is found)
    .onReceive(NotificationCenter.default.publisher(for: NSApplication.didBecomeActiveNotification)) { _ in c.refresh() }
    .onReceive(NotificationCenter.default.publisher(for: NSWindow.didBecomeKeyNotification)) { _ in c.refresh() }
  }
}

/// During a job: a component is missing. Download (or Install) runs the job again; Skip goes on without it when it can.
struct MissingPane: View {
  @ObservedObject var c = Components.shared
  let id: String
  let skip: () -> Void
  let rerun: () -> Void
  var body: some View {
    let info = c.info(id)!
    VStack(alignment: .leading, spacing: 10) {
      WarnLabel(LF("%@ is missing", info.name), symbol: "puzzlepiece.extension").font(.title3.weight(.semibold))
      Text(info.purpose).fixedSize(horizontal: false, vertical: true)
      Text(info.without).foregroundStyle(Color.subtle).fixedSize(horizontal: false, vertical: true)
      if info.id == "poppler" && c.homebrew.isEmpty {
        Note(L("Poppler is installed with Homebrew, which is missing too: Install opens Homebrew's installer first (it asks for your password)."))
      }
      if c.busy == id { InstallProgress() }
      if !c.message.isEmpty && c.busy.isEmpty { Warn(c.message) }
      HStack {
        ComponentButtons(info: info) { ok in if ok { rerun() } }
        Button(["node", "browser", "edge-tts"].contains(id) ? L("Continue Without Audio") : L("Skip")) { c.skip(id); skip() }.disabled(!c.busy.isEmpty)
          .help(info.required || !["node", "browser", "edge-tts"].contains(id) ? L("This file can't be made without it") : L("Makes the reading file without it"))
      }
    }
    // a program installed outside the app (Chrome, Edge, Codex) is found when the user comes back: the job runs again
    .onReceive(NotificationCenter.default.publisher(for: NSApplication.didBecomeActiveNotification)) { _ in
      if !info.installable { c.refresh { if c.paths[id] != nil { rerun() } } }
    }
  }
}

/// First launch: how to start, the option for ⌃⌥⇧T in every app, and only the components a reading file can't do without
/// when one of them is missing (the full list stays in Settings > Components)
struct FirstLaunchSheet: View {
  @ObservedObject var c = Components.shared
  @Environment(\.openSettings) private var openSettings
  let done: () -> Void
  var missingRequired: [ComponentInfo] { c.loaded ? c.all.filter { $0.required && c.paths[$0.id] == nil } : [] }
  var body: some View {
    VStack(alignment: .leading, spacing: 14) {
      HStack(spacing: 12) {
        Image(nsImage: NSApp.applicationIconImage).resizable().frame(width: 48, height: 48).accessibilityHidden(true)
        Text(L("Welcome to Bilingual Reader")).font(.title2.weight(.semibold))
      }
      VStack(alignment: .leading, spacing: 10) {
        Step(n: 1, text: L("Paste or type a text, choose a file, or paste a YouTube link."))
        Step(n: 2, text: L("Choose the languages to translate into. Settings > Languages adds more."))
        Step(n: 3, text: L("Press Make Reading File (⌘ ↩). Open shows the reading file in your browser."))
      }
      Text(L("From Finder and other apps: ⌃ ⌥ ⇧ R makes a reading file from the selected files, ⌃ ⌥ ⇧ T from the selected text."))
        .font(.callout).foregroundStyle(Color.subtle).fixedSize(horizontal: false, vertical: true)
      if !missingRequired.isEmpty {
        Warn(LF("Missing for some files: %@. Download them in Settings > Components.", missingRequired.map(\.name).joined(separator: ", ")))
        Button(L("Open Components…")) { UserDefaults.standard.set("components", forKey: "settingsTab"); openSettings() }
      }
      Divider()
      GlobalHotkeyRow()
      HStack { Spacer(); Button(L("Start"), action: done).keyboardShortcut(.defaultAction) }
    }
    .padding(22)
    .frame(width: 560)
    .frame(maxHeight: (NSScreen.main?.visibleFrame.height ?? 800) - 120)
    .onAppear { c.refresh() }
  }
  struct Step: View {
    let n: Int; let text: String
    var body: some View {
      HStack(alignment: .firstTextBaseline, spacing: 10) {
        Text("\(n)").font(.callout.weight(.bold)).frame(width: 22, height: 22).background(Circle().fill(Color.accentColor.opacity(0.2)))
        Text(text).fixedSize(horizontal: false, vertical: true)
      }
    }
  }
}


/// The Arabic font: Amiri is built in; Shaikh Hamdullah Mushaf comes from its publisher (Get font…, the link is in
/// downloads.json) or from a file the user has (Add font file…), into Application Support/<id>/fonts. A copy installed
/// with Font Book is found too. Checks and copying: components.py fetch-font / add-font.
struct ArabicFontRow: View {
  @ObservedObject var c = Components.shared
  let info: ComponentInfo
  @State private var busy = false
  @State private var message = ""
  @State private var page = ""
  var body: some View {
    VStack(alignment: .leading, spacing: 4) {
      HStack(alignment: .firstTextBaseline) {
        Text(info.name).fontWeight(.semibold)
        if let p = c.paths[info.id] {
          Label(L("Found"), systemImage: "checkmark.circle.fill").foregroundStyle(Color.okGreen).font(.callout)
          Text(p).font(.system(size: 11)).foregroundStyle(Color.pathBrown).lineLimit(1).truncationMode(.middle).textSelection(.enabled)
        } else if c.loaded {
          Label(L("Amiri in use (built in)"), systemImage: "textformat").foregroundStyle(Color.subtle).font(.callout)
        }
        Spacer()
        if busy { ProgressView().controlSize(.small) }
        Button(L("Get Font…")) { getFont() }.disabled(busy).help(L("Downloads the font from its publisher after showing its license line"))
        Button(L("Add Font File…")) { addFile() }.disabled(busy).help(L("Uses a .ttf, .otf or .woff2 file you already have"))
      }
      Text(c.paths[info.id] == nil ? info.purpose : LF("Shaikh Hamdullah Mushaf found at %@", c.paths[info.id]!))
        .font(.callout).fixedSize(horizontal: false, vertical: true)
      if !message.isEmpty { Warn(message) }
      if !page.isEmpty, let u = URL(string: page) { Link(L("Open the Publisher's Page…"), destination: u).font(.callout) }
    }
  }

  private func events(_ args: [String]) -> [[String: Any]] {
    let d = c.python(args)
    return String(decoding: d, as: UTF8.self).split(separator: "\n")
      .compactMap { (try? JSONSerialization.jsonObject(with: Data($0.utf8))) as? [String: Any] }
  }

  func getFont() {
    busy = true; message = ""; page = ""
    DispatchQueue.global().async {
      let e = self.events(["fetch-font"]).last ?? [:]
      DispatchQueue.main.async {
        self.busy = false
        guard e["event"] as? String == "license", let tmp = e["path"] as? String else {
          self.message = L("Download failed – Amiri stays in use; you can add the font file later here")
          self.page = e["page"] as? String ?? ""
          return
        }
        let a = NSAlert()
        a.messageText = L("Save Shaikh Hamdullah Mushaf?")
        a.informativeText = LF("From: %@\nLicense: %@\n\nFor your own use in reading files; it is not passed on.",
                               e["publisher"] as? String ?? "", (e["license"] as? String).flatMap { $0.isEmpty ? nil : $0 } ?? L("none given"))
        a.addButton(withTitle: L("Save")); a.addButton(withTitle: L("Cancel"))
        if a.runModal() == .alertFirstButtonReturn { self.add(tmp, confirmed: true) }
        try? FileManager.default.trashItem(at: URL(fileURLWithPath: (tmp as NSString).deletingLastPathComponent), resultingItemURL: nil)
      }
    }
  }

  func addFile() {
    let p = NSOpenPanel(); p.allowedContentTypes = [.font]; p.allowsMultipleSelection = false
    p.message = L("Choose the Shaikh Hamdullah Mushaf font file (.ttf, .otf or .woff2)")
    guard p.runModal() == .OK, let u = p.url else { return }
    add(u.path, confirmed: false)
  }

  /// add-font: copies a checked font; another family name is asked first
  func add(_ path: String, confirmed: Bool) {
    message = ""
    let e = events(["add-font", path] + (confirmed ? ["--confirm"] : [])).last ?? [:]
    switch e["event"] as? String {
    case "done": c.refresh()
    case "confirm":
      let a = NSAlert()
      a.messageText = L("Use this font for Arabic?")
      a.informativeText = LF("Its family name is \"%@\", not Shaikh Hamdullah Mushaf.", (e["family"] as? String).flatMap { $0.isEmpty ? nil : $0 } ?? L("unknown"))
      a.addButton(withTitle: L("Use It")); a.addButton(withTitle: L("Cancel"))
      if a.runModal() == .alertFirstButtonReturn { add(path, confirmed: true) }
    default: message = LF("The font could not be added: %@", e["detail"] as? String ?? "")
    }
  }
}

/// The level lists of the word meanings module (its levels.py): CEFR-J comes with the app; the Oxford 3000/5000 (English) and the
/// Goethe-Zertifikat word lists A1–B1 (German) are fetched from their publishers (Download) or converted from the PDF files the
/// user downloaded (Choose Files…), with Poppler, into one folder per Mac that every tool using the module reads. Remove moves
/// them to the Trash. components.py levels download / add / remove; the status comes with components.py status ("levels").
struct LevelListsRow: View {
  @ObservedObject var c = Components.shared
  let info: ComponentInfo
  @State private var busy = false
  @State private var progress = ""
  @State private var message = ""
  @State private var page = ""
  var sources: [[String: Any]] { c.levels["sources"] as? [[String: Any]] ?? [] }
  var fetched: [[String: Any]] { sources.filter { !($0["ships"] as? Bool ?? false) } }
  var installed: [[String: Any]] { fetched.filter { $0["installed"] as? Bool ?? false } }
  var complete: Bool { !fetched.isEmpty && installed.count == fetched.count }
  func line(_ s: [String: Any]) -> String {
    let lv = s["levels"] as? [String] ?? []
    let name = [s["name"] as? String ?? "", s["version"] as? String ?? ""].filter { !$0.isEmpty }.joined(separator: " ")
    let state = (s["ships"] as? Bool ?? false) ? L("Built in") : (s["installed"] as? Bool ?? false) ? L("Found") : L("Missing")
    return "\(langName(s["lang"] as? String ?? "")): \(name), \(lv.first ?? "")–\(lv.last ?? "") · \(state)"
  }
  var body: some View {
    VStack(alignment: .leading, spacing: 4) {
      HStack(alignment: .firstTextBaseline) {
        Text(info.name).fontWeight(.semibold)
        if complete {
          let size = installed.reduce(0) { $0 + ($1["size"] as? Int ?? 0) }
          Label(LF("Found · %@", ByteCountFormatter.string(fromByteCount: Int64(size), countStyle: .file)), systemImage: "checkmark.circle.fill")
            .foregroundStyle(Color.okGreen).font(.callout)
        } else if !c.loaded {
          Text(L("Checking…")).foregroundStyle(Color.subtle).font(.callout)
        } else {
          WarnLabel(installed.isEmpty ? L("Missing") : L("Partly found"), symbol: "exclamationmark.circle").font(.callout)
        }
        Spacer()
        if busy { ProgressView().controlSize(.small) }
        if c.loaded && !complete {
          Button(L("Download")) { run(["download"]) }.disabled(busy)
            .help(L("Fetches the English lists from Oxford University Press and the German lists from the Goethe-Institut (about 3 MB), turns them into word lists on this Mac and keeps them for your own use"))
        }
        if !installed.isEmpty {
          Button(L("Remove")) { run(["remove"]) }.disabled(busy)
            .help(L("Moves the fetched lists to the Trash; English words are then checked only against CEFR-J and German words not at all"))
        }
      }
      if complete, let dir = c.levels["dir"] as? String {
        Text(dir).font(.system(size: 11)).foregroundStyle(Color.pathBrown).lineLimit(1).truncationMode(.middle).textSelection(.enabled)
      }
      Text(info.purpose).font(.callout).fixedSize(horizontal: false, vertical: true)
      ForEach(Array(sources.enumerated()), id: \.offset) { _, s in
        Text(line(s)).font(.callout).foregroundStyle(Color.subtle).fixedSize(horizontal: false, vertical: true)
      }
      if c.loaded && !complete {
        Text(info.without).font(.callout).foregroundStyle(Color.subtle).fixedSize(horizontal: false, vertical: true)
        if c.levels["poppler"] as? Bool == false { Note(L("Download needs Poppler (above): it reads the lists' PDF files.")) }
      }
      if busy && !progress.isEmpty { Text(progress).font(.callout).foregroundStyle(Color.subtle).lineLimit(1) }
      if !message.isEmpty { Warn(message) }
      if !page.isEmpty, let u = URL(string: page) {
        HStack {
          Button(L("Open Page…")) { NSWorkspace.shared.open(u) }.help(LF("Opens the download page: %@", page))
          Button(L("Choose Files…")) { choose() }
            .help(L("Uses the PDF files you downloaded from the publishers' pages; each file is recognized by its content"))
        }
      }
    }
  }

  /// components.py levels …: progress lines while it works; an error keeps the publisher's page for Open Page… and Choose Files…
  func run(_ args: [String]) {
    busy = true; message = ""; page = ""; progress = ""
    DispatchQueue.global().async {
      var errors: [String] = [], pg = ""
      _ = self.c.python(["levels"] + args, line: { s in
        guard let e = (try? JSONSerialization.jsonObject(with: Data(s.utf8))) as? [String: Any] else { return }
        switch e["event"] as? String {
        case "progress": DispatchQueue.main.async { self.progress = e["detail"] as? String ?? "" }
        case "error":
          errors.append(e["detail"] as? String ?? "")
          if let p = e["page"] as? String, !p.isEmpty { pg = p }
        default: break
        }
      })
      DispatchQueue.main.async {
        self.busy = false; self.progress = ""
        if !errors.isEmpty { self.message = LF("Not saved: %@", errors.joined(separator: "; ")); self.page = pg }
        self.c.refresh()
      }
    }
  }

  func choose() {
    let p = NSOpenPanel(); p.allowedContentTypes = [.pdf]; p.allowsMultipleSelection = true
    p.message = L("Choose the word list PDF files you downloaded from the publishers' pages")
    guard p.runModal() == .OK, !p.urls.isEmpty else { return }
    run(["add"] + p.urls.map(\.path))
  }
}

/// One shortcut (a Services key of the app) and its state in the Services settings (pbs NSServicesStatus)
struct ShortcutState: Identifiable {
  let id: String                 // the service's selector
  let title: String              // what it does
  let key: String                // e.g. "^~$r"
  let on: Bool
  let viaHotkey: Bool            // ⌃⌥⇧T with the option "in every app": the global hotkey has the key, not the service
  let others: [String]           // other services in NSServicesStatus with the same key (their menu names)

  /// Two key strings name the same keys ("@~^r" and "^~@r": the modifiers in any order)
  static func same(_ a: String, _ b: String) -> Bool {
    let n = { (k: String) in k.isEmpty ? "" : String(k.dropLast().sorted()) + k.suffix(1).lowercased() }
    return !a.isEmpty && n(a) == n(b)
  }
  /// "^~$r" -> "⌃ ⌥ ⇧ R"
  static func symbols(_ k: String) -> String {
    guard let key = k.last else { return "" }
    let mods = [("^", "⌃"), ("~", "⌥"), ("$", "⇧"), ("@", "⌘")].filter { k.dropLast().contains($0.0) }.map(\.1)   // macOS order
    return (mods + [String(key).uppercased()]).joined(separator: " ")
  }

  /// The states from NSServicesStatus: on = the entry has its key; others = entries of other services with that key.
  /// Shortcuts that other apps define in their own menus are not in this list and can't be seen.
  static func read(_ status: [String: Any], id: String, hotkey: Bool, hotkeyKey: String = Store.shared.hotkeyKey) -> [ShortcutState] {
    let titles = ["makeReadingFile": L("A reading file from the files selected in Finder"),
                  "makeReadingFileFromSelection": L("A reading file from the selected text"), "openBilingualReader": L("Opens this window")]
    return ServiceProvider.keys.map { (title, message, standard) in
      let mine = (status["\(id) - \(title) - \(message)"] as? [String: Any])?["key_equivalent"] as? String ?? ""
      let via = hotkey && message == "makeReadingFileFromSelection"
      // the global hotkey's own key in "every app" mode; else the Services key the user gave it (Change…) or the app's own
      let key = via ? hotkeyKey : (mine.isEmpty ? standard : mine)
      let others = status.compactMap { (k, v) -> String? in
        guard !k.hasPrefix(id + " - ") || (via && !k.hasSuffix(" - " + message)),
              let o = (v as? [String: Any])?["key_equivalent"] as? String, same(o, key) else { return nil }
        let parts = k.components(separatedBy: " - ")
        return parts.count >= 3 ? parts[1...(parts.count - 2)].joined(separator: " - ") : k
      }.sorted()
      return ShortcutState(id: message, title: titles[message] ?? title, key: key, on: !mine.isEmpty || via, viaHotkey: via, others: others)
    }
  }

  /// Turn On: the service's entry gets its key again (as at first launch), then pbs reads the services again
  static func turnOn(_ s: ShortcutState) {
    setKey(s.id, ServiceProvider.keys.first(where: { $0.1 == s.id })?.2 ?? "")
  }

  /// A key pressed in the recorder (Change…) as a Services key: "^~$r". At least Control, Option or Command.
  static func keyString(_ e: NSEvent) -> String? {
    let f = e.modifierFlags.intersection(.deviceIndependentFlagsMask)
    guard !f.intersection([.control, .option, .command]).isEmpty,
          let ch = e.charactersIgnoringModifiers?.lowercased().first, ch.isLetter || ch.isNumber else { return nil }
    return (f.contains(.control) ? "^" : "") + (f.contains(.option) ? "~" : "") + (f.contains(.shift) ? "$" : "") + (f.contains(.command) ? "@" : "") + String(ch)
  }

  /// Writes a service's key into NSServicesStatus and lets pbs read it (Turn On, Change…)
  static func setKey(_ selector: String, _ key: String) {
    let id = Bundle.main.bundleIdentifier ?? AppPaths.appID
    guard let pbs = UserDefaults(suiteName: "pbs"), let (title, message, _) = ServiceProvider.keys.first(where: { $0.1 == selector }) else { return }
    var status = pbs.dictionary(forKey: "NSServicesStatus") ?? [:]
    let k = "\(id) - \(title) - \(message)"
    var e = status[k] as? [String: Any] ?? ["presentation_modes": ["ContextMenu": true, "ServicesMenu": true, "FinderPreview": true, "TouchBar": true]]
    e["key_equivalent"] = key
    status[k] = e
    pbs.set(status, forKey: "NSServicesStatus"); pbs.synchronize()
    for a in ["-update", "-flush"] {
      let u = Process(); u.executableURL = URL(fileURLWithPath: "/System/Library/CoreServices/pbs"); u.arguments = [a]
      try? u.run(); u.waitUntilExit()
    }
  }
}

/// Components > Shortcuts: each shortcut on its own row with its state; Turn On for one that is off; when another service
/// has the same key, its name, the problem and the way out, and only then Keyboard Shortcuts…
struct ShortcutsBox: View {
  @State private var rows: [ShortcutState] = []
  @State private var recording: String?            // the shortcut whose new key is being pressed
  @State private var monitor: Any?
  /// Change…: the next key press with Control, Option or Command becomes the shortcut's key; a conflict shows at once
  @State private var changeError = ""
  func record(_ id: String, hotkey: Bool = false) {
    stopRecording(); recording = id; changeError = ""
    monitor = NSEvent.addLocalMonitorForEvents(matching: .keyDown) { e in
      if e.keyCode == 53 { stopRecording(); return nil }          // Esc
      guard let k = ShortcutState.keyString(e) else { NSSound.beep(); return nil }
      // "every app": the app's own global hotkey is registered again; else the Services key in NSServicesStatus
      if hotkey { changeError = SelectionHotKey.shared.change(to: k) ?? "" } else { ShortcutState.setKey(id, k) }
      stopRecording(); load()
      return nil
    }
  }
  func stopRecording() { if let m = monitor { NSEvent.removeMonitor(m) }; monitor = nil; recording = nil }
  static var frozen: [ShortcutState]?             // the off-screen renderer sets the rows itself
  func load() {
    if let f = ShortcutsBox.frozen { rows = f; return }
    rows = ShortcutState.read(UserDefaults(suiteName: "pbs")?.dictionary(forKey: "NSServicesStatus") ?? [:],
                              id: Bundle.main.bundleIdentifier ?? AppPaths.appID, hotkey: Store.shared.globalHotkey)
  }
  var body: some View {
    VStack(alignment: .leading, spacing: 6) {
      Text(L("Shortcuts")).fontWeight(.semibold)
      ForEach(rows) { r in
        VStack(alignment: .leading, spacing: 3) {
          HStack(alignment: .firstTextBaseline) {
            Text(ShortcutState.symbols(r.key)).font(.callout.monospaced()).frame(width: 90, alignment: .leading)
            Text(r.title).font(.callout)
            Spacer()
            if recording == r.id {
              Text(L("Press the new keys (Esc cancels)")).foregroundStyle(Color.infoBlue).font(.callout)
            } else if r.on {
              Label(r.viaHotkey ? L("On (in every app)") : L("On"), systemImage: "checkmark").foregroundStyle(Color.okGreen).font(.callout)
              Button(L("Change…")) { record(r.id, hotkey: r.viaHotkey) }.controlSize(.small).help(L("Records a new key combination for this shortcut"))
            } else {
              WarnLabel(L("Off"), symbol: "exclamationmark.circle").font(.callout)
              Button(L("Turn On")) { ShortcutState.turnOn(r); load() }.controlSize(.small)
                .help(L("Gives the service its key again in the Services settings"))
            }
          }
          if !r.others.isEmpty {
            Warn(LF("Another service, %@, uses %@. Open Keyboard Shortcuts… > Services and turn one of them off or give it another key.",
                    r.others.joined(separator: ", "), ShortcutState.symbols(r.key)))
          }
        }
      }
      if !changeError.isEmpty { Warn(changeError) }
      if rows.contains(where: { !$0.others.isEmpty }) {
        Button(L("Keyboard Shortcuts…")) { NSWorkspace.shared.open(URL(string: "x-apple.systempreferences:com.apple.Keyboard-Settings.extension")!) }
          .help(L("Opens System Settings > Keyboard; the Services shortcuts are under Keyboard Shortcuts"))
      }
    }
    .onAppear { load() }
    .onReceive(NotificationCenter.default.publisher(for: NSApplication.didBecomeActiveNotification)) { _ in load() }
  }
}

/// A running download: a progress bar when its size is known (else a spinner), what it does, and Cancel
struct InstallProgress: View {
  @ObservedObject var c = Components.shared
  var body: some View {
    HStack(spacing: 8) {
      if let f = c.fraction { ProgressView(value: f).frame(maxWidth: 220).accessibilityLabel(L("Download")) }
      else { ProgressView().controlSize(.small) }
      Text(c.progress).font(.callout).foregroundStyle(Color.subtle).lineLimit(1)
      Button(L("Cancel")) { c.cancelInstall() }.controlSize(.small)
    }
  }
}
