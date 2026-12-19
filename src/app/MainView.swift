// MainView.swift - the main window: form, progress, result.
import SwiftUI
import UniformTypeIdentifiers
import os

/// Drops on the whole window, read from the drag pasteboard (AppKit). SwiftUI's onDrop lost the link of a video thumbnail
/// dragged from Edge: Edge offers public.url (the watch link) plus a promised image file (measured with a drop probe).
/// Order: Finder files, then a web link, then plain text. The text box takes its own text drops.
struct DropCatcher: NSViewRepresentable {
  let files: ([URL]) -> Void
  let text: (String) -> Void
  func makeNSView(context: Context) -> DropView { let v = DropView(); v.files = files; v.text = text; return v }
  func updateNSView(_ v: DropView, context: Context) { v.files = files; v.text = text }

  final class DropView: NSView {
    var files: ([URL]) -> Void = { _ in }
    var text: (String) -> Void = { _ in }
    private let log = Logger(subsystem: AppPaths.appID, category: "drop")
    override init(frame: NSRect) { super.init(frame: frame); registerForDraggedTypes([.fileURL, .URL, .string]) }
    required init?(coder: NSCoder) { fatalError() }
    override func draggingEntered(_ s: NSDraggingInfo) -> NSDragOperation { .copy }
    override func performDragOperation(_ s: NSDraggingInfo) -> Bool {
      let pb = s.draggingPasteboard
      let types = (pb.types ?? []).map(\.rawValue)
      log.info("drop types: \(types.joined(separator: " "), privacy: .public)")
      if types.contains(NSPasteboard.PasteboardType.fileURL.rawValue),
         let urls = pb.readObjects(forClasses: [NSURL.self], options: [.urlReadingFileURLsOnly: true]) as? [URL], !urls.isEmpty {
        files(urls); return true
      }
      if let s = pb.string(forType: .URL) ?? (pb.readObjects(forClasses: [NSURL.self]) as? [URL])?.first?.absoluteString,
         !s.isEmpty, !s.hasPrefix("file:") {
        log.info("drop link: \(s, privacy: .public)"); text(s); return true
      }
      if let s = pb.string(forType: .string), !s.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty { text(s); return true }
      log.info("drop: nothing usable"); return false
    }
  }
}

struct MainView: View {
  @ObservedObject var m: Model
  @ObservedObject var w: Worker
  @State private var showInfo = false
  @State private var firstLaunch = false        // the first-launch sheet (how to start), once
  @Environment(\.openWindow) private var openWindow

  /// Runs the job with the current choices (again after a missing component was added or skipped)
  func run() {
    guard let (py, args) = m.command() else { return }
    JobQueue.shared.addWindow(worker: w, label: JobPanel.label(m))   // a row in the job list and the menu-bar menu too
    w.start(python: py, arguments: args, targets: m.targets)
  }

  var body: some View {
    VStack(spacing: 0) {
      switch w.phase {
      case .idle: FormView(m: m, w: w)
      case .running: ProgressPane(m: m, w: w)
      case .done, .failed, .stopped: ResultPane(m: m, w: w, rerun: run)
      }
    }
    // Tall enough for the whole form at the default text size, audio rows included (measured with
    // RENDER_MEASURE=1 bash tests/render.sh: content to 551 pt, the bottom bar 60 pt); a saved smaller size grows to it
    .frame(minWidth: 620, idealWidth: 720, minHeight: 640, idealHeight: 760)
    .toolbar {
      ToolbarItemGroup(placement: .primaryAction) {
        Button { showInfo.toggle() } label: { Image(systemName: "info.circle") }.accessibilityLabel(L("About this tool"))
          .help(L("Shows what this tool does and where the text goes"))
          .popover(isPresented: $showInfo, arrowEdge: .bottom) { InfoView() }
        SettingsLink { Image(systemName: "gearshape") }.help(L("Opens the settings (⌘,)")).accessibilityLabel(L("Settings"))
      }
    }
    .onAppear {
      AppDelegate.openMain = { openWindow(id: "main") }
      w.onFinish = { w in if !NSApp.isActive && w.phase != .stopped { Notifier.shared.post(w) } }   // a job in the window: a banner when you are elsewhere
      Components.shared.refresh()
      if !m.store.componentsShown && !Components.shared.frozen {      // first launch: show what is there and what is missing
        m.store.componentsShown = true; m.store.save(); firstLaunch = true
      }
    }
    .onReceive(NotificationCenter.default.publisher(for: NSApplication.didBecomeActiveNotification)) { _ in Components.shared.refresh() }
    .sheet(isPresented: $firstLaunch) { FirstLaunchSheet { firstLaunch = false } }
    .background(DropCatcher(
      files: { urls in for u in urls where !m.files.contains(u) { m.files.append(u) }; m.kind = .file },
      text: { s in m.typed = youtubeLink(s) ?? s; m.kind = .text }))
  }
}

// MARK: - Form

struct Label2: View {
  let text: String
  var body: some View {
    // uppercased with the interface language: Turkish needs dotted capital İ ("ÇEVİRİ", not "ÇEVIRI")
    Text(text.uppercased(with: Locale(identifier: Bundle.main.preferredLocalizations.first ?? "en")))
      .font(.caption.weight(.semibold)).foregroundStyle(Color.subtle)
      .frame(width: 128, alignment: .leading)
  }
}

