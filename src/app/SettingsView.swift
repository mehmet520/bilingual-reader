// SettingsView.swift - the Settings window (⌘,): General, Translation, Audio, Advanced.
import SwiftUI
import os
import Translation

struct SettingsView: View {
  @ObservedObject var s = Store.shared
  @AppStorage("settingsTab") private var tab = "general"
  var body: some View {
    TabView(selection: $tab) {
      SettingsView.content("general").tabItem { Label(L("General"), systemImage: "gearshape") }.tag("general")
      SettingsView.content("languages").tabItem { Label(L("Languages"), systemImage: "globe") }.tag("languages")
      SettingsView.content("translation").tabItem { Label(L("Translation"), systemImage: "character.bubble") }.tag("translation")
      SettingsView.content("words").tabItem { Label(L("Words"), systemImage: "character.book.closed") }.tag("words")
      SettingsView.content("audio").tabItem { Label(L("Audio"), systemImage: "speaker.wave.2") }.tag("audio")
      SettingsView.content("readingPage").tabItem { Label(L("Reading Page"), systemImage: "paintpalette") }.tag("readingPage")
      SettingsView.content("shortcuts").tabItem { Label(L("Shortcuts"), systemImage: "keyboard") }.tag("shortcuts")
      SettingsView.content("components").tabItem { Label(L("Components"), systemImage: "puzzlepiece.extension") }.tag("components")
      SettingsView.content("advanced").tabItem { Label(L("Advanced"), systemImage: "wrench.and.screwdriver") }.tag("advanced")
    }
    .frame(minWidth: 560, idealWidth: 680, maxWidth: .infinity, minHeight: 240, maxHeight: .infinity)
    .background(SettingsWindowSizer(tab: tab))
    .onDisappear { s.save() }
  }

  /// A tab's content: shown in the window and measured by SettingsWindowSizer
  @ViewBuilder static func content(_ tab: String) -> some View {
    switch tab {
    case "languages": LanguagesTab(s: Store.shared)
    case "translation": TranslationTab(s: Store.shared)
    case "words": WordsTab(s: Store.shared)
    case "audio": AudioTab(s: Store.shared)
    case "readingPage": ReadingPageTab(s: Store.shared)
    case "shortcuts": ShortcutsTab()
    case "components": ComponentsView(header: false)
    case "advanced": AdvancedTab(s: Store.shared)
    default: GeneralTab(s: Store.shared)
    }
  }
}

struct GeneralTab: View {
  @ObservedObject var s: Store
  @State private var confirmReset = false
  var body: some View {
    Form {
      Toggle(L("Differentiate without color"), isOn: Binding(get: { s.showMarks }, set: { s.showMarks = $0; s.save() }))
        .help(L("Besides colour, a mark says the same: a ✓ on chosen chips. Only this app; a reading page has its own setting (⚙ > Appearance)."))
      Section(L("Output")) {
        Picker(L("A reading file is saved as"), selection: Binding(get: { s.outputLayout }, set: { s.outputLayout = $0; s.save() })) {
          Text(L("Reading file only (.html)")).tag("file")
          Text(L("Folder (HTML, Markdown and settings)")).tag("folder")
        }
        Text(L("The .html holds everything: the languages, the audio, the fonts. A reading file given to the app again can be rebuilt from it (add a language or audio, fix the text)."))
          .font(.callout).foregroundStyle(Color.subtle).fixedSize(horizontal: false, vertical: true)
        Picker(L("Edit text in"), selection: Binding(get: { s.editIn }, set: { s.editIn = $0; s.save() })) {
          Text("Bilingual Reader").tag("app")
          Text(L("the app for Markdown files")).tag("external")
        }.help(L("Where Edit Text… opens the text of a reading file"))
        Picker(L("Source details"), selection: Binding(get: { s.sourceInfo }, set: { s.sourceInfo = $0; s.save() })) {
          Text(L("None")).tag("none")
          Text(L("At the Beginning")).tag("top")
          Text(L("At the End")).tag("end")
        }.help(L("Where the reading file names its source: a file's name; YouTube: channel, date and address; a web page: author, date and address. Text and the clipboard have none. None: the page doesn't name its source."))
      }
      // the common template: Reset All Settings… once, at the end of General (arayuz-tasarimi references/ui-template.md)
      Section {
        HStack {
          Spacer()
          Button(L("Reset All Settings…")) { confirmReset = true }
            .help(L("Every setting back to its default. Your palettes, API keys and installed components stay."))
        }
      }
    }
    .formStyle(.grouped)
    .alert(L("Reset all settings?"), isPresented: $confirmReset) {
      Button(L("Reset"), role: .destructive) { s.resetAll(); UILang.shared.set("system") }
      Button(L("Cancel"), role: .cancel) {}
    } message: {
      Text(L("Every setting goes back to its default. Your palettes, API keys, installed components, the recent files and the shortcut keys stay."))
    }
  }
  static func relaunch() {
    let path = Bundle.main.bundlePath
    let p = Process(); p.executableURL = URL(fileURLWithPath: "/bin/sh")
    p.arguments = ["-c", "sleep 1; /usr/bin/open \"\(path)\""]
    try? p.run(); NSApp.terminate(nil)
  }
}

