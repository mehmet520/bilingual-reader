// PageColors.swift - Settings > Reading Page: the colours of new reading pages (the worker gets them as --colors,
// the skill's reader_page.colors_css writes them into the page). Reading files made earlier keep theirs.
import Foundation

struct PageColors: Codable, Equatable {
  // the page's own values (reader_page.py CSS --c0..c11, --hl); test_all checks they are the same
  static let defaultLight = ["#c6e6e1", "#f5cba3", "#d9f2df", "#ffcccc", "#cceeff", "#e5d8bd", "#cdebc6", "#fce1e8", "#c6dbe6", "#fde3cc", "#ccddaa", "#fbe4f8"]
  static let defaultDark = ["#39413f", "#483e34", "#3b413c", "#493d3c", "#394145", "#423f38", "#3a4238", "#443e3f", "#3b4043", "#443f38", "#3d4134", "#433e42"]
  static let styles = ["solid", "dashed", "dotted", "none"]
  var light = PageColors.defaultLight     // the sentence and paragraph colours, used in turn (light themes)
  var dark = PageColors.defaultDark       // the same for the dark themes
  var fill = "#f4ce144d"                  // the sentence being read aloud: background (with opacity)
  var frame = "#f4ce14"                   // its frame
  var width = 2                           // frame width in px
  var style = "solid"                     // solid | dashed | dotted | none
  var text: String?                       // the text on the highlight: nil = Auto (dark or light, 7:1 on the fill), else #rrggbb
  var anim: Bool?                         // older setting: false = no animation (read only, see animMode)
  var animation: String?                  // how the highlight appears: nil = fade, else pulse | sweep | wipe | glow | none
  static let animations = ["fade", "pulse", "sweep", "wipe", "glow", "none"]
  var animMode: String { animation ?? (anim == false ? "none" : "fade") }
  var off: [Int]?                         // colour positions switched off (skipped in turn, kept in place); nil = all on; at least two stay on
  /// The sentence colours of one value with the highlight of another (the two sections of Settings > Reading Page)
  func sentences(from o: PageColors) -> PageColors { var c = self; c.light = o.light; c.dark = o.dark; c.off = o.off; return c }
  func follow(from o: PageColors) -> PageColors { var c = self; c.fill = o.fill; c.frame = o.frame; c.width = o.width; c.style = o.style; c.text = o.text; c.anim = o.anim; c.animation = o.animation; return c }
  var sentencesDefault: Bool { light == PageColors.defaultLight && dark == PageColors.defaultDark && (off ?? []).isEmpty }
  func isOff(_ i: Int) -> Bool { (off ?? []).contains(i) }
  var followDefault: Bool { fill == PageColors().fill && frame == PageColors().frame && width == PageColors().width && style == PageColors().style && text == nil && animMode == "fade" }
  /// --colors for the worker: only what differs from the page's own values ("" when nothing does)
  var argument: String {
    var o: [String: Any] = [:]
    if light != PageColors.defaultLight { o["light"] = light }
    if dark != PageColors.defaultDark { o["dark"] = dark }
    if let x = off, !x.isEmpty { o["off"] = x.sorted() }
    let d = PageColors()
    if fill != d.fill { o["fill"] = fill }
    if frame != d.frame { o["frame"] = frame }
    if width != d.width { o["width"] = width }
    if style != d.style { o["style"] = style }
    if let t = text { o["text"] = t }
    if animMode != "fade" { o["anim"] = animMode == "none" ? (false as Any) : (animMode as Any) }
    guard !o.isEmpty, let data = try? JSONSerialization.data(withJSONObject: o, options: .sortedKeys) else { return "" }
    return String(decoding: data, as: UTF8.self)
  }
}

/// Auto text on the highlight (the reading page does the same): the page's text colour when it reaches 7:1 on the fill laid
/// over the page background, else black or white, whichever is higher
func autoHighlightText(fill: String, page bg: String, text fg: String) -> String {
  let rgb = { (h: String) -> [Double] in [1, 3, 5].map { i in Double(Int(h.dropFirst(i).prefix(2), radix: 16) ?? 0) } }
  let lum = { (c: [Double]) -> Double in
    let f = { (v: Double) -> Double in let x = v / 255; return x <= 0.03928 ? x / 12.92 : pow((x + 0.055) / 1.055, 2.4) }
    return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2])
  }
  let ratio = { (a: [Double], b: [Double]) -> Double in let x = lum(a), y = lum(b); return (max(x, y) + 0.05) / (min(x, y) + 0.05) }
  let a = fill.count > 7 ? Double(Int(fill.dropFirst(7).prefix(2), radix: 16) ?? 255) / 255 : 1
  let f = rgb(fill), b = rgb(bg), m = (0..<3).map { (f[$0] * a + b[$0] * (1 - a)).rounded() }
  if ratio(rgb(fg), m) >= 7 { return fg }
  return ratio([0, 0, 0], m) >= ratio([255, 255, 255], m) ? "#000000" : "#ffffff"
}
