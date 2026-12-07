// render_main.swift - draws the window off-screen into PNGs (verification over SSH, no screen recording permission).
// Usage: render <out dir> [en|de|tr]
import AppKit
import SwiftUI

let outDir = CommandLine.arguments.count > 1 ? CommandLine.arguments[1] : "/tmp"
let app = NSApplication.shared
app.setActivationPolicy(.prohibited)

func shot<V: View>(_ v: V, _ name: String, dark: Bool, size: NSSize = NSSize(width: 720, height: 640)) {
  let host = NSHostingView(rootView: v.background(Color(nsColor: .windowBackgroundColor)).environment(\.colorScheme, dark ? .dark : .light))
  let w = NSWindow(contentRect: NSRect(origin: .zero, size: size), styleMask: [.titled, .closable, .resizable], backing: .buffered, defer: false)
  w.appearance = NSAppearance(named: dark ? .darkAqua : .aqua)
  w.contentView = host
  w.orderFront(nil)
  RunLoop.main.run(until: Date(timeIntervalSinceNow: 1.2))
  host.layoutSubtreeIfNeeded(); w.displayIfNeeded()
  guard let rep = host.bitmapImageRepForCachingDisplay(in: host.bounds) else { return }
  host.cacheDisplay(in: host.bounds, to: rep)
  try? rep.representation(using: .png, properties: [:])?.write(to: URL(fileURLWithPath: "\(outDir)/\(name)-\(dark ? "dark" : "light").png"))
  w.orderOut(nil)
}