struct FormView: View {
  @ObservedObject var comps = Components.shared
  @Environment(\.openSettings) private var openSettings
  @ObservedObject var m: Model
  @ObservedObject var w: Worker

  var body: some View {
    ScrollView {
      Grid(alignment: .leadingFirstTextBaseline, horizontalSpacing: 16, verticalSpacing: 14) {
        GridRow {
          Label2(text: L("Source"))
          Picker(L("Source"), selection: $m.kind) {
            Text(L("File")).tag(SourceKind.file)
            Text(L("Clipboard")).tag(SourceKind.clipboard)
            Text(L("Text")).tag(SourceKind.text)
          }
          .pickerStyle(.segmented).labelsHidden().fixedSize().leadingCell()
          .onChange(of: m.kind) { _, k in if k == .clipboard { m.refreshClipboard() } }
        }
        GridRow { Color.clear.gridCellUnsizedAxes([.horizontal, .vertical]); SourceBox(m: m) }
        GridRow {
          Label2(text: L("Source language"))
          HStack(spacing: 10) {
            Picker(L("Source language"), selection: $m.manualLang) {
              Text(L("Detect automatically")).tag("auto")
              Divider()
              ForEach(allLangs, id: \.self) { Text(langName($0)).tag($0) }
            }.labelsHidden().fixedSize().disabled(m.page != nil)   // a reading file: its own source language
            if m.detected.isEmpty && m.kind == .file && m.hasInput {
              Text(L("Found while reading the file")).font(.callout).foregroundStyle(Color.subtle)   // a scan: the worker reads it
            }
            if !m.detected.isEmpty {
              Text(m.manualLang == "auto" ? LF("Detected: %@", langName(m.detected)) : LF("Detected: %@, not used", langName(m.detected)))
                .font(.callout).foregroundStyle(Color.subtle)
            }
          }.leadingCell()
        }
        GridRow {
          Label2(text: L("Translate into"))
          HStack(spacing: 8) {
            ForEach(allLangs, id: \.self) { l in LangChip(m: m, code: l) }
          }
        }
        GridRow {
          Label2(text: L("Translation"))
          VStack(alignment: .leading, spacing: 6) {
            EngineChips(m: m, s: m.store)
            EngineNote(m: m)
          }
        }
        GridRow {
          Label2(text: L("Audio"))
          VStack(alignment: .leading, spacing: 6) {
            Picker(L("Audio"), selection: $m.audio) {
              Text(L("None")).tag("none"); Text(L("Mac voice (offline)")).tag("mac"); Text(L("Microsoft voice (online)")).tag("microsoft")
            }.pickerStyle(.segmented).labelsHidden().fixedSize().disabled(!comps.audioReady)
              .help(L("Mac voice: the text stays on this Mac. Microsoft voice: the text is sent to Microsoft to create the audio."))
            if let w = m.audioDropped { Banner(.warn, w).font(.callout) }   // a reading file's recordings would be lost
            if !comps.audioReady {
              HStack {
                Note(L("Recorded audio needs Node.js and Chrome or Edge."))
                Button(L("Components…")) { UserDefaults.standard.set("components", forKey: "settingsTab"); openSettings() }
                  .help(L("Shows the programs the app uses and adds missing ones"))
              }
            }
            if comps.audioReady {                                // dimmed: no audio is recorded, so no notes about it
              if m.audio == "microsoft" { Note(L("The text is sent to Microsoft's speech service; if it fails, Mac voices are used.")) }
              if m.audio == "mac" { Note(L("Only high-quality voices installed on this Mac are used; nothing leaves the Mac.")) }
              if m.audio != "none" && !m.jobLangs.isEmpty { AudioLangs(m: m) }   // source only: its one chip, selected
              MacVoiceWarning(m: m)
            }
          }
        }
        if m.termsAvailable {
          GridRow {
            Label2(text: L("Terms"))
            Toggle(L("Add English–German term equivalents"), isOn: $m.terms).toggleStyle(.switch)
          }
        }
        GridRow {
          Label2(text: L("Output"))
          OutputMenu(m: m)
        }
        GridRow {
          Label2(text: L("Shortcuts"))                  // its own section: the button belongs to no setting above
          VStack(alignment: .leading, spacing: 4) {
            Button(L("Use these settings for the shortcuts")) { m.useForShortcuts() }
              .help(L("Saves the choices above for ⌃ ⌥ ⇧ R, ⌃ ⌥ ⇧ T and the Services menu, which work without this window"))
            if m.savedAsDefaults { Label(L("Saved as shortcut defaults"), systemImage: "checkmark").foregroundStyle(Color.okGreen).font(.callout) }
            Note(m.shortcutSummary)
          }
        }
        let recent = Array(m.store.existingRecent.prefix(4))
        if !recent.isEmpty {
          GridRow {
            Label2(text: L("Recent"))
            VStack(alignment: .leading, spacing: 3) {
              ForEach(recent) { r in RecentRow(r: r) }
            }
          }
        }
      }
      .padding(20)
      .frame(maxWidth: .infinity, alignment: .leading)
    }
    Divider()
    HStack {
      let blocker = m.startBlocker ?? (m.hasInput && m.source.isEmpty ? L("Choose the text language.") : "")
      if !blocker.isEmpty { Banner(.warn, blocker).font(.callout) }
      Spacer()
      Button(m.targets.isEmpty ? L("Make Source-Only Reading File") : L("Make Reading File")) { start() }
        .keyboardShortcut(.return, modifiers: .command)
        .buttonStyle(.borderedProminent).controlSize(.large)
        .disabled(!m.canStart)
        .help(L("Builds the reading file with these choices (⌘ ↩)"))
    }
    .padding(16)
    .sheet(isPresented: $m.editorOpen) { TextEditorSheet(m: m) { start() } }
  }

