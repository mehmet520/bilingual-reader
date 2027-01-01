import SwiftUI

/// Words picked on a reading page (⋯ More > Word Cards > Add to Word Cards in Bilingual Reader:
/// bilingual-reader://cards?file=…&words=[{w, lang, s, t}]) become word cards in the page's card file beside the reading file
/// ("<title>_kelime-kartlari.md", the format the Kelime Kartı tool opens). An AI engine writes them through the word cards module
/// (reader_cards.py with the kelime-karti-modulu skill); a card already in the file is skipped.
struct WordCardsRequest: Identifiable, Equatable {
  struct Word: Codable, Equatable, Hashable {
    let w: String; let lang: String; let s: String; let t: String
    var l: String? = nil; var m: String? = nil; var k: String? = nil
  }
  let id = UUID()
  let page: URL
  let words: [Word]

  static func from(_ u: URL) -> WordCardsRequest? {
    guard u.scheme == "bilingual-reader", u.host == "cards",
          let q = URLComponents(url: u, resolvingAgainstBaseURL: false)?.queryItems,
          let page = AppDelegate.readingFile(q.first(where: { $0.name == "file" })?.value),
          let d = q.first(where: { $0.name == "words" })?.value?.data(using: .utf8),
          let words = try? JSONDecoder().decode([Word].self, from: d), !words.isEmpty else { return nil }
    return WordCardsRequest(page: page, words: words)
  }
}

struct WordCardsSheet: View {
  let request: WordCardsRequest
  @ObservedObject var s: Store
  let done: () -> Void
  @State private var engine = ""
  @State private var running = false
  @State private var result: [String: Any] = [:]                 // reader_cards.py's answer (added, skipped, file, problems)
  @State private var added: [String] = []                        // every run's added and skipped cards together
  @State private var skipped: [String] = []

  var langs: [String] { Array(Set(request.words.map(\.lang))).sorted() }
  /// words neither written nor already in the file after a run: Try Again asks for them alone
  var left: [WordCardsRequest.Word] {
    let done = Set((added + skipped).map { $0.lowercased() })
    return request.words.filter { w in !done.contains(w.w.lowercased()) && !done.contains((w.l ?? "").lowercased()) }
  }

  var body: some View {
    VStack(alignment: .leading, spacing: 12) {
      Text(L("Add to Word Cards")).font(.headline)
      Text(request.page.lastPathComponent).font(.callout).foregroundStyle(Color.subtle).lineLimit(1).truncationMode(.middle)
      ScrollView {
        VStack(alignment: .leading, spacing: 10) {
          ForEach(langs, id: \.self) { l in
            VStack(alignment: .leading, spacing: 4) {
              Text(langName(l)).font(.callout.weight(.semibold))
              Text(request.words.filter { $0.lang == l }.map(\.w).joined(separator: " · ")).font(.callout)
            }
            .padding(8).frame(maxWidth: .infinity, alignment: .leading)
            .background(RoundedRectangle(cornerRadius: 6).fill(Color.chipBorder.opacity(0.08)))
          }
        }
      }.frame(maxHeight: 260)
      Text(LF("The cards go into the page's card file beside the reading file, in the folder %@.", request.page.deletingLastPathComponent().lastPathComponent))
        .font(.callout).fixedSize(horizontal: false, vertical: true)
      if !result.isEmpty { resultView }
      if s.checkers.isEmpty {
        Warn(L("Word cards need an AI engine (Claude, Codex or an API provider). Set one up in Settings > Translation."))
      } else {
        Picker(L("Written by"), selection: $engine) { ForEach(s.checkers, id: \.self) { Text(s.engineName($0)).tag($0) } }.frame(maxWidth: 320)
      }
      Text(L("For each word or term the engine writes its meaning, the sentence from the page with its translation, distractors and 2–5 tests, in the format Kelime Kartı reads. A card already in the file is skipped."))
        .font(.caption).foregroundStyle(Color.subtle).fixedSize(horizontal: false, vertical: true)
      HStack {
        if running { ProgressView().controlSize(.small) }
        Spacer()
        Button(result.isEmpty ? L("Cancel") : L("Done")) { done() }.keyboardShortcut(.cancelAction)
        Button(result.isEmpty ? L("Add") : L("Try Again")) { run() }.keyboardShortcut(.defaultAction).buttonStyle(.borderedProminent)
          .disabled(running || engine.isEmpty || (!result.isEmpty && left.isEmpty))
      }
    }
    .padding(20).frame(width: 540).fixedSize(horizontal: false, vertical: true)
    .onAppear { engine = s.chain.first { $0 != "apple" } ?? s.checkers.first ?? "" }
  }

