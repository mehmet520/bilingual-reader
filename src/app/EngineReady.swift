// EngineReady.swift - which engine will translate with the choices in the window, and why an engine before it can't: known before the job starts, without
// asking an engine (a key in the Keychain, a model, a program that is not there, Apple's language packs).
import SwiftUI

extension Store {
  /// Why an engine can't translate as it is set up, in a few words; nil: it can, as far as the app knows
  func notSetUp(_ e: String) -> String? {
    if let p = provider(e) {
      return p.key && !Keychain.hasKey(service: p.service) ? L("no key saved") : apiURL(for: p.id).isEmpty ? L("no server address") : apiModel(for: p.id).isEmpty ? L("no model chosen") : nil
    }
    guard e == "claude" || e == "codex", (e == "claude" ? claudeHost : codexHost).isEmpty else { return nil }
    return Components.shared.loaded && Components.shared.paths[e] == nil ? L("not installed") : EngineStatus.shared.cli[e]?.state == "login" ? L("not signed in") : nil
  }
}

extension Model {
  /// The switched-on engines as the worker takes them: the window's engine first; a language level leaves Apple out while an AI engine is on
  var workerChain: [String] {
    let all = [engine] + store.chain.filter { $0 != engine }, ai = all.filter { $0 != "apple" }
    return level.isEmpty || ai.isEmpty ? all : ai
  }
  /// Why this engine can't translate into `l`, nil when it can (or when it is not known: no text yet)
  func cannot(_ e: String, _ l: String) -> String? {
    guard e == "apple" else { return store.notSetUp(e) }
    return applePairs[l] == .supported ? L("language pack not downloaded") : applePairs[l] == .unsupported ? L("does not translate this language pair") : nil
  }
  /// The engine that will translate into `l`: the first one that can
  func translator(_ l: String) -> String? { workerChain.first { cannot($0, l) == nil } }
  /// The engine the text goes to first, for the ⓘ and the time it takes
  var firstTranslator: String { targets.lazy.compactMap { self.translator($0) }.first ?? engine }

  /// "Groq: no key saved. Apple: language pack not downloaded.": the engines that can't, up to the one that translates
  func obstacles(_ ls: [String]) -> String {
    var out: [String] = []
    for l in ls {
      for e in workerChain.prefix(while: { $0 != translator(l) }) {
        guard let why = cannot(e, l) else { continue }
        let t = LF("%@: %@.", store.engineName(e), why)
        if !out.contains(t) { out.append(t) }
      }
    }
    return out.joined(separator: " ")
  }
}

/// Under the engine chips: who translates when the first engine can't, what is missing, and the way to the settings
struct EngineNote: View {
  @ObservedObject var m: Model
  @Environment(\.openSettings) private var openSettings
  private func names(_ ls: [String]) -> String { ls.map { langName($0) }.joined(separator: ", ") }
  var body: some View {
    let none = m.targets.filter { m.translator($0) == nil }
    let other = m.targets.filter { ![nil, m.workerChain.first].contains(m.translator($0)) }
    // Apple further down the order without its language pack: it could not take over
    let packs = m.workerChain.contains("apple") ? m.targets.filter { m.applePairs[$0] == .supported && !none.contains($0) && m.workerChain.firstIndex(of: "apple")! > m.workerChain.firstIndex(of: m.translator($0) ?? "")! } : []
    VStack(alignment: .leading, spacing: 4) {
      if m.targets.isEmpty { Note(L("No target language: a reading page of the source text only; nothing is translated.")) }
      if !none.isEmpty { Warn(LF("No engine can translate yet (%@).", names(none)) + " " + m.obstacles(none)) }
      ForEach(m.workerChain.filter { e in other.contains { m.translator($0) == e } }, id: \.self) { e in
        let ls = other.filter { m.translator($0) == e }
        Note(LF("%@ translates (%@).", m.store.engineName(e), names(ls)) + " " + m.obstacles(ls))
      }
      if !packs.isEmpty { Note(LF("Apple can't take over (%@): its language pack is not downloaded.", names(packs))) }
      if !none.isEmpty || !other.isEmpty || !packs.isEmpty {
        Button(L("Set Up Translation…")) { UserDefaults.standard.set("translation", forKey: "settingsTab"); openSettings() }
          .help(L("Opens Settings > Translation"))
      }
    }
  }
}