  func start() {
    guard let (py, args) = m.command() else { return }
    m.remember()
    JobQueue.shared.addWindow(worker: w, label: JobPanel.label(m))   // a row in the job list and the menu-bar count
    w.start(python: py, arguments: args, targets: m.targets)
  }
}

/// Which languages get recorded audio. A language without it is read by the browser's own voice.
struct AudioLangs: View {
  @ObservedObject var m: Model
  var body: some View {
    VStack(alignment: .leading, spacing: 4) {
      HStack(spacing: 6) {
        Text(L("Record audio for:")).font(.callout).foregroundStyle(Color.subtle)
        ForEach(m.jobLangs, id: \.self) { l in
          let on = m.audioLangs.contains(l)
          Button { if m.jobLangs.count > 1 { m.toggleAudio(l) } } label: {
            HStack(spacing: 3) {
              if on && m.store.showMarks { Image(systemName: "checkmark").font(.caption2.weight(.bold)) }
              Text(l.uppercased()).font(.caption.weight(.semibold))
            }
              .padding(.horizontal, 8).padding(.vertical, 3)
              .background(RoundedRectangle(cornerRadius: 6).fill(on ? Color.chipFill : Color.clear))
              .overlay(RoundedRectangle(cornerRadius: 6).stroke(Color.chipBorder, lineWidth: 1.5))
              .foregroundStyle(on ? Color.white : Color.primary)
          }
          .buttonStyle(.plain)
          .accessibilityAddTraits(on ? .isSelected : [])
          .help(m.jobLangs.count > 1 ? LF("Records %@ audio into the file; without it the browser's voice reads it, but not while the screen is locked", langName(l))
                : LF("Records %@ audio into the file (the only language of this file); choose None above for no audio", langName(l)))
        }
      }
      if m.audioLangs.isEmpty { Banner(.warn, L("No language chosen: no audio is recorded.")).font(.callout) }
    }
  }
}

/// Mac voice chosen: one warning per language that gets no audio or only a basic voice. Information only, the choice stays.
struct MacVoiceWarning: View {
  @ObservedObject var m: Model
  @ObservedObject var c = VoiceCatalog.shared
  var body: some View {
    let ps = m.macVoiceProblems(c)
    if !ps.isEmpty {
      VStack(alignment: .leading, spacing: 4) {
        ForEach(ps, id: \.lang) { p in
          Banner(.warn, p.chosen == nil ? LF("%@: no high-quality Mac voice; this language gets no audio.", langName(p.lang))
                                        : LF("%@: %@ is a basic voice and sounds mechanical.", langName(p.lang), p.chosen!)).font(.callout)
        }
        HStack(spacing: 12) {
          Button(L("Download a Better Voice…")) { openVoiceDownload() }
            .help(L("Opens System Settings > Accessibility > Read and Speak"))
          Button(L("Use Microsoft Voice")) { m.audio = "microsoft" }.help(L("The text is sent to Microsoft to create the audio"))
        }.controlSize(.small)
        Text(voiceDownloadPath(ps.map { $0.lang })).font(.caption).foregroundStyle(Color.subtle).textSelection(.enabled)
      }
    }
  }
}

/// Where to click after the page opens; names as System Settings shows them (English macOS).
func voiceDownloadPath(_ langs: [String]) -> String {
  let names = langs.map { Locale(identifier: "en").localizedString(forLanguageCode: $0) ?? $0 }.joined(separator: " / ")
  return LF("In System Settings: Read and Speak > System voice > ⓘ > %@ > a Premium or Enhanced voice", names)
}

func openVoiceDownload() {
  NSWorkspace.shared.open(URL(string: "x-apple.systempreferences:com.apple.preference.universalaccess?SpokenContent")!)
}

struct Note: View {
  let text: String
  init(_ t: String) { text = t }
  var body: some View { Text(text).font(.callout).foregroundStyle(Color.subtle).fixedSize(horizontal: false, vertical: true) }
}

