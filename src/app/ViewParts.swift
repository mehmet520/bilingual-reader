// ViewParts.swift - small views and layouts used in every window: notes, warnings, rows that wrap.
import SwiftUI

struct Note: View {
  let text: String
  init(_ t: String) { text = t }
  var body: some View { Text(text).font(.callout).foregroundStyle(Color.subtle).fixedSize(horizontal: false, vertical: true) }
}

/// The standard note (main window and Settings: under a row, a group's footer): small secondary text, left-aligned; several points
/// as a list with a bullet (•) and a hanging indent, 4 pt apart. One component for every note of this kind.
struct Notes: View {
  let items: [String]
  init(_ items: [String]) { self.items = items.filter { !$0.isEmpty } }
  var body: some View {
    if items.count == 1 { Note(items[0]) }
    else {
      VStack(alignment: .leading, spacing: 4) {
        ForEach(items, id: \.self) { t in
          HStack(alignment: .firstTextBaseline, spacing: 6) { Text("•").foregroundStyle(Color.subtle); Note(t) }
        }
      }
    }
  }
}

struct Warn: View {
  let text: String
  init(_ t: String) { text = t }
  var body: some View {
    Banner(.warn, text).font(.callout)
  }
}

/// Lays its views out in rows, left to right, and starts a new row when the width runs out
struct FlowLayout: Layout {
  var spacing: CGFloat = 6
  func rows(_ width: CGFloat, _ views: Subviews) -> [[(Int, CGSize)]] {
    var rows: [[(Int, CGSize)]] = [[]], x: CGFloat = 0
    for (i, v) in views.enumerated() {
      let sz = v.sizeThatFits(.unspecified)
      if x > 0 && x + sz.width > width { rows.append([]); x = 0 }
      rows[rows.count - 1].append((i, sz)); x += sz.width + spacing
    }
    return rows
  }
  func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
    let r = rows(proposal.width ?? .infinity, subviews)
    var w: CGFloat = 0, h: CGFloat = 0
    for row in r {
      let rw: CGFloat = row.reduce(0) { $0 + $1.1.width } + spacing * CGFloat(max(row.count - 1, 0))
      let rh: CGFloat = row.reduce(0) { max($0, $1.1.height) }
      w = max(w, rw); h += rh
    }
    h += spacing * CGFloat(max(r.count - 1, 0))
    return CGSize(width: w, height: h)
  }
  func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
    var y = bounds.minY
    for row in rows(bounds.width, subviews) {
      var x = bounds.minX; let h = row.map { $0.1.height }.max() ?? 0
      for (i, sz) in row { subviews[i].place(at: CGPoint(x: x, y: y), proposal: ProposedViewSize(sz)); x += sz.width + spacing }
      y += h + spacing
    }
  }
}

extension View {
  /// Grid cell content that keeps its natural width and sits on the left.
  func leadingCell() -> some View { frame(maxWidth: .infinity, alignment: .leading) }
}
