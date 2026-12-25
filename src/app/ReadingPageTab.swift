// ReadingPageTab.swift - Settings > Reading Page: the colour palettes (Palette) and the selected one's colours (PageColors).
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
  @AppStorage("readingColorsOpen") private var colorsOpen = false        // the two groups open and close; the last state stays
  @AppStorage("readingHighlightOpen") private var highlightOpen = false
  var body: some View {
    Form {
      PaletteSection(s: s)
      Section {
        DisclosureRow(title: LF("Sentence and Paragraph Colors: %@", s.selectedPalette.title), open: $colorsOpen)
        if colorsOpen {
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
        }
      } footer: {
        if colorsOpen {
        Text(L("With Coloring on (⚙ in the reading page), sentences or paragraphs get these colors in turn; the same sentence has the same color in every language. Drag to change the order; a color switched off keeps its place and is skipped."))
          .font(.callout).foregroundStyle(Color.subtle)
        }
      }
      Section {
        DisclosureRow(title: LF("Read-Aloud Highlight: %@", s.selectedPalette.title), open: $highlightOpen)
        if highlightOpen {
        ColorPicker(L("Background color"), selection: Binding(get: { Color(hex: s.pageColors.fill) }, set: { s.pageColors.fill = $0.hex(alpha: true); s.save() }), supportsOpacity: true)
        ColorPicker(L("Border color"), selection: Binding(get: { Color(hex: s.pageColors.frame) }, set: { s.pageColors.frame = $0.hex(alpha: false); s.save() }), supportsOpacity: false)
        Picker(L("Border width"), selection: Binding(get: { s.pageColors.width }, set: { s.pageColors.width = $0; s.save() })) {
          ForEach(1...4, id: \.self) { Text(LF("%d px", $0)).tag($0) }
        }
        Picker(L("Border style"), selection: Binding(get: { s.pageColors.style }, set: { s.pageColors.style = $0; s.save() })) {
          Text(L("Solid")).tag("solid"); Text(L("Dashed")).tag("dashed"); Text(L("Dotted")).tag("dotted"); Text(L("None")).tag("none")
        }
        Picker(L("Text color"), selection: Binding(get: { s.pageColors.text == nil ? "auto" : "custom" },
                                                       set: { s.pageColors.text = $0 == "auto" ? nil : (s.pageColors.text ?? "#000000"); s.save() })) {
          Text(L("Automatic")).tag("auto"); Text(L("Custom")).tag("custom")
        }
        if let tc = s.pageColors.text {
          ColorPicker(L("Custom text color"), selection: Binding(get: { Color(hex: tc) }, set: { s.pageColors.text = $0.hex(alpha: false); s.save() }), supportsOpacity: false)
        }
        Picker(L("Animation"), selection: Binding(get: { s.pageColors.animMode },
                                                  set: { s.pageColors.animation = $0 == "fade" ? nil : $0; s.pageColors.anim = nil; s.save() })) {
          Text(L("Fade In")).tag("fade"); Text(L("Pulse Once")).tag("pulse"); Text(L("Underline Sweep")).tag("sweep")
          Text(L("Wipe")).tag("wipe"); Text(L("Glow")).tag("glow"); Text(L("None")).tag("none")
        }
        .help(L("Chooses how the highlight appears on the next sentence; only the sentence read moves, never when the device asks for reduced motion"))
        LabeledContent(L("Preview")) { FollowPreview(c: s.pageColors) }
        }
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
    // the page's background and text colour (Ivory, Night) under the highlight; the frame outside, as in the page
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

/// The palette list (macOS Terminal's profiles): one radio row per palette, + (a copy of the selected one), − (after asking),
/// ⋯ Duplicate Palette and Rename…; Original is locked. The selected palette colours new reading files and rebuilt ones.
struct PaletteSection: View {
  @ObservedObject var s: Store
  @State private var renaming: String?            // the palette whose name is being edited in its row
  @State private var draft = ""
  @State private var removing: Palette?
  @State private var taken = false                // the name another palette has
  @FocusState private var nameFocus: Bool
  @Environment(\.colorScheme) private var scheme
  func startRename(_ id: String) {
    guard let p = s.allPalettes.first(where: { $0.id == id }), !p.locked else { return }
    draft = p.title; renaming = id; DispatchQueue.main.async { nameFocus = true }
  }
  func commit() {
    guard let id = renaming else { return }
    if s.renamePalette(id, to: draft) || draft.trimmingCharacters(in: .whitespaces).isEmpty { renaming = nil } else { taken = true }
  }
  func add(_ id: String) { if let c = s.duplicatePalette(id) { startRename(c.id) } }
  var body: some View {
    Section {
      ForEach(s.allPalettes) { p in row(p) }
      HStack(spacing: 6) {
        Button { add(s.paletteID) } label: { Image(systemName: "plus").frame(width: 16, height: 16) }
          .help(L("Adds a copy of the selected palette: change only what you want")).accessibilityLabel(L("Add palette"))
        Button { removing = s.selectedPalette } label: { Image(systemName: "minus").frame(width: 16, height: 16) }
          .disabled(s.selectedPalette.locked).help(L("Removes the selected palette after asking")).accessibilityLabel(L("Remove palette"))
        Menu {
          Button(L("Duplicate Palette")) { add(s.paletteID) }
          Button(L("Rename…")) { startRename(s.paletteID) }.disabled(s.selectedPalette.locked)
        } label: { Image(systemName: "ellipsis").frame(width: 16, height: 16) }
          .menuStyle(.button).menuIndicator(.hidden).fixedSize()
          .help(L("Duplicates or renames the selected palette")).accessibilityLabel(L("More"))
        Spacer()
      }
    } header: { Text(L("Color Palettes")) } footer: {
      Text(L("New reading files and rebuilt ones get the selected palette; the others go into the file too, so the reading page can switch to them. A change is saved at once; Original stays as it is: a change goes into a copy."))
        .font(.callout).foregroundStyle(Color.subtle)
    }
    .alert(LF("Remove color palette “%@”?", removing?.title ?? ""), isPresented: Binding(get: { removing != nil }, set: { if !$0 { removing = nil } })) {
      Button(L("Remove"), role: .destructive) { if let p = removing { s.removePalette(p.id) }; removing = nil }
      Button(L("Cancel"), role: .cancel) { removing = nil }
    } message: { Text(L("Removing a color palette is permanent.")) }
    .alert(L("A color palette with that name already exists."), isPresented: $taken) { Button(L("OK")) { nameFocus = true } }
  }
  func row(_ p: Palette) -> some View {
    let on = p.id == s.paletteID
    return HStack(spacing: 8) {
      Image(systemName: on ? "largecircle.fill.circle" : "circle").foregroundStyle(on ? Color.accentColor : Color.subtle)
      if renaming == p.id {
        TextField(L("Palette name"), text: $draft).textFieldStyle(.roundedBorder).focused($nameFocus)
          .onSubmit { commit() }.onExitCommand { renaming = nil }
      } else {
        Text(p.title).fontWeight(on ? .semibold : .regular).lineLimit(1)
      }
      if p.locked { Image(systemName: "lock.fill").foregroundStyle(Color.subtle).help(L("This palette is locked: a change to it is saved as a copy.")).accessibilityLabel(L("Locked")) }
      Spacer()
      HStack(spacing: 2) {
        ForEach(Array((scheme == .dark ? p.colors.dark : p.colors.light).enumerated().filter { !p.colors.isOff($0.offset) }.prefix(6)), id: \.offset) { _, c in
          RoundedRectangle(cornerRadius: 3).fill(Color(hex: c)).frame(width: 10, height: 16)
            .overlay(RoundedRectangle(cornerRadius: 3).stroke(Color.primary.opacity(0.15)))
        }
      }.accessibilityHidden(true)
    }
    .contentShape(Rectangle())
    .onTapGesture { if renaming != p.id { s.selectPalette(p.id) } }
    .focusable(renaming != p.id)                   // Tab reaches each palette; Space or Return selects it
    .onKeyPress(keys: [.space, .return]) { _ in if renaming != p.id { s.selectPalette(p.id) }; return .handled }
    .accessibilityAddTraits(.isButton)
    .contextMenu {
      Button(L("Duplicate Palette")) { add(p.id) }
      Button(L("Rename…")) { s.selectPalette(p.id); startRename(p.id) }.disabled(p.locked)
      Button(L("Remove…")) { removing = p }.disabled(p.locked)
    }
    .accessibilityElement(children: .combine)
    .accessibilityAddTraits(on ? [.isButton, .isSelected] : .isButton)
    .accessibilityAction { s.selectPalette(p.id) }
  }
}

/// A row that opens and closes the group under it (› turns ⌄), like the rows of System Settings
struct DisclosureRow: View {
  let title: String
  @Binding var open: Bool
  var body: some View {
    Button { withAnimation(.easeInOut(duration: 0.15)) { open.toggle() } } label: {
      HStack {
        Text(title).fontWeight(.semibold)
        Spacer()
        Image(systemName: "chevron.right").font(.caption.weight(.semibold)).foregroundStyle(Color.subtle)
          .rotationEffect(.degrees(open ? 90 : 0))
      }
      .contentShape(Rectangle())
    }
    .buttonStyle(.plain)
    .accessibilityValue(open ? L("Expanded") : L("Collapsed"))
    .accessibilityHint(L("Shows or hides the settings of this group"))
  }
}
