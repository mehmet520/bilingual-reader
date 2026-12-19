import SwiftUI

/// Flagged paragraphs of a reading file to translate again: from the page (⋯ More > Translation Issues > Retranslate in
/// Bilingual Reader: bilingual-reader://retranslate?file=…&paras=a0-0:2,…) or a copy saved with its flags (buildinfo
/// "flags"). Only those paragraphs are translated again (retranslate.py); the rest and its recorded audio stay.
struct RetranslateRequest: Identifiable, Equatable {
  let id = UUID()
  let page: URL
  let keys: [String]

  /// bilingual-reader://retranslate?file=<path>&paras=<keys>
  static func from(_ u: URL) -> RetranslateRequest? {
    guard u.scheme == "bilingual-reader", u.host == "retranslate",
          let q = URLComponents(url: u, resolvingAgainstBaseURL: false)?.queryItems,
          let f = q.first(where: { $0.name == "file" })?.value, FileManager.default.fileExists(atPath: f) else { return nil }
    let keys = (q.first { $0.name == "paras" }?.value ?? "").split(separator: ",").map(String.init)
    return keys.isEmpty ? nil : RetranslateRequest(page: URL(fileURLWithPath: f), keys: keys)
  }
}

/// retranslate.py --paragraphs: the flagged paragraphs in every language, the page's languages and engines
struct FlaggedParagraphs: Decodable {
  struct Para: Decodable, Identifiable { let key: String; let texts: [String: String]; var id: String { key } }
  let source: String
  let langs: [String]
  let engines: [String]
  let paragraphs: [Para]

  static func load(_ r: RetranslateRequest) -> FlaggedParagraphs? {
    let p = Process(); let o = Pipe(); p.standardOutput = o; p.standardError = Pipe()
    p.executableURL = URL(fileURLWithPath: Store.shared.workerPython)
    p.arguments = ["-B", (Store.shared.workerScript as NSString).deletingLastPathComponent + "/retranslate.py", "--paragraphs",
                   r.page.path, r.keys.joined(separator: ",")]
    guard (try? p.run()) != nil else { return nil }
    let d = o.fileHandleForReading.readDataToEndOfFile(); p.waitUntilExit()
    return try? JSONDecoder().decode(FlaggedParagraphs.self, from: d)
  }
}

struct RetranslateSheet: View {
  let request: RetranslateRequest
  @ObservedObject var s: Store
  let done: () -> Void
  let preview: FlaggedParagraphs?                // the screenshots: the paragraphs without the worker
  @State private var info: FlaggedParagraphs?
  @State private var loading = true
  @State private var engine = ""

  init(request: RetranslateRequest, s: Store, done: @escaping () -> Void, preview: FlaggedParagraphs? = nil) {
    self.request = request; self.s = s; self.done = done; self.preview = preview
    if let p = preview {                         // the screenshots: laid out complete from the start
      _info = State(initialValue: p); _loading = State(initialValue: false)
      _engine = State(initialValue: RetranslateSheet.defaultEngine(p.engines, s))
    }
  }

  /// The engine after the one that translated the page (its buildinfo), else the chain's first
  static func defaultEngine(_ used: [String], _ s: Store) -> String {
    let all = s.engineList, chain = s.chain
    if let first = used.first, let i = all.firstIndex(of: first) {
      if let next = chain.first(where: { (all.firstIndex(of: $0) ?? -1) > i }) { return next }
      if let other = chain.first(where: { $0 != first }) { return other }
    }
    return chain.first ?? all.first ?? "apple"
  }

  var body: some View {
    VStack(alignment: .leading, spacing: 12) {
      Text(L("Retranslate Flagged Paragraphs")).font(.headline)
      Text(request.page.lastPathComponent).font(.callout).foregroundStyle(Color.subtle).lineLimit(1).truncationMode(.middle)
      if loading { ProgressView().controlSize(.small) }
      else if let info, !info.paragraphs.isEmpty {
        let list = VStack(alignment: .leading, spacing: 10) {
            ForEach(info.paragraphs) { p in
              VStack(alignment: .leading, spacing: 3) {
                ForEach(info.langs.filter { p.texts[$0] != nil }, id: \.self) { l in
                  HStack(alignment: .firstTextBaseline, spacing: 6) {
                    Text(l.uppercased()).font(.caption.weight(.bold)).foregroundStyle(Color.subtle).frame(width: 24, alignment: .leading)
                    Text(p.texts[l] ?? "").font(l == info.source ? .callout : .callout.italic()).lineLimit(4)
                      .fixedSize(horizontal: false, vertical: true)
                  }
                }
              }
              .padding(8).frame(maxWidth: .infinity, alignment: .leading)
              .background(RoundedRectangle(cornerRadius: 6).fill(Color.chipBorder.opacity(0.08)))
            }
          }
        // a few paragraphs: shown as they are; more: in a scroll view
        if info.paragraphs.count <= 3 { list } else { ScrollView { list }.frame(maxHeight: 320) }
        Picker(L("Translate with"), selection: $engine) {
          ForEach(s.engineList, id: \.self) { Text(s.engineName($0)).tag($0) }
        }.frame(maxWidth: 320)
        Text(L("Only these paragraphs are translated again. A new reading file is saved next to this one; the rest of the text and its recorded audio stay the same."))
          .font(.caption).foregroundStyle(Color.subtle).fixedSize(horizontal: false, vertical: true)
      } else {
        Warn(L("The flagged paragraphs were not found in this file."))
      }
      HStack {
        Spacer()
        Button(L("Cancel")) { done() }.keyboardShortcut(.cancelAction)
        Button(L("Retranslate")) { start(); done() }
          .keyboardShortcut(.defaultAction).buttonStyle(.borderedProminent)
          .disabled(loading || (info?.paragraphs.isEmpty ?? true) || engine.isEmpty)
      }
    }
    .padding(20).frame(width: 520).fixedSize(horizontal: false, vertical: true)   // the sheet takes the height of its content
    .task {
      if preview != nil { return }
      let r = request, pv = preview
      let i = pv != nil ? pv : await Task.detached { FlaggedParagraphs.load(r) }.value
      info = i; loading = false
      engine = RetranslateSheet.defaultEngine(i?.engines ?? [], s)
    }
  }

  /// A job like the shortcuts' (its row in the job list): the page rebuilt with its own languages and audio, the flagged
  /// paragraphs translated again with the chosen engine first
  func start() {
    guard let info else { return }
    let m = Model(); m.kind = .file; m.files = [request.page]
    m.engine = engine
    m.retranslateKeys = info.paragraphs.map(\.key).joined(separator: ",")
    ServiceProvider.runWithoutWindow(m)
  }
}
