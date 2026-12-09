// Contrast.swift - the app's text and mark colours (docs/contrast-decisions.md, part 1): text at least 7:1, chip borders and
// marks at least 4.5:1 on the window, the grey boxes and the job panel, in light and dark mode. The system colours
// (.secondary, .green …) fall below that; these give each mode its own value.
import AppKit
import SwiftUI

extension NSColor {
  /// #rrggbb
  convenience init(rgbHex h: String) {
    let v = UInt64(h.dropFirst(), radix: 16) ?? 0
    self.init(srgbRed: CGFloat((v >> 16) & 255) / 255, green: CGFloat((v >> 8) & 255) / 255, blue: CGFloat(v & 255) / 255, alpha: 1)
  }
}

extension Color {
  /// One colour for light mode, one for dark mode
  init(light: String, dark: String) {
    self.init(nsColor: NSColor(name: nil) { a in
      NSColor(rgbHex: a.bestMatch(from: [.darkAqua, .aqua]) == .darkAqua ? dark : light)
    })
  }
  static let subtle = Color(light: "#515151", dark: "#B5B5B5")        // secondary text, placeholders, counters (1a.4)
  static let pathBrown = Color(light: "#684B36", dark: "#CDAF97")     // file and folder paths (1d.4)
  static let okGreen = Color(light: "#125D2D", dark: "#30D158")       // done, found, on (2b.3)
  static let errRed = Color(light: "#A70003", dark: "#FF9799")        // failed (2c.3)
  static let infoBlue = Color(light: "#005199", dark: "#63BCFF")      // notes in blue (2d.3)
  static let chipBorder = Color(light: "#0072EE", dark: "#1083FF")    // chip border, 1.5 pt (3a.3)
  static let chipFill = Color(light: "#0450C8", dark: "#1955B2")      // a chosen chip, white text (3c.3)
  static let fieldBorder = Color(light: "#C8C8C8", dark: "#4A4A4A")   // the text box's faint frame (3b.5)
  static let fieldLine = Color(light: "#767676", dark: "#868686")     // its bottom line, 1.5 pt (3b.5)
  static let pendingStep = Color(light: "#6D6D6D", dark: "#909090")   // a step not started yet
  static let warnYellow = Color(light: "#856B00", dark: "#FFD600")    // the yellow warning triangle
}

extension Color {
  static let bodyText = Color(light: "#272727", dark: "#DDDDDD")      // text on a banner (2a.6, 2e.3)
  static let warnBg = Color(light: "#FFF2E7", dark: "#463324")        // warning banner: orange tint
  static let warnMark = Color(light: "#B95000", dark: "#FF943E")      // its ⚠ and left edge; also a warning icon in a row
  static let errBg = Color(light: "#FFE7E8", dark: "#462526")         // error banner: red tint
  static let errMark = Color(light: "#D80008", dark: "#FF5E63")       // its ✕ and left edge
}

/// A warning or an error as a tinted banner: the tint, the symbol and a left edge carry the colour, the text stays in the
/// normal text colour (docs/contrast-choices.html 2a.6, 2e.3: text 13.6 / 8.8, symbol and edge 4.5 / 5.4)
struct Banner: View {
  enum Kind { case warn, error }
  let kind: Kind, text: String, title: String?, symbol: String
  init(_ kind: Kind, _ text: String, title: String? = nil, symbol: String? = nil) {
    self.kind = kind; self.text = text; self.title = title
    self.symbol = symbol ?? (kind == .warn ? "exclamationmark.triangle.fill" : "xmark.circle.fill")
  }
  var body: some View {
    let mark = kind == .warn ? Color.warnMark : Color.errMark
    HStack(alignment: .firstTextBaseline, spacing: 6) {
      Image(systemName: symbol).foregroundStyle(mark).accessibilityLabel(kind == .warn ? L("Warning") : L("Error"))
      VStack(alignment: .leading, spacing: 2) {
        if let title { Text(title).fontWeight(.semibold) }
        if !text.isEmpty { Text(text).fixedSize(horizontal: false, vertical: true).textSelection(.enabled) }
      }
      Spacer(minLength: 0)
    }
    .foregroundStyle(Color.bodyText)
    .padding(.vertical, 6).padding(.leading, 10).padding(.trailing, 8)
    .background(RoundedRectangle(cornerRadius: 6).fill(kind == .warn ? Color.warnBg : Color.errBg))
    .overlay(alignment: .leading) { UnevenRoundedRectangle(topLeadingRadius: 6, bottomLeadingRadius: 6).fill(mark).frame(width: 4) }
    .accessibilityElement(children: .combine)
  }
}

/// A short warning in a row (a status, a label): the symbol in the warning colour, the words in the normal text colour
struct WarnLabel: View {
  let text: String, symbol: String
  init(_ text: String, symbol: String = "exclamationmark.triangle.fill") { self.text = text; self.symbol = symbol }
  var body: some View {
    Label { Text(text).foregroundStyle(Color.bodyText) } icon: { Image(systemName: symbol).foregroundStyle(Color.warnMark) }
  }
}
