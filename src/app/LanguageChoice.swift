// LanguageChoice.swift - the form's languages and their level (LevelRow and StructureToggle also in Settings > Translation).
import SwiftUI

struct LangChip: View {
  @ObservedObject var m: Model
  let code: String
  var body: some View {
    let isSource = code == m.source
    let on = isSource || m.targets.contains(code)
    Button { m.toggle(code) } label: {
      HStack(spacing: 4) {
        if on && !isSource && m.store.showMarks { Image(systemName: "checkmark").font(.caption.weight(.bold)) }
        Text(code.uppercased()).fontWeight(.semibold)
        if isSource { Text(L("source")).font(.caption2) }
        else if on && m.engine == "apple" && m.appleReady[code] == false { Image(systemName: "exclamationmark.triangle.fill").foregroundStyle(Color.warnYellow) }
      }
      .fixedSize()
      .padding(.horizontal, 10).padding(.vertical, 6)
      .frame(minWidth: 44, minHeight: 30)
      .background(RoundedRectangle(cornerRadius: 8).fill(isSource ? Color.chipBorder.opacity(0.12) : on ? Color.chipFill : Color.clear))
      .overlay(RoundedRectangle(cornerRadius: 8).stroke(Color.chipBorder, lineWidth: 1.5))
      .foregroundStyle(on && !isSource ? Color.white : Color.primary)
    }
    .buttonStyle(.plain)
    .allowsHitTesting(!isSource)
    .accessibilityLabel(langName(code) + (isSource ? ", " + L("source") : ""))
    .accessibilityAddTraits(on ? .isSelected : [])
    .help(isSource ? LF("%@ is the language of the text", langName(code))
                   : (on ? LF("Removes %@ from the reading file", langName(code)) : LF("Adds a %@ translation", langName(code))))
  }
}

/// The language level of the translation (CEFR A1–C2, everyday spoken language) and how it is reached: the translation
/// written at the level, or the source simplified first. AI engines only: without one the row says why and stays off.
struct LevelRow: View {
  @Binding var level: String
  @Binding var mode: String
  let possible: Bool
  @ObservedObject var s: Store
  @ObservedObject var st = EngineStatus.shared
  @Environment(\.openSettings) private var openSettings
  /// AI engines that are set up but switched off: each gets a button that switches it on before Apple
  var ready: [String] {
    s.engineList.filter { e in
      e != "apple" && !s.chain.contains(e) && (s.provider(e) != nil ? s.apiReady(for: String(e.dropFirst(4))) : st.cli[e]?.state == "active")
    }
  }
  var body: some View {
    VStack(alignment: .leading, spacing: 4) {
      HStack(spacing: 8) {
        Picker(L("Level"), selection: $level) {
          Text(L("Original")).tag("")
          ForEach(levelCodes, id: \.self) { Text(levelName($0)).tag($0) }
        }.labelsHidden().fixedSize()
        if !level.isEmpty {
          Picker(L("How"), selection: $mode) {
            Text(L("Translate at This Level")).tag("translate")
            Text(L("Simplify the Source, Then Translate")).tag("simplify")
          }.labelsHidden().fixedSize()
            .help(L("Translate at this level: the source stays as it is. Simplify the source: the original text is rewritten at this level, then translated faithfully."))
        }
      }
      .disabled(!possible)
      if !possible {
        Note(L("A level needs an AI engine (Claude, Codex or an API provider) switched on."))
        HStack(spacing: 6) {
          ForEach(ready, id: \.self) { e in
            Button(LF("Turn On %@", s.engineName(e))) {
              s.setEngine(e, on: true); s.engineOrder = s.engineList
              if let a = s.engineOrder.firstIndex(of: "apple"), let i = s.engineOrder.firstIndex(of: e), i > a { s.moveEngine(e, to: "apple") }   // before Apple
            }.controlSize(.small)
          }
          if ready.isEmpty {
            Button(L("Open Settings > Translation")) { UserDefaults.standard.set("translation", forKey: "settingsTab"); openSettings() }.controlSize(.small)
          }
        }
        .onAppear { st.check("claude", host: s.claudeHost); st.check("codex", host: s.codexHost) }   // which CLI engines are ready
      }
      else if !level.isEmpty { Note(L("A language level uses the AI engine and sends it more requests.")) }
    }
  }
}

/// Show the Original's Structure (one setting: Settings > Translation and the window): the translation shows how the source
/// language builds what it says, the natural wording in parentheses; word meanings the same way (translate_engines.structure_note)
struct StructureToggle: View {
  @ObservedObject var s: Store
  var body: some View {
    Toggle(L("Show the original's structure"), isOn: Binding(get: { s.structure }, set: { s.structure = $0; s.save() })).toggleStyle(.checkbox)
      .help(L("For learning the original's language: the translation keeps how it is built (reflexive verbs, prepositions and cases, separable verbs, compound parts) instead of natural wording, which follows in parentheses. Example: Ich erinnere mich → I remind myself (I remember). Word meanings follow the same way. Needs an AI engine."))
  }
}
