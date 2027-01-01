// AudioTab.swift - Settings > Audio: a voice for each language.
import SwiftUI

struct AudioTab: View {
  @ObservedObject var s: Store
  @ObservedObject var c = VoiceCatalog.shared
  var body: some View {
    Form {
      Section {
        voices
        if c.loading && c.langs.isEmpty { HStack { ProgressView().controlSize(.small); Text(L("Reading the voice list…")).foregroundStyle(Color.subtle) } }
      } header: {
        Text(L("Voice per Language"))
      } footer: {
        Notes([L("Auto: male voice first. Microsoft: the language's male voice, then the female one, then the Mac voice. Mac: only Premium or Enhanced voices; a basic voice is used only when you choose it."),
               L("The main window decides per job whether the Mac or the Microsoft voice is used.")])
      }
      Section {
        Button(L("Mac Voices in System Settings…")) { openVoiceDownload() }
          .help(L("Opens System Settings > Accessibility > Read and Speak"))
      } footer: {
        Notes([voiceDownloadPath([L("the language")]), L("Siri voices cannot be used: macOS does not give them to other apps.")])
      }
    }
    .formStyle(.grouped)
    .onAppear { if c.langs.isEmpty { c.load() } }
    .onDisappear { c.stop() }
  }

  /// One language: its Mac voice and its Microsoft voice, each with a sample
  @ViewBuilder private func voiceRow(_ l: String) -> some View {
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

  @ViewBuilder private var voices: some View {
    Grid(alignment: .leading, horizontalSpacing: 10, verticalSpacing: 10) {
      GridRow {
        Text("")
        Text(L("Mac Voice (Offline)")).font(.callout.bold())
        Text(L("Microsoft Voice (Online)")).font(.callout.bold())
      }
      ForEach(allLangs, id: \.self) { l in
        voiceRow(l)
      }
    }
  }
}

struct MacPicker: View {
  @ObservedObject var s: Store
  @ObservedObject var c: VoiceCatalog
  let lang: String
  var body: some View {
    let v = c.langs[lang]
    Picker(LF("Mac voice for %@", langName(lang)), selection: Binding(get: { s.macVoices[lang] ?? "" }, set: { s.macVoices[lang] = $0; s.save() })) {
      Text(v?.auto_mac.map { LF("Auto: %@", $0) } ?? L("Auto: No Audio")).tag("")
      if let v, !v.mac.isEmpty { Divider() }
      ForEach(v?.mac ?? [], id: \.name) { Text(voiceLabel($0)).tag($0.name) }
      if let cur = s.macVoices[lang], !cur.isEmpty, !(v?.mac.contains { $0.name == cur } ?? false) {
        Text(LF("%@ (Not Installed)", cur)).tag(cur)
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
