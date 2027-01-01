// TranslationTab.swift - Settings > Translation: the engines' order, their checks, Claude, Codex and Apple (API providers: APIProviders.swift).
import SwiftUI
import Translation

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
  /// A checkbox with its one-line explanation under the title (a macOS settings row: Apple HIG uses checkboxes for settings,
  /// a switch only for a section's master on/off)
  func toggle(_ title: String, _ note: String, _ on: Binding<Bool>) -> some View {
    Toggle(isOn: on) {
      VStack(alignment: .leading, spacing: 2) {
        Text(title)
        Text(note).font(.caption).foregroundStyle(Color.subtle).fixedSize(horizontal: false, vertical: true)
      }
    }.toggleStyle(.checkbox)
  }

  var body: some View {
    Form {
      orderSection
      checksSection
      levelSection
      enginesSection
    }
    .formStyle(.grouped)
    .onAppear {
      refresh()
      st.check("claude", host: s.claudeHost); st.check("codex", host: s.codexHost)
      if s.apiPreset != "custom" && st.models[s.apiPreset + "|" + s.apiURL] == nil { st.loadModels(s) }
    }
    .sheet(item: $sheet) { e in engineSheet(e) }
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
        Text(L("This Mac")).tag("local"); Text(L("Another Computer (SSH)")).tag("ssh")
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
      HStack(spacing: 10) { Text(title); EngineBadge(name: name, state: st.cli[name], local: host.wrappedValue.isEmpty, onInstall: { sheet = nil }) }
    }
  }

  /// The engines' order: the same numbered chips as in the window
  @ViewBuilder private var orderSection: some View {
    Section {
      EngineChips(m: chips, s: s)
    } header: { Text(L("Engine Order")) } footer: {
      Note(L("Engine 1 translates; a sentence it can't translate goes to engine 2, then 3. Click a chip to switch it on or off; drag it by ≡ to change the order. The main window shows the same chips."))
    }
  }

  @ViewBuilder private var checksSection: some View {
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
          Text(L("Automatic (the Next Engine in the Order)")).tag("")
          ForEach(s.checkers, id: \.self) { Text(engineName($0)).tag($0) }
        }
      }
    } header: { Text(L("Checks by the Engines")) }
  }

  /// The shortcuts' level (the window starts from its last choice and can save it with "Use These Settings for the Shortcuts")
  @ViewBuilder private var levelSection: some View {
    Section {
      LevelRow(level: Binding(get: { s.defaults.level ?? "" }, set: { s.defaults.level = $0.isEmpty ? nil : $0; s.save() }),
               mode: Binding(get: { s.defaults.levelMode ?? "translate" }, set: { s.defaults.levelMode = $0; s.save() }),
               possible: s.chain.contains { $0 != "apple" }, s: s)
    } header: { Text(L("Language Level")) } footer: {
      Note(L("This is the language level the shortcuts use; in the main window, the Level row sets it for the next reading file."))
    }
  }

  /// The engines, one line each (as in System Settings > Internet Accounts); a click opens the engine's settings in a sheet
  @ViewBuilder private var enginesSection: some View {
    Section {
      APIProviderList(s: s)
      engineRow("claude", "Claude", status: cliStatus("claude"))
      engineRow("codex", "Codex", status: cliStatus("codex"))
      engineRow("apple", L("Apple (on This Mac)"), status: AnyView(Text(L("Language Packs")).foregroundStyle(Color.subtle)))
    } header: {
      HStack(spacing: 6) { Text(L("Engines")); APIProviderInfo() }
    }
  }

  /// Claude's, Codex's or Apple's settings
  @ViewBuilder private func engineSheet(_ e: SheetID) -> some View {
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