// The settings of one API provider (label | control rows). Its own view so the render can draw it alone.
struct APIProviderSection: View {
  @ObservedObject var s: Store
  @ObservedObject var st = EngineStatus.shared
  @State private var showAll = false            // the Model picker lists every model, not only the ones Auto would try
  @State private var key = ""
  @State private var keyState = ""
  var body: some View {
    // One provider's settings at a time, label | control rows (the order of a macOS settings form). Shorter than before:
    // the key's state is the field's placeholder, Get a key… sits in the key row, Show all models is in the model list,
    // the server address of a cloud provider is folded away (it is rarely changed); Custom and local servers show it.
    Section {
      Picker(L("Provider"), selection: Binding(get: { s.apiPreset }, set: { s.apiPreset = $0; s.save(); st.api = ("", ""); keyState = ""; if $0 != "custom" { st.loadModels(s) } })) {
        ForEach(APIPreset.all) { p in Text(p.id == "custom" ? L("Custom") : p.name).tag(p.id) }
      }
      let mk = s.apiPreset + "|" + s.apiURL
      if let list = st.models[mk], !list.isEmpty, s.apiPreset != "custom" {
        // Auto first (presets with a candidate list), then the models its rules pick; the last entry shows every model
        let pref = s.preset.preferred(list)
        let shown = (s.preset.candidates != nil ? ["auto"] : []) + (showAll || pref.isEmpty ? pref + list.filter { !pref.contains($0) } : pref)
        LabeledContent(L("Model")) {
          HStack {
            Picker(L("Model"), selection: Binding(get: { s.apiModel }, set: { v in
              if v == "__all" { showAll.toggle(); return }
              s.apiModels[s.apiPreset] = v == s.preset.defaultModel ? nil : v; s.save() })) {
              ForEach(shown.contains(s.apiModel) ? shown : shown + [s.apiModel], id: \.self) { n in
                Text(n == "auto" ? L("Auto (the fastest that answers)") : (list.contains(n) ? n : LF("%@ (not offered)", n))).tag(n)
              }
              if s.preset.candidates != nil && !pref.isEmpty { Divider(); Text(showAll ? L("Show Fewer Models") : L("Show All Models")).tag("__all") }
            }.labelsHidden()
            Button { st.loadModels(s) } label: { Image(systemName: "arrow.clockwise") }.buttonStyle(.borderless).accessibilityLabel(L("Reload the model list"))
              .help(L("Asks the provider for its model list again"))
          }
        }
      } else {
        LabeledContent(L("Model")) {
          HStack {
            TextField(L("Model"), text: Binding(get: { s.apiModel }, set: { s.apiModels[s.apiPreset] = $0 == s.preset.defaultModel ? nil : $0 }),
                      prompt: Text(s.preset.isLocal ? L("a model you have loaded, e.g. qwen3:8b") : "")).labelsHidden()
              .onSubmit { s.save() }
            if st.loadingModels == mk { ProgressView().controlSize(.small) }
            else if s.apiPreset != "custom" || !s.apiURL.isEmpty {
              Button(L("List Models")) { st.loadModels(s) }.help(L("Asks the provider which models it offers"))
            }
          }
        }
        if let e = st.modelsError[mk], st.loadingModels != mk { Text(LF("No model list: %@", e)).font(.caption).foregroundStyle(Color.subtle).lineLimit(2) }
      }
      if s.preset.key || s.apiPreset == "custom" {
        LabeledContent(L("Key")) {
          HStack {
            SecureField(L("Key"), text: $key, prompt: Text(!keyState.isEmpty ? keyState
              : Keychain.hasKey(service: s.preset.service) ? L("✓ in the Keychain") : (s.preset.key ? L("⚠ missing") : L("none (optional)")))).labelsHidden()
            Button(L("Save")) {
              keyState = Keychain.setKey(service: s.preset.service, value: key.trimmingCharacters(in: .whitespaces)) ? L("Saved") : L("Could not save")
              key = ""
            }.disabled(key.isEmpty).help(L("Stores the key in the Keychain only; it is never written to a file"))
            if let page = s.preset.keyPage, let u = URL(string: page), !s.preset.isLocal { Link(L("Get a key…"), destination: u) }
          }
        }
      }
      if s.apiPreset == "custom" || s.preset.isLocal {
        TextField(L("Base URL"), text: Binding(get: { s.apiURL }, set: { s.apiURLs[s.apiPreset] = $0 == s.preset.url ? nil : $0 })).onSubmit { s.save() }
      } else {
        DisclosureGroup(L("Server address")) {
          TextField(L("Base URL"), text: Binding(get: { s.apiURL }, set: { s.apiURLs[s.apiPreset] = $0 == s.preset.url ? nil : $0 })).onSubmit { s.save() }
        }
      }
      LabeledContent(L("Test")) {
        VStack(alignment: .leading, spacing: 6) {
          HStack {
            Button(L("Test")) { s.save(); st.testAPI(s) }
              .help(s.apiModel == "auto" ? L("Sends one short request to each model Auto would try and names the ones that answer")
                                         : L("Sends one tiny request with this provider, URL, model and key"))
            if st.api.state == "checking" { ProgressView().controlSize(.small) }
            Text(apiTestText(st.api, s)).foregroundStyle(st.api.state == "ok" ? Color.okGreen : Color.subtle).lineLimit(2)
            Spacer()
            if s.preset.isLocal, let page = s.preset.keyPage, let u = URL(string: page) { Link(LF("Get %@…", s.preset.name), destination: u) }
          }
          // Auto: one line per model tried, the time (or why it gave no answer) right-aligned
          if !st.apiRows.isEmpty && st.api.state != "checking" { APITestRows(rows: st.apiRows) }
        }
      }
    } header: {
      Text(L("API providers (OpenAI-compatible)"))
    } footer: {
      Text((s.preset.isLocal ? LF("%@ runs on this computer: the text stays here. Start it and load a model first.", s.preset.name)
                             : L("The text is sent to this provider. The key stays in the Keychain."))
           + " " + L("Every provider with a key is its own engine: in the window and in the list above.")
           + (s.apiModel == "auto" ? " " + L("Auto tries the newest models at the start of a job and takes the first that answers; it remembers the answer for a day. A model that fails during the job hands over to the next one.") : ""))
        .font(.callout).foregroundStyle(Color.subtle)
    }
  }
}

