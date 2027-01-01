// PageColors.swift - Settings > Reading Page: the colours of new reading pages (the worker gets them as --colors,
// the reading page's color_head (reader_page.py) writes them into the page). Reading files made earlier keep theirs.
// Palette: a named set of them (ÖNERİ-290; Original, the colours below, is locked; the app ships Pastel, High Contrast, Warm).
import Foundation

struct PageColors: Codable, Equatable {
  // the page's own values (the skill's assets/page/colors.css --c0..c11, --hl); test_all checks they are the same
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


extension PageColors {
  /// From the reading page's format (palettes.defaults of the theme module): "auto" fill, frame and text are the page's own
  init(page o: [String: Any]) {
    self.init()
    if let l = o["light"] as? [String], l.count == 12 { light = l }
    if let d = o["dark"] as? [String], d.count == 12 { dark = d }
    if let x = o["off"] as? [Int], !x.isEmpty { off = x.sorted() }
    if let f = o["fill"] as? String, f != "auto" { fill = f.count == 7 ? f + "ff" : f }
    if let f = o["frame"] as? String, f != "auto" { frame = String(f.prefix(7)) }
    if let w = o["width"] as? Int, (1...4).contains(w) { width = w }
    if let st = o["style"] as? String, PageColors.styles.contains(st) { style = st }
    if let t = o["text"] as? String, t != "auto" { text = String(t.prefix(7)) }
    if let a = o["anim"] as? String, PageColors.animations.contains(a) { animation = a == "fade" ? nil : a }
    else if let a = o["anim"] as? Bool, !a { animation = "none" }
  }
  /// Every key in the reading page's format (the palettes embedded in a reading file)
  var page: [String: Any] {
    let d = PageColors()
    let a: Any = animMode == "fade" ? true as Any : animMode == "none" ? false as Any : animMode as Any
    return ["light": light, "dark": dark, "off": (off ?? []).sorted(), "fill": fill == d.fill ? "auto" : fill,
            "frame": frame == d.frame ? "auto" : frame, "width": width, "style": style, "text": text ?? "auto", "anim": a]
  }
}

/// A colour palette (Settings > Reading Page, like the profiles of macOS Terminal): the 12 sentence and paragraph colours of the
/// light and the dark themes with their on/off state, and the read-aloud highlight. Original (the colours above) is locked: a
/// change to it goes into a copy. The palettes the app ships besides it are ordinary palettes: they can be changed and removed.
struct Palette: Codable, Equatable, Identifiable {
  var id: String
  var name: String?               // nil: a palette shipped with the app, named in the interface language
  var colors: PageColors
  static let originalID = "original"
  static let defaultID = "pastel"                 // new files and a fresh install use Pastel; Original stays, locked (user 19.12.2026)
  static let original = Palette(id: originalID, name: nil, colors: PageColors())
  var locked: Bool { id == Palette.originalID }
  var title: String {
    if let n = name { return n }
    switch id {
    case "original": return L("Original")
    case "pastel": return L("Pastel")
    case "highContrast": return L("High Contrast")
    case "warm": return L("Warm")
    case "bright": return L("Bright")   // the colours of the user's Notability PDF (Hacet Duası, 19.12.2026), light and dark
    default: return id
    }
  }
  /// The palettes shipped with the app, in the reading page's format. Each reaches text 7:1 on every colour and the frame
  /// 4.5:1 on every colour and the page in every theme (scripts/palette_contrast.py; test_all checks it).
  // "bright": the colours of the user's Notability PDF, light and dark mode as Notability shows them (measured 19.12.2026)
  static let shippedJSON = """
    [
    {"id": "pastel", "light": ["#b0f4ee", "#f8e4d1", "#bbf5c9", "#fbe1e1", "#d1ebf8", "#f6e6c0", "#c7f4b0", "#fbe1eb", "#dce8fa", "#f9e4d7", "#dbf099", "#fadefa"], "dark": ["#283c3b", "#42372c", "#293d2e", "#4a3232", "#2c3a42", "#3e3729", "#2f3c28", "#4a323c", "#2f3947", "#44352d", "#363b27", "#483048"], "fill": "auto", "frame": "auto", "width": 2, "style": "solid", "text": "auto", "anim": true},
    {"id": "highContrast", "light": ["#9be8f7", "#fdd4ac", "#b9e8b9", "#fdd0d8", "#d2dafd", "#f3db67", "#b6e7ce", "#f8cef8", "#bce0fa", "#fcd3c8", "#cde4a0", "#e5d5fa"], "dark": ["#0e3e47", "#542f0b", "#1c411c", "#711222", "#172c90", "#41380c", "#1b402d", "#611861", "#113b5a", "#662211", "#303d18", "#491d85"], "fill": "auto", "frame": "auto", "width": 3, "style": "solid", "text": "auto", "anim": true},
    {"id": "warm", "light": ["#eadac9", "#f3d5d8", "#fbd5ba", "#eddc9a", "#efd9ce", "#f7da96", "#f8d5d1", "#efdabd", "#f3d6d1", "#e6deaa", "#fbd5c8", "#f7d3dc"], "dark": ["#443629", "#542d31", "#4f321e", "#40381b", "#48342b", "#43371a", "#592b26", "#433624", "#522f28", "#3d3921", "#552e20", "#582b36"], "fill": "auto", "frame": "auto", "width": 2, "style": "solid", "text": "auto", "anim": true},
    {"id": "bright", "light": ["#d6eaff", "#ffe0cc", "#dff7e3", "#fff6cc", "#e6dbff", "#ffdbe5", "#d7f1f3", "#ffeacc", "#e6ffd6", "#ffd6d6", "#d6fff5", "#fff0d6"], "dark": ["#021329", "#331402", "#09210c", "#332a03", "#0c0224", "#24020b", "#0c2628", "#331e03", "#0f2a03", "#290301", "#01291f", "#281a03"], "fill": "auto", "frame": "auto", "width": 2, "style": "solid", "text": "auto", "anim": true}
    ]
    """
  static let shipped: [Palette] = {
    guard let a = try? JSONSerialization.jsonObject(with: Data(shippedJSON.utf8)) as? [[String: Any]] else { return [] }
    return a.compactMap { o in (o["id"] as? String).map { Palette(id: $0, name: nil, colors: PageColors(page: o)) } }
  }()
  /// For the reading file: id, name and every colour key (palettes.shipped of the theme module)
  var page: [String: Any] { var o = colors.page; o["id"] = id; o["name"] = title; return o }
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
