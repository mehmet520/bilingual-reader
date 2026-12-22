import SwiftUI
import UniformTypeIdentifiers

/// Words picked on a reading page (⋯ More > Word Cards > Add to Word Cards in Bilingual Reader:
/// bilingual-reader://cards?file=…&words=[{w, lang, s, t}]) become cards in the user's word list, the Markdown list the
/// Kelime Kartı tool opens. An AI engine writes each card (word_cards.py); the list file is chosen once per language.
struct WordCardsRequest: Identifiable, Equatable {
  struct Word: Codable, Equatable, Hashable { let w: String; let lang: String; let s: String; let t: String }
  let id = UUID()
  let page: URL
  let words: [Word]

  static func from(_ u: URL) -> WordCardsRequest? {
    guard u.scheme == "bilingual-reader", u.host == "cards",
          let q = URLComponents(url: u, resolvingAgainstBaseURL: false)?.queryItems,
          let f = q.first(where: { $0.name == "file" })?.value,
          let d = q.first(where: { $0.name == "words" })?.value?.data(using: .utf8),
          let words = try? JSONDecoder().decode([Word].self, from: d), !words.isEmpty else { return nil }
    return WordCardsRequest(page: URL(fileURLWithPath: f), words: words)
  }
}

struct WordCardsSheet: View {
  let request: WordCardsRequest
  @ObservedObject var s: Store
  let done: () -> Void
  @State private var engine = ""
  @State private var running = false
  @State private var result: [String: [String: Any]] = [:]     // language -> word_cards.py's answer

  var langs: [String] { Array(Set(request.words.map(\.lang))).sorted() }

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
              HStack {
                Text(s.wordLists[l].map { ($0 as NSString).lastPathComponent } ?? L("No word list chosen")).font(.caption)
                  .foregroundStyle(Color.subtle).lineLimit(1).truncationMode(.middle).help(s.wordLists[l] ?? "")
                Spacer()
                Button(L("Choose List…")) { choose(l, new: false) }.controlSize(.small)
                Button(L("New List…")) { choose(l, new: true) }.controlSize(.small)
              }
              if let r = result[l] { resultView(r) }
            }
            .padding(8).frame(maxWidth: .infinity, alignment: .leading)
            .background(RoundedRectangle(cornerRadius: 6).fill(Color.chipBorder.opacity(0.08)))
          }
        }
      }.frame(maxHeight: 320)
      if s.checkers.isEmpty {
        Warn(L("Word cards need an AI engine (Claude, Codex or an API provider). Set one up in Settings > Translation."))
      } else {
        Picker(L("Written by"), selection: $engine) { ForEach(s.checkers, id: \.self) { Text(s.engineName($0)).tag($0) } }.frame(maxWidth: 320)
      }
      Text(L("For each word the engine writes its meaning, the sentence from the page with its translation, distractors and 2–5 tests, in the format Kelime Kartı reads. A word already in the list is skipped."))
        .font(.caption).foregroundStyle(Color.subtle).fixedSize(horizontal: false, vertical: true)
      HStack {
        if running { ProgressView().controlSize(.small) }
        Spacer()
        Button(result.isEmpty ? L("Cancel") : L("Done")) { done() }.keyboardShortcut(.cancelAction)
        Button(L("Add")) { run() }.keyboardShortcut(.defaultAction).buttonStyle(.borderedProminent)
          .disabled(running || engine.isEmpty || langs.contains { s.wordLists[$0] == nil } || !result.isEmpty)
      }
    }
    .padding(20).frame(width: 540).fixedSize(horizontal: false, vertical: true)
    .onAppear { engine = s.chain.first { $0 != "apple" } ?? s.checkers.first ?? "" }
  }

  @ViewBuilder func resultView(_ r: [String: Any]) -> some View {
    let added = r["added"] as? [String] ?? [], skipped = r["skipped"] as? [String] ?? [], problems = r["problems"] as? [String] ?? []
    if !added.isEmpty {
      HStack {
        Label(LF("Added: %@", added.joined(separator: ", ")), systemImage: "checkmark.circle.fill").foregroundStyle(Color.okGreen).font(.callout)
        Button(L("Open List")) { if let f = r["file"] as? String { NSWorkspace.shared.open(URL(fileURLWithPath: f)) } }.controlSize(.small)
      }
    }
    if !skipped.isEmpty { Text(LF("Already in the list: %@", skipped.joined(separator: ", "))).font(.caption).foregroundStyle(Color.subtle) }
    if added.isEmpty && !problems.isEmpty { Warn(LF("No cards written: %@", problems.prefix(3).joined(separator: "; "))) }
  }

  /// The language's list: an existing Markdown list, or a new one ("<Language> kelime gecmisi.md" is the Kelime Kartı name)
  func choose(_ lang: String, new: Bool) {
    let types = [UTType(filenameExtension: "md") ?? .plainText, .plainText]
    var url: URL?
    if new {
      let p = NSSavePanel(); p.allowedContentTypes = types
      p.nameFieldStringValue = (LanguageTable.info(lang)?.native ?? lang) + " word list.md"
      if p.runModal() == .OK { url = p.url; if let u = url, !FileManager.default.fileExists(atPath: u.path) { try? "".write(to: u, atomically: true, encoding: .utf8) } }
    } else {
      let p = NSOpenPanel(); p.allowedContentTypes = types; p.allowsMultipleSelection = false
      if p.runModal() == .OK { url = p.url }
    }
    if let u = url { s.wordLists[lang] = u.path; s.save() }
  }

  /// word_cards.py once per language, in the background; the engines' settings as for a job (API addresses, SSH hosts)
  func run() {
    running = true
    let page = PageInfo.read(request.page)
    let order = [engine] + s.chain.filter { $0 != engine && $0 != "apple" }
    var env = ProcessInfo.processInfo.environment
    env["OKUMA_API_CONFIG"] = s.apiConfig(order); env["OKUMA_CLAUDE_HOST"] = s.claudeHost; env["OKUMA_CODEX_HOST"] = s.codexHost
    let script = (s.workerScript as NSString).deletingLastPathComponent + "/word_cards.py", py = s.workerPython
    let jobs = langs.map { l -> (String, Data) in
      let native = page?.langs.first { $0 != l } ?? Model.uiLanguage
      let req: [String: Any] = ["file": s.wordLists[l] ?? "", "lang": l, "native": native, "engines": order,
                                "title": request.page.deletingPathExtension().lastPathComponent,
                                "words": request.words.filter { $0.lang == l }.map { ["w": $0.w, "s": $0.s, "t": $0.t] }]
      return (l, (try? JSONSerialization.data(withJSONObject: req)) ?? Data())
    }
    Task.detached {
      var out: [String: [String: Any]] = [:]
      for (l, d) in jobs {
        let f = FileManager.default.temporaryDirectory.appendingPathComponent("okuma-cards-\(UUID().uuidString).json")
        try? d.write(to: f)
        let p = Process(); let o = Pipe(); p.standardOutput = o; p.standardError = Pipe()
        p.executableURL = URL(fileURLWithPath: py); p.arguments = ["-B", script, f.path]; p.environment = env
        if (try? p.run()) != nil {
          let data = o.fileHandleForReading.readDataToEndOfFile(); p.waitUntilExit()
          out[l] = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] ?? ["problems": ["no answer"]]
        }
        try? FileManager.default.removeItem(at: f)
      }
      let done = out
      await MainActor.run { result = done; running = false }
    }
  }
}
