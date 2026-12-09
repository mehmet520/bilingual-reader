// PageColors.swift - Settings > Reading Page: the colours of new reading pages (the worker gets them as --colors,
// the skill's reader_page.colors_css writes them into the page). Reading files made earlier keep theirs.
import Foundation

struct PageColors: Codable, Equatable {
  // the page's own values (reader_page.py CSS --c0..c11, --hl); test_all checks they are the same
  static let defaultLight = ["#c6e6e1", "#f5cba3", "#d9f2df", "#ffcccc", "#cceeff", "#e5d8bd", "#cdebc6", "#fce1e8", "#c6dbe6", "#fde3cc", "#ccddaa", "#fbe4f8"]
  static let defaultDark = ["#4f5a57", "#5e5143", "#555e56", "#615250", "#515c61", "#59554b", "#515c4e", "#605859", "#4f5659", "#615950", "#515745", "#60595e"]
  static let styles = ["solid", "dashed", "dotted", "none"]
  var light = PageColors.defaultLight     // the sentence and paragraph colours, used in turn (light themes)
  var dark = PageColors.defaultDark       // the same for the dark themes
  var fill = "#f4ce144d"                  // the sentence being read aloud: background (with opacity)
  var frame = "#f4ce14"                   // its frame
  var width = 2                           // frame width in px
  var style = "solid"                     // solid | dashed | dotted | none
  var sentencesDefault: Bool { light == PageColors.defaultLight && dark == PageColors.defaultDark }
  var followDefault: Bool { fill == PageColors().fill && frame == PageColors().frame && width == PageColors().width && style == PageColors().style }
  /// --colors for the worker: only what differs from the page's own values ("" when nothing does)
  var argument: String {
    var o: [String: Any] = [:]
    if light != PageColors.defaultLight { o["light"] = light }
    if dark != PageColors.defaultDark { o["dark"] = dark }
    let d = PageColors()
    if fill != d.fill { o["fill"] = fill }
    if frame != d.frame { o["frame"] = frame }
    if width != d.width { o["width"] = width }
    if style != d.style { o["style"] = style }
    guard !o.isEmpty, let data = try? JSONSerialization.data(withJSONObject: o, options: .sortedKeys) else { return "" }
    return String(decoding: data, as: UTF8.self)
  }
}