/// API providers as a list (System Settings > Internet Accounts): each provider with its state; a click opens its settings
struct APIProviderList: View {
  @ObservedObject var s: Store
  @State private var open = false
  var body: some View {
    ForEach(APIPreset.all) { p in
      Button {
        s.apiPreset = p.id; s.save(); EngineStatus.shared.api = ("", "")
        if p.id != "custom" { EngineStatus.shared.loadModels(s) }
        open = true
      } label: {
        HStack {
          Text(p.id == "custom" ? L("Custom") : p.name)
          if p.isLocal { Text(L("on this Mac")).font(.caption).foregroundStyle(Color.subtle) }
          Spacer()
          if s.configured(p) {
            Label(L("Active"), systemImage: "checkmark.circle.fill").foregroundStyle(Color.okGreen)
          } else {
            Text(L("Not set up")).foregroundStyle(Color.subtle)
          }
          Image(systemName: "chevron.right").font(.caption).foregroundStyle(Color.subtle)
        }
        .contentShape(Rectangle())
      }
      .buttonStyle(.plain)
      .accessibilityValue(s.configured(p) ? L("Active") : L("Not set up"))
    }
    .sheet(isPresented: $open) {
      VStack(spacing: 0) {
        Form { APIProviderSection(s: s) }.formStyle(.grouped)
        HStack { Spacer(); Button(L("Done")) { s.save(); open = false }.keyboardShortcut(.defaultAction) }.padding(14)
      }
      .frame(width: 560, height: 520)
    }
  }
}

/// ⓘ next to API Providers: several can be set up at once
struct APIProviderInfo: View {
  static var content: InfoBox {
    InfoBox(title: L("API Providers"), topics: [
      InfoTopicLine(name: L("Several providers"), text: L("Set up as many as you like; each one with a key is its own engine, with a chip in the engine order and in the window.")),
      InfoTopicLine(name: L("Active"), text: L("Set up and ready to translate."))])
  }
  @State private var shown = false
  var body: some View {
    Button { shown.toggle() } label: { Image(systemName: "info.circle") }
      .buttonStyle(.borderless).foregroundStyle(Color.subtle).accessibilityLabel(L("About API providers"))
      .popover(isPresented: $shown, arrowEdge: .bottom) {
        APIProviderInfo.content
      }
  }
}

struct TranslationTab: View {
  @ObservedObject var s: Store
  func engineName(_ e: String) -> String { e == "apple" ? L("Apple (on this Mac)") : s.engineName(e) }
  func reorder() { s.fallback = s.engineOrder.filter { s.fallback.contains($0) }; s.save() }
  func move(_ e: String, _ d: Int) {
    s.engineOrder = s.engineList
    guard let i = s.engineOrder.firstIndex(of: e), s.engineOrder.indices.contains(i + d) else { return }
    s.engineOrder.swapAt(i, i + d); reorder()
  }
  @State private var refused = false             // the last switched-on engine was switched off
  @State private var ssh = false                 // "Another computer" chosen, host not typed yet
  @State private var codexSSH = false            // the same for Codex
  @ObservedObject var st = EngineStatus.shared
  @State private var from = "de"
  @State private var status: [String: String] = [:]
  @State private var downloadConfig: TranslationSession.Configuration?
  @State private var sheet: SheetID?               // Claude, Codex or Apple: its settings in a sheet
  @StateObject private var chips = Model()        // the window's engine chips, the same order (Store.engineOrder, fallback)
  /// A switch with its one-line explanation under the title (a macOS settings row)
  func toggle(_ title: String, _ note: String, _ on: Binding<Bool>) -> some View {
    Toggle(isOn: on) {
      VStack(alignment: .leading, spacing: 2) {
        Text(title)
        Text(note).font(.caption).foregroundStyle(Color.subtle).fixedSize(horizontal: false, vertical: true)
      }
    }
  }

  var body: some View {
    Form {
      // The order of the engines: the same numbered chips as in the window (one setting, one look)
      Section {
        EngineChips(m: chips, s: s)
      } header: { Text(L("Engine Order")) } footer: {
        Text(L("1 translates; a sentence it can't translate goes to 2, then 3. Click a chip to switch it on or off; drag it by ≡ to change the order. The window shows the same chips."))
          .font(.callout).foregroundStyle(Color.subtle)
      }
      Section {
        toggle(L("Join split sentences (uses AI)"), L("Joins sentences cut at line ends, using the AI engine."),
               Binding(get: { s.checkBreaks }, set: { s.checkBreaks = $0; s.save() }))
        toggle(L("Clean web pages (uses AI)"), L("Removes text and marks outside the article on a web page."),
               Binding(get: { s.cleanWeb }, set: { s.cleanWeb = $0; s.save() }))
        toggle(L("Check translations with a second engine (uses AI)"), L("A second engine compares each sentence with its translation; the first engine retranslates what it reports."),
               Binding(get: { s.checkWhileMaking }, set: { s.checkWhileMaking = $0; s.save() }))
        StructureToggle(s: s)
        if s.checkWhileMaking {
          Picker(L("Checking engine"), selection: Binding(get: { s.checkers.contains(s.checkEngine) ? s.checkEngine : "" }, set: { s.checkEngine = $0; s.save() })) {
            Text(L("Automatic (the next engine in the order)")).tag("")
            ForEach(s.checkers, id: \.self) { Text(engineName($0)).tag($0) }
          }
        }
      } header: { Text(L("Checks by the Engines")) }
      // the shortcuts' level (the window starts from its last choice and can save it with "Use these settings for the shortcuts")
      Section {
        LevelRow(level: Binding(get: { s.defaults.level ?? "" }, set: { s.defaults.level = $0.isEmpty ? nil : $0; s.save() }),
                 mode: Binding(get: { s.defaults.levelMode ?? "translate" }, set: { s.defaults.levelMode = $0; s.save() }),
                 possible: s.chain.contains { $0 != "apple" }, s: s)
      } header: { Text(L("Language Level")) } footer: {
        Text(L("The level the shortcuts use. In the window, the Level row next to the languages.")).font(.callout).foregroundStyle(Color.subtle)
      }
      // Engines: one line each (System Settings > Internet Accounts); a click opens the engine's settings in a sheet
      Section {
        APIProviderList(s: s)
        engineRow("claude", "Claude", status: cliStatus("claude"))
        engineRow("codex", "Codex", status: cliStatus("codex"))
        engineRow("apple", L("Apple (on This Mac)"), status: AnyView(Text(L("Language Packs")).foregroundStyle(Color.subtle)))
      } header: {
        HStack(spacing: 6) { Text(L("Engines")); APIProviderInfo() }
      }
    }
    .formStyle(.grouped)
    .onAppear {
      refresh()
      st.check("claude", host: s.claudeHost); st.check("codex", host: s.codexHost)
      if s.apiPreset != "custom" && st.models[s.apiPreset + "|" + s.apiURL] == nil { st.loadModels(s) }
    }
    .sheet(item: $sheet) { e in
      VStack(spacing: 0) {
        Form {
          switch e.id {
          case "claude": cliSection("claude", title: "Claude", host: $s.claudeHost, ssh: $ssh)
          case "codex": cliSection("codex", title: "Codex", host: $s.codexHost, ssh: $codexSSH)
          default: applePacks
          }
        }.formStyle(.grouped)
        HStack { Spacer(); Button(L("Done")) { s.save(); sheet = nil }.keyboardShortcut(.defaultAction) }.padding(14)
      }
      .frame(width: 560, height: e.id == "apple" ? 460 : 300)
      .translationTask(downloadConfig) { session in
        try? await session.prepareTranslation()
        await MainActor.run { refresh() }
      }
    }
  }