// Components: a fixed status (no python run, no first-launch window); every component found for the earlier shots
let comps = Components.shared; comps.frozen = true; comps.loaded = true
let found = ["pandoc": "/opt/homebrew/bin/pandoc", "poppler": "/opt/homebrew/bin/pdftotext", "yt-dlp": "/opt/homebrew/bin/yt-dlp",
             "edge-tts": "/opt/homebrew/lib/python3.14/site-packages/edge_tts", "node": "/opt/homebrew/bin/node",   // no home folder in screenshots
             "browser": "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "codex": "/opt/homebrew/bin/codex"]
// Engine status: fixed (no CLI or network call); Claude active, Codex needs a login
let es = EngineStatus.shared; es.frozen = true; es.cli = ["claude": ("active", "claude.ai"), "codex": ("login", "")]
comps.paths = found; comps.homebrew = "/opt/homebrew/bin/brew"; Store.shared.componentsShown = true
let m = Model()
m.kind = .text
m.typed = "Eine neue Sprache lernen\nWer eine neue Sprache lernt, braucht vor allem Geduld. Es hilft, jeden Tag ein wenig zu lesen; Dr. Weber empfiehlt kurze Texte über bekannte Themen."
m.analyse()
let w = Worker()
for dark in [false, true] { shot(MainView(m: m, w: w), "1-form", dark: dark) }
let keep = m.targets; m.manualLang = "tr"                  // chosen by hand: the button shows it, the note says "not used"
for dark in [false, true] { shot(MainView(m: m, w: w), "1b-form-manual-language", dark: dark) }
m.manualLang = "auto"; m.targets = keep
w.phase = .running; w.stage = "translate"; w.langOrder = m.targets
for (i, l) in m.targets.enumerated() { w.langs[l] = LangProgress(id: l, done: i == 0 ? 34 : 0, total: 120, engine: "groq") }
w.warnings = []
for dark in [false, true] { shot(MainView(m: m, w: w), "2-progress", dark: dark) }
w.phase = .done; w.resultHTML = NSHomeDirectory() + "/Downloads/Mein-Weg-in-die-IT/Mein-Weg-in-die-IT.html"
w.resultFolder = NSHomeDirectory() + "/Downloads/Mein-Weg-in-die-IT"; w.seconds = 41
w.warnings = [LF("%@: %d sentences stayed in the source language.", langName("tr"), 2)]
for dark in [false, true] { shot(MainView(m: m, w: w), "3-result", dark: dark) }
for dark in [false, true] { shot(SettingsView(), "4-settings", dark: dark, size: NSSize(width: 680, height: 560)) }
UserDefaults.standard.set("translation", forKey: "settingsTab")
Store.shared.apiPreset = "groq"; es.api = ("ok", "OK")
for dark in [false, true] { shot(SettingsView(), "5-settings-translation", dark: dark, size: NSSize(width: 680, height: 1200)) }
// A local provider (Ollama, no key) whose server is not running; Codex not installed, Claude over SSH
Store.shared.apiPreset = "ollama"; Store.shared.apiModels["ollama"] = "qwen3:8b"; Store.shared.claudeHost = "studio.local"
es.api = ("not_running", ""); es.cli = ["claude": ("active", "claude.ai"), "codex": ("missing", "")]
for dark in [false, true] { shot(SettingsView(), "5b-settings-translation-ollama", dark: dark, size: NSSize(width: 680, height: 1200)) }
Store.shared.apiPreset = "groq"; Store.shared.apiModels = [:]; Store.shared.claudeHost = ""
UserDefaults.standard.set("components", forKey: "settingsTab")
for dark in [false, true] { shot(SettingsView(), "5c-settings-components", dark: dark, size: NSSize(width: 680, height: 932)) }
// Audio: voice list from voice_catalog.py; main window with Spanish target and Mac voice (no high-quality Mac voice -> warning)
let vc = VoiceCatalog.shared; vc.load()
let until = Date(timeIntervalSinceNow: 30)
while vc.langs.isEmpty && Date() < until { RunLoop.main.run(until: Date(timeIntervalSinceNow: 0.2)) }
UserDefaults.standard.set("audio", forKey: "settingsTab")
for dark in [false, true] { shot(SettingsView(), "6-settings-audio", dark: dark, size: NSSize(width: 680, height: 820)) }
w.phase = .idle; m.targets = ["tr", "es"]; m.audio = "mac"; m.audioOff = ["es"]
for dark in [false, true] { shot(MainView(m: m, w: w), "7-form-mac-voice", dark: dark, size: NSSize(width: 720, height: 760)) }
// YouTube link: real video facts from youtube_source.py info (network), Apple engine -> Apple Intelligence
m.audio = "none"; m.targets = ["de"]; m.engine = "apple"; m.kind = .text; m.typed = "https://www.youtube.com/watch?v=GB_ZIlKsHSs"
let until2 = Date(timeIntervalSinceNow: 40)
while m.yt == nil && m.ytError.isEmpty && Date() < until2 { RunLoop.main.run(until: Date(timeIntervalSinceNow: 0.2)) }
for dark in [false, true] { shot(MainView(m: m, w: w), "8-form-youtube", dark: dark, size: NSSize(width: 720, height: 760)) }
w.phase = .running; w.stage = "punctuate"; w.punctDone = 5; w.punctTotal = 12; w.langOrder = ["de"]; w.langs = ["de": LangProgress(id: "de")]
for dark in [false, true] { shot(MainView(m: m, w: w), "9-progress-youtube", dark: dark, size: NSSize(width: 720, height: 560)) }
// Image source: a drawn Spanish page as a file, then the same image as the clipboard image (text read with bin/apple-text ocr)
let imgURL = FileManager.default.temporaryDirectory.appendingPathComponent("render-ocr-\(getpid()).png")
do {
  let im = NSImage(size: NSSize(width: 1200, height: 500)); im.lockFocus()
  NSColor.white.setFill(); NSRect(x: 0, y: 0, width: 1200, height: 500).fill()
  ("Cómo escribir una carta" as NSString).draw(at: NSPoint(x: 50, y: 400), withAttributes: [.font: NSFont.boldSystemFont(ofSize: 44)])
  ("La carta de presentación debe ser breve y clara.\nAl final, revisa la ortografía." as NSString).draw(in: NSRect(x: 50, y: 150, width: 1100, height: 200), withAttributes: [.font: NSFont.systemFont(ofSize: 30)])
  im.unlockFocus()
  try? NSBitmapImageRep(data: im.tiffRepresentation!)!.representation(using: .png, properties: [:])!.write(to: imgURL)
}
w.phase = .idle; m.typed = ""; m.ytURL = ""; m.yt = nil; m.engine = "groq"; m.manualLang = "auto"; m.targets = []
m.files = [imgURL, URL(fileURLWithPath: "/tmp/ornek.pdf")]; m.kind = .file
let until3 = Date(timeIntervalSinceNow: 30)
while m.sample.isEmpty && Date() < until3 { RunLoop.main.run(until: Date(timeIntervalSinceNow: 0.2)) }
for dark in [false, true] { shot(MainView(m: m, w: w), "10-form-image", dark: dark, size: NSSize(width: 720, height: 640)) }
m.kind = .clipboard                                  // earlier views read the real clipboard on this change
RunLoop.main.run(until: Date(timeIntervalSinceNow: 1))
m.clipImage = imgURL; m.clip = ""; m.analyse()   // then the clipboard image, without touching the user's clipboard
for dark in [false, true] { shot(MainView(m: m, w: w), "11-form-clipboard-image", dark: dark, size: NSSize(width: 720, height: 640)) }
try? FileManager.default.removeItem(at: imgURL)
// Components window: Poppler (and Homebrew) and the browser missing, edge-tts skipped
comps.paths = found.filter { !["poppler", "browser", "edge-tts"].contains($0.key) }; comps.homebrew = ""
Store.shared.skippedComponents = ["edge-tts"]
UserDefaults.standard.set("components", forKey: "settingsTab")
for dark in [false, true] { shot(SettingsView(), "12-settings-components", dark: dark, size: NSSize(width: 680, height: 900)) }
for dark in [false, true] { shot(ComponentsSheet {}, "15-first-launch-sheet", dark: dark, size: NSSize(width: 640, height: 720)) }
// Node.js missing: the audio choices are dimmed with a note
comps.paths = found.filter { $0.key != "node" }; Store.shared.skippedComponents = []
w.phase = .idle; m.files = []; m.kind = .text; m.typed = "Eine neue Sprache lernen. Wer eine neue Sprache lernt, braucht vor allem Geduld und jeden Tag ein wenig Zeit."
m.targets = ["tr"]; m.audio = "mac"; m.analyse()
for dark in [false, true] { shot(MainView(m: m, w: w), "13-form-audio-dimmed", dark: dark, size: NSSize(width: 720, height: 700)) }
// A job found Node.js missing: the question in the window
w.phase = .failed; w.missing = ["node"]; w.error = "Node.js is missing (needed for recorded audio). Open Bilingual Reader > Components."
for dark in [false, true] { shot(MainView(m: m, w: w), "14-missing-node", dark: dark, size: NSSize(width: 720, height: 420)) }
// RENDER_MEASURE=1: tall light shots for measuring how much height each view needs (window sizes)
if ProcessInfo.processInfo.environment["RENDER_MEASURE"] == "1" {
  comps.paths = found; Store.shared.skippedComponents = []
  w.phase = .idle; w.missing = []; m.kind = .text; m.files = []
  m.typed = "Eine neue Sprache lernen\nWer eine neue Sprache lernt, braucht vor allem Geduld. Es hilft, jeden Tag ein wenig zu lesen; Dr. Weber empfiehlt kurze Texte über bekannte Themen."
  m.targets = ["tr"]; m.audio = "none"; m.engine = "openai"; m.analyse()
  shot(MainView(m: m, w: w), "m-form", dark: false, size: NSSize(width: 720, height: 1400))
  m.targets = ["tr", "es"]; m.audio = "mac"; m.audioOff = []
  shot(MainView(m: m, w: w), "m-form-audio", dark: false, size: NSSize(width: 720, height: 1400))
  for t in ["general", "translation", "audio", "components", "advanced"] {
    UserDefaults.standard.set(t, forKey: "settingsTab")
    shot(SettingsView(), "m-settings-\(t)", dark: false, size: NSSize(width: 680, height: 1600))
  }
}
// The job list (floating panel): ready, failed, running, stopping (a window job) and queued rows; then right after two
// quick presses: starting and queued (2nd)
let rq = JobQueue(); rq.launch = { _ in }; rq.halt = { _ in }
func rjob(_ label: String) -> Job { let j = rq.add(label: label, command: { nil }); rq.pump(); return j }
let r1 = rjob("lebenslauf.pdf"); r1.worker.resultHTML = NSHomeDirectory() + "/Downloads/lebenslauf/lebenslauf.html"; rq.progressed(r1); rq.ended(r1, .done)
let r2 = rjob("vertrag.docx"); r2.worker.error = "pandoc is missing (needed for .docx files). Open Bilingual Reader > Components."; rq.ended(r2, .failed)
let r3 = rjob("Mitarbeiter gesucht für unser Team in Jena …")
r3.worker.phase = .running; r3.worker.steps = ["read", "language", "split", "translate"]; r3.worker.stage = "translate"
r3.worker.langOrder = ["tr"]; r3.worker.langs = ["tr": LangProgress(id: "tr", done: 12, total: 40, engine: "groq")]; rq.progressed(r3)
let r4 = rq.addWindow(worker: Worker(), label: "Die Bahn kommt später als geplant …"); rq.stop(r4)
_ = rjob("Neue Regeln für das Deutschlandticket ab Januar …"); _ = rjob("Mitarbeiter gesucht für unser Team in Jena …")
for dark in [false, true] { shot(JobPanelView(q: rq, close: {}), "16-panel-list", dark: dark, size: NSSize(width: 400, height: 520)) }
let pq = JobQueue(); pq.launch = { _ in }
_ = pq.add(label: "Eine neue Sprache lernen. Wer eine …", command: { nil }); pq.pump(); _ = pq.add(label: "Stop test from TextEdit. A short …", command: { nil })
for dark in [false, true] { shot(JobPanelView(q: pq, close: {}), "17-panel-two-presses", dark: dark, size: NSSize(width: 400, height: 190)) }
// "Use these settings for the shortcuts" pressed: the saved line under the button
w.phase = .idle; m.kind = .text; m.files = []; m.typed = "Eine neue Sprache lernen. Wer eine neue Sprache lernt, braucht vor allem Geduld."
m.targets = ["tr"]; m.audio = "none"; m.engine = "openai"; m.analyse(); m.useForShortcuts()
for dark in [false, true] { shot(MainView(m: m, w: w), "19-form-defaults-saved", dark: dark, size: NSSize(width: 720, height: 760)) }
// The menu-bar icon as macOS tints it: a template image on a light and a dark menu-bar strip, and 4× enlarged
if let icon = NSImage(named: "MenuBarIcon") {
  icon.isTemplate = true
  struct Strip: View {
    let icon: NSImage
    var body: some View {
      VStack(spacing: 0) {
        ForEach([false, true], id: \.self) { dark in
          HStack(spacing: 14) {
            ForEach(["wifi", "battery.100percent"], id: \.self) { Image(systemName: $0) }
            Image(nsImage: icon).renderingMode(.template)
            ForEach(["magnifyingglass", "switch.2"], id: \.self) { Image(systemName: $0) }
            Text("Mon 7. Dec 16:10")
          }
          .foregroundStyle(dark ? Color.white : Color.black).padding(.horizontal, 12).frame(height: 24)
          .frame(maxWidth: .infinity, alignment: .leading).background(dark ? Color(white: 0.13) : Color(white: 0.96))
        }
        HStack(spacing: 12) {
          Image(nsImage: icon).renderingMode(.template).resizable().frame(width: 72, height: 72).foregroundStyle(.black).padding(4).background(.white)
          Image(nsImage: icon).renderingMode(.template).resizable().frame(width: 72, height: 72).foregroundStyle(.white).padding(4).background(.black)
        }.padding(12)
      }
    }
  }
  shot(Strip(icon: icon), "20-menu-bar-icon", dark: false, size: NSSize(width: 320, height: 150))
}
UserDefaults.standard.set("general", forKey: "settingsTab")
print("ok \(outDir)")
exit(0)
