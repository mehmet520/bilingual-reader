// Components.swift - the external programs the worker needs (pandoc, Poppler, yt-dlp, edge-tts, Node.js, Chrome or Edge,
// Codex CLI):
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
  var installable: Bool { !["browser", "codex", "arabic-font"].contains(id) }
  /// Download pages of the components the app can't install
  var links: [(String, String)] { id == "codex" ? [("Install Codex CLI", cliInstallPage["codex"]!)] : Components.browserLinks }
  var action: String { id == "poppler" ? L("Install") : L("Download") }
}

final class Components: ObservableObject {
  static let shared = Components()
  @Published var paths: [String: String] = [:]      // component -> path where it was found
  @Published var homebrew = ""
  @Published var loaded = false
  @Published var busy = ""                          // component being installed
  @Published var progress = ""
  @Published var message = ""                       // last result of an installation, shown under its row
  @Published var lastID = ""                        // the component the message belongs to
  var frozen = false                                // the off-screen renderer sets the status itself

  let all: [ComponentInfo] = [
    ComponentInfo(id: "pandoc", name: "pandoc", purpose: L("Reads .docx files."), without: L("Without it, .docx files can't be read."), required: true),
    ComponentInfo(id: "poppler", name: "Poppler", purpose: L("Reads the text of PDF files."), without: L("Without it, PDF files can't be read."), required: true),
    ComponentInfo(id: "yt-dlp", name: "yt-dlp", purpose: L("Gets the subtitles of YouTube videos."), without: L("Without it, YouTube links can't be used."), required: true),
    ComponentInfo(id: "edge-tts", name: "edge-tts", purpose: L("Records audio with Microsoft's natural voices."), without: L("Without it, the Mac voice is used."), required: false),
    ComponentInfo(id: "node", name: "Node.js", purpose: L("Needed to record audio into the reading file with a natural voice, so it can be read aloud with the screen locked."),
                  without: L("Without it, no audio is recorded; the browser still reads the file aloud, but not with a natural voice and not while the screen is locked."), required: false),
    ComponentInfo(id: "browser", name: L("Chrome or Edge"), purpose: L("Needed to record audio: it reads the page the way the browser will read it aloud."),
                  without: L("Recorded audio can't be made. The browser still reads the file aloud, but not with a natural voice and not while the screen is locked. Install Chrome or Edge and the next reading file gets recorded audio too."), required: false),
    ComponentInfo(id: "arabic-font", name: L("Arabic font (Shaikh Hamdullah Mushaf)"),
                  purpose: L("The mushaf script for Arabic text in reading files. You download it from its publisher for your own use; the app carries Amiri."),
                  without: L("Amiri in use (built in)"), required: false),
    ComponentInfo(id: "codex", name: "Codex CLI", purpose: L("The Codex translation engine: translates with your ChatGPT login, no API key."),
                  without: L("Without it, the Codex engine can't be used; the other engines work."), required: false),
  ]
  static let browserLinks: [(String, String)] = [("Get Chrome", "https://www.google.com/chrome/"), ("Get Edge", "https://www.microsoft.com/edge/download")]

  func info(_ id: String) -> ComponentInfo? { all.first { $0.id == id } }
  /// Recorded audio needs Node.js and a browser; while one is missing the audio choices are dimmed (true until the status is known)
  var audioReady: Bool { !loaded || (paths["node"] != nil && paths["browser"] != nil) }
  var skipped: Set<String> { Set(Store.shared.skippedComponents) }