  @ViewBuilder var resultView: some View {
    let problems = result["problems"] as? [String] ?? []
    if !added.isEmpty {
      HStack {
        Label(LF("Added: %@", added.joined(separator: ", ")), systemImage: "checkmark.circle.fill").foregroundStyle(Color.okGreen).font(.callout)
        Button(L("Open Card File")) { if let f = result["file"] as? String { NSWorkspace.shared.open(URL(fileURLWithPath: f)) } }.controlSize(.small)
          .help(L("Opens the page's card file in the app that opens Markdown files"))
      }
    }
    if !skipped.isEmpty { Text(LF("Already in the card file: %@", skipped.joined(separator: ", "))).font(.caption).foregroundStyle(Color.subtle) }
    if !left.isEmpty {
      Warn(added.isEmpty ? LF("No cards written: %@", problems.prefix(3).joined(separator: "; "))
                         : LF("Not written: %@ (%@)", left.map(\.w).joined(separator: ", "), problems.prefix(2).joined(separator: "; ")))
    }
  }

  /// reader_cards.py once for every language, in the background; the engines' settings as for a job (API addresses, SSH hosts)
  func run() {
    running = true
    let page = PageInfo.read(request.page)
    let order = [engine] + s.chain.filter { $0 != engine && $0 != "apple" }
    var env = ProcessInfo.processInfo.environment
    env["OKUMA_API_CONFIG"] = s.apiConfig(order); env["OKUMA_CLAUDE_HOST"] = s.claudeHost; env["OKUMA_CODEX_HOST"] = s.codexHost
    let script = (s.workerScript as NSString).deletingLastPathComponent + "/reader_cards.py", py = s.workerPython
    let words = result.isEmpty ? request.words : left
    var native: [String: String] = [:]
    for l in langs { native[l] = page?.langs.first { $0 != l } ?? Model.uiLanguage }
    let items: [[String: String]] = words.map { w in
      var d = ["w": w.w, "lang": w.lang, "s": w.s, "t": w.t]
      if let x = w.l { d["l"] = x }; if let x = w.m { d["m"] = x }; if let x = w.k { d["k"] = x }
      return d
    }
    let req: [String: Any] = ["page": request.page.path, "title": request.page.deletingPathExtension().lastPathComponent,
                              "native": native, "engines": order, "claude_host": s.claudeHost, "items": items]
    let data = (try? JSONSerialization.data(withJSONObject: req)) ?? Data()
    Task.detached {
      var out: [String: Any] = ["problems": [L("the helper could not be started")]]
      let f = FileManager.default.temporaryDirectory.appendingPathComponent("okuma-cards-\(UUID().uuidString).json")
      try? data.write(to: f)
      let p = Process(); let o = Pipe(); p.standardOutput = o; p.standardError = Pipe()
      p.executableURL = URL(fileURLWithPath: py); p.arguments = ["-B", script, f.path]; p.environment = env
      if (try? p.run()) != nil {
        let d = o.fileHandleForReading.readDataToEndOfFile(); p.waitUntilExit()
        out = (try? JSONSerialization.jsonObject(with: d)) as? [String: Any] ?? ["problems": [L("no answer from the helper")]]
      }
      try? FileManager.default.removeItem(at: f)
      let r = out
      await MainActor.run {
        added += r["added"] as? [String] ?? []; skipped += r["skipped"] as? [String] ?? []
        result = r; running = false
      }
    }
  }
}
