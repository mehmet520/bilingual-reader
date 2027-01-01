// FirstLaunchSheet.swift - the sheet of the first launch: how to start.
import SwiftUI

/// First launch: how to start, the option for ⌃⌥⇧T in every app, and only the components a reading file can't do without
/// when one of them is missing (the full list stays in Settings > Components)
struct FirstLaunchSheet: View {
  @ObservedObject var c = Components.shared
  @Environment(\.openSettings) private var openSettings
  let done: () -> Void
  var missingRequired: [ComponentInfo] { c.loaded ? c.all.filter { $0.required && c.paths[$0.id] == nil } : [] }
  var body: some View {
    VStack(alignment: .leading, spacing: 14) {
      HStack(spacing: 12) {
        Image(nsImage: NSApp.applicationIconImage).resizable().frame(width: 48, height: 48).accessibilityHidden(true)
        Text(L("Welcome to Bilingual Reader")).font(.title2.weight(.semibold))
      }
      VStack(alignment: .leading, spacing: 10) {
        Step(n: 1, text: L("Paste or type a text, choose a file, or paste a YouTube link."))
        Step(n: 2, text: L("Choose the languages to translate into. Settings > Languages adds more."))
        Step(n: 3, text: L("Press Make Reading File (⌘ ↩). Open shows the reading file in your browser."))
      }
      Text(L("From Finder and other apps: ⌃ ⌥ ⇧ R makes a reading file from the selected files, ⌃ ⌥ ⇧ T from the selected text."))
        .font(.callout).foregroundStyle(Color.subtle).fixedSize(horizontal: false, vertical: true)
      if !missingRequired.isEmpty {
        Warn(LF("Missing for some files: %@. Download them in Settings > Components.", missingRequired.map(\.name).joined(separator: ", ")))
        Button(L("Open Components…")) { UserDefaults.standard.set("components", forKey: "settingsTab"); openSettings() }
      }
      Divider()
      GlobalHotkeyRow()
      HStack { Spacer(); Button(L("Start"), action: done).keyboardShortcut(.defaultAction) }
    }
    .padding(22)
    .frame(width: 560)
    .frame(maxHeight: (NSScreen.main?.visibleFrame.height ?? 800) - 120)
    .onAppear { c.refresh() }
  }
  struct Step: View {
    let n: Int; let text: String
    var body: some View {
      HStack(alignment: .firstTextBaseline, spacing: 10) {
        Text("\(n)").font(.callout.weight(.bold)).frame(width: 22, height: 22).background(Circle().fill(Color.accentColor.opacity(0.2)))
        Text(text).fixedSize(horizontal: false, vertical: true)
      }
    }
  }
}