  struct SheetID: Identifiable { let id: String }
  /// One engine as one line: its name, its state, › ; a click opens its settings
  func engineRow(_ id: String, _ title: String, status: AnyView) -> some View {
    Button { sheet = SheetID(id: id) } label: {
      HStack {
        Text(title)
        Spacer()
        status
        Image(systemName: "chevron.right").font(.caption).foregroundStyle(Color.subtle)
      }
      .contentShape(Rectangle())
    }
    .buttonStyle(.plain)
  }
  /// Claude's or Codex's state in a few words (the sheet has the details)
  func cliStatus(_ name: String) -> AnyView {
    switch st.cli[name]?.state ?? "" {
    case "active": return AnyView(Label(L("Active"), systemImage: "checkmark.circle.fill").foregroundStyle(Color.okGreen))
    case "login": return AnyView(WarnLabel(L("Login required"), symbol: "person.crop.circle.badge.exclamationmark"))
    case "missing": return AnyView(Text(L("Not installed")).foregroundStyle(Color.subtle))
    case "checking": return AnyView(ProgressView().controlSize(.small))
    case "": return AnyView(EmptyView())
    default: return AnyView(WarnLabel(L("Not reachable"), symbol: "exclamationmark.triangle"))
    }
  }
  /// Apple's language packs: from one language to the others, downloaded by macOS
  @ViewBuilder var applePacks: some View {
    Section(L("Apple (on This Mac): Language Packs")) {
      Picker(L("From"), selection: $from) { ForEach(allLangs, id: \.self) { Text(langName($0)).tag($0) } }
        .onChange(of: from) { _, _ in refresh() }
      VStack(alignment: .leading, spacing: 4) {
        ForEach(allLangs.filter { $0 != from }, id: \.self) { t in
          HStack {
            Text("\(langName(from)) → \(langName(t))")
            Spacer()
            switch status[t] ?? "" {
            case "installed": Text(L("✓ installed")).foregroundStyle(Color.subtle)
            case "supported":
              Button(L("Download")) {
                downloadConfig = TranslationSession.Configuration(source: Locale.Language(identifier: from), target: Locale.Language(identifier: t))
              }.help(L("macOS asks before downloading the language pack")).controlSize(.small)
            case "": ProgressView().controlSize(.small)
            default: Text(L("not available")).foregroundStyle(Color.subtle)
            }
          }
        }
      }
    }
  }

  func refresh() {
    let f = from
    Task { @MainActor in
      var r: [String: String] = [:]
      for t in allLangs where t != f {
        switch await LanguageAvailability().status(from: Locale.Language(identifier: f), to: Locale.Language(identifier: t)) {
        case .installed: r[t] = "installed"
        case .supported: r[t] = "supported"
        default: r[t] = "unsupported"
        }
      }
      status = r
    }
  }

  /// Claude or Codex: where it runs, its status next to the title (checked at once), Test checks again
  func cliSection(_ name: String, title: String, host: Binding<String>, ssh: Binding<Bool>) -> some View {
    Section {
      Picker(L("Runs on"), selection: Binding(get: { ssh.wrappedValue || !host.wrappedValue.isEmpty ? "ssh" : "local" },
                                             set: {
                                               ssh.wrappedValue = $0 == "ssh"
                                               if !ssh.wrappedValue { host.wrappedValue = ""; s.save(); st.check(name, host: "") }
                                             })) {
        Text(L("This Mac")).tag("local"); Text(L("Another computer (SSH)")).tag("ssh")
      }
      if ssh.wrappedValue || !host.wrappedValue.isEmpty {
        TextField(L("SSH host"), text: host).onSubmit { s.save(); st.check(name, host: host.wrappedValue) }
      }
      HStack {
        Button(L("Test")) { s.save(); st.check(name, host: host.wrappedValue) }
          .help(name == "codex" ? L("Asks Codex whether you are signed in, on the chosen computer")
                                : L("Asks Claude whether you are signed in, on the chosen computer"))
        Text(name == "codex" ? L("Uses your ChatGPT login; no API key.") : L("Uses your Claude login; no API key."))
          .foregroundStyle(Color.subtle)
      }
    } header: {
      HStack(spacing: 10) { Text(title); EngineBadge(name: name, state: st.cli[name], local: host.wrappedValue.isEmpty) }
    }
  }
}