  func python(_ args: [String], line: ((String) -> Void)? = nil) -> Data {
    let p = Process(); let o = Pipe(); p.standardOutput = o; p.standardError = Pipe()
    p.executableURL = URL(fileURLWithPath: Store.shared.workerPython)
    p.arguments = ["-B", (Store.shared.workerScript as NSString).deletingLastPathComponent + "/components.py"] + args
    guard (try? p.run()) != nil else { return Data() }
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
        self.homebrew = o["homebrew"] as? String ?? ""; self.loaded = !o.isEmpty
        done?()
      }
    }
  }

  /// Downloads or installs one component; done(true) when it is found afterwards
  func install(_ id: String, done: @escaping (Bool) -> Void) {
    busy = id; progress = ""; message = ""
    DispatchQueue.global().async {
      var ok = false, msg = ""
      _ = self.python(["install", id]) { s in
        guard let e = (try? JSONSerialization.jsonObject(with: Data(s.utf8))) as? [String: Any] else { return }
        switch e["event"] as? String {
        case "progress": DispatchQueue.main.async { self.progress = e["detail"] as? String ?? "" }
        case "done": ok = true
        case "opened": msg = L("Homebrew's installer is open: enter your password there, then press Install again.")
        case "error": msg = LF("It could not be installed: %@", e["detail"] as? String ?? "")
        default: break
        }
      }
      DispatchQueue.main.async {
        self.busy = ""; self.progress = ""; self.message = msg
        if ok { self.unskip(id) }
        self.refresh { done(ok) }
      }
    }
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
  let info: ComponentInfo
  var body: some View {
    if info.id == "arabic-font" { ArabicFontRow(info: info) } else { row }
  }
  var row: some View {
    VStack(alignment: .leading, spacing: 4) {
      HStack(alignment: .firstTextBaseline) {
        Text(info.name).fontWeight(.semibold)
        if let p = c.paths[info.id] {
          Label(L("Found"), systemImage: "checkmark.circle.fill").foregroundStyle(.green).font(.callout)
          Text(p).font(.system(size: 11)).foregroundStyle(Color.brown).lineLimit(1).truncationMode(.middle).textSelection(.enabled)
        } else if !c.loaded {
          Text(L("Checking…")).foregroundStyle(.secondary).font(.callout)
        } else {
          Label(c.skipped.contains(info.id) ? L("Skipped") : L("Missing"), systemImage: "exclamationmark.circle")
            .foregroundStyle(c.skipped.contains(info.id) ? Color.secondary : Color.orange).font(.callout)
        }
        Spacer()
        if c.loaded && c.paths[info.id] == nil { ComponentButtons(info: info) }
      }
      Text(info.purpose).font(.callout).fixedSize(horizontal: false, vertical: true)
      if c.paths[info.id] == nil && c.loaded {
        Text(info.without).font(.callout).foregroundStyle(.secondary).fixedSize(horizontal: false, vertical: true)
        if info.id == "poppler" && c.homebrew.isEmpty {
          Note(L("Poppler is installed with Homebrew, which is missing too: Install opens Homebrew's installer first (it asks for your password)."))
        }
      }
      if c.busy == info.id { HStack(spacing: 6) { ProgressView().controlSize(.small); Text(c.progress).font(.callout).foregroundStyle(.secondary).lineLimit(1) } }
      if !c.message.isEmpty && c.busy.isEmpty && c.paths[info.id] == nil && c.lastID == info.id { Warn(c.message) }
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
          .help(info.id == "poppler" ? L("Installs Poppler with Homebrew") : L("Downloads it into the app's own folder; no password needed"))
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
      Text(L("Bilingual Reader uses these programs. Found ones are used as they are; a missing one is asked for when a reading file needs it."))
        .font(.callout).foregroundStyle(.secondary).fixedSize(horizontal: false, vertical: true)
      ScrollView {
        VStack(alignment: .leading, spacing: 14) {
          ForEach(c.all) { i in ComponentRow(info: i); Divider() }
        }
      }
      // The shortcuts are the app's Services; macOS keeps their keys in System Settings
      VStack(alignment: .leading, spacing: 4) {
        Text(L("Shortcuts")).fontWeight(.semibold)
        Text(L("⌃ ⌥ ⇧ R: a reading file from the files selected in Finder | ⌃ ⌥ ⇧ T: from the selected text | ⌃ ⌥ ⌘ R: this window"))
          .font(.callout).fixedSize(horizontal: false, vertical: true)
        Text(L("If a shortcut does not work, check it in System Settings > Keyboard > Keyboard Shortcuts… > Services: both reading-file commands are under Text, Open Bilingual Reader under General."))
          .font(.callout).foregroundStyle(.secondary).fixedSize(horizontal: false, vertical: true)
      }
      HStack {
        Button(L("Keyboard Shortcuts…")) { NSWorkspace.shared.open(URL(string: "x-apple.systempreferences:com.apple.Keyboard-Settings.extension")!) }
          .help(L("Opens System Settings > Keyboard; the Services shortcuts are under Keyboard Shortcuts"))
        Spacer()
        Button(L("Check Again")) { c.refresh() }.help(L("Looks for every program again"))
      }
    }
    .padding(20)
    .frame(minWidth: 560, idealWidth: 620, minHeight: 520)
    .onAppear { c.refresh() }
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
      Label(LF("%@ is missing", info.name), systemImage: "puzzlepiece.extension").font(.title3.weight(.semibold)).foregroundStyle(.orange)
      Text(info.purpose).fixedSize(horizontal: false, vertical: true)
      Text(info.without).foregroundStyle(.secondary).fixedSize(horizontal: false, vertical: true)
      if info.id == "poppler" && c.homebrew.isEmpty {
        Note(L("Poppler is installed with Homebrew, which is missing too: Install opens Homebrew's installer first (it asks for your password)."))
      }
      if c.busy == id { HStack(spacing: 6) { ProgressView().controlSize(.small); Text(c.progress).font(.callout).foregroundStyle(.secondary).lineLimit(1) } }
      if !c.message.isEmpty && c.busy.isEmpty { Warn(c.message) }
      HStack {
        ComponentButtons(info: info) { ok in if ok { rerun() } }
        Button(L("Skip")) { c.skip(id); skip() }.disabled(!c.busy.isEmpty)
          .help(info.required ? L("This file can't be made without it") : L("Makes the reading file without it"))
        if !info.installable { Button(L("Check Again")) { c.refresh { if c.paths[id] != nil { rerun() } } } }
      }
    }
  }
}