struct SourceBox: View {
  @ObservedObject var m: Model
  @State private var editError = ""
  var body: some View {
    VStack(alignment: .leading, spacing: 6) {
      switch m.kind {
      case .text:
        TextEditor(text: $m.typed).font(.body).frame(minHeight: 110, maxHeight: 180)
          .overlay(alignment: .topLeading) {
            if m.typed.isEmpty { Text(L("Type or paste text here, or drop a file")).foregroundStyle(Color.subtle).padding(6).allowsHitTesting(false) }
          }
          .overlay(RoundedRectangle(cornerRadius: 6).stroke(Color.fieldBorder))
          .overlay(alignment: .bottom) { Rectangle().fill(Color.fieldLine).frame(height: 1.5).padding(.horizontal, 3) }
      case .clipboard:
        Group {
          if m.clipImage != nil {
            VStack(alignment: .leading, spacing: 4) {
              Label(L("Image in the clipboard; its text is read on this Mac"), systemImage: "photo").font(.callout).foregroundStyle(Color.subtle)
              if m.ocrLoading { ProgressView().controlSize(.small) }
              else if m.sample.isEmpty { Banner(.warn, L("No text found in the image.")) }
              else { Text(m.sample).lineLimit(2) }
            }
          }
          else if m.clip.isEmpty { Text(L("The clipboard has no text. Copy some text and press Refresh.")).foregroundStyle(Color.subtle) }
          else { Text(m.sample).lineLimit(2) }
        }
        .frame(maxWidth: .infinity, minHeight: 50, alignment: .topLeading).padding(8)
        .background(RoundedRectangle(cornerRadius: 6).fill(.quaternary.opacity(0.5)))
        Button(L("Refresh")) { m.refreshClipboard() }.help(L("Reads the clipboard again"))
      case .file:
        Group {
          if m.files.isEmpty { Text(L("Drop a file here (.docx .md .txt .pdf, an image or a reading file) or choose one.")).foregroundStyle(Color.subtle) }
          else {
            VStack(alignment: .leading, spacing: 2) {
              ForEach(m.files, id: \.self) { u in
                HStack(alignment: .firstTextBaseline, spacing: 6) {
                  VStack(alignment: .leading, spacing: 1) {
                    Text(u.lastPathComponent).fontWeight(.medium)
                    Text(u.deletingLastPathComponent().path).font(.system(size: 11)).foregroundStyle(Color.pathBrown)
                  }
                  Spacer()
                  Button { m.files.removeAll { $0 == u } } label: { Image(systemName: "xmark.circle.fill") }.accessibilityLabel(LF("Remove %@", u.lastPathComponent))
                    .buttonStyle(.borderless).foregroundStyle(Color.subtle)
                    .help(L("Removes the file from this list; the file itself stays"))
                }
              }
              if let rf = m.readingFile {
                Note(LF("A reading file (%@). Make Reading File keeps its languages, adds the chosen ones and audio. The new file goes to: %@; the old one stays.",
                        rf.langs.map { $0.uppercased() }.joined(separator: " · "), m.outputLabel))
                HStack {
                  Button(L("Edit Text…")) { editError = m.editText() ?? "" }
                    .help(L("Opens the text of the source language for fixing; Make Reading File then builds from it"))
                  Button(L("Export Markdown…")) {
                    let p = NSOpenPanel(); p.canChooseDirectories = true; p.canChooseFiles = false; p.canCreateDirectories = true
                    p.prompt = L("Export"); p.directoryURL = m.files.first?.deletingLastPathComponent()
                    p.message = L("Each language's text as Markdown and meta.json go into a new folder here")
                    if p.runModal() == .OK, let u = p.url { editError = m.exportMarkdown(to: u) ?? "" }
                  }.help(L("Saves each language's text as Markdown, with meta.json (how the file was made), into a folder you choose; nothing is translated"))
                  if m.editFolder != nil {
                    Label(L("Fixed text in use"), systemImage: "pencil").font(.callout).foregroundStyle(Color.okGreen)
                    if m.store.editIn == "app" { Button(L("Open Editor")) { m.editorOpen = true } }
                  }
                }
                if !editError.isEmpty { Warn(editError) }
              }
              if m.ocrLoading { ProgressView().controlSize(.small).padding(.top, 4) }
              else if !m.sample.isEmpty { Text(m.sample).lineLimit(2).foregroundStyle(Color.subtle).padding(.top, 4) }
              else if m.files.first.map(isImage) == true { Banner(.warn, L("No text found in the image.")).padding(.top, 4) }
            }
          }
        }
        .frame(maxWidth: .infinity, minHeight: 50, alignment: .topLeading).padding(8)
        .background(RoundedRectangle(cornerRadius: 6).fill(.quaternary.opacity(0.5)))
        if m.hasPDF {
          Toggle(L("Read text in pictures"), isOn: $m.pictureText)
            .help(L("Also reads text inside pictures on PDF pages that have text, e.g. lines printed as images. Turn off for magazines with many photos: faster, and no text from signs or logos. Scanned pages are always read."))
        }
        HStack {
          Button(L("Choose File…")) { choose() }.help(L("Opens a file dialog"))
          if m.files.count > 1 {
            Button(L("Clear All")) { m.files = [] }.help(L("Removes all files from this list; the files themselves stay"))
          }
        }
      }
      if !m.ytURL.isEmpty { YouTubeBox(m: m) }
      if m.hasInput && m.ytURL.isEmpty {
        Text(LF("%d words", m.words) + (m.detected.isEmpty ? "" : " · " + langName(m.detected)))
          .font(.caption).foregroundStyle(Color.subtle)
      }
    }
  }
  func choose() {
    let p = NSOpenPanel()
    p.allowsMultipleSelection = true
    p.allowedContentTypes = sourceExts.compactMap { UTType(filenameExtension: $0) }
    if p.runModal() == .OK { m.files = p.urls; m.kind = .file }
  }
}

