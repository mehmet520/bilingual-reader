import SwiftUI

/// The reading page asks the app to fix the file (bilingual-reader://, or a copy saved with its flags or changes):
/// - retranslate?file=…&paras=…  flagged paragraphs translated again (retranslate.py)
/// - check?file=…&keys=…         a second engine checks the flagged paragraphs, or the whole file without keys (translation_check.py)
/// - edit?file=…&edits=<JSON>    the page's corrections applied; only changed sentences are translated (page_edits.py); the JSON is the list, or
///                                {"edits": list, "translations": [{k, lang, old, new}], "notes": {key: what is wrong}, "words": …} with the word
///                                lists' changes (removed, order, count); "flags": {key: what stood there when it was flagged} goes with all three
/// The rest of the file and its recorded audio stay; a new reading file is saved next to the page.
struct RetranslateRequest: Identifiable, Equatable {
  enum Mode: String { case retranslate, check, edit }
  let id = UUID()
  let page: URL
  let keys: [String]
  var mode: Mode = .retranslate
  var edits: String = ""                         // edit: the page's list of changes (JSON)

  static func from(_ u: URL) -> RetranslateRequest? {
    guard u.scheme == "bilingual-reader", let mode = Mode(rawValue: u.host ?? ""),
          let q = URLComponents(url: u, resolvingAgainstBaseURL: false)?.queryItems,
          let page = AppDelegate.readingFile(q.first { $0.name == "file" }?.value) else { return nil }
    let keys = (q.first { $0.name == "paras" || $0.name == "keys" }?.value ?? "").split(separator: ",").map(String.init)
    let edits = q.first { $0.name == "edits" }?.value ?? ""
    switch mode {
    case .retranslate where keys.isEmpty: return nil
    case .edit where !PageEdit.any(edits): return nil
    default: return RetranslateRequest(page: page, keys: keys, mode: mode, edits: edits)
    }
  }
}

/// One paragraph changed on the page: its sentences before and after (page_edits.py reads the same JSON)
struct PageEdit: Decodable, Identifiable {
  struct Sentence: Decodable { let t: String; let changed: Bool? }
  let k: String
  let old: [String]
  let new: [Sentence]
  var id: String { k }
  static func parse(_ s: String) -> [PageEdit] {
    struct Wrap: Decodable { let edits: [PageEdit] }
    let d = Data(s.utf8)
    return (try? JSONDecoder().decode([PageEdit].self, from: d)) ?? (try? JSONDecoder().decode(Wrap.self, from: d))?.edits ?? []
  }
  /// A translation the reader corrected on the page: written as it is, without an engine
  struct Translation: Decodable, Identifiable {
    let k: String, lang: String, old: String, new: String
    var id: String { k + lang }
  }
  static func translations(_ s: String) -> [Translation] {
    struct Wrap: Decodable { let translations: [Translation]? }
    return (try? JSONDecoder().decode(Wrap.self, from: Data(s.utf8)))?.translations ?? []
  }
  /// Something to apply (the notes alone belong to the flagged paragraphs)
  static func any(_ s: String) -> Bool { !parse(s).isEmpty || !translations(s).isEmpty || wordChanges(s) > 0 }
  /// The page's word list changes in the same JSON: removed entries, lists whose order changed, lists with moved entries, requests
  /// taken off the Requested list, and the words the reader asked a meaning for (Add Meaning) (0: none)
  static func wordChanges(_ s: String) -> Int {
    guard let w = words(s) else { return 0 }
    return listChanges(s) + (w["requested"] as? [Any] ?? []).count
  }
  /// The changes to the lists themselves (without the requested words)
  static func listChanges(_ s: String) -> Int {
    guard let w = words(s) else { return 0 }
    return (w["removed"] as? [Any] ?? []).count + (w["order"] as? [String: Any] ?? [:]).count + (w["count"] as? [String: Any] ?? [:]).count
      + (w["dropped"] as? [Any] ?? []).count
  }
  /// The words the reader asked a meaning for on the page (Add Meaning)
  static func requestedWords(_ s: String) -> [String] {
    (words(s)?["requested"] as? [[String: Any]] ?? []).compactMap { $0["w"] as? String }
  }
  private static func words(_ s: String) -> [String: Any]? {
    (try? JSONSerialization.jsonObject(with: Data(s.utf8)) as? [String: Any])?["words"] as? [String: Any]
  }
}

