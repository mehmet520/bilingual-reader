// EditorView.swift - Edit Text… inside the app (Settings > General > Edit text in: Bilingual Reader): the reading file's text
// per language, as Markdown taken out of the page (from_html.py, in the app's cache). The source language is edited; the
// translations only after "Edit translations too". Save writes the files; Save and Rebuild makes the reading file from them
// with the window's choices. The page itself (HTML with its script and audio) is never edited by hand.
import SwiftUI

struct TextEditorSheet: View {
  @ObservedObject var m: Model
  let rebuild: () -> Void
  @Environment(\.dismiss) private var dismiss
  @State private var lang = ""
  @State private var texts: [String: String] = [:]
  @State private var saved: [String: String] = [:]
  @State private var translationsToo = false
  @State private var saveError = false
  var langs: [String] { m.readingFile?.langs ?? [] }
  var source: String { m.readingFile?.source ?? "" }
  func url(_ l: String) -> URL? { m.editFolder?.appendingPathComponent(l + ".md") }

  var body: some View {
    VStack(alignment: .leading, spacing: 10) {
      HStack {
        Text(LF("Text of %@", m.editOf?.deletingPathExtension().lastPathComponent ?? "")).font(.headline)
        Spacer()
        Picker(L("Language"), selection: $lang) {
          ForEach(langs, id: \.self) { l in Text(langName(l) + (l == source ? " – " + L("source") : "")).tag(l) }
        }.fixedSize()
      }
      TextEditor(text: Binding(get: { texts[lang] ?? "" }, set: { texts[lang] = $0 }))
        .font(.system(size: 14)).disabled(lang != source && !translationsToo)
        .accessibilityLabel(LF("Text in %@", langName(lang)))
      HStack {
        Toggle(L("Edit translations too"), isOn: $translationsToo)
          .help(L("A changed translation is used as it is; a translation that no longer fits the source is translated again"))
        Spacer()
        Text(L("Paragraphs are separated by an empty line; # starts a section, ## a text.")).font(.caption).foregroundStyle(Color.subtle)
      }
      if saveError { Warn(L("Could not save your changes. Check write access and try again.")) }
      HStack {
        Button(L("Cancel")) { dismiss() }.keyboardShortcut(.cancelAction)
        Spacer()
        Button(L("Save")) { _ = save() }.disabled(texts == saved)
        Button(L("Save and Rebuild")) { if save() { dismiss(); rebuild() } }.keyboardShortcut(.defaultAction)
          .help(L("Makes the reading file from this text with the window's choices"))
      }
    }
    .padding(18)
    .frame(minWidth: 620, idealWidth: 760, minHeight: 460, idealHeight: 620)
    .onAppear { load() }
  }

  func load() {
    lang = source
    for l in langs { if let u = url(l), let s = try? String(contentsOf: u, encoding: .utf8) { texts[l] = s } }
    saved = texts
  }
  /// Writes the changed languages; false (and the sheet stays open with a warning) when one could not be written
  func save() -> Bool {
    var ok = true
    for (l, s) in texts where s != saved[l] {
      if let u = url(l), (try? s.write(to: u, atomically: true, encoding: .utf8)) != nil { saved[l] = s } else { ok = false }
    }
    saveError = !ok
    return ok
  }
}