struct LangChip: View {
  @ObservedObject var m: Model
  let code: String
  var body: some View {
    let isSource = code == m.source
    let on = isSource || m.targets.contains(code)
    Button { m.toggle(code) } label: {
      HStack(spacing: 4) {
        if on && !isSource && m.store.showMarks { Image(systemName: "checkmark").font(.caption.weight(.bold)) }
        Text(code.uppercased()).fontWeight(.semibold)
        if isSource { Text(L("source")).font(.caption2) }
        else if on && m.engine == "apple" && m.appleReady[code] == false { Image(systemName: "exclamationmark.triangle.fill").foregroundStyle(Color.warnYellow) }
      }
      .fixedSize()
      .padding(.horizontal, 10).padding(.vertical, 6)
      .frame(minWidth: 44, minHeight: 30)
      .background(RoundedRectangle(cornerRadius: 8).fill(isSource ? Color.chipBorder.opacity(0.12) : on ? Color.chipFill : Color.clear))
      .overlay(RoundedRectangle(cornerRadius: 8).stroke(Color.chipBorder, lineWidth: 1.5))
      .foregroundStyle(on && !isSource ? Color.white : Color.primary)
    }
    .buttonStyle(.plain)
    .allowsHitTesting(!isSource)
    .accessibilityLabel(langName(code) + (isSource ? ", " + L("source") : ""))
    .accessibilityAddTraits(on ? .isSelected : [])
    .help(isSource ? LF("%@ is the language of the text", langName(code))
                   : (on ? LF("Removes %@ from the reading file", langName(code)) : LF("Adds a %@ translation", langName(code))))
  }
}

// The engines as ordered chips: the switched-on ones are numbered in order; 1 translates, the next ones take over what it
// can't translate. A click switches a chip on or off (one stays on), dragging or ⌥← ⌥→ reorders.
struct EngineChips: View {
  @ObservedObject var m: Model
  @ObservedObject var s: Store
  @State private var refused = false             // the last switched-on engine was clicked
  var body: some View {
    let order = m.chipOrder, chain = s.chain
    VStack(alignment: .leading, spacing: 4) {
      FlowLayout(spacing: 6) {
        ForEach(order, id: \.self) { e in chip(e, order: order, rank: chain.firstIndex(of: e).map { $0 + 1 }) }
      }
      // the order is not visible on chips: said in words, always (System Settings' ordered lists do the same with a footer)
      Text(L("1 translates; the next ones take over what it can't. Click to switch on or off, drag to change the order."))
        .font(.caption).foregroundStyle(Color.subtle).fixedSize(horizontal: false, vertical: true)
      if refused { Warn(L("One engine stays on: it translates the text. Switch another one on first.")) }
    }
    .onChange(of: chain) { _, _ in refused = false }
  }
  func chip(_ e: String, order: [String], rank: Int?) -> some View {
    let first = rank == 1, i = order.firstIndex(of: e) ?? 0
    let warn = s.provider(e) != nil && !s.apiReady(for: String(e.dropFirst(4)))
    return Button { refused = !m.toggleChip(e) } label: {
      HStack(spacing: 4) {
        if let r = rank { Text("\(r)").font(.caption.weight(.bold)).monospacedDigit() }
        Text(s.engineName(e)).fontWeight(first ? .semibold : .regular)
        if warn { Image(systemName: "exclamationmark.triangle.fill").foregroundStyle(Color.warnYellow) }
      }
      .fixedSize()
      .padding(.horizontal, 10).padding(.vertical, 6)
      .frame(minHeight: 30)
      .background(RoundedRectangle(cornerRadius: 8).fill(first ? Color.chipFill : rank != nil ? Color.chipBorder.opacity(0.14) : Color.clear))
      .overlay(RoundedRectangle(cornerRadius: 8).stroke(rank != nil ? Color.chipBorder : Color.subtle, lineWidth: 1.5))
      .foregroundStyle(first ? Color.white : rank != nil ? Color.primary : Color.subtle)
      .contentShape(RoundedRectangle(cornerRadius: 8))
    }
    .buttonStyle(.plain)
    .pointerStyle(.grabIdle)                     // the open hand: it can be dragged
    .draggable(e)
    .dropDestination(for: String.self) { items, _ in
      guard let x = items.first, order.contains(x) else { return false }
      m.dropChip(x, on: e); return true
    }
    .contextMenu {
      Button(L("Translate First")) { m.translateFirst(e) }.disabled(first)
      Button(L("Move Left")) { m.moveChip(e, by: -1) }.disabled(i == 0)
      Button(L("Move Right")) { m.moveChip(e, by: 1) }.disabled(i == order.count - 1)
    }
    .onKeyPress(keys: [.leftArrow, .rightArrow], phases: .down) { k in
      guard k.modifiers.contains(.option) else { return .ignored }
      m.moveChip(e, by: k.key == .leftArrow ? -1 : 1); return .handled
    }
    .accessibilityLabel(s.engineName(e))
    .accessibilityValue(first ? L("translates first") : rank.map { LF("fallback %d", $0) } ?? L("off"))
    .accessibilityAddTraits(rank != nil ? .isSelected : [])
    .accessibilityAction(named: L("Translate First")) { m.translateFirst(e) }
    .accessibilityAction(named: L("Move Left")) { m.moveChip(e, by: -1) }
    .accessibilityAction(named: L("Move Right")) { m.moveChip(e, by: 1) }
    .help((first ? L("Translates first. Click to switch it off: the next one translates.")
                 : rank != nil ? L("Takes over the sentences the engines before it can't translate. Click to switch it off.")
                               : L("Off. Click to switch it on.")) + " " + L("Drag or ⌥← ⌥→ to change the order."))
  }
}

