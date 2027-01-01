// InfoView.swift - the ⓘ boxes: How This App Works, and the box of a setting.
import SwiftUI

struct InfoTopic { let title: String; let summary: String; let details: [String] }

/// ⓘ: how to use the app, one line per topic; a click opens the topic in place. Names of buttons, options and menus are in a
/// small tinted box ([[Name]] in the text; the arayuz-tasarimi skill's rule for help text), not in bold: bold reads as a heading.
struct InfoView: View {
  var expandAll = false                          // the screenshots (tests/render_main.swift) show every topic open
  @State private var open: Set<Int> = []
  @Environment(\.dismiss) private var dismiss
  @AccessibilityFocusState private var titleFocus: Bool   // VoiceOver starts at the title (ui-template.md 10.8)
  static var topics: [InfoTopic] { [readingFile, sources, translation, audio, shortcuts, output, readingPage, wrongTranslations] }
  var body: some View {
    VStack(alignment: .leading, spacing: 0) {
      HStack {                                   // the ⓘ box's title and ✕ (ui-template.md 10.8)
        Text(L("How This App Works")).font(.system(size: 13, weight: .semibold)).accessibilityAddTraits(.isHeader)
          .accessibilityFocused($titleFocus).onAppear { titleFocus = true }
        Spacer()
        Button { dismiss() } label: { Image(systemName: "xmark") }.buttonStyle(.borderless).foregroundStyle(Color.subtle)
          .accessibilityLabel(L("Close")).help(L("Close"))
      }
      .padding(.horizontal, 16).padding(.top, 14)
    ScrollView {
      VStack(alignment: .leading, spacing: 8) {
        ForEach(Array(InfoView.topics.enumerated()), id: \.offset) { i, t in
          DisclosureGroup(isExpanded: Binding(get: { expandAll || open.contains(i) },
                                              set: { if $0 { open.insert(i) } else { open.remove(i) } })) {
            VStack(alignment: .leading, spacing: 5) {
              ForEach(t.details, id: \.self) { UIName.text($0).fixedSize(horizontal: false, vertical: true) }
            }
            .font(.callout).padding(.top, 4).padding(.leading, 2).frame(maxWidth: .infinity, alignment: .leading)
          } label: {
            Text("\(Text(t.title).fontWeight(.semibold))  \(Text(t.summary).foregroundColor(Color.subtle))")
              .font(.callout).fixedSize(horizontal: false, vertical: true)
              .contentShape(Rectangle()).onTapGesture { if open.contains(i) { open.remove(i) } else { open.insert(i) } }
          }
        }
      }
      .padding(16)
    }
    }
    .frame(width: 400).frame(maxHeight: expandAll ? .infinity : 560)
  }
}

/// The ⓘ information box (ui-template.md 10.8): a title with ✕, then one topic per setting in the settings' order, the name in
/// bold and blue without a box, one or two short lines after it ([[Name]] marks the option names the same way), thin lines between topics
/// from four topics on with 8 pt above and below (17 pt from topic to topic, also without lines), 13 pt text on 16 pt lines, 400 pt wide, at most 60 % of the screen high (the rest scrolls). Closes with ✕, Esc or a click
/// outside (a popover); the focus goes back to the ⓘ button.
struct InfoTopicLine { let name: String; let text: String }

struct InfoBox: View {
  let title: String
  let topics: [InfoTopicLine]
  @Environment(\.dismiss) private var dismiss
  @AccessibilityFocusState private var titleFocus: Bool
  var body: some View {
    VStack(alignment: .leading, spacing: 10) {
      HStack {
        Text(title).font(.system(size: 13, weight: .semibold)).accessibilityAddTraits(.isHeader)
          .accessibilityFocused($titleFocus).onAppear { titleFocus = true }
        Spacer()
        Button { dismiss() } label: { Image(systemName: "xmark") }.buttonStyle(.borderless).foregroundStyle(Color.subtle)
          .accessibilityLabel(L("Close")).help(L("Close"))
      }
      ScrollView {
        VStack(alignment: .leading, spacing: topics.count >= 4 ? 8 : 17) {
          ForEach(Array(topics.enumerated()), id: \.offset) { i, t in
            if i > 0 && topics.count >= 4 { Divider() }
            UIName.text("[[!" + t.name + "]] — " + t.text).font(.system(size: 13)).fixedSize(horizontal: false, vertical: true)
          }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
      }
      .frame(maxHeight: (NSScreen.main?.visibleFrame.height ?? 800) * 0.6)
      .fixedSize(horizontal: false, vertical: true)
    }
    .padding(14).frame(width: 400)
  }
}

/// [[Name]] in an ⓘ box's text: the name of a setting, option, button or menu without a box, in bold and blue (ui-template.md
/// 10.8: #083d99 light, #b4d0ff dark, at least 7:1); [[!Name]] the same (a topic's name)
enum UIName {
  static func text(_ s: String) -> Text {
    var out = AttributedString(), rest = Substring(s)
    while let a = rest.range(of: "[["), let b = rest.range(of: "]]", range: a.upperBound..<rest.endIndex) {
      out += AttributedString(String(rest[..<a.lowerBound]))
      // no-break spaces: a name is never split over two lines
      var raw = String(rest[a.upperBound..<b.lowerBound])
      if raw.hasPrefix("!") { raw.removeFirst() }
      // the name as the screen shows it: an English option name inside a translated text is translated here
      let name = L(raw).replacingOccurrences(of: " ", with: "\u{00A0}")
      var box = AttributedString(name)
      box.foregroundColor = Color.infoName; box.font = .system(size: 13, weight: .bold)
      out += box; rest = rest[b.upperBound...]
    }
    out += AttributedString(String(rest))
    return Text(out)
  }
}

extension Color {
  /// A name in an ⓘ box: blue, at least 7:1 on the box (9.8:1 on white, 10.6:1 on #1e1e1e)
  static let infoName = Color(nsColor: NSColor(name: nil) { a in
    a.bestMatch(from: [.darkAqua, .aqua]) == .darkAqua ? NSColor(red: 0xb4/255, green: 0xd0/255, blue: 0xff/255, alpha: 1)
                                                       : NSColor(red: 0x08/255, green: 0x3d/255, blue: 0x99/255, alpha: 1) })
}
