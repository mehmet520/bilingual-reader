// AudioChoice.swift - the form's recorded audio: which languages, and Mac voices that are missing or basic.
import SwiftUI

/// Which languages get recorded audio. A language without it is read by the browser's own voice.
struct AudioLangs: View {
  @ObservedObject var m: Model
  var body: some View {
    VStack(alignment: .leading, spacing: 4) {
      HStack(spacing: 6) {
        Text(L("Record audio for:")).font(.callout).foregroundStyle(Color.subtle)
        ForEach(m.jobLangs, id: \.self) { l in
          let on = m.audioLangs.contains(l)
          Button { if m.jobLangs.count > 1 { m.toggleAudio(l) } } label: {
            HStack(spacing: 3) {
              if on && m.store.showMarks { Image(systemName: "checkmark").font(.caption2.weight(.bold)) }
              Text(l.uppercased()).font(.caption.weight(.semibold))
            }
              .padding(.horizontal, 8).padding(.vertical, 3)
              .background(RoundedRectangle(cornerRadius: 6).fill(on ? Color.chipFill : Color.clear))
              .overlay(RoundedRectangle(cornerRadius: 6).stroke(Color.chipBorder, lineWidth: 1.5))
              .foregroundStyle(on ? Color.white : Color.primary)
          }
          .buttonStyle(.plain)
          .accessibilityAddTraits(on ? .isSelected : [])
          .help(m.jobLangs.count > 1 ? LF("Records %@ audio into the file; without it the browser's voice reads it, but not while the screen is locked", langName(l))
                : LF("Records %@ audio into the file (the only language of this file); choose None above for no audio", langName(l)))
        }
      }
      if m.audioLangs.isEmpty { Banner(.warn, L("No language chosen: no audio is recorded.")).font(.callout) }
    }
  }
}

/// Mac voice chosen: one warning per language that gets no audio or only a basic voice. Information only, the choice stays.
struct MacVoiceWarning: View {
  @ObservedObject var m: Model
  @ObservedObject var c = VoiceCatalog.shared
  var body: some View {
    let ps = m.macVoiceProblems(c)
    if !ps.isEmpty {
      VStack(alignment: .leading, spacing: 4) {
        ForEach(ps, id: \.lang) { p in
          Banner(.warn, p.chosen == nil ? LF("%@: no high-quality Mac voice; this language gets no audio.", langName(p.lang))
                                        : LF("%@: %@ is a basic voice and sounds mechanical.", langName(p.lang), p.chosen!)).font(.callout)
        }
        HStack(spacing: 12) {
          Button(L("Download a Better Voice…")) { openVoiceDownload() }
            .help(L("Opens System Settings > Accessibility > Read and Speak"))
          Button(L("Use Microsoft Voice")) { m.audio = "microsoft" }.help(L("The text is sent to Microsoft to create the audio"))
        }.controlSize(.small)
        Text(voiceDownloadPath(ps.map { $0.lang })).font(.caption).foregroundStyle(Color.subtle).textSelection(.enabled)
      }
    }
  }
}

/// Where to click after the page opens; names as System Settings shows them (English macOS).
func voiceDownloadPath(_ langs: [String]) -> String {
  let names = langs.map { Locale(identifier: "en").localizedString(forLanguageCode: $0) ?? $0 }.joined(separator: " / ")
  return LF("In System Settings: Read and Speak > System voice > ⓘ > %@ > a Premium or Enhanced voice", names)
}

func openVoiceDownload() {
  NSWorkspace.shared.open(URL(string: "x-apple.systempreferences:com.apple.preference.universalaccess?SpokenContent")!)
}
