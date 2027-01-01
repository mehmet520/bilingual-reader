// SettingsView.swift - the Settings window (⌘,): its tabs, each in a file of its own.
import SwiftUI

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