/// Settings > Words: the word meanings of a reading file (word_meanings.py): on or off, which words, in which language, and how
/// many per file. The window's Words row starts from the ranges here and can change them for one file.
struct WordsTab: View {
  @ObservedObject var s: Store
  var body: some View {
    Form {
      Section {
        Toggle(isOn: Binding(get: { s.wordMeanings }, set: { s.wordMeanings = $0; s.save() })) {
          VStack(alignment: .leading, spacing: 2) {
            Text(L("Word meanings (uses AI)"))
            Text(L("The AI engine also writes the meaning of the words worth learning into the reading file: in the text and in a list at the end, also offline and on a phone."))
              .font(.caption).foregroundStyle(Color.subtle).fixedSize(horizontal: false, vertical: true)
          }
        }
        .help(L("Words worth learning get their meaning in the reading file, and a list at the end of the text."))
        if s.wordMeanings {
          Picker(L("Show meaning"), selection: Binding(get: { s.wordShow }, set: { s.wordShow = $0; s.save() })) {
            Text(L("Hover")).tag("hover"); Text(L("Hover with ⌥")).tag("alt"); Text(L("Double-click")).tag("dblclick")
          }
          .help(L("How the reading page shows a word's meaning. On a phone or tablet: a double tap."))
          Picker(L("Box position"), selection: Binding(get: { s.wordPos }, set: { s.wordPos = $0; s.save() })) {
            Text(L("Auto")).tag("auto"); Text(L("Below the Word")).tag("below"); Text(L("Above the Word")).tag("above")
          }
          .help(L("Where the box with a word's meaning opens on the reading page. The page's ⚙ Settings can change it for this browser."))
          Picker(L("Word level"), selection: Binding(get: { s.wordLevel }, set: { s.wordLevel = $0; s.save() })) {
            ForEach(wordLevelCodes, id: \.self) { Text(LF("%@ and above", $0)).tag($0) }
          }
          .help(L("Words at this CEFR level or above get a meaning, whatever the level of the text and of the translation."))
          Picker(L("Meanings in"), selection: Binding(get: { s.wordLang }, set: { s.wordLang = $0; s.save() })) {
            Text(L("First Translation Language")).tag("")
            ForEach(s.languages, id: \.self) { Text(langName($0)).tag($0) }
          }
          .help(L("Only the language of the meaning, and of a technical term's equivalent. A technical term's explanation stays in the language of the text."))
          Picker(L("Text type"), selection: Binding(get: { s.textType }, set: { s.textType = $0; s.save() })) {
            Text(L("Auto (AI)")).tag("auto"); Text(L("Technical")).tag("technical"); Text(L("General")).tag("general")
          }
          .help(L("Technical: specialist terms are explained in the text's language, with their equivalent. Auto: the AI engine decides for each file."))
        }
      } header: { HStack(spacing: 6) { Text(L("Word Meanings")); WordsInfo() } }
      if s.wordMeanings {
        Section {
          LabeledContent(L("Words")) { RangeField(range: Binding(get: { s.wordRange }, set: { s.wordRange = $0; s.save() })) }
            .help(L("The fewest and the most words with a meaning per 1000 words of text."))
          LabeledContent(L("Technical terms")) { RangeField(range: Binding(get: { s.termRange }, set: { s.termRange = $0; s.save() })) }
            .help(L("The fewest and the most technical terms per 1000 words of text; only in a technical text."))
          LabeledContent(L("Candidates per 1000 words")) { CandidateFields(s: s) }
            .help(L("How many ranked words and technical terms the engine writes per 1000 words, at least the maximum above. More gives a longer All Words / All Terms list at the end of the reading file, so larger numbers later need no new request; it costs more engine time or tokens now."))
        } header: { Text(L("How Many per 1000 Words")) } footer: {
          Text(L("The most important ones first, up to the maximum; terms only in a technical text. The same numbers as in the window. A file given again with other numbers takes the next ones from its candidates, without asking the engine."))
            .font(.callout).foregroundStyle(Color.subtle)
        }
      }
    }
    .formStyle(.grouped)
  }
}

/// ⓘ next to Word Meanings: what the settings and the numbers do, in one box
struct WordsInfo: View {
  static var content: InfoBox {
    InfoBox(title: L("Word Meanings"), topics: [
      InfoTopicLine(name: L("Word meanings (uses AI)"), text: L("The AI engine picks the words worth learning and writes their meaning and an example into the reading file; a list at the end shows them all.")),
      InfoTopicLine(name: L("Show meaning"), text: L("[[Hover]], [[Hover with ⌥]] or [[Double-click]]; on a phone a double tap.")),
      InfoTopicLine(name: L("Box position"), text: L("[[Auto]]: under the sentence, or above it, so the sentence stays readable. [[Below the Word]], [[Above the Word]]: next to the word's line.")),
      InfoTopicLine(name: L("Word level"), text: L("Only words at this CEFR level or above, whatever the level of the text.")),
      InfoTopicLine(name: L("Meanings in"), text: L("The language of the meanings and examples. A technical term is explained in the text's language; this chooses its equivalent's language.")),
      InfoTopicLine(name: L("Text type"), text: L("[[Auto (AI)]]: the engine decides. [[Technical]]: specialist terms are explained. [[General]]: an everyday text.")),
      InfoTopicLine(name: L("Words, technical terms"), text: L("The fewest and the most per 1000 words, the most important first; the same numbers as in the window.")),
      InfoTopicLine(name: L("Candidates per 1000 words"), text: L("At least the maximum. More makes the All Words / All Terms list longer, so larger numbers later need no new request."))])
  }
  @State private var shown = false
  var body: some View {
    Button { shown.toggle() } label: { Image(systemName: "info.circle") }
      .buttonStyle(.borderless).foregroundStyle(Color.subtle).accessibilityLabel(L("About word meanings"))
      .popover(isPresented: $shown, arrowEdge: .bottom) {
        WordsInfo.content
      }
  }
}

