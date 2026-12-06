// SettingsView.swift - the Settings window (⌘,): General, Translation, Audio, Advanced.
import SwiftUI
import Translation

struct SettingsView: View {
  @ObservedObject var s = Store.shared
  @AppStorage("settingsTab") private var tab = "general"
  var body: some View {
    TabView(selection: $tab) {
      GeneralTab(s: s).tabItem { Label(L("General"), systemImage: "gearshape") }.tag("general")
      TranslationTab(s: s).tabItem { Label(L("Translation"), systemImage: "character.bubble") }.tag("translation")
      AudioTab(s: s).tabItem { Label(L("Audio"), systemImage: "speaker.wave.2") }.tag("audio")
      ComponentsView(header: false).tabItem { Label(L("Components"), systemImage: "puzzlepiece.extension") }.tag("components")
      AdvancedTab(s: s).tabItem { Label(L("Advanced"), systemImage: "wrench.and.screwdriver") }.tag("advanced")
    }
    .frame(minWidth: 560, idealWidth: 680, maxWidth: .infinity, minHeight: 240, maxHeight: .infinity)
    .background(SettingsWindowSizer(tab: tab))
    .onDisappear { s.save() }
  }
}

struct GeneralTab: View {
  @ObservedObject var s: Store
  @State private var ui = (UserDefaults.standard.array(forKey: "AppleLanguages") as? [String])?.first.map { String($0.prefix(2)) } ?? "en"
  @State private var restart = false
  var body: some View {
    Form {
      Picker(L("Interface language"), selection: $ui) {
        Text("English").tag("en"); Text("Deutsch").tag("de"); Text("Türkçe").tag("tr")
      }
      .onChange(of: ui) { _, v in UserDefaults.standard.set([v], forKey: "AppleLanguages"); restart = true }
      if restart {
        HStack { Text(L("Takes effect after a restart.")).foregroundStyle(.secondary); Button(L("Restart Now")) { relaunch() } }
      }
      Picker(L("Target language when none is chosen"), selection: Binding(get: { s.targetOrder.first ?? "de" }, set: { fixOrder(first: $0) })) {
        ForEach(allLangs, id: \.self) { Text(langName($0)).tag($0) }
      }
      Picker(L("When the text is already in that language"), selection: Binding(get: { s.targetOrder.count > 1 ? s.targetOrder[1] : "tr" }, set: { fixOrder(second: $0) })) {
        ForEach(allLangs.filter { $0 != s.targetOrder.first }, id: \.self) { Text(langName($0)).tag($0) }
      }
      Text(L("Used when the window opens for the first time and when your last choice is the language of the new text.")).font(.callout).foregroundStyle(.secondary)
      GlobalHotkeyRow()
      Picker(L("When finished"), selection: $s.openAfter) {
        Text(L("Open in the browser")).tag("browser"); Text(L("Show in Finder")).tag("finder"); Text(L("Do nothing")).tag("none")
      }
    }
    .formStyle(.grouped).onChange(of: s.openAfter) { _, _ in s.save() }
  }
  func fixOrder(first: String? = nil, second: String? = nil) {
    let a = first ?? s.targetOrder.first ?? "de"
    var b = second ?? (s.targetOrder.count > 1 ? s.targetOrder[1] : "tr")
    if b == a { b = a == "tr" ? "de" : "tr" }
    s.targetOrder = [a, b]; s.save()
  }
  func relaunch() {
    let path = Bundle.main.bundlePath
    let p = Process(); p.executableURL = URL(fileURLWithPath: "/bin/sh")
    p.arguments = ["-c", "sleep 1; /usr/bin/open \"\(path)\""]
    try? p.run(); NSApp.terminate(nil)
  }
}

struct TranslationTab: View {
  @ObservedObject var s: Store
  @State private var ssh = false                 // "Another computer" chosen, host not typed yet
  @State private var key = ""
  @State private var keyState = ""
  @State private var codexSSH = false            // the same for Codex
  @ObservedObject var st = EngineStatus.shared
  @State private var from = "de"
  @State private var status: [String: String] = [:]
  @State private var downloadConfig: TranslationSession.Configuration?