/// Lays its views out in rows, left to right, and starts a new row when the width runs out
struct FlowLayout: Layout {
  var spacing: CGFloat = 6
  func rows(_ width: CGFloat, _ views: Subviews) -> [[(Int, CGSize)]] {
    var rows: [[(Int, CGSize)]] = [[]], x: CGFloat = 0
    for (i, v) in views.enumerated() {
      let sz = v.sizeThatFits(.unspecified)
      if x > 0 && x + sz.width > width { rows.append([]); x = 0 }
      rows[rows.count - 1].append((i, sz)); x += sz.width + spacing
    }
    return rows
  }
  func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
    let r = rows(proposal.width ?? .infinity, subviews)
    var w: CGFloat = 0, h: CGFloat = 0
    for row in r {
      let rw: CGFloat = row.reduce(0) { $0 + $1.1.width } + spacing * CGFloat(max(row.count - 1, 0))
      let rh: CGFloat = row.reduce(0) { max($0, $1.1.height) }
      w = max(w, rw); h += rh
    }
    h += spacing * CGFloat(max(r.count - 1, 0))
    return CGSize(width: w, height: h)
  }
  func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
    var y = bounds.minY
    for row in rows(bounds.width, subviews) {
      var x = bounds.minX; let h = row.map { $0.1.height }.max() ?? 0
      for (i, sz) in row { subviews[i].place(at: CGPoint(x: x, y: y), proposal: ProposedViewSize(sz)); x += sz.width + spacing }
      y += h + spacing
    }
  }
}

struct EngineNote: View {
  @ObservedObject var m: Model
  @Environment(\.openSettings) private var openSettings
  var setUp: some View {
    Button(L("Set Up Translation…")) { UserDefaults.standard.set("translation", forKey: "settingsTab"); openSettings() }
      .help(L("Opens Settings > Translation"))
  }
  var body: some View {
    let missingApple = m.targets.filter { m.appleReady[$0] == false }
    VStack(alignment: .leading, spacing: 4) {
      if m.targets.isEmpty {
        Note(L("No target language: a reading page of the source text only; nothing is translated."))
      } else {
      switch m.engine {
      case let e where e.hasPrefix("api:"):
        let p = APIPreset.get(String(e.dropFirst(4)))
        if m.store.apiIsLocal(for: p.id) { Note(LF("The text stays on this computer (%@). About %d s.", p.name, m.secondsEstimate)) }
        else { Note(LF("The text is sent to %@. About %d s.", m.store.destination(e) ?? p.name, m.secondsEstimate)) }
        if p.key && !Keychain.hasKey(service: p.service) { Warn(LF("No %@ key in the Keychain. Add it in Settings > Translation.", p.name)); setUp }
        else if m.store.apiModel(for: p.id).isEmpty { Warn(LF("No model chosen for %@. Choose one in Settings > Translation.", p.name)); setUp }
      case "codex":
        Note(LF("The text is sent to OpenAI with your ChatGPT login (Codex runs on %@). About %d s.",
                m.store.codexHost.isEmpty ? L("this Mac") : m.store.codexHost, m.secondsEstimate))
      case "claude":
        Note(LF("The text is sent to Anthropic (Claude runs on %@). Best quality, slowest: about %d s.",
                m.store.claudeHost.isEmpty ? L("this Mac") : m.store.claudeHost, m.secondsEstimate))
      default:
        Note(LF("The text stays on this Mac. About %d s.", m.secondsEstimate))
        if !missingApple.isEmpty {
          Warn(LF("Language pack missing: %@. Download it in Settings > Translation.", missingApple.map { langName($0) }.joined(separator: ", ")))
        }
      }
      // the fallback chain may send the text elsewhere: said here, not hidden behind "stays on this Mac"
      let fb = Array(NSOrderedSet(array: m.store.fallback.filter { $0 != m.engine }.compactMap { m.store.destination($0) })) as? [String] ?? []
      if !fb.isEmpty { Note(LF("If it fails, the text may be sent to %@ (Settings > Translation > If the engine fails).", fb.joined(separator: ", "))) }
      }
    }
  }
}

struct Warn: View {
  let text: String
  init(_ t: String) { text = t }
  var body: some View {
    Banner(.warn, text).font(.callout)
  }
}

struct OutputMenu: View {
  @ObservedObject var m: Model
  var body: some View {
    Menu(m.outputLabel) {
      Button(m.hasSourceFolder ? L("Next to the source file") : L("Next to the source file (no file: Downloads)")) { m.output = "source" }
      Button(L("Downloads")) { m.output = "downloads" }
      if !m.store.recentFolders.isEmpty {
        Divider()
        ForEach(m.store.recentFolders, id: \.self) { f in Button((f as NSString).lastPathComponent) { m.output = f }.help(f) }
      }
      Divider()
      Button(L("Choose Folder…")) {
        let p = NSOpenPanel(); p.canChooseDirectories = true; p.canChooseFiles = false; p.canCreateDirectories = true
        if p.runModal() == .OK, let u = p.url { m.output = u.path }
      }
    }
    .fixedSize().leadingCell()
    .help(L("Where the reading file folder is created"))
  }
}

// MARK: - Progress and result