/// Candidates per 1000 words for words and terms (Settings > Words and the window): shows the number used, the range's maximum when
/// less was typed
struct CandidateFields: View {
  @ObservedObject var s: Store
  var body: some View {
    HStack(spacing: 6) {
      Text(L("Words")).foregroundStyle(Color.subtle).fixedSize()
      IntField(label: L("Word candidates per 1000 words"), value: Binding(get: { s.wordCands }, set: { s.wordCandidates = $0; s.save() }))
      Text(L("Technical terms")).foregroundStyle(Color.subtle).fixedSize()
      IntField(label: L("Term candidates per 1000 words"), value: Binding(get: { s.termCands }, set: { s.termCandidates = $0; s.save() }))
    }
  }
}

/// Two numbers, minimum – maximum (0 … 1000), each field changes only its own number
struct RangeField: View {
  @Binding var range: [Int]
  var body: some View {
    HStack(spacing: 4) {
      IntField(label: L("Minimum"), value: Binding(get: { range[0] }, set: { range = [$0, range[1]] }))
      Text("–")
      IntField(label: L("Maximum"), value: Binding(get: { range[1] }, set: { range = [range[0], $0] }))
    }
    .fixedSize()
  }
}

/// The app's one number input (the window and every Settings tab): a bordered text field (.roundedBorder, also inside a grouped
/// Form, where a plain TextField has no border), 48 pt wide, digits right-aligned in tabular figures, no stepper. A whole number
/// 0 … 1000 typed in place: digits only, kept while typing (an empty field keeps the last number), shown again when the field loses
/// focus (the number used, e.g. a raised minimum). Each field changes only its own number: the worker swaps a minimum above the maximum. (A value-format
/// TextField committed while typing and the old clamping set the minimum to the first digit typed in the maximum.)
struct IntField: View {
  let label: String
  @Binding var value: Int
  @State private var text = ""
  @FocusState private var focused: Bool
  var body: some View {
    TextField(label, text: $text)
      .textFieldStyle(.roundedBorder).monospacedDigit()
      .labelsHidden().frame(width: 48).multilineTextAlignment(.trailing).accessibilityLabel(label).focused($focused)
      .onAppear { text = String(value) }
      .onChange(of: value) { if !focused { text = String(value) } }
      .onChange(of: text) {
        let d = String(text.filter(\.isASCII).filter(\.isNumber).prefix(4))
        if d != text { text = d; return }
        if let v = Int(d) { value = min(1000, v) }
      }
      .onChange(of: focused) { if !focused { text = String(value) } }
  }
}

struct AudioTab: View {
  @ObservedObject var s: Store
  @ObservedObject var c = VoiceCatalog.shared
  var body: some View {
    Form {
      Section {
        Grid(alignment: .leading, horizontalSpacing: 10, verticalSpacing: 10) {
          GridRow {
            Text("")
            Text(L("Mac voice (offline)")).font(.callout.bold())
            Text(L("Microsoft voice (online)")).font(.callout.bold())
          }
          ForEach(allLangs, id: \.self) { l in
            GridRow(alignment: .firstTextBaseline) {
              Text(langName(l))
              VStack(alignment: .leading, spacing: 3) {
                HStack(spacing: 4) { MacPicker(s: s, c: c, lang: l); PlayButton(c: c, lang: l, voice: s.macVoices[l].flatMap { $0.isEmpty ? nil : $0 } ?? c.auto(l, "mac")) }
                if let v = c.langs[l], !v.mac_good {
                  WarnLabel(v.mac.isEmpty ? L("No Mac voice installed") : L("Only basic voices: Auto makes no audio")).font(.caption)
                  Button(L("Download a Better Voice…")) { openVoiceDownload() }.controlSize(.small).help(voiceDownloadPath([l]))
                }
              }
              HStack(spacing: 4) { MSPicker(s: s, c: c, lang: l); PlayButton(c: c, lang: l, voice: s.msVoices[l].flatMap { $0.isEmpty ? nil : $0 } ?? c.auto(l, "microsoft")) }
            }
          }
        }
        if c.loading && c.langs.isEmpty { HStack { ProgressView().controlSize(.small); Text(L("Reading the voice list…")).foregroundStyle(Color.subtle) } }
      } header: {
        Text(L("Voice per language"))
      } footer: {
        VStack(alignment: .leading, spacing: 4) {
          Text(L("Auto: male voice first. Microsoft: the language's male voice, then the female one, then the Mac voice. Mac: only Premium or Enhanced voices; a basic voice is used only when you choose it."))
          Text(L("The main window decides per job whether the Mac or the Microsoft voice is used."))
        }.font(.callout).foregroundStyle(Color.subtle)
      }
      Section {
        Button(L("Mac Voices in System Settings…")) { openVoiceDownload() }
          .help(L("Opens System Settings > Accessibility > Read and Speak"))
      } footer: {
        VStack(alignment: .leading, spacing: 4) {
          Text(voiceDownloadPath([L("the language")]))
          Text(L("Siri voices cannot be used: macOS does not give them to other apps."))
        }.font(.callout).foregroundStyle(Color.subtle)
      }
    }
    .formStyle(.grouped)
    .onAppear { if c.langs.isEmpty { c.load() } }
    .onDisappear { c.stop() }
  }
}

struct MacPicker: View {
  @ObservedObject var s: Store
  @ObservedObject var c: VoiceCatalog
  let lang: String
  var body: some View {
    let v = c.langs[lang]
    Picker(LF("Mac voice for %@", langName(lang)), selection: Binding(get: { s.macVoices[lang] ?? "" }, set: { s.macVoices[lang] = $0; s.save() })) {
      Text(v?.auto_mac.map { LF("Auto: %@", $0) } ?? L("Auto: no audio")).tag("")
      if let v, !v.mac.isEmpty { Divider() }
      ForEach(v?.mac ?? [], id: \.name) { Text(voiceLabel($0)).tag($0.name) }
      if let cur = s.macVoices[lang], !cur.isEmpty, !(v?.mac.contains { $0.name == cur } ?? false) {
        Text(LF("%@ (not installed)", cur)).tag(cur)
      }
    }.labelsHidden().frame(width: 230)
  }
}

