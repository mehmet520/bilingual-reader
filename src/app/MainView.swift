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
          .popover(isPresented: $showInfo, arrowEdge: .bottom) {
            // opened with keyboard navigation on, the first topic got the focus ring (user's screenshot 19.12.2026 08:26):
            // nothing is focused until Tab is pressed
            InfoView().onAppear { DispatchQueue.main.async { NSApp.keyWindow?.makeFirstResponder(nil) } }
          }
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
        if !m.selectionNote.isEmpty && !m.hasInput {   // ⌃⌥⌘R in another app that had nothing selected (Services.swift)
          GridRow { Color.clear.gridCellUnsizedAxes([.horizontal, .vertical]); Note(m.selectionNote).leadingCell() }
        }
        GridRow { Color.clear.gridCellUnsizedAxes([.horizontal, .vertical]); SourceBox(m: m) }
        GridRow {
          Label2(text: L("Source language"))
          HStack(spacing: 10) {
            Picker(L("Source language"), selection: $m.manualLang) {
              Text(L("Detect Automatically")).tag("auto")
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
          Label2(text: L("Level"))
          VStack(alignment: .leading, spacing: 6) {
            LevelRow(level: $m.level, mode: $m.levelMode, possible: m.levelPossible, s: m.store)
            StructureToggle(s: m.store).disabled(!m.levelPossible)
          }
        }
        if m.wordsShown {                         // Settings > Words: this file's numbers (a page given again: the ones it was made with)
          GridRow {
            Label2(text: L("Word Meanings"))
            VStack(alignment: .leading, spacing: 4) {
              if !m.wordsPossible {                   // the worker asks for word meanings only with both (Model.arguments)
                Note(m.targets.isEmpty ? L("Word meanings need a translation language: choose one under Translate into.")
                                       : L("Word meanings need an AI engine (Claude, Codex or an API provider): switch one on under Translation."))
              }
              Group {
              FlowLayout(spacing: 10) {               // one setting with Settings > Words (as the engine chips); wraps, no label is cut
                HStack(spacing: 4) { Text(L("Words")).foregroundStyle(Color.subtle).fixedSize(); RangeField(name: L("Words"), range: Binding(get: { m.store.wordRange }, set: { m.store.wordRange = $0; m.store.save() })) }.fixedSize()
                HStack(spacing: 4) { Text(L("Technical terms")).foregroundStyle(Color.subtle).fixedSize(); RangeField(name: L("Technical terms"), range: Binding(get: { m.store.termRange }, set: { m.store.termRange = $0; m.store.save() })) }.fixedSize().disabled(m.store.textType == "general")
                Text(L("per 1000 words")).foregroundStyle(Color.subtle).fixedSize()
              }
              FlowLayout(spacing: 6) { Text(L("Candidates per 1000 words") + ":").foregroundStyle(Color.subtle).fixedSize(); CandidateFields(s: m.store).fixedSize() }
                .help(L("Prepares more words than are marked, so that the reading page can mark more at once and Off-list words / Off-list terms can offer them; more takes longer and can cost more."))
              }.disabled(!m.wordsPossible)
              if let p = m.page, let w = p.wordRange {   // a reading file given again: the numbers it was made with
                Note(LF("This file: words %@, technical terms %@ per 1000 words. Other numbers take the next ones from its ranked lists.",
                        "\(w[0])–\(w[1])", p.termRange.map { "\($0[0])–\($0[1])" } ?? "–"))
              }
            }
            .help(L("How many words and technical terms get a meaning per 1000 words of text, the most useful first; these are the same numbers as in Settings > Words."))
          }
        }
        GridRow {
          Label2(text: L("Audio"))
          VStack(alignment: .leading, spacing: 6) {
            Picker(L("Audio"), selection: $m.audio) {
              Text(L("None")).tag("none"); Text(L("Mac Voice (Offline)")).tag("mac"); Text(L("Microsoft Voice (Online)")).tag("microsoft")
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
            Toggle(L("Add English–German term equivalents"), isOn: $m.terms).toggleStyle(.checkbox)
          }
        }
        GridRow {
          Label2(text: L("Output"))
          OutputMenu(m: m)
        }
        GridRow {
          Label2(text: L("Shortcuts"))                  // its own section: the button belongs to no setting above
          VStack(alignment: .leading, spacing: 4) {
            Button(L("Use These Settings for the Shortcuts")) { m.useForShortcuts() }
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
      if !m.startNote.isEmpty { Banner(.warn, m.startNote).font(.callout) }
      Spacer()
      Button(m.targets.isEmpty ? L("Make Source-Only Reading File") : L("Make Reading File")) { start() }
        .keyboardShortcut(.return, modifiers: .command)
        .buttonStyle(.borderedProminent).controlSize(.large)
        .disabled(!m.canStart)
        .help(L("Builds the reading file with these choices (⌘ ↩)"))
    }
    .padding(16)
    .sheet(isPresented: $m.editorOpen) { TextEditorSheet(m: m) { start() } }
    .sheet(item: $m.retranslate) { r in RetranslateSheet(request: r, s: m.store) { m.retranslate = nil } }
    .sheet(item: $m.cards) { c in WordCardsSheet(request: c, s: m.store) { m.cards = nil } }
  }

  func start() {
    // a mouse click leaves no focus ring on the button (as Safari's buttons); Tab still reaches it and shows the ring
    if let e = NSApp.currentEvent, [.leftMouseDown, .leftMouseUp].contains(e.type) { e.window?.makeFirstResponder(nil) }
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

/// The preview's image is being read; after 10 s the reason stands next to the spinner
struct ImageReading: View {
  @ObservedObject var m: Model
  var body: some View {
    HStack(alignment: .firstTextBaseline, spacing: 8) {
      ProgressView().controlSize(.small)
      if m.imageSlow { Note(L("macOS is preparing its text recognition; this can take a few minutes.")) }
    }
  }
}

struct SourceBox: View {
  @ObservedObject var m: Model
  @State private var editError = ""
  private var noImageText: String {
    m.imageUnread ? L("The image could not be read for the preview: macOS text recognition gave no answer. It is read again when you make the reading file.") : L("No text found in the image.")
  }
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
              if m.ocrLoading { ImageReading(m: m) }
              else if m.sample.isEmpty { Banner(.warn, noImageText) }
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
              if m.ocrLoading { ImageReading(m: m).padding(.top, 4) }
              else if !m.sample.isEmpty { Text(m.sample).lineLimit(2).foregroundStyle(Color.subtle).padding(.top, 4) }
              else if m.files.first.map(isImage) == true { Banner(.warn, noImageText).padding(.top, 4) }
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
          Button(L("Choose File…")) { choose() }.help(L("Opens a dialog to choose a source file."))
          if m.files.count > 1 {
            Button(L("Clear All")) { m.files = [] }.help(L("Removes all files from this list; the files themselves stay"))
          }
        }
      }
      if !m.ytURL.isEmpty { YouTubeBox(m: m) }
      if let p = m.pageFromBrowser {
        Text(LF("Page from %@: %@. Its main text becomes the reading file.", p.browser, p.title.isEmpty ? p.url : p.title))
          .font(.caption).foregroundStyle(Color.subtle).fixedSize(horizontal: false, vertical: true)
      } else if !m.webURL.isEmpty {
        Text(LF("Web page (%@): its main text becomes the reading file; menus and adverts are left out.", URL(string: m.webURL)?.host ?? m.webURL))
          .font(.caption).foregroundStyle(Color.subtle).fixedSize(horizontal: false, vertical: true)
      }
      if m.hasInput && m.ytURL.isEmpty && m.webURL.isEmpty {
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
  @State private var help = false                // ⓘ next to the chips: how they work (once learnt, a fixed line is clutter)
  var body: some View {
    let order = m.chipOrder, chain = s.chain
    VStack(alignment: .leading, spacing: 4) {
      HStack(alignment: .top, spacing: 6) {
        FlowLayout(spacing: 6) {
          ForEach(order, id: \.self) { e in chip(e, order: order, rank: chain.firstIndex(of: e).map { $0 + 1 }) }
        }
        Button { help.toggle() } label: { Image(systemName: "info.circle") }
          .buttonStyle(.borderless).foregroundStyle(Color.subtle).frame(minHeight: 30)
          .accessibilityLabel(L("About the engines"))
          .popover(isPresented: $help, arrowEdge: .bottom) { EngineHelp(m: m) }
      }
      if refused { Warn(L("One engine stays on: it translates the text. Switch another one on first.")) }
    }
    .onChange(of: chain) { _, _ in refused = false }
  }
  func chip(_ e: String, order: [String], rank: Int?) -> some View {
    let first = rank == 1, i = order.firstIndex(of: e) ?? 0
    let warn = s.provider(e) != nil && !s.apiReady(for: String(e.dropFirst(4)))
    return Button { refused = !m.toggleChip(e) } label: {
      HStack(spacing: 4) {
        Image(systemName: "line.3.horizontal").font(.caption2).opacity(0.75).accessibilityHidden(true)   // ≡: it can be dragged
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

/// The language level of the translation (CEFR A1–C2, everyday spoken language) and how it is reached: the translation
/// written at the level, or the source simplified first. AI engines only: without one the row says why and stays off.
struct LevelRow: View {
  @Binding var level: String
  @Binding var mode: String
  let possible: Bool
  @ObservedObject var s: Store
  @ObservedObject var st = EngineStatus.shared
  @Environment(\.openSettings) private var openSettings
  /// AI engines that are set up but switched off: each gets a button that switches it on before Apple
  var ready: [String] {
    s.engineList.filter { e in
      e != "apple" && !s.chain.contains(e) && (s.provider(e) != nil ? s.apiReady(for: String(e.dropFirst(4))) : st.cli[e]?.state == "active")
    }
  }
  var body: some View {
    VStack(alignment: .leading, spacing: 4) {
      HStack(spacing: 8) {
        Picker(L("Level"), selection: $level) {
          Text(L("Original")).tag("")
          ForEach(levelCodes, id: \.self) { Text(levelName($0)).tag($0) }
        }.labelsHidden().fixedSize()
        if !level.isEmpty {
          Picker(L("How"), selection: $mode) {
            Text(L("Translate at This Level")).tag("translate")
            Text(L("Simplify the Source, Then Translate")).tag("simplify")
          }.labelsHidden().fixedSize()
            .help(L("Translate at this level: the source stays as it is. Simplify the source: the original text is rewritten at this level, then translated faithfully."))
        }
      }
      .disabled(!possible)
      if !possible {
        Note(L("A level needs an AI engine (Claude, Codex or an API provider) switched on."))
        HStack(spacing: 6) {
          ForEach(ready, id: \.self) { e in
            Button(LF("Turn On %@", s.engineName(e))) {
              s.setEngine(e, on: true); s.engineOrder = s.engineList
              if let a = s.engineOrder.firstIndex(of: "apple"), let i = s.engineOrder.firstIndex(of: e), i > a { s.moveEngine(e, to: "apple") }   // before Apple
            }.controlSize(.small)
          }
          if ready.isEmpty {
            Button(L("Open Settings > Translation")) { UserDefaults.standard.set("translation", forKey: "settingsTab"); openSettings() }.controlSize(.small)
          }
        }
        .onAppear { st.check("claude", host: s.claudeHost); st.check("codex", host: s.codexHost) }   // which CLI engines are ready
      }
      else if !level.isEmpty { Note(L("A language level uses the AI engine and sends it more requests.")) }
    }
  }
}

/// Show the Original's Structure (one setting: Settings > Translation and the window): the translation shows how the source
/// language builds what it says, the natural wording in parentheses; word meanings the same way (translate_engines.structure_note)
struct StructureToggle: View {
  @ObservedObject var s: Store
  var body: some View {
    Toggle(L("Show the original's structure"), isOn: Binding(get: { s.structure }, set: { s.structure = $0; s.save() })).toggleStyle(.checkbox)
      .help(L("For learning the original's language: the translation keeps how it is built (reflexive verbs, prepositions and cases, separable verbs, compound parts) instead of natural wording, which follows in parentheses. Example: Ich erinnere mich → I remind myself (I remember). Word meanings follow the same way. Needs an AI engine."))
  }
}

/// ⓘ next to the engine chips: what the numbers mean and how to change the order
struct EngineHelp: View {
  var m: Model? = nil
  var body: some View {
    InfoBox(title: L("Engine Order"), topics: (m.map { [InfoTopicLine(name: L("Where the text goes"), text: EngineNote.routing($0))] } ?? []) + [
      InfoTopicLine(name: L("Numbers"), text: L("Engine 1 translates; a sentence it can't translate goes to engine 2, then 3.")),
      InfoTopicLine(name: L("On and off"), text: L("Click an engine to switch it on or off; one always stays on.")),
      InfoTopicLine(name: L("Order"), text: L("Drag an engine by ≡, or Control-click it: [[Translate First]], [[Move Left]], [[Move Right]]."))])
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
        if p.key && !Keychain.hasKey(service: p.service) { Warn(LF("No %@ key in the Keychain. Add it in Settings > Translation.", p.name)); setUp }
        else if m.store.apiModel(for: p.id).isEmpty { Warn(LF("No model chosen for %@. Choose one in Settings > Translation.", p.name)); setUp }
      case "codex", "claude": EmptyView()
      default:
        if !missingApple.isEmpty {
          Warn(LF("Language pack missing: %@. Download it in Settings > Translation.", missingApple.map { langName($0) }.joined(separator: ", ")))
        }
      }
      }
    }
  }
}

extension EngineNote {
  /// Where the text goes and how long it takes, with the engines that take over: a topic of the Translation ⓘ box
  static func routing(_ m: Model) -> String {
    guard !m.targets.isEmpty else { return L("No target language: a reading page of the source text only; nothing is translated.") }
    var out: [String] = []
    switch m.engine {
    case let e where e.hasPrefix("api:"):
      let p = APIPreset.get(String(e.dropFirst(4)))
      out.append(m.store.apiIsLocal(for: p.id) ? LF("The text stays on this computer (%@). About %d s.", p.name, m.secondsEstimate)
                                               : LF("The text is sent to %@. About %d s.", m.store.destination(e) ?? p.name, m.secondsEstimate))
    case "codex":
      out.append(LF("The text is sent to OpenAI with your ChatGPT login (Codex runs on %@). About %d s.",
                    m.store.codexHost.isEmpty ? L("this Mac") : m.store.codexHost, m.secondsEstimate))
    case "claude":
      out.append(LF("The text is sent to Anthropic (Claude runs on %@). Best quality, slowest: about %d s.",
                    m.store.claudeHost.isEmpty ? L("this Mac") : m.store.claudeHost, m.secondsEstimate))
    default: out.append(LF("The text stays on this Mac. About %d s.", m.secondsEstimate))
    }
    let fb = Array(NSOrderedSet(array: m.store.fallback.filter { $0 != m.engine }.compactMap { m.store.destination($0) })) as? [String] ?? []
    if !fb.isEmpty { out.append(LF("If it fails, the text may be sent to %@ (Settings > Translation > Engine Order).", fb.joined(separator: ", "))) }
    return out.joined(separator: " ")
  }
}

/// The standard note (main window and Settings: under a row, a group's footer): small secondary text, left-aligned; several points
/// as a list with a bullet (•) and a hanging indent, 4 pt apart. One component for every note of this kind.
struct Notes: View {
  let items: [String]
  init(_ items: [String]) { self.items = items.filter { !$0.isEmpty } }
  var body: some View {
    if items.count == 1 { Note(items[0]) }
    else {
      VStack(alignment: .leading, spacing: 4) {
        ForEach(items, id: \.self) { t in
          HStack(alignment: .firstTextBaseline, spacing: 6) { Text("•").foregroundStyle(Color.subtle); Note(t) }
        }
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
      Button(m.hasSourceFolder ? L("Next to the Source File") : LF("Next to the Source File (No File: %@)", Store.brFolderName)) { m.output = "source" }
      Button(Store.brFolderName) { m.output = "brfiles"; _ = Store.makeBRFolder() }.help(Store.brFolder)   // made again if deleted
      Button(L("Downloads")) { m.output = "downloads" }
      if !m.store.recentFolders.isEmpty {   // the last chosen folders; Clear Menu empties only this part
        Divider()
        ForEach(m.store.recentFolders, id: \.self) { f in Button((f as NSString).lastPathComponent) { m.output = f }.help(f) }
        Button(L("Clear Menu")) { m.store.recentFolders = []; m.store.save() }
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
      let reading = ["", "split"].contains(w.stage)     // a wait of the reading step (text recognition) stands under that step
      if !w.waiting.isEmpty && !reading { WaitBanner(w: w) }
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
      if !w.waiting.isEmpty && reading { WaitBanner(w: w).padding(.leading, 26) }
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
    if Components.shared.info(id)?.required == true || !["node", "browser", "edge-tts"].contains(id) { w.missing = []; return }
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

struct InfoTopic { let title: String; let summary: String; let details: [String] }

/// ⓘ: how to use the app, one line per topic; a click opens the topic in place. Names of buttons, options and menus are in a
/// small tinted box ([[Name]] in the text; the arayuz-tasarimi skill's rule for help text), not in bold: bold reads as a heading.
struct InfoView: View {
  var expandAll = false                          // the screenshots (tests/render_main.swift) show every topic open
  @State private var open: Set<Int> = []
  @Environment(\.dismiss) private var dismiss
  @AccessibilityFocusState private var titleFocus: Bool   // VoiceOver starts at the title (ui-template.md 10.8)
  static var topics: [InfoTopic] { [
    InfoTopic(title: L("Reading file"), summary: L("One HTML page: the text and its translations side by side, sentence by sentence."), details: [
      L("Choose a source, the languages under [[Translate into]] and the engines, then click [[Make Reading File]]."),
      L("The page works offline in any browser. Nothing opens by itself: click [[Open]], [[Show in Finder]] or [[Share…]]."),
      L("No language under [[Translate into]]: a page with the source text only."),
      L("To change a reading file (languages, engines, audio): on the page choose [[⋯ More]] > [[Open in Bilingual Reader]]; the browser asks once whether it may. The file opens here as the source; click [[Make Reading File]]."),
      L("The source file is never changed.")]),
    InfoTopic(title: L("Sources"), summary: L("Files, the clipboard, typed text, YouTube and web page links."), details: [
      L("[[File]]: PDF, Word (.docx), Markdown, text or a picture (PNG, JPEG, HEIC, TIFF, WebP). Drop it on the window or the Dock icon, or click [[Choose File…]]. Several files make one reading file each."),
      L("Scanned pages and pictures: the text is recognized on this Mac. [[Read text in pictures]] also reads pictures inside PDFs that have text."),
      L("[[Clipboard]]: copied text or a screenshot (⌃ ⇧ ⌘ 4). After copying something new, click [[Refresh]] in the window."),
      L("[[Text]]: type or paste."),
      L("YouTube link: paste it under [[Clipboard]] or [[Text]], or drag it from the browser; the video's captions are used. For automatic captions, [[Fix punctuation first]] adds punctuation."),
      L("Web page link: paste it under [[Clipboard]] or [[Text]], or drag it from the browser; the app downloads the page itself (without your browser's login) and uses its main text, without menus and adverts. A page that shows its text only after logging in: open it in Safari, Edge or Chrome and press ⌃ ⌥ ⇧ T or ⌃ ⌥ ⌘ R there with nothing selected."),
      L("Reading file: to add a language or audio, open the file again in the app. [[Edit Text…]] fixes its text before rebuilding; [[Export Markdown…]] saves each language's text as a separate .md file."),
      L("A missing program (pandoc for Word, Poppler for PDF, yt-dlp for YouTube) is offered when needed; see [[Settings]] > [[Components]].")]),
    InfoTopic(title: L("Translation"), summary: L("The switched-on engines work in order: 1 translates, the next ones take over."), details: [
      L("Click an engine to switch it on or off; one always stays on."),
      L("The number is the order. A sentence engine 1 can't translate, or the rest after a very slow part, goes to 2, then to 3."),
      L("To change the order, drag an engine onto another, or Control-click it and choose [[Translate First]], [[Move Left]] or [[Move Right]]."),
      L("The ⓘ next to the engines says where the text is sent."),
      L("Set API keys and models in [[Settings]] > [[Translation]]. A change to the engines in the window also changes them in Settings."),
      L("[[Join split sentences]] (in [[Settings]] > [[Translation]]) asks the first engine where a paragraph of a PDF or a picture ends in the middle of a sentence.")]),
    InfoTopic(title: L("Audio"), summary: L("Every reading page reads aloud; recorded audio in the file is optional."), details: [
      L("Every reading page reads aloud with the browser's voices."),
      L("[[Mac Voice (Offline)]] or [[Microsoft Voice (Online)]] records the audio into the file; it keeps playing with the screen locked. [[Record audio for:]] chooses the languages."),
      L("[[Mac Voice (Offline)]] uses only high-quality voices installed on this Mac. [[Microsoft Voice (Online)]] sends the text to Microsoft; if that fails, Mac voices are used."),
      L("Recording needs Node.js and Chrome or Edge ([[Settings]] > [[Components]]).")]),
    InfoTopic(title: L("Shortcuts"), summary: L("Make reading files from Finder or another app without opening this window."), details: [
      L("⌃ ⌥ ⌘ R opens this window with the selection as the source: the files selected in Finder, or the text or link selected in another app. In Safari, Edge or Chrome with nothing selected: the page in the front tab, as you see it (also behind a login). Then click [[Make Reading File]]."),
      L("⌃ ⌥ ⇧ R makes a reading file at once from each file selected in Finder."),
      L("⌃ ⌥ ⇧ T makes a reading file at once from the text selected in an app (a selected YouTube or web link: from the video or the page). In Safari, Edge or Chrome with nothing selected: from the page in the front tab. Edge and Chrome ask once for View > Developer > Allow JavaScript from Apple Events; macOS asks once for the Automation permission."),
      L("⌃ ⌥ ⇧ R and ⌃ ⌥ ⇧ T use the choices saved with [[Use These Settings for the Shortcuts]]; the line under the button lists them. Their jobs appear in a list at the top right of the screen."),
      L("The same commands are in the Services menu and in Finder's Quick Actions."),
      L("To check or change a key, or to use ⌃ ⌥ ⇧ T in every app: [[Settings]] > [[Shortcuts]].")]),
    InfoTopic(title: L("Output"), summary: L("In 00 BR Files (in Downloads), next to the source file or in a folder; nothing is overwritten."), details: [
      L("[[Output]] offers [[Next to the Source File]], [[00 BR Files]] (in Downloads), [[Downloads]] or a folder ([[Choose Folder…]]); [[Clear Menu]] removes the recent folders from it."),
      L("Clipboard, typed text, web pages and YouTube go to 00 BR Files unless a folder is chosen; the name comes from the first line or the title."),
      L("If the source file's folder can't be written to, the file is saved in Downloads."),
      L("An existing file stays; the new one gets a number (name-2.html). A rebuilt reading file is saved next to the old one."),
      L("[[Settings]] > [[General]] > [[Output]] > [[Folder (HTML, Markdown and Settings)]] also saves each language's text as Markdown."),
      L("[[Settings]] > [[General]] > [[Source details]]: the file name, or for YouTube and web pages the author or channel, date and address, at the beginning or the end of the page. [[None]] (the default): the page doesn't name its source, so it can be shared as it is. A rebuilt reading file keeps its own.")]),
    InfoTopic(title: L("Reading page"), summary: L("Language tabs, side by side or one under the other, read-aloud, search."), details: [
      L("Its own help is on the page: [[⋯ More]] > [[How This Page Works]]; [[⋯ More]] > [[Keyboard Shortcuts]] (or the ? key) lists its keys.")]),
    InfoTopic(title: L("Wrong translations"), summary: L("Flag them on the page, then retranslate them here or copy them for an AI."), details: [
      L("On the page, select a paragraph (or read up to it) and press F, or choose [[⋯ More]] > [[Translation Issues]] > [[Flag Translation]]. A ⚑ appears at the start of the paragraph."),
      L("[[Retranslate in Bilingual Reader]] (in [[Translation Issues]]) opens this app with the flagged paragraphs; the browser asks once whether it may. Choose an engine and click [[Retranslate]]: only those paragraphs are translated again, a new file is saved next to the old one and the flags clear."),
      L("On a computer without the app: [[Save Copy with Flags…]] saves a copy with the flags inside. Open that copy in Bilingual Reader on a Mac that has it; the same window opens."),
      L("[[Copy Flagged]] copies every flagged paragraph in all languages; paste it into an AI chat to have it fixed.")])
  ] }
  var body: some View {
    VStack(alignment: .leading, spacing: 0) {
      HStack {                                   // the ⓘ box's title and ✕ (ui-template.md 10.8)
        Text(L("How This App Works")).font(.system(size: 13, weight: .semibold)).accessibilityAddTraits(.isHeader)
          .accessibilityFocused($titleFocus).onAppear { titleFocus = true }
        Spacer()
        Button { dismiss() } label: { Image(systemName: "xmark") }.buttonStyle(.borderless).foregroundStyle(Color.subtle)
          .accessibilityLabel(L("Close")).help(L("Close"))
      }
      .padding(.horizontal, 16).padding(.top, 14)
    ScrollView {
      VStack(alignment: .leading, spacing: 8) {
        ForEach(Array(InfoView.topics.enumerated()), id: \.offset) { i, t in
          DisclosureGroup(isExpanded: Binding(get: { expandAll || open.contains(i) },
                                              set: { if $0 { open.insert(i) } else { open.remove(i) } })) {
            VStack(alignment: .leading, spacing: 5) {
              ForEach(t.details, id: \.self) { UIName.text($0).fixedSize(horizontal: false, vertical: true) }
            }
            .font(.callout).padding(.top, 4).padding(.leading, 2).frame(maxWidth: .infinity, alignment: .leading)
          } label: {
            Text("\(Text(t.title).fontWeight(.semibold))  \(Text(t.summary).foregroundColor(Color.subtle))")
              .font(.callout).fixedSize(horizontal: false, vertical: true)
              .contentShape(Rectangle()).onTapGesture { if open.contains(i) { open.remove(i) } else { open.insert(i) } }
          }
        }
      }
      .padding(16)
    }
    }
    .frame(width: 400).frame(maxHeight: expandAll ? .infinity : 560)
  }
}

/// The ⓘ information box (ui-template.md 10.8): a title with ✕, then one topic per setting in the settings' order, the name in
/// bold and blue without a box, one or two short lines after it ([[Name]] marks the option names the same way), thin lines between topics
/// from four topics on with 8 pt above and below (17 pt from topic to topic, also without lines), 13 pt text on 16 pt lines, 400 pt wide, at most 60 % of the screen high (the rest scrolls). Closes with ✕, Esc or a click
/// outside (a popover); the focus goes back to the ⓘ button.
struct InfoTopicLine { let name: String; let text: String }
struct InfoBox: View {
  let title: String
  let topics: [InfoTopicLine]
  @Environment(\.dismiss) private var dismiss
  @AccessibilityFocusState private var titleFocus: Bool
  var body: some View {
    VStack(alignment: .leading, spacing: 10) {
      HStack {
        Text(title).font(.system(size: 13, weight: .semibold)).accessibilityAddTraits(.isHeader)
          .accessibilityFocused($titleFocus).onAppear { titleFocus = true }
        Spacer()
        Button { dismiss() } label: { Image(systemName: "xmark") }.buttonStyle(.borderless).foregroundStyle(Color.subtle)
          .accessibilityLabel(L("Close")).help(L("Close"))
      }
      ScrollView {
        VStack(alignment: .leading, spacing: topics.count >= 4 ? 8 : 17) {
          ForEach(Array(topics.enumerated()), id: \.offset) { i, t in
            if i > 0 && topics.count >= 4 { Divider() }
            UIName.text("[[!" + t.name + "]] — " + t.text).font(.system(size: 13)).fixedSize(horizontal: false, vertical: true)
          }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
      }
      .frame(maxHeight: (NSScreen.main?.visibleFrame.height ?? 800) * 0.6)
      .fixedSize(horizontal: false, vertical: true)
    }
    .padding(14).frame(width: 400)
  }
}

/// [[Name]] in an ⓘ box's text: the name of a setting, option, button or menu without a box, in bold and blue (ui-template.md
/// 10.8: #083d99 light, #b4d0ff dark, at least 7:1); [[!Name]] the same (a topic's name)
enum UIName {
  static func text(_ s: String) -> Text {
    var out = AttributedString(), rest = Substring(s)
    while let a = rest.range(of: "[["), let b = rest.range(of: "]]", range: a.upperBound..<rest.endIndex) {
      out += AttributedString(String(rest[..<a.lowerBound]))
      // no-break spaces: a name is never split over two lines
      var raw = String(rest[a.upperBound..<b.lowerBound])
      if raw.hasPrefix("!") { raw.removeFirst() }
      // the name as the screen shows it: an English option name inside a translated text is translated here
      let name = L(raw).replacingOccurrences(of: " ", with: "\u{00A0}")
      var box = AttributedString(name)
      box.foregroundColor = Color.infoName; box.font = .system(size: 13, weight: .bold)
      out += box; rest = rest[b.upperBound...]
    }
    out += AttributedString(String(rest))
    return Text(out)
  }
}

extension Color {
  /// A name in an ⓘ box: blue, at least 7:1 on the box (9.8:1 on white, 10.6:1 on #1e1e1e)
  static let infoName = Color(nsColor: NSColor(name: nil) { a in
    a.bestMatch(from: [.darkAqua, .aqua]) == .darkAqua ? NSColor(red: 0xb4/255, green: 0xd0/255, blue: 0xff/255, alpha: 1)
                                                       : NSColor(red: 0x08/255, green: 0x3d/255, blue: 0x99/255, alpha: 1) })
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