struct ProgressPane: View {
  @ObservedObject var m: Model
  @ObservedObject var w: Worker
  var body: some View {
    VStack(alignment: .leading, spacing: 14) {
      HStack(alignment: .firstTextBaseline) {
        Text(L("Making the reading file…")).font(.title3.weight(.semibold))
        Spacer()
        TimelineView(.periodic(from: w.startedAt, by: 1)) { c in
          Text(Duration.seconds(c.date.timeIntervalSince(w.startedAt)).formatted(.time(pattern: .minuteSecond)))
            .monospacedDigit().foregroundStyle(Color.subtle).accessibilityLabel(L("Time so far"))
        }
      }
      if !w.source.isEmpty { Text(w.source).foregroundStyle(Color.subtle).lineLimit(1).truncationMode(.middle) }
      if !w.waiting.isEmpty { WaitBanner(w: w) }
      if !m.ytURL.isEmpty {
        StepRow(title: L("Getting the captions from YouTube"), state: w.stage.isEmpty || w.stage == "captions" ? .active : .done)
        if m.yt?.captions == "auto" && m.punctuate, let e = m.punctuationEngine {
          StepRow(title: w.punctSkipped ? L("Punctuation: YouTube had already punctuated the captions; skipped") : LF("Fixing punctuation · %@", e),
                  state: w.punctSkipped ? .done : (w.stage == "punctuate" ? .active : (["", "captions"].contains(w.stage) ? .waiting : .done)),
                  detail: w.punctTotal > 0 ? "\(w.punctDone)/\(w.punctTotal)" : "")
        }
      }
      StepRow(title: L("Reading the text and finding sentences"),
              state: w.stage == "split" ? .active : (["", "captions", "punctuate"].contains(w.stage) ? (m.ytURL.isEmpty ? .active : .waiting) : .done))
      ForEach(w.langOrder, id: \.self) { l in
        let p = w.langs[l] ?? LangProgress(id: l)
        VStack(alignment: .leading, spacing: 4) {
          StepRow(title: LF("Translating into %@", langName(l)) + (p.engine.isEmpty ? "" : " · \(p.engine)"),
                  state: p.total > 0 && p.done >= p.total ? .done : (w.stage == "translate" ? .active : .waiting),
                  detail: p.total > 0 ? "\(p.done)/\(p.total)" : "")
          if p.total > 0 { ProgressView(value: Double(p.done), total: Double(max(p.total, 1))).padding(.leading, 26) }
        }
      }
      StepRow(title: L("Checking the structure"), state: w.stage == "check" ? .active : (w.stage == "page" ? .done : .waiting))
      StepRow(title: m.audio == "none" ? L("Building the page") : L("Building the page and recording audio"),
              state: w.stage == "page" ? .active : .waiting)
      ForEach(w.warnings, id: \.self) { Warn($0) }
      Spacer()
      HStack {
        Spacer()
        if w.stopping { ProgressView().controlSize(.small); Text(L("Stopping…")).foregroundStyle(Color.subtle) }
        Button(L("Stop")) { w.stop() }.controlSize(.large).disabled(w.stopping)
          .help(L("Stops the work; nothing is left behind (⌘ .)")).keyboardShortcut(".", modifiers: .command)
      }
    }
    .padding(24)
  }
}

enum StepState { case waiting, active, done }
struct StepRow: View {
  let title: String; let state: StepState; var detail = ""
  var body: some View {
    HStack(spacing: 10) {
      Group {
        switch state {
        case .waiting: Image(systemName: "circle").foregroundStyle(Color.pendingStep)
        case .active: ProgressView().controlSize(.small)
        case .done: Image(systemName: "checkmark.circle.fill").foregroundStyle(Color.okGreen)
        }
      }.frame(width: 16)
      Text(title).foregroundStyle(state == .waiting ? Color.subtle : Color.primary)
      Spacer()
      Text(detail).monospacedDigit().foregroundStyle(Color.subtle)
    }
  }
}

struct ResultPane: View {
  @ObservedObject var m: Model
  @ObservedObject var w: Worker
  var rerun: () -> Void = {}
  /// Skip: a required component ends the job (its message stays); without an optional one the job runs again with less audio
  func skip(_ id: String) {
    w.missing.removeAll { $0 == id }
    if Components.shared.info(id)?.required == true { w.missing = []; return }
    if id == "edge-tts" { m.audio = "mac" } else { m.audio = "none"; w.missing.removeAll { ["node", "browser", "edge-tts"].contains($0) } }
    if w.missing.isEmpty { rerun() }
  }
  @Environment(\.openSettings) private var openSettings
  var body: some View {
    VStack(alignment: .leading, spacing: 14) {
      switch w.phase {
      case .done:
        Label(L("Reading file ready"), systemImage: "checkmark.circle.fill").font(.title3.weight(.semibold)).foregroundStyle(Color.okGreen)
        Text((w.resultHTML as NSString).lastPathComponent).fontWeight(.medium)
        if w.results.count > 1 { ResultList(w: w) }   // several sources: every reading file, each opens on a click
        Text(w.resultFolder).font(.system(size: 11)).foregroundStyle(Color.pathBrown).textSelection(.enabled)
        Text(LF("%.0f s", w.seconds)).foregroundStyle(Color.subtle)
        let by = engineSummary(w.report)
        if !by.isEmpty { Text(by).foregroundStyle(Color.subtle) }
        ForEach(w.warnings, id: \.self) { Warn($0) }
        HStack {
          Button(L("Open")) { NSWorkspace.shared.open(URL(fileURLWithPath: w.resultHTML)) }
            .buttonStyle(.borderedProminent).keyboardShortcut(.defaultAction).help(L("Opens the reading file in the browser"))
          Button(L("Show in Finder")) { NSWorkspace.shared.activateFileViewerSelecting([URL(fileURLWithPath: w.resultHTML)]) }
            .help(L("Selects the reading file in Finder"))
          ShareLink(item: URL(fileURLWithPath: w.resultHTML)) { Text(L("Share…")) }.help(L("Sends the reading file with Mail, Messages, AirDrop …"))
        }
      case .stopped:
        Label(L("Stopped"), systemImage: "stop.circle").font(.title3.weight(.semibold))
        Note(L("Nothing was left behind. Translated sentences are kept in the cache, so a new attempt is faster."))
      case .failed where !w.missing.isEmpty && Components.shared.info(w.missing[0]) != nil:
        MissingPane(id: w.missing[0], skip: { skip(w.missing[0]) }, rerun: rerun)
      default:
        Banner(.error, w.error, title: L("The reading file could not be made"), symbol: "xmark.octagon.fill")
        ForEach(w.warnings, id: \.self) { Warn($0) }
        HStack {
          Button(L("Try Again")) { rerun() }.buttonStyle(.borderedProminent).help(L("Runs the job again with the same choices"))
          // an engine's problem (key, model, limit, no engine left): its settings are one click away
          if !m.targets.isEmpty && w.error.range(of: "key|model|limit|engine|translate|answer|busy", options: [.regularExpression, .caseInsensitive]) != nil {
            Button(L("Open Translation Settings…")) { UserDefaults.standard.set("translation", forKey: "settingsTab"); openSettings() }
          }
        }
      }
      Spacer()
      HStack { Spacer(); Button(L("New Reading File")) { w.phase = .idle }.controlSize(.large).help(L("Back to the form; your choices stay")) }
    }
    .padding(24)
  }
}