struct MSPicker: View {
  @ObservedObject var s: Store
  @ObservedObject var c: VoiceCatalog
  let lang: String
  var body: some View {
    let v = c.langs[lang]
    Picker(LF("Microsoft voice for %@", langName(lang)), selection: Binding(get: { s.msVoices[lang] ?? "" }, set: { s.msVoices[lang] = $0; s.save() })) {
      Text(v?.auto_microsoft.map { LF("Auto: %@", msShort($0)) } ?? L("Auto")).tag("")
      if let v, !v.microsoft.isEmpty { Divider() }
      ForEach(v?.microsoft ?? [], id: \.name) { Text(voiceLabel($0)).tag($0.name) }
      if let cur = s.msVoices[lang], !cur.isEmpty, !(v?.microsoft.contains { $0.name == cur } ?? false) {
        Text(msShort(cur)).tag(cur)
      }
    }.labelsHidden().frame(width: 230)
  }
}

struct PlayButton: View {
  @ObservedObject var c: VoiceCatalog
  let lang: String
  let voice: String?
  var body: some View {
    let on = voice.map { c.playing == "\(lang)|\($0)" } ?? false
    Button { if let voice { c.play(lang: lang, voice: voice) } } label: { Image(systemName: on ? "stop.fill" : "play.fill") }
      .accessibilityLabel(on ? L("Stop the sample") : L("Play a sample"))
      .buttonStyle(.borderless).disabled(voice == nil)
      .help(voice.map { LF("Plays a sample sentence with %@ (again: stop)", $0.contains("Neural") ? msShort($0) : $0) } ?? L("No voice to play"))
  }
}

struct AdvancedTab: View {
  @ObservedObject var s: Store
  let dev = AppPaths.devScripts
  @State private var cacheSize = ""
  let cache = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0]
    .appendingPathComponent(AppPaths.appID + "/translations.sqlite")
  var body: some View {
    Form {
      Section(L("Translation cache")) {
        LabeledContent(L("Size"), value: cacheSize)
        Button(L("Move Cache to Trash")) {
          try? FileManager.default.trashItem(at: cache, resultingItemURL: nil); measure()
        }.help(L("Translated sentences are asked again next time"))
      }
      Section(L("Log")) {
        Button(L("Open Log")) {
          NSWorkspace.shared.open(URL(fileURLWithPath: AppPaths.log(script: s.workerScript)))
        }.help(L("Every job's steps and times"))
      }
      if let d = dev {                                 // developer mode (devScripts): which copy runs
        Section {
          Banner(.warn, LF("Using scripts from: %@", d))
          TextField("Python", text: $s.workerPython).onSubmit { s.save() }
          TextField(L("Script"), text: $s.workerScript).onSubmit { s.save() }
        } header: { Text(L("Developer")) } footer: {
          Text(L("Which Python and which copy of the scripts the app runs.")).font(.callout).foregroundStyle(Color.subtle)
        }
      }
    }
    .formStyle(.grouped).onAppear { measure() }
  }
  func measure() {
    let n = (try? FileManager.default.attributesOfItem(atPath: cache.path)[.size] as? Int) ?? 0
    cacheSize = ByteCountFormatter.string(fromByteCount: Int64(n), countStyle: .file)
  }
}


/// The Settings window: each tab opens at its full content height, measured from the tab itself (an off-screen hosting view,
/// fixedSize) at the window's width; a size the user dragged larger is kept (UserDefaults settingsSize.<tab>, the width for
/// all tabs). The window never extends off the screen: its size is clamped to the screen's visible frame (also maxSize, so a
/// drag cannot pass it either) and it is moved inside; a tab taller than the screen scrolls inside the window.
struct SettingsWindowSizer: NSViewRepresentable {
  let tab: String
  final class Coordinator { var observers: [NSObjectProtocol] = []; var tab = ""; var shownTab = "" }
  func makeCoordinator() -> Coordinator { Coordinator() }
  func makeNSView(context: Context) -> NSView { NSView() }
  func updateNSView(_ v: NSView, context: Context) {
    let c = context.coordinator; c.tab = tab
    DispatchQueue.main.async {
      guard let w = v.window, c.shownTab != tab else { return }
      c.shownTab = tab
      w.styleMask.insert(.resizable)
      if c.observers.isEmpty {
        c.observers.append(NotificationCenter.default.addObserver(forName: NSWindow.didEndLiveResizeNotification, object: w, queue: .main) { _ in
          UserDefaults.standard.set(Double(v.bounds.height), forKey: "settingsSize.\(c.tab)")
          UserDefaults.standard.set(Double(v.bounds.width), forKey: "settingsWidth")
        })
        // moved to another screen (or the screen changed): clamp again
        c.observers.append(NotificationCenter.default.addObserver(forName: NSWindow.didChangeScreenNotification, object: w, queue: .main) { _ in
          SettingsWindowSizer.place(w, view: v, height: v.bounds.height, width: v.bounds.width)
        })
      }
      let d = UserDefaults.standard
      let width = d.double(forKey: "settingsWidth") > 0 ? CGFloat(d.double(forKey: "settingsWidth")) : 680
      let height = max(SettingsWindowSizer.contentHeight(tab, width: width), CGFloat(d.double(forKey: "settingsSize.\(tab)")))
      SettingsWindowSizer.place(w, view: v, height: height, width: width)
    }
  }

