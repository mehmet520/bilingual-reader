// ReadingPageTab.swift - Settings > Reading Page: the colours of new reading pages (PageColors).
import SwiftUI

extension Color {
  /// #rrggbb or #rrggbbaa
  init(hex: String) {
    let h = hex.hasPrefix("#") ? String(hex.dropFirst()) : hex
    let v = UInt64(h, radix: 16) ?? 0
    let (r, g, b, a) = h.count == 8 ? ((v >> 24) & 255, (v >> 16) & 255, (v >> 8) & 255, v & 255) : ((v >> 16) & 255, (v >> 8) & 255, v & 255, 255)
    self.init(.sRGB, red: Double(r) / 255, green: Double(g) / 255, blue: Double(b) / 255, opacity: Double(a) / 255)
  }
  /// #rrggbb, with opacity #rrggbbaa
  func hex(alpha: Bool) -> String {
    let c = NSColor(self).usingColorSpace(.sRGB) ?? .black
    let n = { (x: CGFloat) in Int((min(max(x, 0), 1) * 255).rounded()) }
    let s = String(format: "#%02x%02x%02x", n(c.redComponent), n(c.greenComponent), n(c.blueComponent))
    return alpha ? s + String(format: "%02x", n(c.alphaComponent)) : s
  }
}

struct ReadingPageTab: View {
  @ObservedObject var s: Store
  @State private var dark = false                 // which palette the list shows
  @State private var lastTwo = false              // tried to switch off one of the last two colours
  var palette: [String] { dark ? s.pageColors.dark : s.pageColors.light }
  func setPalette(_ p: [String]) { if dark { s.pageColors.dark = p } else { s.pageColors.light = p }; s.save() }
  func move(_ i: Int, _ d: Int) {
    var p = palette; guard p.indices.contains(i + d) else { return }
    p.swapAt(i, i + d); setPalette(p)
  }
  var body: some View {
    Form {
      Section {
        Picker(L("Appearance"), selection: $dark) { Text(L("Light")).tag(false); Text(L("Dark")).tag(true) }.pickerStyle(.segmented)
        ForEach(Array(palette.enumerated()), id: \.offset) { i, hex in
          HStack {
            // the handle, number and sample drag the row (a grouped Form ignores onMove)
            HStack {
              Image(systemName: "line.3.horizontal").foregroundStyle(Color.subtle)
              Text("\(i + 1)").monospacedDigit().foregroundStyle(Color.subtle).frame(width: 20, alignment: .trailing)
              Text(L("A sentence of the reading page"))
                .padding(.horizontal, 8).padding(.vertical, 3)
                .background(RoundedRectangle(cornerRadius: 4).fill(Color(hex: hex)))
                .foregroundStyle(dark ? Color(hex: "#d9d4c7") : Color(hex: "#1e1f1c"))
              Spacer()
            }
            .contentShape(Rectangle()).draggable("\(i)").help(L("Drag to change the order"))
            ColorPicker(LF("Colour %d", i + 1), selection: Binding(get: { Color(hex: hex) }, set: { c in
              var p = palette; p[i] = c.hex(alpha: false); setPalette(p) }), supportsOpacity: false).labelsHidden()
            // ÖNERİ-273: each colour on or off; an off colour stays in place (faded, "Off") and is skipped; two stay on
            Toggle(LF("Colour %d", i + 1), isOn: Binding(get: { !s.pageColors.isOff(i) }, set: { on in
              var o = Set(s.pageColors.off ?? [])
              if on { o.remove(i) } else { if 12 - o.count <= 2 { lastTwo = true; return }; o.insert(i) }
              s.pageColors.off = o.isEmpty ? nil : o.sorted(); s.save() })).labelsHidden().toggleStyle(.switch).controlSize(.small)
            Text(L(s.pageColors.isOff(i) ? "Off" : "On")).font(.caption).foregroundStyle(Color.subtle).frame(width: 30, alignment: .leading)
          }
          .opacity(s.pageColors.isOff(i) ? 0.45 : 1)
          .dropDestination(for: String.self) { items, _ in
            guard let x = items.first.flatMap(Int.init), palette.indices.contains(x), x != i else { return false }
            var p = palette; let c = p.remove(at: x); p.insert(c, at: i); setPalette(p); return true
          }
          .contextMenu {
            Button(L("Move Up")) { move(i, -1) }.disabled(i == 0)
            Button(L("Move Down")) { move(i, 1) }.disabled(i == palette.count - 1)
          }
          .accessibilityElement(children: .combine)
          .accessibilityLabel(LF("Colour %d", i + 1))
          .accessibilityAction(named: L("Move Up")) { move(i, -1) }
          .accessibilityAction(named: L("Move Down")) { move(i, 1) }
        }
        LevelButtons(s: s, factory: s.pageColors.sentencesDefault, apply: { $0.sentences(from: $1) })
      } header: { Text(L("Sentence and Paragraph Colors")) } footer: {
        Text(L("With Colors on (⋮ in the reading page), sentences or paragraphs get these colors in turn; the same sentence has the same color in every language. Drag to change the order; a color switched off keeps its place and is skipped."))
          .font(.callout).foregroundStyle(Color.subtle)
      }
      Section {
        ColorPicker(L("Background Color"), selection: Binding(get: { Color(hex: s.pageColors.fill) }, set: { s.pageColors.fill = $0.hex(alpha: true); s.save() }), supportsOpacity: true)
        ColorPicker(L("Border Color"), selection: Binding(get: { Color(hex: s.pageColors.frame) }, set: { s.pageColors.frame = $0.hex(alpha: false); s.save() }), supportsOpacity: false)
        Picker(L("Border Width"), selection: Binding(get: { s.pageColors.width }, set: { s.pageColors.width = $0; s.save() })) {
          ForEach(1...4, id: \.self) { Text(LF("%d px", $0)).tag($0) }
        }
        Picker(L("Border Style"), selection: Binding(get: { s.pageColors.style }, set: { s.pageColors.style = $0; s.save() })) {
          Text(L("Solid")).tag("solid"); Text(L("Dashed")).tag("dashed"); Text(L("Dotted")).tag("dotted"); Text(L("None")).tag("none")
        }
        Picker(L("Text Color"), selection: Binding(get: { s.pageColors.text == nil ? "auto" : "custom" },
                                                       set: { s.pageColors.text = $0 == "auto" ? nil : (s.pageColors.text ?? "#000000"); s.save() })) {
          Text(L("Automatic")).tag("auto"); Text(L("Custom")).tag("custom")
        }
        if let tc = s.pageColors.text {
          ColorPicker(L("Custom Text Color"), selection: Binding(get: { Color(hex: tc) }, set: { s.pageColors.text = $0.hex(alpha: false); s.save() }), supportsOpacity: false)
        }
        Picker(L("Animation"), selection: Binding(get: { s.pageColors.animMode },
                                                  set: { s.pageColors.animation = $0 == "fade" ? nil : $0; s.pageColors.anim = nil; s.save() })) {
          Text(L("Fade In")).tag("fade"); Text(L("Pulse Once")).tag("pulse"); Text(L("Underline Sweep")).tag("sweep")
          Text(L("Wipe")).tag("wipe"); Text(L("Glow")).tag("glow"); Text(L("None")).tag("none")
        }
        .help(L("How the highlight appears on the next sentence; only the sentence read moves, never when the device asks for reduced motion"))
        LabeledContent(L("Preview")) { FollowPreview(c: s.pageColors) }
        LevelButtons(s: s, factory: s.pageColors.followDefault, apply: { $0.follow(from: $1) })
      } header: { Text(L("Read-Aloud Highlight")) } footer: {
        Text(L("New reading files and rebuilt ones start with these colors; reading files made earlier keep theirs. In a reading file they can be changed again (⋮ > Appearance > Edit Colors…)."))
          .font(.callout).foregroundStyle(Color.subtle)
      }
    }
    .formStyle(.grouped)
    .alert(L("At least two colors stay on"), isPresented: $lastTwo) { Button(L("OK")) {} } message: {
      Text(L("Neighbouring paragraphs need two colors to be told apart. Switch another color on first."))
    }
  }
}

