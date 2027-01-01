// FormView.swift - the main window's form, one row for each choice, and the button that starts the job.
import SwiftUI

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
        sourceRows
        sourceLanguageRow
        translationRows
        levelRow
        wordMeaningsRow
        audioRow
        termsRow
        GridRow {
          Label2(text: L("Output"))
          OutputMenu(m: m)
        }
        shortcutsRow
        recentRow
      }
      .padding(20)
      .frame(maxWidth: .infinity, alignment: .leading)
    }
    Divider()
    startBar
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

  /// Where the text comes from: the kind, a note when another app had nothing selected, the source itself
  @ViewBuilder private var sourceRows: some View {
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
  }

  @ViewBuilder private var sourceLanguageRow: some View {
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
  }

  /// The languages and the engines
  @ViewBuilder private var translationRows: some View {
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
  }

  @ViewBuilder private var levelRow: some View {
    GridRow {
      Label2(text: L("Level"))
      VStack(alignment: .leading, spacing: 6) {
        LevelRow(level: $m.level, mode: $m.levelMode, possible: m.levelPossible, s: m.store)
        StructureToggle(s: m.store).disabled(!m.levelPossible)
      }
    }
  }

  /// This file's numbers of words and terms (Settings > Words; a page given again: the ones it was made with)
  @ViewBuilder private var wordMeaningsRow: some View {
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
  }

  @ViewBuilder private var audioRow: some View {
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
  }

  @ViewBuilder private var termsRow: some View {
    if m.termsAvailable {
      GridRow {
        Label2(text: L("Terms"))
        Toggle(L("Add English–German term equivalents"), isOn: $m.terms).toggleStyle(.checkbox)
      }
    }
  }

  @ViewBuilder private var shortcutsRow: some View {
    GridRow {
      Label2(text: L("Shortcuts"))                  // its own section: the button belongs to no setting above
      VStack(alignment: .leading, spacing: 4) {
        Button(L("Use These Settings for the Shortcuts")) { m.useForShortcuts() }
          .help(L("Saves the choices above for ⌃ ⌥ ⇧ R, ⌃ ⌥ ⇧ T and the Services menu, which work without this window"))
        if m.savedAsDefaults { Label(L("Saved as shortcut defaults"), systemImage: "checkmark").foregroundStyle(Color.okGreen).font(.callout) }
        Note(m.shortcutSummary)
      }
    }
  }

  /// The last reading files that are still there
  @ViewBuilder private var recentRow: some View {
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

  /// What is still missing, and the button that starts the job
  @ViewBuilder private var startBar: some View {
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