struct InfoView: View {
  var body: some View {
    VStack(alignment: .leading, spacing: 8) {
      Text(L("Make Reading File")).font(.headline)
      Text(L("Turns a file, the clipboard or typed text into a reading file: the text and its translations side by side, sentence by sentence, optionally with recorded audio."))
      Text(L("A reading file given again (drop, Choose File, ⌃ ⌥ ⇧ R) is rebuilt: add a language or audio, or fix its text with Edit Text…"))
      Text(L("Steps")).font(.subheadline.weight(.semibold))
      Text(L("1. The text is read and split into sentences.\n2. Each sentence is translated; bad answers are asked again, then the fallback engine (Apple) is used.\n3. The structure is checked and the HTML page is built (with audio if chosen)."))
      Text(L("Where the text goes")).font(.subheadline.weight(.semibold))
      Text(L("API: the provider chosen in Settings (Groq, OpenAI, OpenRouter, Mistral, Gemini; Ollama and LM Studio stay on this computer). Claude: Anthropic. Codex: OpenAI. Apple: stays on this Mac. Microsoft voice: Microsoft's speech service."))
    }
    .frame(width: 380).padding(16)
  }
}

extension View {
  /// Grid cell content that keeps its natural width and sits on the left.
  func leadingCell() -> some View { frame(maxWidth: .infinity, alignment: .leading) }
}


/// Every reading file of a job with several sources (window and panel): the name opens the file
struct ResultList: View {
  @ObservedObject var w: Worker
  var body: some View {
    VStack(alignment: .leading, spacing: 2) {
      ForEach(w.results) { r in
        Button((r.html as NSString).lastPathComponent) { NSWorkspace.shared.open(URL(fileURLWithPath: r.html)) }
          .buttonStyle(.link).font(.callout).help(r.html)
      }
      ForEach(w.fileErrors) { e in
        Banner(.error, e.detail, title: (e.source as NSString).lastPathComponent).font(.callout)
      }
    }
  }
}

/// One recent reading file: its title opens it; languages and date beside it
struct RecentRow: View {
  let r: RecentFile
  var body: some View {
    HStack(spacing: 8) {
      Button(r.title) { NSWorkspace.shared.open(URL(fileURLWithPath: r.html)) }.buttonStyle(.link).lineLimit(1).truncationMode(.middle)
        .help(r.html)
      Text(r.langs.map { $0.uppercased() }.joined(separator: " · ")).font(.caption).foregroundStyle(Color.subtle)
      Text(r.date.formatted(Calendar.current.isDateInToday(r.date) ? .dateTime.hour().minute() : .dateTime.day().month(.abbreviated)))
        .font(.caption).foregroundStyle(Color.subtle)
      Button { NSWorkspace.shared.activateFileViewerSelecting([URL(fileURLWithPath: r.html)]) } label: { Image(systemName: "folder") }
        .buttonStyle(.borderless).help(L("Show in Finder")).accessibilityLabel(L("Show in Finder"))
    }
  }
}

/// A provider's limit makes the job wait (ÖNERİ-275): "Continue with <engine>" for each engine after it sends the rest to
/// that engine at once; "Wait" keeps waiting. Without a press the job waits, then goes on as before.
struct WaitBanner: View {
  @ObservedObject var w: Worker
  var body: some View {
    VStack(alignment: .leading, spacing: 6) {
      Banner(.warn, w.waiting, symbol: "hourglass")
      if !w.waitNext.isEmpty && !w.waitChosen {
        HStack(spacing: 8) {
          ForEach(w.waitNext) { e in
            Button(LF("Continue with %@", e.label)) { w.continueWith(e.name) }
              .help(LF("Sends the remaining parts to %@ now instead of waiting", e.label))
          }
          Button(L("Wait")) { w.keepWaiting() }.help(L("Keeps waiting for the limit; the job goes on by itself"))
        }
      }
    }
  }
}
