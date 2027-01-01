// LanguagesTab.swift - Settings > Languages.
import SwiftUI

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
      displayLanguageSection
      Section {
        List(selection: $selected) {
          ForEach(s.languages, id: \.self) { c in
            languageRow(c)
          }
        }
        .frame(minHeight: 150)
        addRemove
      } header: { Text(L("Languages")) } footer: {
        Note(L("The languages the window offers for the reading file, in this order. Every language can be translated and read aloud (Microsoft voices); Mac voices and Apple's language packs exist for some."))
      }
    }
    .formStyle(.grouped)
  }
  func move(_ c: String, by d: Int) {
    guard let i = s.languages.firstIndex(of: c), s.languages.indices.contains(i + d) else { return }
    s.languages.swapAt(i, i + d); s.save(); selected = c
  }
  func remove() {
    guard let c = selected, s.languages.count > 1 else { return }
    s.languages.removeAll { $0 == c }
    s.last.targets.removeAll { $0 == c }; s.defaults.targets.removeAll { $0 == c }
    s.save(); selected = nil
  }

  /// The app's own language (the common template; Chrome and Edge keep it in Languages too)
  @ViewBuilder private var displayLanguageSection: some View {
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
  }

  /// Dragged to another place; the same without dragging: the context menu and VoiceOver's actions (as the engine chips)
  @ViewBuilder private func languageRow(_ c: String) -> some View {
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
    // the same order without dragging: the context menu and VoiceOver's actions (as the engine chips)
    .contextMenu {
      Button(L("Move Up")) { move(c, by: -1) }.disabled(s.languages.first == c)
      Button(L("Move Down")) { move(c, by: 1) }.disabled(s.languages.last == c)
    }
    .accessibilityAction(named: L("Move Up")) { move(c, by: -1) }
    .accessibilityAction(named: L("Move Down")) { move(c, by: 1) }
  }

  /// + offers the languages of languages.json that are not in the list, − takes the selected one out
  @ViewBuilder private var addRemove: some View {
    HStack(spacing: 0) {
      Menu {
        ForEach(LanguageTable.all.filter { !s.languages.contains($0.code) }.sorted { langName($0.code) < langName($1.code) }, id: \.code) { l in
          Button("\(langName(l.code)) – \(l.native)") { s.languages.append(l.code); s.save(); selected = l.code }
        }
      } label: { Image(systemName: "plus") }.accessibilityLabel(L("Add language"))
        .menuIndicator(.hidden).fixedSize().help(L("Adds a language to the list the main window offers."))
      Button { remove() } label: { Image(systemName: "minus") }.accessibilityLabel(L("Remove language"))
        .disabled(selected == nil || s.languages.count < 2).help(L("Removes the selected language from the list the main window offers."))
      Spacer()
    }.buttonStyle(.borderless)
  }
}