/// The sentence being read as the page draws it: the highlight, its frame; the next sentence plain
struct FollowPreview: View {
  let c: PageColors
  @Environment(\.colorScheme) private var scheme
  var body: some View {
    // the page's background and text colour (Classic, Night) under the highlight; the frame outside, as in the page
    let bg = scheme == .dark ? "#000000" : "#fbfaf7", fg = scheme == .dark ? "#d9d4c7" : "#1e1f1c"
    HStack(spacing: 6) {
      Text(L("This sentence is being read."))
        .foregroundStyle(Color(hex: c.text ?? autoHighlightText(fill: c.fill, page: bg, text: fg)))
        .padding(.horizontal, 4).padding(.vertical, 2)
        .background(RoundedRectangle(cornerRadius: 3).fill(Color(hex: c.fill)))
        .overlay {
          if c.style != "none" {
            RoundedRectangle(cornerRadius: 3 + CGFloat(c.width) / 2).inset(by: -CGFloat(c.width) / 2)
              .stroke(Color(hex: c.frame), style: StrokeStyle(lineWidth: CGFloat(c.width),
                      dash: c.style == "dashed" ? [CGFloat(c.width) * 3, CGFloat(c.width) * 2] : c.style == "dotted" ? [CGFloat(c.width), CGFloat(c.width)] : []))
          }
        }
      Text(L("The next one follows.")).foregroundStyle(Color.subtle)
    }
    .padding(4)
    .background(Color(hex: bg))
    .fixedSize()
    .accessibilityElement(children: .combine)
  }
}

/// Three levels for one section: the built-in values, the user's own standard (saved here), back to that standard.
/// apply(current, source) takes this section's part of source into current.
struct LevelButtons: View {
  @ObservedObject var s: Store
  let factory: Bool                     // the section has the built-in values
  let apply: (PageColors, PageColors) -> PageColors
  var body: some View {
    HStack {
      Spacer()
      Button(L("Restore Original")) { s.pageColors = apply(s.pageColors, PageColors()); s.save() }.disabled(factory)
        .help(L("The colors built into the app"))
      Button(L("Save as Default")) { s.pageColorsMine = apply(s.pageColorsMine ?? s.pageColors, s.pageColors); s.save() }
        .help(L("These colors become your default"))
      Button(L("Restore Default")) { if let m = s.pageColorsMine { s.pageColors = apply(s.pageColors, m); s.save() } }
        .disabled(s.pageColorsMine == nil).help(L("Back to the colors you saved as your default"))
    }
  }
}
