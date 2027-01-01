// render_main.swift - draws the window off-screen into PNGs (verification over SSH, no screen recording permission).
// Usage: render <out dir> [en|de|tr]
import AppKit
import SwiftUI

let outDir = CommandLine.arguments.count > 1 ? CommandLine.arguments[1] : "/tmp"
let app = NSApplication.shared
app.setActivationPolicy(.prohibited)

// RENDER_ONLY=13-,21-settings-general: only the shots whose names start with one of these (a changed screen)
let only = (ProcessInfo.processInfo.environment["RENDER_ONLY"] ?? "").split(separator: ",").map(String.init)
func shot<V: View>(_ v: V, _ name: String, dark: Bool, size: NSSize = NSSize(width: 720, height: 640)) {
  if !only.isEmpty && !only.contains(where: { name.hasPrefix($0) }) { return }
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
             "browser": "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "claude": "/opt/homebrew/bin/claude", "codex": "/opt/homebrew/bin/codex"]
// Engine status: fixed (no CLI or network call); Claude active, Codex needs a login
let es = EngineStatus.shared; es.frozen = true; es.cli = ["claude": ("active", "claude.ai"), "codex": ("login", "")]
comps.paths = found; comps.homebrew = "/opt/homebrew/bin/brew"; Store.shared.componentsShown = true
// Level Lists: CEFR-J built in, the Oxford and Goethe lists not fetched yet (the publishers' pages for Open Page…)
var levelSources: [[String: Any]] = [
  ["id": "cefrj", "lang": "en", "name": "CEFR-J Wordlist", "version": "1.6", "levels": ["A1", "A2", "B1", "B2"], "ships": true, "installed": true, "size": 123619],
  ["id": "oxford", "lang": "en", "name": "The Oxford 3000 and 5000", "levels": ["A1", "A2", "B1", "B2", "C1"], "ships": false, "installed": false,
   "page": "https://www.oxfordlearnersdictionaries.com/wordlists/oxford3000-5000"],
  ["id": "goethe", "lang": "de", "name": "Goethe-Zertifikat Wortlisten", "levels": ["A1", "A2", "B1"], "ships": false, "installed": false,
   "page": "https://www.goethe.de/de/spr/kup/prf/prf.html"]]
comps.levels = ["dir": "/Users/sample/Library/Application Support/word-meanings/levels", "poppler": true, "sources": levelSources]
Keychain.fixed = ["bilingual-reader-groq", "bilingual-reader-gemini"]      // the entries that are there; the Keychain is not asked
let m = Model()
m.kind = .text
m.typed = "Eine neue Sprache lernen\nWer eine neue Sprache lernt, braucht vor allem Geduld. Es hilft, jeden Tag ein wenig zu lesen; Dr. Weber empfiehlt kurze Texte über bekannte Themen."
m.analyse()
let w = Worker()
for dark in [false, true] { shot(MainView(m: m, w: w), "1-form", dark: dark) }
Store.shared.wordMeanings = true                           // Settings > Words on: the window's Word Meanings row
for dark in [false, true] { shot(MainView(m: m, w: w), "1w-form-word-meanings", dark: dark) }
Store.shared.wordMeanings = false
let keep = m.targets; m.manualLang = "tr"                  // chosen by hand: the button shows it, the note says "not used"
for dark in [false, true] { shot(MainView(m: m, w: w), "1b-form-manual-language", dark: dark) }
m.manualLang = "auto"; m.targets = keep
w.phase = .running; w.stage = "translate"; w.langOrder = m.targets
for (i, l) in m.targets.enumerated() { w.langs[l] = LangProgress(id: l, done: i == 0 ? 34 : 0, total: 120, engine: "groq") }
w.warnings = []
for dark in [false, true] { shot(MainView(m: m, w: w), "2-progress", dark: dark) }
// ÖNERİ-275: a provider's limit: Continue with the next engines, or Wait
w.waiting = LF("%@ limit: waiting %d s", "Groq", 40); w.waitNext = [Worker.WaitEngine(name: "codex", label: "Codex"), Worker.WaitEngine(name: "apple", label: "Apple")]
for dark in [false, true] { shot(MainView(m: m, w: w), "2b-progress-limit-wait", dark: dark) }
w.waiting = ""; w.waitNext = []
w.phase = .done; w.resultHTML = NSHomeDirectory() + "/Downloads/Mein-Weg-in-die-IT/Mein-Weg-in-die-IT.html"
w.resultFolder = NSHomeDirectory() + "/Downloads/Mein-Weg-in-die-IT"; w.seconds = 41
w.warnings = [LF("%@: %d sentences stayed in the source language.", langName("tr"), 2)]
for dark in [false, true] { shot(MainView(m: m, w: w), "3-result", dark: dark) }
for dark in [false, true] { shot(SettingsView(), "4-settings", dark: dark, size: NSSize(width: 680, height: 560)) }
UserDefaults.standard.set("translation", forKey: "settingsTab")
Store.shared.apiPreset = "groq"; es.api = ("ok", "OK")
for dark in [false, true] { shot(SettingsView(), "5-settings-translation", dark: dark, size: NSSize(width: 680, height: 1200)) }
// the ⓘ information boxes (ui-template.md 10.8), each as its popover shows it
for dark in [false, true] { shot(EngineHelp(m: m), "41-info-engine-order", dark: dark, size: NSSize(width: 400, height: 220)) }
for dark in [false, true] { shot(APIProviderInfo.content, "42-info-api-providers", dark: dark, size: NSSize(width: 400, height: 180)) }
for dark in [false, true] { shot(WordsInfo.content, "43-info-word-meanings", dark: dark, size: NSSize(width: 400, height: 640)) }
UserDefaults.standard.set("words", forKey: "settingsTab")
Store.shared.wordMeanings = true
for dark in [false, true] { shot(SettingsView(), "5e-settings-words", dark: dark, size: NSSize(width: 680, height: 600)) }
UserDefaults.standard.set("translation", forKey: "settingsTab")
// A local provider (Ollama, no key) whose server is not running; Codex not installed, Claude over SSH
Store.shared.apiPreset = "ollama"; Store.shared.apiModels["ollama"] = "qwen3:8b"; Store.shared.claudeHost = "studio.local"
es.api = ("not_running", ""); es.cli = ["claude": ("active", "claude.ai"), "codex": ("missing", "")]
for dark in [false, true] { shot(SettingsView(), "5b-settings-translation-ollama", dark: dark, size: NSSize(width: 680, height: 1200)) }
Store.shared.apiPreset = "groq"; Store.shared.apiModels = [:]; Store.shared.claudeHost = ""
// Reading Page: the palette list (ÖNERİ-290) with Pastel selected; two of its twelve colours switched off (ÖNERİ-273: faded, "Off", kept in place)
let keepPalettes = Store.shared.palettes
Store.shared.selectPalette("pastel"); Store.shared.pageColors.off = [2, 6]
UserDefaults.standard.set("readingPage", forKey: "settingsTab")
for dark in [false, true] { shot(SettingsView(), "5d-settings-reading-page", dark: dark, size: NSSize(width: 680, height: 1180)) }
Store.shared.palettes = keepPalettes; Store.shared.selectPalette(Palette.originalID)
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
// Audio languages: a saved choice with every language off (left from an earlier job) does not silence this one: chips on, no warning
m.audio = "microsoft"; m.targets = ["tr"]; m.audioOff = ["tr", "de", "es"]
for dark in [false, true] { shot(MainView(m: m, w: w), "7b-form-audio-langs", dark: dark, size: NSSize(width: 720, height: 760)) }
// Source only (12.12.2026): the source language is recorded, its one chip shown selected
m.targets = []
for dark in [false, true] { shot(MainView(m: m, w: w), "7c-form-audio-source-only", dark: dark, size: NSSize(width: 720, height: 760)) }
m.targets = ["tr"]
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
// macOS's text recognition: the preview's image takes longer than 10 s, then it could not be read; the job waits; what was left out of the reading file
do {
  let rm = Model(), jw = Worker(), letter = URL(fileURLWithPath: "/Users/sample/Documents/Brief der Hausverwaltung.png")
  rm.manualLang = "auto"; rm.targets = ["en"]; rm.store.defaults.targets = []
  func reading(_ on: Bool, _ slow: Bool) { if on { rm.ocrBusy.insert(letter.path) } else { rm.ocrBusy.removeAll() }; rm.ocrSlow = slow ? [letter.path] : [] }
  func views(_ name: String) {
    rm.kind = .file; rm.files = [letter]; rm.analyse()
    for dark in [false, true] { shot(MainView(m: rm, w: jw), "34-\(name)-file", dark: dark, size: NSSize(width: 720, height: 640)) }
    rm.kind = .clipboard; RunLoop.main.run(until: Date(timeIntervalSinceNow: 0.5)); rm.clipImage = letter; rm.clip = ""; rm.analyse()
    for dark in [false, true] { shot(MainView(m: rm, w: jw), "34-\(name)-clipboard", dark: dark, size: NSSize(width: 720, height: 640)) }
  }
  reading(true, true); views("preview-wait")
  reading(false, false); rm.ocrUnread.insert(letter.path); views("preview-unread")
  rm.kind = .file; rm.files = [URL(fileURLWithPath: "/Users/sample/Documents/Mietvertrag gescannt.pdf")]; rm.targets = ["en"]; rm.audio = "none"
  jw.phase = .running; jw.source = "Mietvertrag gescannt.pdf"; jw.stage = "split"; jw.step = "read"; jw.steps = ["read"]; jw.langOrder = ["en"]; jw.langs = ["en": LangProgress(id: "en")]
  jw.waiting = L("macOS is preparing its text recognition; this can take a few minutes.")
  for dark in [false, true] { shot(MainView(m: rm, w: jw), "35-job-wait", dark: dark, size: NSSize(width: 720, height: 460)) }
  let wq = JobQueue(); wq.launch = { _ in }
  let wj = wq.add(label: "Mietvertrag gescannt.pdf", command: { nil }); wq.pump()
  wj.worker.phase = .running; wj.worker.steps = ["read"]; wj.worker.stage = "split"; wj.worker.waiting = jw.waiting; wq.progressed(wj)
  for dark in [false, true] { shot(JobPanelView(q: wq, close: {}), "36-panel-wait", dark: dark, size: NSSize(width: 400, height: 190)) }
  jw.waiting = ""; jw.phase = .done; jw.seconds = 74; jw.resultFolder = "/Users/sample/Documents"; jw.resultHTML = "/Users/sample/Documents/Mietvertrag gescannt.html"
  jw.warnings = [LF("Missing from the reading file: page %@. macOS text recognition gave no answer; make the file again in a few minutes.", "2, 5"),
                 LF("Some lines may be missing (page %@). Compare the reading file with the original.", "3"),
                 LF("The text in the pictures of page %@ could not be read; the page's own text is complete.", "7")]
  for dark in [false, true] { shot(MainView(m: rm, w: jw), "37-result-gaps", dark: dark, size: NSSize(width: 720, height: 460)) }
}
// Components window: Poppler (and Homebrew) and the browser missing, edge-tts skipped
comps.paths = found.filter { !["poppler", "browser", "edge-tts"].contains($0.key) }; comps.homebrew = ""
Store.shared.skippedComponents = ["edge-tts"]
UserDefaults.standard.set("components", forKey: "settingsTab")
for dark in [false, true] { shot(SettingsView(), "12-settings-components", dark: dark, size: NSSize(width: 680, height: 900)) }
for dark in [false, true] { shot(FirstLaunchSheet {}, "15-first-launch-sheet", dark: dark, size: NSSize(width: 560, height: 520)) }
// Node.js missing: the audio choices are dimmed with a note
comps.paths = found.filter { $0.key != "node" }; Store.shared.skippedComponents = []
w.phase = .idle; m.files = []; m.kind = .text; m.typed = "Eine neue Sprache lernen. Wer eine neue Sprache lernt, braucht vor allem Geduld und jeden Tag ein wenig Zeit."
m.targets = ["tr"]; m.audio = "mac"; m.analyse()
for dark in [false, true] { shot(MainView(m: m, w: w), "13-form-audio-dimmed", dark: dark, size: NSSize(width: 720, height: 700)) }
// A job found Node.js missing: the question in the window
w.phase = .failed; w.missing = ["node"]; w.error = "Node.js is missing (needed for recorded audio). Open Bilingual Reader > Components."
for dark in [false, true] { shot(MainView(m: m, w: w), "14-missing-node", dark: dark, size: NSSize(width: 720, height: 420)) }
// A web page link without trafilatura: Install, or Skip (the job ends; a web page can't be read without it)
comps.paths = found.filter { $0.key != "trafilatura" }
w.missing = ["trafilatura"]; w.error = "trafilatura is missing (needed for web pages). Install it in Settings > Components."
for dark in [false, true] { shot(MainView(m: m, w: w), "14b-missing-trafilatura", dark: dark, size: NSSize(width: 720, height: 420)) }
// ⌃⌥⌘R in an app with nothing selected: the line under Source
w.phase = .idle; w.missing = []; w.error = ""
let nm = Model(); nm.kind = .text; nm.typed = ""; nm.analyse(); nm.selectionNote = LF("Nothing was selected in %@.", "Notes")
for dark in [false, true] { shot(MainView(m: nm, w: w), "14c-form-nothing-selected", dark: dark, size: NSSize(width: 720, height: 560)) }
// Settings: every tab's content at the height SettingsWindowSizer measures for it (the window gets this plus its title bar and tabs)
comps.paths = found; Store.shared.skippedComponents = []
Store.shared.languages = ["en", "de", "tr", "fr", "es", "ru", "fa"]
// the shortcuts as the installed app sees them (the renderer has another bundle id: it would see the app's own entries as others)
ShortcutsBox.frozen = [ShortcutState(id: "makeReadingFile", title: "A reading file from the files selected in Finder", key: "^~$r", on: true, viaHotkey: false, others: []),
                       ShortcutState(id: "makeReadingFileFromSelection", title: "A reading file from the selected text", key: "^~$t", on: true, viaHotkey: true, others: []),
                       ShortcutState(id: "openBilingualReader", title: "Opens this window", key: "@~^r", on: true, viaHotkey: false, others: [])]
for t in ["general", "languages", "translation", "words", "audio", "readingPage", "shortcuts", "components", "advanced"] {
  UserDefaults.standard.set(t, forKey: "settingsTab")
  let h = SettingsWindowSizer.contentHeight(t, width: 680)
  for dark in [false, true] { shot(SettingsView.content(t), "21-settings-\(t)", dark: dark, size: NSSize(width: 680, height: h)) }
}
// Claude Code: missing (Install), then just installed from here and not signed in yet (the row names the command)
let cliBefore = es.cli
comps.paths["claude"] = nil; es.cli["claude"] = ("missing", "")
for dark in [false, true] { shot(SettingsView.content("components"), "31-components-claude-missing", dark: dark, size: NSSize(width: 680, height: 820)) }
for dark in [false, true] { shot(SettingsView.content("translation"), "31b-translation-claude-missing", dark: dark, size: NSSize(width: 680, height: SettingsWindowSizer.contentHeight("translation", width: 680))) }
comps.paths["claude"] = "/Users/sample/.local/bin/claude"; comps.versions = ["claude": "2.1.345"]; comps.lastID = "claude"
es.cli["claude"] = ("login", ""); es.loginCommand["claude"] = "~/.local/bin/claude"
for dark in [false, true] { shot(SettingsView.content("components"), "32-components-claude-login", dark: dark, size: NSSize(width: 680, height: 820)) }
for dark in [false, true] { shot(SettingsView.content("translation"), "32b-translation-claude-login", dark: dark, size: NSSize(width: 680, height: SettingsWindowSizer.contentHeight("translation", width: 680))) }
es.cli = cliBefore; es.loginCommand = [:]; comps.paths = found; comps.versions = [:]; comps.lastID = ""
// Components with versions; pandoc is the app's own copy and a newer release exists (Check for Updates)
comps.versions = ["pandoc": "3.1.2", "poppler": "26.12.0", "yt-dlp": "2026.12.06", "edge-tts": "7.3.1", "node": "24.22.3", "browser": "158.0.4370.61", "claude": "2.1.345", "codex": "0.174.0"]
comps.paths["pandoc"] = NSHomeDirectory() + "/Library/Application Support/io.github.mehmet520.bilingual-reader/tools/pandoc/bin/pandoc"
comps.appCopies = ["pandoc"]; comps.latest = ["pandoc": "3.15"]
// the shortcuts: one on, one off (Turn On), one whose key another service has too
ShortcutsBox.frozen = [ShortcutState(id: "makeReadingFile", title: "A reading file from the files selected in Finder", key: "^~$r", on: true, viaHotkey: false, others: []),
                       ShortcutState(id: "makeReadingFileFromSelection", title: "A reading file from the selected text", key: "^~$t", on: false, viaHotkey: false, others: []),
                       ShortcutState(id: "openBilingualReader", title: "Opens this window", key: "@~^r", on: true, viaHotkey: false, others: ["Make Note from Selection"])]
for dark in [false, true] { shot(SettingsView.content("components"), "22-components-update", dark: dark, size: NSSize(width: 680, height: SettingsWindowSizer.contentHeight("components", width: 680))) }
// Level Lists fetched (Download): found with their size and folder, Remove
levelSources[1]["installed"] = true; levelSources[1]["size"] = 75340; levelSources[2]["installed"] = true; levelSources[2]["size"] = 98213
comps.levels["sources"] = levelSources
for dark in [false, true] { shot(SettingsView.content("components"), "33-components-level-lists", dark: dark, size: NSSize(width: 680, height: SettingsWindowSizer.contentHeight("components", width: 680))) }
levelSources[1]["installed"] = false; levelSources[2]["installed"] = false; comps.levels["sources"] = levelSources
comps.appCopies = []; comps.latest = [:]; ShortcutsBox.frozen = nil
// Translation settings, Gemini: the Model picker filled from the provider's list; Test named a model the server lacks
let rst = EngineStatus.shared, rs = Store.shared, oldPreset = rs.apiPreset
rs.apiPreset = "gemini"
rst.models["gemini|" + rs.apiURL] = ["gemini-2.5-flash-image", "gemini-3.5-flash", "gemini-3.5-flash-lite", "gemini-3.6-flash", "gemini-3.7-flash", "gemini-flash-latest", "gemma-3-27b-it"]
rst.api = ("ok", "gemini-3.6-flash 21.4 s, gemini-3.5-flash-lite 18.7 s")
rst.apiRows = [APITestRow(model: "gemini-3.5-flash-lite", seconds: 18.7), APITestRow(model: "gemini-3.6-flash", seconds: 21.4),
               APITestRow(model: "gemini-3.7-flash", error: "limit"), APITestRow(model: "gemini-flash-latest", error: "timeout")]
rs.apiModels["gemini"] = nil
for dark in [false, true] { shot(SettingsView.content("translation"), "23-settings-model-picker", dark: dark, size: NSSize(width: 680, height: SettingsWindowSizer.contentHeight("translation", width: 680))) }
rs.apiModels["gemini"] = nil; rs.apiPreset = oldPreset; rst.api = ("", ""); rst.apiRows = []
// The main window with recent reading files (two pages that exist)
let rdir = FileManager.default.temporaryDirectory.appendingPathComponent("render-recent")
try? FileManager.default.createDirectory(at: rdir, withIntermediateDirectories: true)
for (n, title) in [("a", "Eine neue Sprache lernen"), ("b", "Mitarbeiter gesucht für unser Team in Jena")] {
  try? "<html><head><title>\(title)</title>".write(toFile: rdir.path + "/\(n).html", atomically: true, encoding: .utf8)
}
Store.shared.recentFiles = [RecentFile(html: rdir.path + "/a.html", title: "Eine neue Sprache lernen", langs: ["de", "tr", "en"], date: Date()),
                            RecentFile(html: rdir.path + "/b.html", title: "Mitarbeiter gesucht für unser Team in Jena", langs: ["de", "fr"], date: Date(timeIntervalSinceNow: -3 * 86400))]
w.phase = .idle; m.kind = .text; m.files = []; m.typed = "Eine neue Sprache lernen. Wer eine neue Sprache lernt, braucht vor allem Geduld."
m.targets = ["tr", "fr"]; m.audio = "none"; m.analyse()
for dark in [false, true] { shot(MainView(m: m, w: w), "24-form-languages-recent", dark: dark, size: NSSize(width: 720, height: 900)) }
Store.shared.recentFiles = []; Store.shared.languages = ["en", "de", "tr"]
// The progress with the source, the time so far and a provider's limit; the error screen with Try Again
w.phase = .running; w.source = "Mitarbeiter gesucht für unser Team in Jena …"; w.startedAt = Date(timeIntervalSinceNow: -83)
w.stage = "translate"; w.langOrder = ["tr"]; w.langs = ["tr": LangProgress(id: "tr", done: 20, total: 40, engine: "Groq")]
w.waiting = "Groq limit: waiting 40 s"; m.targets = ["tr"]
for dark in [false, true] { shot(MainView(m: m, w: w), "25-progress-waiting", dark: dark, size: NSSize(width: 720, height: 520)) }
w.waiting = ""; w.phase = .failed; w.missing = []; w.warnings = []; w.errorCode = "no_engine"
w.error = "No engine could translate the text (German → Turkish).\nGroq: its limit is reached.\nTry again in a few minutes, or set up another engine in Settings > Translation."
for dark in [false, true] { shot(MainView(m: m, w: w), "26-error-try-again", dark: dark, size: NSSize(width: 720, height: 420)) }
w.phase = .idle; w.warnings = []; w.error = ""; w.errorCode = ""
// A reading file given again: its languages, Edit Text…
// (RENDER_READING_FILE=<page.html>: a real reading file instead; its settings show as the window takes them)
let rfp = ProcessInfo.processInfo.environment["RENDER_READING_FILE"].map { URL(fileURLWithPath: $0) } ?? rdir.appendingPathComponent("eine-neue-sprache.html")
if ProcessInfo.processInfo.environment["RENDER_READING_FILE"] == nil {
  try? "<html><body><article class=\"item\"><h3>x</h3><div class=\"v\" data-v=\"de\">a</div><div class=\"v\" data-v=\"tr\">b</div></article><script type=\"application/json\" id=\"audmap\">{\"de\": {\"voice\": \"de-DE-ChristophNeural\", \"t\": {}}}</script></body></html>".write(to: rfp, atomically: true, encoding: .utf8)
}
w.phase = .idle; m.targets = ["en"]; m.audio = "none"; m.kind = .file; m.files = [rfp]   // en and no audio from before: the file's own settings replace them
for dark in [false, true] { shot(MainView(m: m, w: w), "27-form-reading-file", dark: dark, size: NSSize(width: 720, height: 760)) }
m.audio = "none"   // None chosen for a file with recorded audio: the warning that the new version has none
for dark in [false, true] { shot(MainView(m: m, w: w), "27b-form-reading-file-no-audio", dark: dark, size: NSSize(width: 720, height: 760)) }
// Edit Text… in the app: the source language's text, the translations locked
let ed = rdir.appendingPathComponent("edit"); try? FileManager.default.createDirectory(at: ed, withIntermediateDirectories: true)
try? "# Eine neue Sprache lernen\n\n## Geduld\n\nWer eine neue Sprache lernt, braucht vor allem Geduld.\n\nEs hilft, jeden Tag ein wenig zu lesen.\n".write(to: ed.appendingPathComponent("de.md"), atomically: true, encoding: .utf8)
try? "# Yeni bir dil öğrenmek\n\n## Sabır\n\nYeni bir dil öğrenen kişinin en çok sabra ihtiyacı vardır.\n\nHer gün biraz okumak yardımcı olur.\n".write(to: ed.appendingPathComponent("tr.md"), atomically: true, encoding: .utf8)
m.editFolder = ed; m.editOf = rfp
for dark in [false, true] { shot(TextEditorSheet(m: m) {}, "28-text-editor", dark: dark, size: NSSize(width: 760, height: 520)) }
m.files = []
// RENDER_MEASURE=1: tall light shots for measuring how much height each view needs (window sizes)
if ProcessInfo.processInfo.environment["RENDER_MEASURE"] == "1" {
  comps.paths = found; Store.shared.skippedComponents = []
  w.phase = .idle; w.missing = []; m.kind = .text; m.files = []
  m.typed = "Eine neue Sprache lernen\nWer eine neue Sprache lernt, braucht vor allem Geduld. Es hilft, jeden Tag ein wenig zu lesen; Dr. Weber empfiehlt kurze Texte über bekannte Themen."
  m.targets = ["tr"]; m.audio = "none"; m.engine = "api:groq"; m.analyse()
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
let r1 = rjob("lebenslauf.pdf"); r1.worker.resultHTML = NSHomeDirectory() + "/Downloads/lebenslauf/lebenslauf.html"
r1.worker.report = ["langs": ["tr": ["engines": ["groq": 38, "apple": 2], "untranslated": 2]]]; rq.progressed(r1); rq.ended(r1, .done)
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
// ⓘ with every topic open; the engines' ⓘ; the sheet for flagged paragraphs (Apply in Bilingual Reader)
for dark in [false, true] { shot(InfoView(expandAll: true), "18-info-open", dark: dark, size: NSSize(width: 460, height: 2000)) }
for dark in [false, true] { shot(EngineHelp(), "18b-engine-help", dark: dark, size: NSSize(width: 324, height: 90)) }
let fpJSON = #"{"source": "tr", "langs": ["tr", "de"], "engines": ["groq", "apple"], "paragraphs": [{"key": "a0-0:2", "texts": {"tr": "Hüzünümü ve kederimi başkasına değil, yalnızca Sana şikâyet ediyorum, Rabbim!", "de": "Meinen Kummer und mein Leid klage ich nicht anderen, sondern nur Dir, mein Herr!"}}, {"key": "a0-0:5", "texts": {"tr": "Yegâne ilah Sensin; Senden başka hakiki ma’bud yoktur.", "de": "Du bist der einzige Gott; außer Dir gibt es keinen wahren Angebeteten."}}]}"#
let fp = try! JSONDecoder().decode(FlaggedParagraphs.self, from: Data(fpJSON.utf8))
let rr = RetranslateRequest(page: URL(fileURLWithPath: "/Users/me/Downloads/hacet-duasi.html"), keys: ["a0-0:2", "a0-0:5"])
for dark in [false, true] { shot(RetranslateSheet(request: rr, s: Store.shared, done: {}, preview: fp), "19-retranslate-sheet", dark: dark, size: NSSize(width: 540, height: 600)) }
// the page's Check in Bilingual Reader (flagged or whole file) and Apply in Bilingual Reader (corrected sentences and a translation)
let rc = RetranslateRequest(page: rr.page, keys: ["a0-0:2.1", "a0-0:5"], mode: .check)
for dark in [false, true] { shot(RetranslateSheet(request: rc, s: Store.shared, done: {}, preview: fp), "19b-check-sheet", dark: dark, size: NSSize(width: 540, height: 420)) }
let edJSON = #"{"edits":[{"k":"a0-0:2","old":["Hüzünümü ve kederimi başkasına değil, yalnızca Sana şikâyet ediyorum, Rabbim!"],"new":[{"t":"Hüznümü ve kederimi başkasına değil, yalnız Sana açıyorum, Rabbim!","from":[0],"changed":true}]},{"k":"a0-0:7","old":["Bu cümle fazla."],"new":[]}],"translations":[{"k":"a0-0:5","lang":"de","old":"Du bist der einzige Gott; außer Dir gibt es keinen wahren Angebeteten.","new":"Du bist der einzige Gott; außer Dir ist niemand der Anbetung würdig."}]}"#
let re = RetranslateRequest(page: rr.page, keys: [], mode: .edit, edits: edJSON)
for dark in [false, true] { shot(RetranslateSheet(request: re, s: Store.shared, done: {}, preview: fp), "19c-edit-sheet", dark: dark, size: NSSize(width: 540, height: 460)) }
// the page's Word Cards > Add to Word Cards in Bilingual Reader
let wc = WordCardsRequest(page: rr.page, words: [.init(w: "Geduld", lang: "de", s: "Das braucht vor allem Geduld.", t: "Bu her şeyden önce sabır ister."),
                                                 .init(w: "Termin", lang: "de", s: "Ich habe morgen einen Termin.", t: "Yarın bir randevum var.")])
for dark in [false, true] { shot(WordCardsSheet(request: wc, s: Store.shared, done: {}), "19d-word-cards-sheet", dark: dark, size: NSSize(width: 540, height: 420)) }
// a level with only Apple switched on: the note and its way out (a button per ready AI engine, else Settings > Translation)
for dark in [false, true] { shot(LevelRow(level: .constant("B1"), mode: .constant("translate"), possible: false, s: Store.shared).padding(16), "19e-level-needs-ai", dark: dark, size: NSSize(width: 560, height: 110)) }
// ⌃⌥⌘R from Finder while macOS kept the window behind: the line about the window, with Open
let nq = JobQueue(); nq.addNotice(LF("%d files ready in the window", 2))
for dark in [false, true] { shot(JobPanelView(q: nq, close: {}), "17b-panel-window-notice", dark: dark, size: NSSize(width: 400, height: 110)) }
// "Use these settings for the shortcuts" pressed: the saved line under the button
w.phase = .idle; m.kind = .text; m.files = []; m.typed = "Eine neue Sprache lernen. Wer eine neue Sprache lernt, braucht vor allem Geduld."
m.targets = ["tr"]; m.audio = "none"; m.engine = "api:groq"; m.analyse(); m.useForShortcuts()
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
// ÖNERİ-226: the engines as ordered chips; six engines (two local providers set up), 2 and 4 switched on as fallbacks.
// Width: one row of chips against the room beside the labels at the window's smallest (620) and usual (720) width
let cs = Store.shared, keepOrder = cs.engineOrder, keepFallback = cs.fallback
cs.apiModels["ollama"] = "qwen3:8b"; cs.apiModels["lmstudio"] = "qwen3-8b"
let cm = Model(); cm.kind = .text; cm.typed = m.typed; cm.targets = ["en", "tr"]
cm.engine = "api:groq"; cs.engineOrder = ["api:groq", "claude", "api:ollama", "apple", "codex", "api:lmstudio"]; cs.fallback = ["api:groq", "claude", "apple"]
let row = NSHostingView(rootView: EngineChips(m: cm, s: cs).fixedSize()).fittingSize.width
let room = { (win: CGFloat) in win - 2 * 20 - 128 - 16 }          // window − side padding − label column − grid spacing
print(String(format: "chips: %d engines, one row %.0f pt; room %.0f pt (620) / %.0f pt (720)", cm.chipOrder.count, row, room(620), room(720)))
try? String(format: "%d engines, one row %.0f pt; room %.0f pt at 620, %.0f pt at 720\n", cm.chipOrder.count, row, room(620), room(720))
  .write(toFile: "\(outDir)/29-engine-chips-width.txt", atomically: true, encoding: .utf8)
for dark in [false, true] {
  shot(MainView(m: cm, w: Worker()), "29-form-engine-chips", dark: dark, size: NSSize(width: 720, height: 760))
}
// chip 1 (Groq) clicked off: Claude translates (1), Apple takes over (2)
cm.followOrder(); cm.toggleChip("api:groq")
for dark in [false, true] { shot(MainView(m: cm, w: Worker()), "29b-form-engine-chips-first-off", dark: dark, size: NSSize(width: 720, height: 760)) }
cs.engineOrder = keepOrder; cs.fallback = keepFallback; cs.apiModels = [:]
// Settings > Reading Page with changed colours: a change to Original went into "Original copy" (selected; ÖNERİ-290),
// colour 1 moved to the end, a dashed 3 px frame in another colour
let keepPal = cs.palettes
cs.selectPalette(Palette.originalID); cs.pageColors.light = Array(PageColors.defaultLight.dropFirst()) + [PageColors.defaultLight[0]]
cs.pageColors.fill = "#7cc4ff59"; cs.pageColors.frame = "#1d6fd1"; cs.pageColors.width = 3; cs.pageColors.style = "dashed"
for dark in [false, true] { shot(SettingsView.content("readingPage"), "30-reading-page-changed", dark: dark, size: NSSize(width: 680, height: SettingsWindowSizer.contentHeight("readingPage", width: 680))) }
cs.palettes = keepPal; cs.selectPalette(Palette.originalID)
// the Bright palette shipped with the app (the light colours of the user's PDF), selected
cs.selectPalette("bright")
for dark in [false, true] { shot(SettingsView.content("readingPage"), "30b-reading-page-bright", dark: dark, size: NSSize(width: 680, height: SettingsWindowSizer.contentHeight("readingPage", width: 680))) }
cs.selectPalette(Palette.originalID)
// A new user (Groq first, Apple next; no key, no language pack): the form says who translates and what is missing; then what a job tells. The worker is the
// real one, only its engines are stand-ins (first_use_worker.py)
do {
  let keys = Keychain.fixed
  cs.fallback = ["api:groq", "apple"]; cs.engineOrder = ["api:groq"] + Store.cliEngines
  let u = Model(); u.kind = .text; u.audio = "none"; u.applePairsFixed = true
  func packs(_ there: Bool) { u.applePairs = ["tr": there ? .installed : .supported] }
  u.typed = "Eine neue Sprache lernen. Wer eine neue Sprache lernt, braucht vor allem Geduld."; u.targets = ["tr"]; u.engine = "api:groq"
  func form(_ name: String, key: Bool, pack: Bool) {
    Keychain.fixed = key ? ["bilingual-reader-groq"] : []; packs(pack); RunLoop.main.run(until: Date(timeIntervalSinceNow: 0.5)); packs(pack)
    for dark in [false, true] { shot(MainView(m: u, w: Worker()), name, dark: dark, size: NSSize(width: 720, height: 640)) }
    shot(EngineHelp(m: u), name + "-info", dark: false, size: NSSize(width: 400, height: 260))
  }
  form("50-first-use-nothing-set-up", key: false, pack: false)
  form("51-first-use-apple-translates", key: false, pack: true)
  form("52-groq-translates-apple-pack-missing", key: true, pack: false)
  let text = FileManager.default.temporaryDirectory.appendingPathComponent("render-first-use.md"), out = NSTemporaryDirectory() + "render-first-use-out"
  try? "Erster Satz hier ist lang genug. Zweiter Satz ist auch lang genug.\n".write(to: text, atomically: true, encoding: .utf8)
  func job(_ plan: String, _ name: String) {
    setenv("FIRST_USE", plan, 1); setenv("OKUMA_LAYOUT", "file", 1)
    let jw = Worker(); var ended = false; jw.onFinish = { _ in ended = true }
    jw.start(python: cs.workerPython, arguments: [(cs.workerScript as NSString).deletingLastPathComponent + "/tests/first_use_worker.py", text.path, "--hedef", out, "--langs", "tr", "--engine", "api:groq",
                                                   "--fallback", "apple", "--source-lang", "de", "--ui-lang", Model.uiLanguage], targets: ["tr"])
    let until = Date(timeIntervalSinceNow: 60); while !ended && Date() < until { RunLoop.main.run(until: Date(timeIntervalSinceNow: 0.1)) }
    jw.resultFolder = "/Users/sample/Downloads"; jw.seconds = 4
    for dark in [false, true] { shot(MainView(m: u, w: jw), name, dark: dark, size: NSSize(width: 720, height: 420)) }
    let pq = JobQueue(); pq.launch = { _ in }; pq.addFinished(label: "vertrag.md", worker: jw)
    shot(JobPanelView(q: pq, close: {}), name + "-panel", dark: false, size: NSSize(width: 400, height: 260))
  }
  job("groq=no_key apple=no_pack", "53-error-nothing-set-up")
  job("groq=limit apple=no_pack", "53b-error-limit")
  job("groq=no_key apple=ok", "54-result-apple-translated")
  job("groq=limit apple=ok", "54b-result-groq-limit")
  // Ollama: a model on this Mac, a model on Ollama's servers ("-cloud"); ⌃ ⌥ ⇧ T: the key taken by another app, the permission's name
  cs.apiPreset = "ollama"
  for (model, name) in [("qwen3:8b", "55-ollama-on-this-mac"), ("gpt-oss:120b-cloud", "55b-ollama-cloud")] {
    cs.apiModels["ollama"] = model
    shot(Form { APIProviderSection(s: cs) }.formStyle(.grouped), name, dark: false, size: NSSize(width: 560, height: 360))
    shot(Form { APIProviderList(s: cs) }.formStyle(.grouped), name + "-list", dark: false, size: NSSize(width: 560, height: 400))
  }
  cs.apiPreset = "groq"; cs.apiModels = [:]
  let hot = SelectionHotKey.shared, on = cs.globalHotkey
  cs.globalHotkey = true; hot.note = LF("%@ is already used by another app; the option can't work until that app gives it up or you choose another key (Settings > Shortcuts > Change…).", "⌃ ⌥ ⇧ T")
  shot(Form { GlobalHotkeyRow() }.formStyle(.grouped), "56-shortcut-key-taken", dark: false, size: NSSize(width: 680, height: 300))
  cs.globalHotkey = on; hot.note = ""
  let nm = Model(); nm.kind = .text; nm.typed = ""; nm.targets = ["tr"]; nm.analyse()
  nm.selectionNote = LF("Text selected in %@ can't be read: allow Bilingual Reader in System Settings > Privacy & Security > %@.", "Notes", SelectionHotKey.permission)
  shot(MainView(m: nm, w: Worker()), "57-form-selection-not-readable", dark: false, size: NSSize(width: 720, height: 560))
  Keychain.fixed = keys; cs.fallback = keepFallback; cs.engineOrder = keepOrder
  try? FileManager.default.removeItem(at: text); try? FileManager.default.removeItem(atPath: out)
}
UserDefaults.standard.set("general", forKey: "settingsTab")
print("ok \(outDir)")
exit(0)