  /// The tab's full content height at this width (the same view the window shows)
  static func contentHeight(_ tab: String, width: CGFloat) -> CGFloat {
    let host = NSHostingView(rootView: SettingsView.content(tab).frame(width: width).fixedSize(horizontal: false, vertical: true))
    host.layoutSubtreeIfNeeded()
    return max(240, host.fittingSize.height)
  }

  /// Sets the window so the settings view (v) gets width × height, clamped to the screen's visible frame
  static func place(_ w: NSWindow, view v: NSView, height: CGFloat, width: CGFloat) {
    guard let visible = (w.screen ?? NSScreen.main)?.visibleFrame else { return }
    let extra = NSSize(width: w.frame.width - v.bounds.width, height: w.frame.height - v.bounds.height)   // title bar, tabs
    w.maxSize = visible.size
    w.setFrame(frame(size: NSSize(width: width + extra.width, height: height + extra.height), current: w.frame, visible: visible),
               display: true, animate: false)
    // the log shows whether the tab got its whole height and the window stayed on the screen (GUI check: settings-tabs)
    DispatchQueue.main.async {
      let f = w.frame
      Logger(subsystem: AppPaths.appID, category: "settings").notice("settings: wanted \(Int(height), privacy: .public), view \(Int(v.bounds.height), privacy: .public), frame \(Int(f.minX), privacy: .public),\(Int(f.minY), privacy: .public) \(Int(f.width), privacy: .public)x\(Int(f.height), privacy: .public), visible \(Int(visible.minX), privacy: .public),\(Int(visible.minY), privacy: .public) \(Int(visible.width), privacy: .public)x\(Int(visible.height), privacy: .public), inside \(visible.contains(f), privacy: .public)")
    }
  }

  /// The window frame for a wanted size: at most the visible frame, the top-left corner kept where it fits, else moved inside
  static func frame(size: NSSize, current: NSRect, visible: NSRect) -> NSRect {
    let wd = min(size.width, visible.width), ht = min(size.height, visible.height)
    var top = min(current.maxY, visible.maxY)
    if top - ht < visible.minY { top = visible.minY + ht }
    let x = max(visible.minX, min(current.minX, visible.maxX - wd))
    return NSRect(x: x, y: top - ht, width: wd, height: ht)
  }
}

/// Settings > Languages: the languages offered in the window (targets, source), the voices and the language packs.
/// + adds one of languages.json, − removes the selected one (one stays); drag to change the order.
struct LanguagesTab: View {
  @ObservedObject var s: Store
  @State private var selected: String?
  // the app's own language setting, or "system" when the app follows the Mac's language (no AppleLanguages of its own)
  @State private var ui = (UserDefaults.standard.persistentDomain(forName: Bundle.main.bundleIdentifier ?? AppPaths.appID)?["AppleLanguages"] as? [String])?
    .first.map { String($0.prefix(2)) } ?? "system"
  @ObservedObject private var lang = UILang.shared
  var body: some View {
    Form {
      // Display language in Languages (the common template; Chrome and Edge keep it there too)
      Section {
        Picker(L("Display language"), selection: $ui) {
          Text(L("System Default")).tag("system")
          Text("English").tag("en"); Text("Deutsch").tag("de"); Text("Türkçe").tag("tr")
        }
        .onChange(of: ui) { _, v in lang.set(v) }      // applied at once (UILang)
        if lang.needsRestart {
          HStack {
            Text(L("Some menu items from macOS (About, Hide, Quit, Services) change after the app restarts.")).foregroundStyle(Color.subtle)
              .fixedSize(horizontal: false, vertical: true)
            Button(L("Restart Now")) { GeneralTab.relaunch() }
          }
        }
      }
      Section {
        List(selection: $selected) {
          ForEach(s.languages, id: \.self) { c in
            HStack {
              Text(langName(c))
              Text(LanguageTable.info(c)?.native ?? "").foregroundStyle(Color.subtle)
              Spacer()
              Text(c.uppercased()).font(.caption.monospaced()).foregroundStyle(Color.subtle)
            }
            .contentShape(Rectangle()).tag(c).draggable(c)
            .dropDestination(for: String.self) { items, _ in
              guard let i = items.first, s.languages.contains(i) else { return false }
              s.moveLanguage(i, to: c); return true
            }
          }
        }
        .frame(minHeight: 150)
        HStack(spacing: 0) {
          Menu {
            ForEach(LanguageTable.all.filter { !s.languages.contains($0.code) }.sorted { langName($0.code) < langName($1.code) }, id: \.code) { l in
              Button("\(langName(l.code)) – \(l.native)") { s.languages.append(l.code); s.save(); selected = l.code }
            }
          } label: { Image(systemName: "plus") }.accessibilityLabel(L("Add Language"))
            .menuIndicator(.hidden).fixedSize().help(L("Adds a language"))
          Button { remove() } label: { Image(systemName: "minus") }.accessibilityLabel(L("Remove Language"))
            .disabled(selected == nil || s.languages.count < 2).help(L("Removes the selected language"))
          Spacer()
        }.buttonStyle(.borderless)
      } header: { Text(L("Languages")) } footer: {
        Text(L("The languages the window offers for the reading file, in this order. Every language can be translated and read aloud (Microsoft voices); Mac voices and Apple's language packs exist for some."))
          .font(.callout).foregroundStyle(Color.subtle)
      }
    }
    .formStyle(.grouped)
  }
  func remove() {
    guard let c = selected, s.languages.count > 1 else { return }
    s.languages.removeAll { $0 == c }
    s.last.targets.removeAll { $0 == c }; s.defaults.targets.removeAll { $0 == c }
    s.save(); selected = nil
  }
}

/// Settings > Shortcuts: the option for selected text in every app, and every shortcut with its state, Change… and a
/// conflict with another service (Components lists only programs)
struct ShortcutsTab: View {
  var body: some View {
    Form {
      Section { GlobalHotkeyRow() }
      Section { ShortcutsBox() }
    }
    .formStyle(.grouped)
  }
}
