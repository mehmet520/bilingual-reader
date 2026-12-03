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

let m = Model()
m.kind = .text
m.typed = "Mein Weg in die IT: ein Rückblick\nNach zwanzig Jahren als Lehrer habe ich 2024 eine Umschulung zum Fachinformatiker begonnen. Dr. Müller hat mich am 3. Oktober beraten."
m.analyse()
let w = Worker()
for dark in [false, true] { shot(MainView(m: m, w: w), "1-form", dark: dark) }
w.phase = .running; w.stage = "translate"; w.langOrder = m.targets
for (i, l) in m.targets.enumerated() { w.langs[l] = LangProgress(id: l, done: i == 0 ? 34 : 0, total: 120, engine: "groq") }
w.warnings = []
for dark in [false, true] { shot(MainView(m: m, w: w), "2-progress", dark: dark) }
w.phase = .done; w.resultHTML = NSHomeDirectory() + "/Downloads/Mein-Weg-in-die-IT/Mein-Weg-in-die-IT.html"
w.resultFolder = NSHomeDirectory() + "/Downloads/Mein-Weg-in-die-IT"; w.seconds = 41
w.warnings = [LF("%@: %d sentences stayed in the source language.", langName("tr"), 2)]
Store.shared.openAfter = "none"
for dark in [false, true] { shot(MainView(m: m, w: w), "3-result", dark: dark) }
for dark in [false, true] { shot(SettingsView(), "4-settings", dark: dark, size: NSSize(width: 560, height: 560)) }
UserDefaults.standard.set("translation", forKey: "settingsTab")
for dark in [false, true] { shot(SettingsView(), "5-settings-translation", dark: dark, size: NSSize(width: 560, height: 900)) }
// Audio: voice list from voice_catalog.py; main window with Spanish target and Mac voice (no high-quality Mac voice -> warning)
let vc = VoiceCatalog.shared; vc.load()
let until = Date(timeIntervalSinceNow: 30)
while vc.langs.isEmpty && Date() < until { RunLoop.main.run(until: Date(timeIntervalSinceNow: 0.2)) }
UserDefaults.standard.set("audio", forKey: "settingsTab")
for dark in [false, true] { shot(SettingsView(), "6-settings-audio", dark: dark, size: NSSize(width: 680, height: 820)) }
w.phase = .idle; m.targets = ["tr", "es"]; m.audio = "mac"; m.audioOff = ["es"]
for dark in [false, true] { shot(MainView(m: m, w: w), "7-form-mac-voice", dark: dark, size: NSSize(width: 720, height: 760)) }
// YouTube link (ONERI-25 B): real video facts from youtube_source.py info (network), Apple engine -> Apple Intelligence
m.audio = "none"; m.targets = ["de"]; m.engine = "apple"; m.kind = .text; m.typed = "https://www.youtube.com/watch?v=GB_ZIlKsHSs"
let until2 = Date(timeIntervalSinceNow: 40)
while m.yt == nil && m.ytError.isEmpty && Date() < until2 { RunLoop.main.run(until: Date(timeIntervalSinceNow: 0.2)) }
for dark in [false, true] { shot(MainView(m: m, w: w), "8-form-youtube", dark: dark, size: NSSize(width: 720, height: 760)) }
w.phase = .running; w.stage = "punctuate"; w.punctDone = 5; w.punctTotal = 12; w.langOrder = ["de"]; w.langs = ["de": LangProgress(id: "de")]
for dark in [false, true] { shot(MainView(m: m, w: w), "9-progress-youtube", dark: dark, size: NSSize(width: 720, height: 560)) }
UserDefaults.standard.set("general", forKey: "settingsTab")
print("ok \(outDir)")
exit(0)