  var body: some View {
    Form {
      Section(L("If the engine fails")) {
        Toggle(L("Use Apple (on this Mac) instead"), isOn: Binding(get: { s.fallback.contains("apple") },
                                                               set: { s.fallback = $0 ? ["apple"] : []; s.save() }))
      }
      Section {
        Picker(L("Provider"), selection: Binding(get: { s.apiPreset }, set: { s.apiPreset = $0; s.save(); st.api = ("", ""); keyState = "" })) {
          ForEach(APIPreset.all) { p in Text(p.id == "custom" ? L("Custom") : p.name).tag(p.id) }
        }
        TextField(L("Base URL"), text: Binding(get: { s.apiURL }, set: { s.apiURLs[s.apiPreset] = $0 == s.preset.url ? nil : $0 }))
          .onSubmit { s.save() }
        TextField(L("Model"), text: Binding(get: { s.apiModel }, set: { s.apiModels[s.apiPreset] = $0 == s.preset.model ? nil : $0 }),
                  prompt: Text(s.preset.isLocal ? L("a model you have loaded, e.g. qwen3:8b") : ""))
          .onSubmit { s.save() }
        if s.preset.key || s.apiPreset == "custom" {
          LabeledContent(L("Key")) {
            Text(Keychain.hasKey(service: s.preset.service) ? L("✓ in the Keychain") : (s.preset.key ? L("⚠ missing") : L("none (optional)")))
          }
          HStack {
            SecureField(L("New key"), text: $key)
            Button(L("Save")) {
              keyState = Keychain.setKey(service: s.preset.service, value: key.trimmingCharacters(in: .whitespaces)) ? L("Saved") : L("Could not save")
              key = ""
            }.disabled(key.isEmpty).help(L("Stores the key in the Keychain only; it is never written to a file"))
          }
          if !keyState.isEmpty { Text(keyState).foregroundStyle(.secondary) }
        }
        HStack {
          Button(L("Test")) { s.save(); st.testAPI(s) }.help(L("Sends one tiny request with this provider, URL, model and key"))
          if st.api.state == "checking" { ProgressView().controlSize(.small) }
          Text(apiTestText(st.api, s)).foregroundStyle(st.api.state == "ok" ? .green : .secondary).lineLimit(2)
          Spacer()
          if let page = s.preset.keyPage, let u = URL(string: page) {
            Link(s.preset.isLocal ? LF("Get %@…", s.preset.name) : L("Get a key…"), destination: u)
          }
        }
      } header: {
        Text(L("API (OpenAI-compatible)"))
      } footer: {
        Text(s.preset.isLocal ? LF("%@ runs on this computer: the text stays here. Start it and load a model first.", s.preset.name)
                              : L("The text is sent to this provider. The key stays in the Keychain."))
          .font(.callout).foregroundStyle(.secondary)
      }
      cliSection("claude", title: "Claude", host: $s.claudeHost, ssh: $ssh)
      cliSection("codex", title: "Codex", host: $s.codexHost, ssh: $codexSSH)
      Section(L("Apple language packs")) {
        Picker(L("From"), selection: $from) { ForEach(allLangs, id: \.self) { Text(langName($0)).tag($0) } }
          .onChange(of: from) { _, _ in refresh() }
        ForEach(allLangs.filter { $0 != from }, id: \.self) { t in
          HStack {
            Text("\(langName(from)) → \(langName(t))")
            Spacer()
            switch status[t] ?? "" {
            case "installed": Text(L("✓ installed")).foregroundStyle(.secondary)
            case "supported":
              Button(L("Download")) {
                downloadConfig = TranslationSession.Configuration(source: Locale.Language(identifier: from), target: Locale.Language(identifier: t))
              }.help(L("macOS asks before downloading the language pack"))
            case "": ProgressView().controlSize(.small)
            default: Text(L("not available")).foregroundStyle(.secondary)
            }
          }
        }
      }
    }
    .formStyle(.grouped)
    .onAppear {
      refresh()
      st.check("claude", host: s.claudeHost); st.check("codex", host: s.codexHost)
    }
    .translationTask(downloadConfig) { session in
      try? await session.prepareTranslation()
      await MainActor.run { refresh() }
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
          .foregroundStyle(.secondary)
      }
    } header: {
      HStack(spacing: 10) { Text(title); EngineBadge(name: name, state: st.cli[name]) }
    }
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
                  Text(v.mac.isEmpty ? L("No Mac voice installed") : L("Only basic voices: Auto makes no audio"))
                    .font(.caption).foregroundStyle(.orange)
                  Button(L("Download a Better Voice…")) { openVoiceDownload() }.controlSize(.small).help(voiceDownloadPath([l]))
                }
              }
              HStack(spacing: 4) { MSPicker(s: s, c: c, lang: l); PlayButton(c: c, lang: l, voice: s.msVoices[l].flatMap { $0.isEmpty ? nil : $0 } ?? c.auto(l, "microsoft")) }
            }
          }
        }
        if c.loading && c.langs.isEmpty { HStack { ProgressView().controlSize(.small); Text(L("Reading the voice list…")).foregroundStyle(.secondary) } }
      } header: {
        Text(L("Voice per language"))
      } footer: {
        VStack(alignment: .leading, spacing: 4) {
          Text(L("Auto: male voice first. Microsoft: the language's male voice, then the female one, then the Mac voice. Mac: only Premium or Enhanced voices; a basic voice is used only when you choose it."))
          Text(L("The main window decides per job whether the Mac or the Microsoft voice is used."))
        }.font(.callout).foregroundStyle(.secondary)
      }
      Section {
        Button(L("Mac Voices in System Settings…")) { openVoiceDownload() }
          .help(L("Opens System Settings > Accessibility > Read and Speak"))
      } footer: {
        VStack(alignment: .leading, spacing: 4) {
          Text(voiceDownloadPath([L("the language")]))
          Text(L("Siri voices cannot be used: macOS does not give them to other apps."))
        }.font(.callout).foregroundStyle(.secondary)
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
    Picker("", selection: Binding(get: { s.macVoices[lang] ?? "" }, set: { s.macVoices[lang] = $0; s.save() })) {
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
    Picker("", selection: Binding(get: { s.msVoices[lang] ?? "" }, set: { s.msVoices[lang] = $0; s.save() })) {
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
      if let d = dev { Text(LF("Using scripts from: %@", d)).foregroundStyle(.orange) }   // developer mode (devScripts)
      Section(L("Translation cache")) {
        LabeledContent(L("Size"), value: cacheSize)
        Button(L("Move Cache to Trash")) {
          try? FileManager.default.trashItem(at: cache, resultingItemURL: nil); measure()
        }.help(L("Translated sentences are asked again next time"))
      }
      Section(L("Worker")) {
        TextField("Python", text: $s.workerPython).onSubmit { s.save() }
        TextField(L("Script"), text: $s.workerScript).onSubmit { s.save() }
        Button(L("Open Log")) {
          NSWorkspace.shared.open(URL(fileURLWithPath: AppPaths.log(script: s.workerScript)))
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


/// The Settings window: resizable; each tab opens as tall as its content needs (no scrolling) up to the screen's height,
/// and a size the user drags is remembered per tab (UserDefaults settingsSize.<tab>), the width for all tabs.
struct SettingsWindowSizer: NSViewRepresentable {
  let tab: String
  /// Content height each tab needs at the default text size (measured: RENDER_MEASURE=1 bash tests/render.sh, plus margins)
  static let ideal: [String: CGFloat] = ["general": 250, "translation": 1000, "audio": 520, "components": 940, "advanced": 400]
  final class Coordinator { var observer: NSObjectProtocol?; var tab = ""; var shownTab = "" }
  func makeCoordinator() -> Coordinator { Coordinator() }
  func makeNSView(context: Context) -> NSView { NSView() }
  func updateNSView(_ v: NSView, context: Context) {
    let c = context.coordinator; c.tab = tab
    DispatchQueue.main.async {
      guard let w = v.window, c.shownTab != tab else { return }
      c.shownTab = tab
      w.styleMask.insert(.resizable)
      if c.observer == nil {
        c.observer = NotificationCenter.default.addObserver(forName: NSWindow.didEndLiveResizeNotification, object: w, queue: .main) { _ in
          let size = w.contentRect(forFrameRect: w.frame).size
          UserDefaults.standard.set(Double(size.height), forKey: "settingsSize.\(c.tab)")
          UserDefaults.standard.set(Double(size.width), forKey: "settingsWidth")
        }
      }
      let d = UserDefaults.standard
      let screen = (w.screen ?? NSScreen.main)?.visibleFrame.height ?? 900
      let chrome = w.frame.height - w.contentRect(forFrameRect: w.frame).height
      let height = d.double(forKey: "settingsSize.\(tab)") > 0 ? CGFloat(d.double(forKey: "settingsSize.\(tab)"))
                                                              : SettingsWindowSizer.ideal[tab] ?? 600
      let width = d.double(forKey: "settingsWidth") > 0 ? CGFloat(d.double(forKey: "settingsWidth")) : 680
      let h = min(height, screen - chrome), top = w.frame.maxY
      w.setFrame(NSRect(x: w.frame.minX, y: top - h - chrome, width: width, height: h + chrome), display: true, animate: false)
    }
  }
}
