// APIProviders.swift - Settings > Translation: the API providers, as a list and one provider's settings.
import SwiftUI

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
          if p.isLocal && s.apiIsLocal(for: p.id) { Text(L("on this Mac")).font(.caption).foregroundStyle(Color.subtle) }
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

extension Store {
  /// The chosen provider: a local server keeps the text here, unless its model runs on Ollama's servers ("gpt-oss:120b-cloud") or its address is another computer
  var whereTextGoes: String {
    if !preset.isLocal { return L("The text is sent to this provider. The key stays in the Keychain.") }
    if apiIsLocal { return LF("%@ runs on this computer: the text stays here. Start it and load a model first.", preset.name) }
    if apiModelInCloud(for: apiPreset) { return L("This model runs on Ollama's servers: the text is sent there. Start Ollama first.") }
    return LF("The server is on another computer: the text is sent to %@.", URL(string: apiURL)?.host ?? apiURL)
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
      modelRow
      keyRow
      addressRow
      testRow
    } header: {
      Text(L("API Providers (OpenAI-Compatible)"))
    } footer: {
      Notes([s.whereTextGoes,
             L("Every provider you set up is its own engine: in the window and in the engine order."),
             s.apiModel == "auto" ? L("Auto tries the newest models at the start of a job and takes the first that answers; it remembers the answer for a day. A model that fails during the job hands over to the next one.") : ""])
    }
  }

  /// The provider's models in a menu once its list is there, else a field to type one
  @ViewBuilder private var modelRow: some View {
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
              Text(n == "auto" ? L("Auto (the Fastest That Answers)") : (list.contains(n) ? n : LF("%@ (Not Offered)", n))).tag(n)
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
  }

  @ViewBuilder private var keyRow: some View {
    if s.preset.key || s.apiPreset == "custom" {
      LabeledContent(L("Key")) {
        HStack {
          SecureField(L("Key"), text: $key, prompt: Text(!keyState.isEmpty ? keyState
            : Keychain.hasKey(service: s.preset.service) ? L("✓ in the Keychain") : (s.preset.key ? L("⚠ missing") : L("none (optional)")))).labelsHidden()
          Button(L("Save")) {
            keyState = Keychain.setKey(service: s.preset.service, value: key.trimmingCharacters(in: .whitespaces)) ? L("Saved") : L("Could not save")
            key = ""
          }.disabled(key.isEmpty).help(L("Stores the key in the Keychain only; it is never written to a file"))
          if let page = s.preset.keyPage, let u = URL(string: page), !s.preset.isLocal { Link(L("Get a Key…"), destination: u) }
        }
      }
    }
  }

  @ViewBuilder private var addressRow: some View {
    if s.apiPreset == "custom" || s.preset.isLocal {
      TextField(L("Base URL"), text: Binding(get: { s.apiURL }, set: { s.apiURLs[s.apiPreset] = $0 == s.preset.url ? nil : $0 })).onSubmit { s.save() }
    } else {
      DisclosureGroup(L("Server Address")) {
        TextField(L("Base URL"), text: Binding(get: { s.apiURL }, set: { s.apiURLs[s.apiPreset] = $0 == s.preset.url ? nil : $0 })).onSubmit { s.save() }
      }
    }
  }

  /// Test, and what came of it: for Auto one line for each model tried
  @ViewBuilder private var testRow: some View {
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
  }
}

/// ⓘ next to API Providers: several can be set up at once
struct APIProviderInfo: View {
  static var content: InfoBox {
    InfoBox(title: L("API Providers"), topics: [
      InfoTopicLine(name: L("Several providers"), text: L("Each provider you set up is its own engine, with a chip in the engine order and in the window. Local providers need no key.")),
      InfoTopicLine(name: L("Active"), text: L("The provider's settings are filled in; [[Test]] checks whether it answers."))])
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
