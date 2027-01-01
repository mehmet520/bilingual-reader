// GeneralTab.swift - Settings > General.
import SwiftUI

struct GeneralTab: View {
  @ObservedObject var s: Store
  @State private var confirmReset = false
  var body: some View {
    Form {
      Toggle(L("Differentiate without color"), isOn: Binding(get: { s.showMarks }, set: { s.showMarks = $0; s.save() })).toggleStyle(.checkbox)
        .help(L("Shows a ✓ on selected chips in addition to the colour, in this app only; a reading page has its own setting under ⚙ > Appearance."))
      outputSection
      // the common template: Reset All Settings… once, at the end of General (arayuz-tasarimi references/ui-template.md)
      Section {
        HStack {
          Spacer()
          Button(L("Reset All Settings…")) { confirmReset = true }
            .help(L("Sets every setting of this app back to its default; your palettes, API keys and installed components stay."))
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

  @ViewBuilder private var outputSection: some View {
    Section(L("Output")) {
      Picker(L("A reading file is saved as"), selection: Binding(get: { s.outputLayout }, set: { s.outputLayout = $0; s.save() })) {
        Text(L("Reading File Only (.html)")).tag("file")
        Text(L("Folder (HTML, Markdown and Settings)")).tag("folder")
      }
      Note(L("The .html holds everything: the languages, the audio, the fonts. A reading file given to the app again can be rebuilt from it (add a language or audio, fix the text).")).fixedSize(horizontal: false, vertical: true)
      Picker(L("Edit text in"), selection: Binding(get: { s.editIn }, set: { s.editIn = $0; s.save() })) {
        Text("Bilingual Reader").tag("app")
        Text(L("The App for Markdown Files")).tag("external")
      }.help(L("Where Edit Text… opens the text of a reading file"))
      Picker(L("Source details"), selection: Binding(get: { s.sourceInfo }, set: { s.sourceInfo = $0; s.save() })) {
        Text(L("None")).tag("none")
        Text(L("At the Beginning")).tag("top")
        Text(L("At the End")).tag("end")
      }.help(L("Where the reading file names its source: a file's name; YouTube: channel, date and address; a web page: author, date and address. Text and the clipboard have none. None: the page doesn't name its source."))
    }
  }
}