/// retranslate.py --paragraphs: the flagged paragraphs in every language, the page's languages and engines
struct FlaggedParagraphs: Decodable {
  /// flag: its key on the page that sent it (the file may have been made again since; the job looks for it once more by what the page sent)
  struct Para: Decodable, Identifiable { let key: String; var flag: String?; let texts: [String: String]; var id: String { key } }
  let source: String
  let langs: [String]
  let engines: [String]
  let paragraphs: [Para]

  static func load(_ r: RetranslateRequest) -> FlaggedParagraphs? {
    let p = Process(); let o = Pipe(); p.standardOutput = o; p.standardError = Pipe()
    p.executableURL = URL(fileURLWithPath: Store.shared.workerPython)
    p.arguments = ["-B", (Store.shared.workerScript as NSString).deletingLastPathComponent + "/retranslate.py", "--paragraphs",
                   r.page.path, r.keys.joined(separator: ",")] + (r.edits.hasPrefix("{") ? [r.edits] : [])   // never the name of a file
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
  @State private var engines: [String] = []      // the chosen engines in order: 1 translates, the next ones take over
  @State private var check = false               // retranslate / edit: a second engine checks the new translations
  @State private var checker = ""
  @State private var wholeFile = false           // check: the whole file instead of the flagged paragraphs

  init(request: RetranslateRequest, s: Store, done: @escaping () -> Void, preview: FlaggedParagraphs? = nil) {
    self.request = request; self.s = s; self.done = done; self.preview = preview
    if let p = preview {                         // the screenshots: laid out complete from the start
      _info = State(initialValue: p); _loading = State(initialValue: false)
      let e = RetranslateSheet.defaultEngines(p.engines, s, mode: request.mode)
      _engines = State(initialValue: e); _checker = State(initialValue: RetranslateSheet.defaultChecker(e, s))
    }
    _wholeFile = State(initialValue: request.keys.isEmpty)
  }

  /// Retranslate: the engine after the one that translated the page (its buildinfo), then the rest of the order;
  /// check and edit: the page's own engine first (it fixes what the checker reports, it translates the changes)
  static func defaultEngines(_ used: [String], _ s: Store, mode: RetranslateRequest.Mode) -> [String] {
    let all = s.engineList, chain = s.chain
    var first = chain.first ?? all.first ?? "apple"
    if let u = used.first, all.contains(u) {
      if mode != .retranslate { first = u }
      else if let i = all.firstIndex(of: u) {
        first = chain.first(where: { (all.firstIndex(of: $0) ?? -1) > i }) ?? chain.first(where: { $0 != u }) ?? first
      }
    }
    return [first] + chain.filter { $0 != first }
  }
  /// The checker: Settings > Translation's choice, else the first engine with a free prompt that is not the translator
  static func defaultChecker(_ engines: [String], _ s: Store) -> String {
    let can = s.checkers
    if can.contains(s.checkEngine) && s.checkEngine != engines.first { return s.checkEngine }
    return can.first { $0 != engines.first } ?? ""
  }

  /// The page sends flagged paragraphs and sentence edits together: one job does both (retranslate first, then the edits)
  var both: Bool { request.mode != .check && PageEdit.any(request.edits) && !(info?.paragraphs.isEmpty ?? true) }

  var title: String {
    if both { return L("Retranslate and Apply Text Changes") }
    switch request.mode {
    case .retranslate: return L("Retranslate Flagged Paragraphs")
    case .check: return L("Check Translations with a Second Engine")
    case .edit: return L("Apply Text Changes")
    }
  }

  var body: some View {
    VStack(alignment: .leading, spacing: 12) {
      Text(title).font(.headline)
      Text(request.page.lastPathComponent).font(.callout).foregroundStyle(Color.subtle).lineLimit(1).truncationMode(.middle)
      if loading { ProgressView().controlSize(.small) }
      else if let info, request.mode != .retranslate || !info.paragraphs.isEmpty {   // none left: the file was made again since they were flagged
        switch request.mode {
        case .retranslate:
          paragraphs(info)
          if both { changes }
        case .check: checkScope(info)
        case .edit:
          changes
          if both { paragraphs(info) }
        }
        engineRows
        Text(note).font(.caption).foregroundStyle(Color.subtle).fixedSize(horizontal: false, vertical: true)
      } else {
        Warn(request.mode == .edit ? L("The changed sentences were not found in this file; it may have been rebuilt. Make the changes again on the page.")
             : request.mode == .check ? L("The paragraphs to check were not found in this file. Flag them again on the page (⋯ More > Corrections; in a file made with version 1.2: ⋯ More > Translation Issues) or check the whole file.")
             : L("The flagged paragraphs were not found in this file. Flag them again on the page (⋯ More > Corrections; in a file made with version 1.2: ⋯ More > Translation Issues)."))
      }
      HStack {
        Spacer()
        Button(L("Cancel")) { done() }.keyboardShortcut(.cancelAction)
        Button(request.mode == .check ? L("Check") : request.mode == .edit ? L("Apply") : L("Retranslate")) { start(); done() }
          .keyboardShortcut(.defaultAction).buttonStyle(.borderedProminent)
          .disabled(!ready)
      }
    }
    .padding(20).frame(width: 540).fixedSize(horizontal: false, vertical: true)   // the sheet takes the height of its content
    .task {
      if preview != nil { return }
      let r = request
      let i = await Task.detached { FlaggedParagraphs.load(r) }.value
      info = i; loading = false
      engines = RetranslateSheet.defaultEngines(i?.engines ?? [], s, mode: request.mode)
      checker = RetranslateSheet.defaultChecker(engines, s)
    }
  }

  var ready: Bool {
    guard !loading, let info, !engines.isEmpty else { return false }
    let okChecker = !checker.isEmpty && checker != engines.first
    switch request.mode {
    case .retranslate: return !info.paragraphs.isEmpty && (!check || okChecker)
    case .check: return okChecker && info.langs.count > 1 && (wholeFile || !info.paragraphs.isEmpty)
    case .edit: return PageEdit.any(request.edits) && (!check || okChecker)
    }
  }

  var note: String {
    switch request.mode {
    case .retranslate: return L("Only these paragraphs are translated again. A new reading file is saved next to this one; the rest of the text and its recorded audio stay the same.")
    case .check: return LF("%@ compares each sentence with its translation; what it reports, %@ translates again with that note. The text is not marked: what was changed is listed in ⋯ More > Corrections.", s.engineName(checker), s.engineName(engines.first ?? ""))
    case .edit: return L("Only the changed sentences are translated and voiced again. A new reading file is saved next to this one.")
    }
  }

  func paragraphs(_ info: FlaggedParagraphs) -> some View {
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
    return Group { if info.paragraphs.count <= 3 { list } else { ScrollView { list }.frame(maxHeight: 320) } }
  }

  @ViewBuilder func checkScope(_ info: FlaggedParagraphs) -> some View {
    if info.langs.count < 2 { Warn(L("This reading file has no translation to check.")) }
    else if !request.keys.isEmpty {
      Picker(L("Check"), selection: $wholeFile) {
        Text(LF("Flagged Paragraphs (%d)", info.paragraphs.count)).tag(false)
        Text(L("The Whole File")).tag(true)
      }.pickerStyle(.radioGroup)
    } else {
      Text(L("Nothing is flagged on the page: the whole file is checked.")).font(.callout)
    }
  }

  var changes: some View {
    let list = VStack(alignment: .leading, spacing: 8) {
      if PageEdit.listChanges(request.edits) > 0 {
        Text(L("Word lists changed: entries removed, moved between a list and its off-list, or reordered. The file marks exactly the entries the lists show.")).font(.callout)
          .fixedSize(horizontal: false, vertical: true)
      }
      let asked = PageEdit.requestedWords(request.edits)
      if !asked.isEmpty {
        Text(LF("Meanings requested: %@. An AI engine writes them; a word that cannot get one stays on the page's Requested list with the reason.", asked.joined(separator: ", "))).font(.callout)
          .fixedSize(horizontal: false, vertical: true)
      }
      ForEach(PageEdit.parse(request.edits)) { e in
        VStack(alignment: .leading, spacing: 2) {
          Text(L("Before") + ": " + e.old.joined(separator: " ")).font(.callout).foregroundStyle(Color.subtle).strikethrough()
            .fixedSize(horizontal: false, vertical: true)
          Text(L("After") + ": " + (e.new.isEmpty ? L("(paragraph deleted)") : e.new.map(\.t).joined(separator: " "))).font(.callout)
            .fixedSize(horizontal: false, vertical: true)
        }
        .padding(8).frame(maxWidth: .infinity, alignment: .leading)
        .background(RoundedRectangle(cornerRadius: 6).fill(Color.chipBorder.opacity(0.08)))
      }
      ForEach(PageEdit.translations(request.edits)) { e in
        VStack(alignment: .leading, spacing: 2) {
          Text(LF("Translation corrected by you (%@): it is written as it is, no engine changes it", e.lang.uppercased())).font(.caption.weight(.bold))
            .foregroundStyle(Color.subtle).fixedSize(horizontal: false, vertical: true)
          Text(L("Before") + ": " + e.old).font(.callout).foregroundStyle(Color.subtle).strikethrough().fixedSize(horizontal: false, vertical: true)
          Text(L("After") + ": " + e.new).font(.callout).fixedSize(horizontal: false, vertical: true)
        }
        .padding(8).frame(maxWidth: .infinity, alignment: .leading)
        .background(RoundedRectangle(cornerRadius: 6).fill(Color.chipBorder.opacity(0.08)))
      }
    }
    return ScrollView { list }.frame(maxHeight: 300)
  }

  /// The engines as numbered chips (click: on/off; the order of clicking is the order) and the checker
  @ViewBuilder var engineRows: some View {
    LabeledContent(request.mode == .check ? L("Fixes with") : L("Translate with")) {
      FlowLayout(spacing: 6) {
        ForEach(s.engineList, id: \.self) { e in
          let rank = engines.firstIndex(of: e).map { $0 + 1 }
          Button { toggle(e) } label: {
            HStack(spacing: 4) {
              if let r = rank { Text("\(r)").font(.caption.weight(.bold)).monospacedDigit() }
              Text(s.engineName(e))
            }
            .padding(.horizontal, 9).padding(.vertical, 4)
            .background(RoundedRectangle(cornerRadius: 7).fill(rank == 1 ? Color.chipFill : rank != nil ? Color.chipBorder.opacity(0.14) : Color.clear))
            .overlay(RoundedRectangle(cornerRadius: 7).stroke(rank != nil ? Color.chipBorder : Color.subtle, lineWidth: 1.5))
            .foregroundStyle(rank == 1 ? Color.white : rank != nil ? Color.primary : Color.subtle)
          }
          .buttonStyle(.plain)
          .accessibilityValue(rank.map { LF("engine %d", $0) } ?? L("off"))
          .help(rank == 1 ? L("Translates first.") : rank != nil ? L("Takes over what the engines before it can't translate.") : L("Off. Click to add it."))
        }
      }
    }
    // the checker is another engine than the one that translates first: one AI engine alone can't check itself
    let others = s.checkers.filter { $0 != engines.first }
    if request.mode != .check {
      Toggle(L("Then check with a second engine"), isOn: $check).disabled(others.isEmpty)
    }
    if request.mode == .check || check {
      if others.isEmpty {
        Note(L("Checking needs a second AI engine (Claude, Codex or an API provider). Set one up in Settings > Translation."))
      } else {
        Picker(L("Check with"), selection: $checker) {
          ForEach(others, id: \.self) { Text(s.engineName($0)).tag($0) }
        }.frame(maxWidth: 340)
          .onAppear { if !others.contains(checker) { checker = others[0] } }
      }
    }
  }

  func toggle(_ e: String) {
    if let i = engines.firstIndex(of: e) { if engines.count > 1 { engines.remove(at: i) } } else { engines.append(e) }
  }

  /// The page's edits in a temporary file for the worker (--edits)
  func editsFile() -> String? {
    let f = FileManager.default.temporaryDirectory.appendingPathComponent("okuma-edits-\(UUID().uuidString).json")
    return (try? request.edits.write(to: f, atomically: true, encoding: .utf8)) != nil ? f.path : nil
  }

  /// A job like the shortcuts' (its row in the job list): the page rebuilt with its own languages and audio
  func start() {
    guard let info else { return }
    let m = Model(); m.kind = .file; m.files = [request.page]
    m.engine = engines.first ?? m.engine; m.engineChain = engines
    switch request.mode {
    case .retranslate:
      m.retranslateKeys = info.paragraphs.map { $0.flag ?? $0.key }.joined(separator: ",")
      if !request.edits.isEmpty, let f = editsFile() { m.editsFile = f }   // the changes, or only the notes on the flagged paragraphs
      if check { m.checkWith = checker }
    case .check:
      m.checkWith = checker
      if !wholeFile {
        m.checkKeys = request.keys.joined(separator: ",")
        if !request.edits.isEmpty, let f = editsFile() { m.editsFile = f }   // what the flags were set on
      }
    case .edit:
      guard let f = editsFile() else { return }
      m.editsFile = f
      if both { m.retranslateKeys = info.paragraphs.map { $0.flag ?? $0.key }.joined(separator: ",") }
      if check { m.checkWith = checker }
    }
    ServiceProvider.runWithoutWindow(m)
  }
}
