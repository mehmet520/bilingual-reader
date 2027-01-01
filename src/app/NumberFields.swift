// NumberFields.swift - the app's number fields (Settings > Words and the form): one number, a range, the candidates.
import SwiftUI

/// Candidates per 1000 words for words and terms (Settings > Words and the window): shows the number used, the range's maximum when
/// less was typed
struct CandidateFields: View {
  @ObservedObject var s: Store
  var body: some View {
    HStack(spacing: 6) {
      Text(L("Words")).foregroundStyle(Color.subtle).fixedSize()
      IntField(label: L("Word candidates per 1000 words"), value: Binding(get: { s.wordCands }, set: { s.wordCandidates = $0; s.save() }))
      Text(L("Technical terms")).foregroundStyle(Color.subtle).fixedSize()
      IntField(label: L("Term candidates per 1000 words"), value: Binding(get: { s.termCands }, set: { s.termCandidates = $0; s.save() }))
        .disabled(s.textType == "general")
    }
  }
}

/// Two numbers, minimum – maximum (0 … 1000), each field changes only its own number while typing; a minimum above the maximum
/// is swapped when a field loses the focus, so the range shown, saved and sent to the worker is the same. name: the setting
/// ("Words"), for VoiceOver ("Words, minimum")
struct RangeField: View {
  var name = ""
  @Binding var range: [Int]
  var body: some View {
    HStack(spacing: 4) {
      IntField(label: name.isEmpty ? L("Minimum") : LF("%@, minimum", name), value: Binding(get: { range[0] }, set: { range = [$0, range[1]] }), onCommit: swap)
      Text("–")
      IntField(label: name.isEmpty ? L("Maximum") : LF("%@, maximum", name), value: Binding(get: { range[1] }, set: { range = [range[0], $0] }), onCommit: swap)
    }
    .fixedSize()
  }
  private func swap() { if range[0] > range[1] { range = [range[1], range[0]] } }
}

/// The app's one number input (the window and every Settings tab): a bordered text field (.roundedBorder, also inside a grouped
/// Form, where a plain TextField has no border), 48 pt wide, digits right-aligned in tabular figures, no stepper. A whole number
/// 0 … 1000 typed in place: digits only, kept while typing (an empty field keeps the last number), shown again when the field loses
/// focus (the number used, e.g. a raised minimum). Each field changes only its own number: the worker swaps a minimum above the maximum. (A value-format
/// TextField committed while typing and the old clamping set the minimum to the first digit typed in the maximum.)
struct IntField: View {
  let label: String
  @Binding var value: Int
  var onCommit: () -> Void = {}                   // the field lost the focus (RangeField swaps a reversed range)
  @State private var text = ""
  @FocusState private var focused: Bool
  var body: some View {
    TextField("", text: $text)                   // the name only once for VoiceOver: accessibilityLabel
      .textFieldStyle(.roundedBorder).monospacedDigit()
      .labelsHidden().frame(width: 48).multilineTextAlignment(.trailing).accessibilityLabel(label).focused($focused)
      .onAppear { text = String(value) }
      .onChange(of: value) { if !focused { text = String(value) } }
      .onChange(of: text) {
        let d = String(text.filter(\.isASCII).filter(\.isNumber).prefix(4))
        if d != text { text = d; return }
        if let v = Int(d) { value = min(1000, v) }
      }
      .onChange(of: focused) { if !focused { onCommit(); text = String(value) } }
  }
}
