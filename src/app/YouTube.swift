// YouTube.swift - a YouTube link as the source: recognise the link, read the video's facts with
// youtube_source.py info (title, duration, caption type; about 3-6 s), show them in the source box with the
// "Fix punctuation first" choice. The worker gets the link and --punctuate on|off.
import SwiftUI
import FoundationModels

struct YTInfo: Decodable, Equatable {
  let title: String; let duration: String; let seconds: Int?; let channel: String
  let lang: String; let supported: Bool; let captions: String   // manual | auto | none
}

private let ytPattern = try! NSRegularExpression(pattern:
  #"^\s*(https?://)?(www\.|m\.|music\.)?(youtube\.com/(watch\?\S*v=|shorts/|live/|embed/)|youtu\.be/)[\w-]{6,}\S*\s*$"#)

func youtubeLink(_ text: String) -> String? {
  guard text.count < 400 else { return nil }
  let r = NSRange(text.startIndex..., in: text)
  return ytPattern.firstMatch(in: text, range: r) == nil ? nil : text.trimmingCharacters(in: .whitespacesAndNewlines)
}

/// Apple Intelligence on this Mac for a language (punctuation without Claude or Groq).
func appleIntelligence(_ lang: String) -> Bool {
  let m = SystemLanguageModel.default
  guard case .available = m.availability else { return false }
  return m.supportsLocale(Locale(identifier: lang))
}

extension Model {
  /// Called by analyse(): starts reading the video's facts when the link changed.
  func checkYouTube(_ text: String) {
    let link = youtubeLink(text) ?? ""
    if link == ytURL { return }
    ytURL = link; yt = nil; ytError = ""; ytMissing = false
    guard !link.isEmpty else { ytLoading = false; return }
    ytLoading = true
    let py = store.workerPython
    let script = (store.workerScript as NSString).deletingLastPathComponent + "/youtube_source.py"
    DispatchQueue.global().async {
      let p = Process(); let o = Pipe(); p.standardOutput = o; p.standardError = Pipe()
      p.executableURL = URL(fileURLWithPath: py); p.arguments = [script, "info", link]
      var env = ProcessInfo.processInfo.environment
      env["PATH"] = "/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin"; env["PYTHONDONTWRITEBYTECODE"] = "1"
      p.environment = env
      var info: YTInfo?; var err = L("The video could not be read."); var missing = false
      if (try? p.run()) != nil {
        let d = o.fileHandleForReading.readDataToEndOfFile(); p.waitUntilExit()
        info = try? JSONDecoder().decode(YTInfo.self, from: d)
        if info == nil, let e = (try? JSONSerialization.jsonObject(with: d)) as? [String: Any], let s = e["error"] as? String {
          err = LF("The video could not be read: %@", String(s.suffix(160)))
          if e["missing"] as? String == "yt-dlp" { missing = true; err = L("YouTube links need yt-dlp, which is missing.") }
        }
      }
      DispatchQueue.main.async {
        guard self.ytURL == link else { return }            // the link changed meanwhile
        self.ytLoading = false; self.yt = info; self.ytError = info == nil ? err : ""; self.ytMissing = missing
        if let i = info { self.words = max(1, (i.seconds ?? 0) * 13 / 6); self.detected = i.supported ? i.lang : "" }
        self.syncTargets()
      }
    }
  }

  /// Who fixes the punctuation: the chosen engine if Claude or the API engine, else Apple Intelligence, else nobody.
  var punctuationEngine: String? {
    if engine == "claude" { return "Claude" }
    if let p = store.provider(engine), store.apiReady(for: p.id) { return p.name }
    if let i = yt, appleIntelligence(i.lang) { return "Apple Intelligence" }
    return nil
  }
}

struct YouTubeBox: View {
  @ObservedObject var m: Model
  var body: some View {
    VStack(alignment: .leading, spacing: 5) {
      if m.ytLoading {
        HStack(spacing: 6) { ProgressView().controlSize(.small); Text(L("Reading the video…")).foregroundStyle(.secondary) }
      } else if let i = m.yt {
        HStack(spacing: 6) {
          Image(systemName: "play.rectangle.fill").foregroundStyle(.red)
          Text(i.title).fontWeight(.medium).lineLimit(2)
          if !i.duration.isEmpty { Text("(\(i.duration))").foregroundStyle(.secondary) }
        }
        if !i.channel.isEmpty { Text(i.channel).font(.caption).foregroundStyle(.secondary) }
        if !i.supported {
          Warn(LF("The video is in %@; reading files work with German, Turkish, English, Spanish, Dutch and Arabic.", i.lang))
        } else {
          switch i.captions {
          case "none":
            Text(L("This video has no captions.")).font(.callout).foregroundStyle(.orange)
          case "manual":
            Text(LF("Captions: written by the uploader (%@)", langName(i.lang))).font(.callout).foregroundStyle(.secondary)
          default:
            Text(LF("Captions: automatic (%@)", langName(i.lang))).font(.callout).foregroundStyle(.secondary)
            if let e = m.punctuationEngine {
              Toggle(LF("Fix punctuation first (%@)", e), isOn: $m.punctuate)
                .help(L("Adds punctuation and capitals before translating; the words stay as spoken. Skipped when YouTube already punctuated the captions."))
            } else {
              Toggle(L("Fix punctuation first"), isOn: .constant(false)).disabled(true)
              Note(L("No model for punctuation; captions are used as they are."))
            }
          }
        }
      } else if !m.ytError.isEmpty {
        Text(m.ytError).font(.callout).foregroundStyle(.orange)
        if m.ytMissing, let info = Components.shared.info("yt-dlp") {
          Text(info.purpose).font(.callout).foregroundStyle(.secondary)
          HStack {
            ComponentButtons(info: info) { ok in if ok { let u = m.ytURL; m.ytURL = ""; m.checkYouTube(u) } }
            Button(L("Skip")) { Components.shared.skip("yt-dlp") }.help(L("YouTube links can't be used without it"))
          }
        }
      }
    }
    .frame(maxWidth: .infinity, alignment: .leading).padding(8)
    .background(RoundedRectangle(cornerRadius: 6).fill(.quaternary.opacity(0.5)))
  }
}
