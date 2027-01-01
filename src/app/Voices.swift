// Voices.swift - the voice catalog from voice_catalog.py: choosable Mac and Microsoft voices per language and what Auto picks.
// The rules (male first; Microsoft male -> female -> Mac; Mac only Premium/Enhanced) live in the read-aloud
// module's recording/voices.py; the window shows their result and never decides itself.
import Foundation

struct MacVoice: Decodable, Hashable { let name: String; let locale: String; let quality: String; let gender: String }
struct MSVoice: Decodable, Hashable { let name: String; let gender: String }
struct LangVoices: Decodable {
  let mac: [MacVoice]; let microsoft: [MSVoice]
  let auto_mac: String?; let auto_microsoft: String?; let auto_microsoft_alt: String?
  let mac_good: Bool
}

final class VoiceCatalog: ObservableObject {
  static let shared = VoiceCatalog()
  @Published var langs: [String: LangVoices] = [:]
  @Published var loading = false
  @Published var playing = ""                     // "<lang>|<voice>" while a sample plays
  private var player: Process?

  var script: String { (Store.shared.workerScript as NSString).deletingLastPathComponent + "/voice_catalog.py" }

  func load() {
    if loading { return }
    loading = true
    let py = Store.shared.workerPython, sc = script
    DispatchQueue.global().async {
      let p = Process(); let o = Pipe(); p.standardOutput = o; p.standardError = Pipe()
      p.executableURL = URL(fileURLWithPath: py); p.arguments = ["-B", sc, "list"]   // -B: no __pycache__ in the app
      var r: [String: LangVoices] = [:]
      if (try? p.run()) != nil {
        let d = o.fileHandleForReading.readDataToEndOfFile(); p.waitUntilExit()
        r = (try? JSONDecoder().decode([String: LangVoices].self, from: d)) ?? [:]
      }
      DispatchQueue.main.async { if !r.isEmpty || self.langs.isEmpty { self.langs = r }; self.loading = false }
    }
  }

  /// Plays a sample sentence; pressing again (or another voice) stops the one that plays.
  func play(lang: String, voice: String) {
    let key = "\(lang)|\(voice)"
    let was = playing
    stop()
    if was == key { return }
    let p = Process(); p.executableURL = URL(fileURLWithPath: Store.shared.workerPython)
    p.arguments = ["-B", script, "play", lang, voice]; p.standardOutput = Pipe(); p.standardError = Pipe()
    p.terminationHandler = { [weak self] _ in DispatchQueue.main.async { if self?.playing == key { self?.playing = "" } } }
    if (try? p.run()) != nil { player = p; playing = key }
  }

  func stop() {
    // say/afplay are children of the python process: stop them first, then python
    if let p = player, p.isRunning {
      let k = Process(); k.executableURL = URL(fileURLWithPath: "/usr/bin/pkill"); k.arguments = ["-TERM", "-P", "\(p.processIdentifier)"]
      try? k.run(); k.waitUntilExit(); p.terminate()
    }
    player = nil; playing = ""
  }

  /// What Auto plays for a language and source ("mac" | "microsoft"); nil = this language gets no audio.
  func auto(_ lang: String, _ source: String) -> String? {
    guard let v = langs[lang] else { return nil }
    return source == "microsoft" ? v.auto_microsoft : v.auto_mac
  }
}

/// Short label for a voice in menus: "Anna · Premium · female", "Christoph · Germany · male".
func voiceLabel(_ v: MacVoice) -> String {
  let base = v.name.replacingOccurrences(of: " (Premium)", with: "").replacingOccurrences(of: " (Enhanced)", with: "")
  let q = ["premium": L("Premium"), "enhanced": L("Enhanced"), "compact": L("basic")][v.quality] ?? v.quality
  return "\(base) · \(q) · \(genderName(v.gender))"
}
func voiceLabel(_ v: MSVoice) -> String { "\(msShort(v.name)) · \(genderName(v.gender))" }
/// de-DE-ChristophNeural -> "Christoph (de-DE)"
func msShort(_ n: String) -> String {
  let p = n.split(separator: "-")
  guard p.count >= 3 else { return n }
  return "\(p[2...].joined(separator: "-").replacingOccurrences(of: "Neural", with: "")) (\(p[0])-\(p[1]))"
}
func genderName(_ g: String) -> String { ["male": L("male"), "female": L("female")][g] ?? "–" }