/// First launch: the same content as the Settings tab, as a sheet on the main window
struct ComponentsSheet: View {
  let done: () -> Void
  var body: some View {
    VStack(spacing: 0) {
      ComponentsView()
      Divider()
      GlobalHotkeyRow().padding(.horizontal, 20).padding(.vertical, 12)
      Divider()
      HStack {
        Text(L("You can open this again in Settings > Components (⌘ ,).")).font(.callout).foregroundStyle(.secondary)
        Spacer()
        Button(L("Done"), action: done).keyboardShortcut(.defaultAction)
      }.padding(16)
    }
    .frame(width: 640, height: 820)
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
          Label(L("Found"), systemImage: "checkmark.circle.fill").foregroundStyle(.green).font(.callout)
          Text(p).font(.system(size: 11)).foregroundStyle(Color.brown).lineLimit(1).truncationMode(.middle).textSelection(.enabled)
        } else if c.loaded {
          Label(L("Amiri in use (built in)"), systemImage: "textformat").foregroundStyle(.secondary).font(.callout)
        }
        Spacer()
        if busy { ProgressView().controlSize(.small) }
        Button(L("Get font…")) { getFont() }.disabled(busy).help(L("Downloads the font from its publisher after showing its license line"))
        Button(L("Add font file…")) { addFile() }.disabled(busy).help(L("Uses a .ttf, .otf or .woff2 file you already have"))
      }
      Text(c.paths[info.id] == nil ? info.purpose : LF("Shaikh Hamdullah Mushaf found at %@", c.paths[info.id]!))
        .font(.callout).fixedSize(horizontal: false, vertical: true)
      if !message.isEmpty { Warn(message) }
      if !page.isEmpty, let u = URL(string: page) { Link(L("Open the publisher's page…"), destination: u).font(.callout) }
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
