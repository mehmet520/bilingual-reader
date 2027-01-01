import Carbon.HIToolbox
// command_test.swift - the worker command built by the window (test_all.sh, part 11).
// Prints the --source-lang value for a detected German text, then for Turkish chosen by hand, then "ui" if --ui-lang is
// passed with de, tr or en, then "skip" if a skipped component is remembered, then "defaults" if a service uses the saved defaults, then "keep" if
// "Use these settings for the shortcuts" saves them (no job), its "saved" line goes with the next change, then "notify" if the notification payload is right, then "migrate" if the first version's folders move,
// then "api" if the API engine passes its preset, URL and model and an older "groq" choice becomes that engine,
// then "hotkey" if the pasteboard comes back after ⌘C and the Services key is removed and restored,
// then "sourceonly" if no target makes a source-only command and summary and targetOrder is gone from settings.json.
import Foundation
import AppKit
import SwiftUI
import Translation
// --ocr <folder>: the preview of an image that takes long to read (the test puts a stand-in for ocr beside this program: slow.png 4 s, else at once;
// OKUMA_OCR_SLOW=1.5): the line comes, stays with its own image and goes when the image is read
if let i = CommandLine.arguments.firstIndex(of: "--ocr") {
  let dir = URL(fileURLWithPath: CommandLine.arguments[i + 1]), slow = dir.appendingPathComponent("slow.png"), quick = dir.appendingPathComponent("quick.png")
  let m = Model(), run = { (s: Double) in RunLoop.main.run(until: Date(timeIntervalSinceNow: s)) }
  m.kind = .file; m.files = [quick]; m.analyse(); run(1)
  var seen = [m.imageSlow, m.ocrLoading, m.sample.isEmpty]                              // read at once: no line
  m.files = [slow]; m.analyse(); run(0.8); seen += [m.imageSlow, m.ocrLoading]          // 0.8 s: the spinner alone
  run(1.7); seen += [m.imageSlow, m.ocrLoading]                                         // 2.5 s: the line
  m.files = [quick]; m.analyse(); seen += [m.imageSlow, m.ocrLoading, m.sample.isEmpty]   // another image meanwhile: its own text
  m.files = [slow]; m.analyse(); run(3); seen += [m.imageSlow, m.ocrLoading, m.sample.isEmpty]   // read: gone
  // no language found (an image without text): a file can start and nothing asks for the language; a typed text can not, and it is asked for
  let none = Model(); none.kind = .file; none.files = [slow]; seen += [none.source.isEmpty, none.canStart, none.startNote.isEmpty]
  none.kind = .text; none.typed = "1 2 3"; none.analyse(); none.detected = ""; seen += [none.canStart, none.startNote.isEmpty]
  let want = [false, false, false, false, true, true, true, false, false, false, false, false, false, true, true, true, false, false]
  print(seen == want ? "preview ok" : "preview \(seen)"); exit(0)
}
// --documents <folder of make_documents.py>: the preview of a book and a presentation comes from the worker's reader; a book with copy protection says so at once
if let i = CommandLine.arguments.firstIndex(of: "--documents") {
  let dir = URL(fileURLWithPath: CommandLine.arguments[i + 1]), m = Model()
  func look(_ name: String) -> Bool {                                                   // -> was it said to be read meanwhile?
    m.kind = .file; m.files = [dir.appendingPathComponent(name)]; m.analyse()
    let loading = m.documentLoading, until = Date(timeIntervalSinceNow: 60)
    while m.documentLoading && Date() < until { RunLoop.main.run(until: Date(timeIntervalSinceNow: 0.1)) }
    return loading && !m.documentLoading
  }
  var seen: [Bool] = []
  seen += [look("book.epub"), m.sample.hasPrefix("Erster Teil"), m.detected == "de", m.words > 100, m.documentError.isEmpty, m.canStart]
  seen += [look("slides.pptx"), m.sample.hasPrefix("A small garden"), m.detected == "en"]
  seen += [look("text.rtf"), m.detected == "tr", look("text.odt"), m.detected == "es"]
  seen += [look("book-drm.epub"), m.documentError.contains("DRM"), m.words == 0, !m.canStart, m.startNote.isEmpty]
  seen += [["epub", "pptx", "odt", "rtf"].allSatisfy(sourceExts.contains)]
  m.targets = ["en"]; m.words = 300; let short = m.durationEstimate; m.words = 9_000_000
  seen += [short.hasSuffix("sec"), m.durationEstimate.contains("hr")]
  print(seen.allSatisfy { $0 } ? "documents ok" : "documents \(seen) \(short) \(m.durationEstimate)"); exit(0)
}
// --script: the worker script the app's command path chooses (developer mode test), then nothing else
if CommandLine.arguments.contains("--script") { print(Model().command()?.1.first ?? "-"); exit(0) }
let m = Model()
m.kind = .text
m.typed = "Wer eine neue Sprache lernt, braucht vor allem Geduld und jeden Tag ein wenig Zeit. Das war eine gute Entscheidung."
m.analyse()
func src() -> String {
  guard let a = m.command()?.1, let i = a.firstIndex(of: "--source-lang"), i + 1 < a.count else { return "-" }
  return a[i + 1]
}
let auto = src(); m.manualLang = "tr"
let a = m.command()?.1 ?? [], u = a.firstIndex(of: "--ui-lang")
let ui = u != nil && u! + 1 < a.count && a[u! + 1] == Model.uiLanguage
  && a[u! + 1] == String((Bundle.main.preferredLocalizations.first ?? "en").prefix(2)) ? "ui" : "no-ui"
Components.shared.skip("node")                       // saved in settings.json, read again by a new Store
// A service (no window) builds its command from the saved defaults, not from the last choices
Store.shared.languages = ["en", "de", "tr", "es", "ar"]          // Settings > Languages: Spanish and Arabic added
Store.shared.defaults = Choices(targets: ["es"], engine: "apple", audio: "none", terms: false, output: "downloads")
let sm = ServiceProvider.modelWithDefaults(); sm.files = [URL(fileURLWithPath: "/tmp/x.md")]; sm.kind = .file
let sa = sm.command()?.1.joined(separator: " ") ?? ""
let defaults = sa.contains("--langs es --engine apple") && sa.contains("--audio none") && sa.contains("--hedef") ? "defaults" : "no-defaults"
// "Use as default": turning it on saves the choices at once (no job), a later change updates them, the toggle is kept
let dm = Model(); dm.targets = ["de", "ar"]; dm.engine = "api:groq"; dm.audio = "none"; dm.useForShortcuts()
let s1 = Store(); let savedShown = dm.savedAsDefaults; dm.targets = ["en"]; let s2 = Store()
let kept = s1.defaults.targets == ["de", "ar"] && s1.defaults.engine == "api:groq" && savedShown && !dm.savedAsDefaults
  && s2.defaults.targets == ["de", "ar"]
// The notification the app posts when a job ends: a finished file (Open, Show in Finder) and an error (Open Log)
let nw = Worker(); nw.phase = .done; nw.resultHTML = "/tmp/x/x.html"; nw.resultFolder = "/tmp/x"
let ok1 = Notifier.content(for: nw); nw.phase = .failed; nw.error = "pandoc is missing"
let ok2 = Notifier.content(for: nw)
let notified = ok1.categoryIdentifier == "done" && ok1.userInfo["html"] as? String == "/tmp/x/x.html" && ok1.body.hasPrefix("x.html")
  && ok2.categoryIdentifier == "failed" && ok2.body == "pandoc is missing" && ok2.userInfo["log"] != nil
// Migration of the first version's folders (old bundle id) in a temporary home folder
let fm = FileManager.default, mh = fm.temporaryDirectory.appendingPathComponent("migrate-\(getpid())").path
func put(_ p: String, _ s: String) {
  let u = URL(fileURLWithPath: mh + "/" + p)
  try? fm.createDirectory(at: u.deletingLastPathComponent(), withIntermediateDirectories: true); try? s.write(to: u, atomically: true, encoding: .utf8)
}
let oldAS = "Library/Application Support/\(AppPaths.oldID)", oldC = "Library/Caches/\(AppPaths.oldID)", newC = "Library/Caches/\(AppPaths.appID)"
put(oldAS + "/settings.json", "{\"general\":{\"claudeHost\":\"h\"}}"); put(oldAS + "/tools/node/bin/node", "n")
put(oldC + "/translations.sqlite", "old"); put(oldC + "/SHA256SUMS-1", "s"); put(newC + "/translations.sqlite", "new")
AppPaths.migrate(home: mh)
let rd = { (p: String) in (try? String(contentsOfFile: mh + "/" + p, encoding: .utf8)) ?? "-" }
let migrated = rd("Library/Application Support/\(AppPaths.appID)/settings.json").contains("claudeHost") && rd("Library/Application Support/\(AppPaths.appID)/tools/node/bin/node") == "n"
  && rd(newC + "/translations.sqlite") == "new" && rd(newC + "/SHA256SUMS-1") == "s" && !fm.fileExists(atPath: mh + "/" + oldAS) && !fm.fileExists(atPath: mh + "/" + oldC)
try? fm.removeItem(at: URL(fileURLWithPath: mh))
// Several API providers: each is its own engine; their URL and model go to the worker; an older single slot ("openai",
// "groq") becomes the provider that was chosen
Store.shared.fallback = ["api:gemini", "apple"]; Store.shared.apiModels["gemini"] = "gemini-3.6-flash"
m.engine = "api:groq"; let aa = m.command()?.1 ?? []
let cfg = aa.firstIndex(of: "--api-config").flatMap { try? JSONSerialization.jsonObject(with: Data(aa[$0 + 1].utf8)) as? [String: [String: String]] } ?? [:]
let apiArgs = cfg["groq"]?["url"] == "https://api.groq.com/openai/v1" && cfg["groq"]?["model"] == "auto" && cfg["gemini"]?["model"] == "gemini-3.6-flash"
  && aa.firstIndex(of: "--engine").map { aa[$0 + 1] == "api:groq" } == true && aa.firstIndex(of: "--fallback").map { aa[$0 + 1] == "api:gemini,apple" } == true
Store.shared.apiModels["gemini"] = nil; Store.shared.fallback = ["apple"]
var oldRaw = (try? JSONSerialization.jsonObject(with: Data(contentsOf: Store.shared.url))) as? [String: Any] ?? [:]
var oldLast = oldRaw["last"] as? [String: Any] ?? [:]; oldLast["engine"] = "openai"; oldRaw["last"] = oldLast
var oldG = oldRaw["general"] as? [String: Any] ?? [:]; oldG["apiPreset"] = "gemini"; oldG["engineOrder"] = ["openai", "claude", "codex", "apple"]; oldG["fallback"] = ["openai", "apple"]; oldRaw["general"] = oldG
try? JSONSerialization.data(withJSONObject: oldRaw).write(to: Store.shared.url)
let mig = Store()
let api = apiArgs && mig.last.engine == "api:gemini" && mig.engineOrder == ["api:gemini", "claude", "codex", "apple"] && mig.fallback == ["api:gemini", "apple"]
  ? "api" : "no-api \(aa) \(mig.engineOrder)"
Store.shared.load(); Store.shared.apiPreset = "groq"; Store.shared.save()
// ⌃⌥⇧T option: the pasteboard ⌘C borrows comes back with every item and type; the Services entry loses and regains its key
let tpb = NSPasteboard(name: NSPasteboard.Name("bilingual-reader-test-\(getpid())")); tpb.clearContents()
let i1 = NSPasteboardItem(); i1.setString("first", forType: .string); i1.setData(Data("{\\rtf1 x}".utf8), forType: .rtf)
let i2 = NSPasteboardItem(); i2.setString("second", forType: .string)
tpb.writeObjects([i1, i2])
let snap = PasteboardSnapshot(tpb); tpb.clearContents(); tpb.setString("copied selection", forType: .string); snap.restore(tpb)
let restored = tpb.pasteboardItems?.count == 2 && tpb.pasteboardItems?[0].string(forType: .string) == "first"
  && tpb.pasteboardItems?[0].data(forType: .rtf) != nil && tpb.pasteboardItems?[1].string(forType: .string) == "second"
tpb.releaseGlobally()
let sid = "io.github.mehmet520.bilingual-reader", sk = "\(sid) - Make Bilingual Reading File from Selection - makeReadingFileFromSelection"
let off = servicesStatus([sk: ["key_equivalent": "^~$t", "presentation_modes": ["ServicesMenu": true]], "other": ["key_equivalent": "@r"]], selectionKey: "", id: sid)
let back = servicesStatus(off, selectionKey: "^~$t", id: sid)
let keys = (off[sk] as? [String: Any])?["key_equivalent"] as? String == "" && ((off[sk] as? [String: Any])?["presentation_modes"] as? [String: Bool])?["ServicesMenu"] == true
  && (back[sk] as? [String: Any])?["key_equivalent"] as? String == "^~$t" && (off["other"] as? [String: String])?["key_equivalent"] == "@r"
let hotkey = restored && keys ? "hotkey" : "no-hotkey"
// No target language: a reading page of the source only (no engine); the invented-target settings are gone
let nm = Model(); nm.kind = .text; nm.typed = "Wer eine neue Sprache lernt, braucht Geduld."; nm.analyse(); nm.targets = []
let na = nm.command()?.1 ?? []
Store.shared.defaults.targets = []; Store.shared.save()
let raw = (try? JSONSerialization.jsonObject(with: Data(contentsOf: Store.shared.url))) as? [String: Any]
let sourceOnly = na.firstIndex(of: "--langs").map { na[$0 + 1] == "" } == true && nm.targets.isEmpty
  && nm.shortcutSummary.contains("source only") && (raw?["general"] as? [String: Any])?["targetOrder"] == nil ? "sourceonly" : "no-sourceonly"
// Settings window: clamped to the visible frame (second screen left of the main one), moved inside, never off it;
// every tab measured at its full content height outside a window
let vis = NSRect(x: -1920, y: 90, width: 1920, height: 1050)
let f1 = SettingsWindowSizer.frame(size: NSSize(width: 700, height: 1100), current: NSRect(x: -759, y: 615, width: 686, height: 517), visible: vis)
let f2 = SettingsWindowSizer.frame(size: NSSize(width: 700, height: 600), current: NSRect(x: -100, y: 900, width: 686, height: 517), visible: vis)
let f3 = SettingsWindowSizer.frame(size: NSSize(width: 2400, height: 300), current: NSRect(x: -1500, y: 500, width: 686, height: 517), visible: vis)
let f4 = SettingsWindowSizer.frame(size: NSSize(width: 700, height: 400), current: NSRect(x: -1500, y: 500, width: 686, height: 517), visible: vis)
let heights = ["general", "translation", "audio", "components", "advanced"].map { SettingsWindowSizer.contentHeight($0, width: 680) }
let sizing = f1 == NSRect(x: -759, y: 90, width: 700, height: 1050) && f2 == NSRect(x: -700, y: 540, width: 700, height: 600)
  && f3 == NSRect(x: -1920, y: 717, width: 1920, height: 300) && f4 == NSRect(x: -1500, y: 617, width: 700, height: 400)
  && heights[1] > 800 && heights[3] > 500 && heights[4] > 280 && heights.allSatisfy { $0 >= 240 } ? "settingssize" : "no-settingssize \(heights) \(f1) \(f2) \(f3) \(f4)"
// Fallback chain (Settings > Translation): the switched-on engines in the dragged order; an older file gets the full order
let st0 = Store.shared
st0.engineOrder = ["claude", "api:groq", "apple", "codex"]; st0.fallback = ["apple", "codex", "claude"]; st0.codexHost = "box"
st0.fallback = st0.engineOrder.filter { st0.fallback.contains($0) }; st0.save()
let reread = Store()
let cm = Model(); cm.kind = .text; cm.typed = "Wer eine neue Sprache lernt, braucht Geduld."; cm.analyse(); cm.targets = ["tr"]; cm.engine = "api:groq"
let ca = cm.command()?.1 ?? []
let fb = ca.firstIndex(of: "--fallback").map { ca[$0 + 1] } ?? ""
let summary = engineSummary(["langs": ["tr": ["engines": ["groq": 38, "groq (cache)": 2, "apple": 1, "kept": 3]], "en": ["engines": ["claude": 5]]]])
let chain = reread.engineOrder == ["claude", "api:groq", "apple", "codex"] && reread.fallback == ["claude", "apple", "codex"]
  && fb == "claude,apple,codex" && ca.contains("--codex-host") && summary == "Translated by: Groq 40 · Claude 5 · Apple 1" ? "chain" : "no-chain \(fb) \(reread.fallback) \(summary)"
st0.codexHost = ""; st0.fallback = ["apple"]; st0.save()
// A command-line job's result (bilingual-reader://finished?d=…) becomes a Ready row with its files and errors
let hpage = FileManager.default.temporaryDirectory.appendingPathComponent("handoff-\(UUID().uuidString).html")
try? "<html></html>".write(to: hpage, atomically: true, encoding: .utf8)
let hd = try! JSONSerialization.data(withJSONObject: ["results": [["source": "/tmp/a.md", "html": hpage.path, "folder": hpage.deletingLastPathComponent().path]],
                                                     "errors": [["source": "/tmp/b.md", "detail": "file not found"]]])
let hw = ServiceProvider.finishedWorker(hd.base64EncodedString().replacingOccurrences(of: "+", with: "-").replacingOccurrences(of: "/", with: "_").replacingOccurrences(of: "=", with: ""))
let hq = JobQueue(); let hj = hw.map { hq.addFinished(label: "a.md", worker: $0) }
let handoff = hw?.phase == .done && hw?.resultHTML == hpage.path && hw?.fileErrors.first?.detail == "file not found"
  && hj?.state == .ready && hq.busy.isEmpty && ServiceProvider.finishedWorker("bm90IGpzb24") == nil ? "handoff" : "no-handoff"
try? FileManager.default.removeItem(at: hpage)
// Shortcuts (Components): each key's state from NSServicesStatus, another service on the same key named
let sid2 = "io.github.mehmet520.bilingual-reader"
let sst: [String: Any] = ["\(sid2) - Make Bilingual Reading File - makeReadingFile": ["key_equivalent": "^~$r"],
                          "\(sid2) - Make Bilingual Reading File from Selection - makeReadingFileFromSelection": ["key_equivalent": ""],
                          "com.example.notes - Make Note from Selection - makeNote": ["key_equivalent": "^~@r"]]
let rows = ShortcutState.read(sst, id: sid2, hotkey: false)
let rowsHot = ShortcutState.read(sst, id: sid2, hotkey: true)
let sc = rows.map { "\($0.id)=\($0.on)\($0.others.joined())" }.joined(separator: ",")
let shortcuts = sc == "makeReadingFile=true,makeReadingFileFromSelection=false,openBilingualReader=falseMake Note from Selection"
  && rowsHot[1].on && rowsHot[1].viaHotkey && ShortcutState.symbols("^~$r") == "⌃ ⌥ ⇧ R" && ShortcutState.symbols("@~^r") == "⌃ ⌥ ⌘ R" ? "shortcuts" : "no-shortcuts \(sc)"
// Auto model: the picker's order, model names in the result; weekly update check compares versions
let gp = APIPreset(id: "gemini", name: "Gemini", url: "", model: "gemini-flash-latest", key: true,
                   candidates: ["^gemini-\\d+(\\.\\d+)?-flash$", "^gemini-flash-latest$", "^gemini-\\d+(\\.\\d+)?-flash-lite$"])
let pref = gp.preferred(["gemini-2.5-flash-image", "gemini-3.5-flash", "gemini-3.6-flash", "gemini-flash-latest", "gemini-3.5-flash-lite", "antigravity-preview-1"])
let autoOK = gp.defaultModel == "auto" && pref == ["gemini-3.6-flash", "gemini-3.5-flash", "gemini-flash-latest", "gemini-3.5-flash-lite"]
  && engineSummary(["langs": ["tr": ["engines": ["gemini:gemini-3.6-flash": 80, "gemini:gemini-3.5-flash-lite": 10]]]]) == "Translated by: Gemini 3.6 Flash 80 · Gemini 3.5 Flash Lite 10"
  && Components.newer("3.15", than: "3.1.2") && !Components.newer("3.1.2", than: "3.1.2") && !Components.newer("24.1", than: "24.22.3") ? "automodel" : "no-automodel \(pref)"
// Languages: the table has the first six and more; an old settings file keeps the languages it used
let ls0 = Store.shared; ls0.languages = []; ls0.last.targets = ["nl"]; ls0.defaults.targets = []
var lraw = (try? JSONSerialization.jsonObject(with: Data(contentsOf: ls0.url))) as? [String: Any] ?? [:]
ls0.save(); lraw = (try? JSONSerialization.jsonObject(with: Data(contentsOf: ls0.url))) as? [String: Any] ?? [:]
var lg = lraw["general"] as? [String: Any] ?? [:]; lg.removeValue(forKey: "languages"); lraw["general"] = lg
var lc = lraw["last"] as? [String: Any] ?? [:]; lc["targets"] = ["nl"]; lraw["last"] = lc
try? JSONSerialization.data(withJSONObject: lraw).write(to: ls0.url)
let migratedLangs = Store().languages
let langs = LanguageTable.all.count >= 40 && Set(["de", "tr", "en", "es", "nl", "ar", "fr", "ru", "el", "fa"]).isSubset(of: LanguageTable.all.map(\.code))
  && migratedLangs == ["en", "de", "tr", "ar", "nl"] && langName("fr").count > 2 && Store.defaultLanguages == ["en", "de", "tr", "ar"]
  && Store().editIn == "app" ? "languages" : "no-languages \(migratedLangs)"
// Recent reading files: newest first, the page's title, a file that is gone drops out
let rdir = FileManager.default.temporaryDirectory.appendingPathComponent("recent-\(getpid())")
try? FileManager.default.createDirectory(at: rdir, withIntermediateDirectories: true)
let p1 = rdir.appendingPathComponent("a.html").path, p2 = rdir.appendingPathComponent("b.html").path
try? "<html><head><title>Eine neue Sprache &amp; Geduld</title>".write(toFile: p1, atomically: true, encoding: .utf8)
try? "<html><head><title>Zweite</title>".write(toFile: p2, atomically: true, encoding: .utf8)
Store.shared.recentFiles = []
Store.shared.addRecent([FileResult(html: p1, folder: rdir.path, langs: ["de", "tr"])])
Store.shared.addRecent([FileResult(html: p2, folder: rdir.path, langs: ["en"])])
try? FileManager.default.removeItem(at: URL(fileURLWithPath: p2))
let rr = Store().recentFiles, ex = Store.shared.existingRecent
let recent = rr.map(\.title) == ["Zweite", "Eine neue Sprache & Geduld"] && rr[1].langs == ["de", "tr"] && ex.map(\.html) == [p1] ? "recent" : "no-recent \(rr.map(\.title))"
try? FileManager.default.removeItem(at: rdir)
// Round 1 checks: a recorded key, the report of several files, where the text goes, the same job, several files' languages
let ev = NSEvent.keyEvent(with: .keyDown, location: .zero, modifierFlags: [.control, .option], timestamp: 0, windowNumber: 0, context: nil,
                          characters: "k", charactersIgnoringModifiers: "k", isARepeat: false, keyCode: 40)
let ev0 = NSEvent.keyEvent(with: .keyDown, location: .zero, modifierFlags: [], timestamp: 0, windowNumber: 0, context: nil,
                           characters: "k", charactersIgnoringModifiers: "k", isARepeat: false, keyCode: 40)
let changed = ShortcutState.read(["\(sid2) - Make Bilingual Reading File - makeReadingFile": ["key_equivalent": "^~k"]], id: sid2, hotkey: false)
let rec1 = ev.flatMap { ShortcutState.keyString($0) } == "^~k" && ev0.flatMap { ShortcutState.keyString($0) } == nil
  && changed[0].key == "^~k" && changed[0].on
let mw = Worker()
mw.report = Worker.merge(Worker.merge([:], ["langs": ["tr": ["engines": ["groq": 3], "untranslated": 1]]]), ["langs": ["tr": ["engines": ["groq": 2, "apple": 1], "untranslated": 1]]])
let mq = JobQueue(); let mj = mq.addFinished(label: "x", worker: { mw.phase = .done; mw.results = [FileResult(html: "/tmp/x.html", folder: "/tmp")]; return mw }())
let rep = mw.untranslated == 2 && engineSummary(mw.report) == "Translated by: Groq 5 · Apple 1" && mq.stateText(mj) == "Ready, 2 sentences untranslated"
let st1 = Store.shared; st1.apiPreset = "ollama"; st1.apiURLs["ollama"] = "http://192.168.1.20:11434/v1"
let dest1 = st1.destination("api:ollama"); st1.apiURLs["ollama"] = nil
let model1 = st1.apiModels["ollama"]; st1.apiModels["ollama"] = "gpt-oss:120b-cloud"       // a model Ollama runs on its own servers, though the address is this Mac
let cloud1 = st1.destination("api:ollama") == "Ollama" && !st1.apiIsLocal; st1.apiModels["ollama"] = model1
let where1 = cloud1 && dest1 != nil && st1.destination("api:ollama") == nil && st1.destination("apple") == nil && st1.destination("claude") == "Anthropic"
st1.apiPreset = "groq"
let im = Model(); im.kind = .text; im.typed = "Ein Satz."; im.targets = ["tr"]; let id1 = JobPanel.identity(im); im.targets = ["en"]
let same1 = id1 != JobPanel.identity(im)
let fmod = Model(); fmod.kind = .file; fmod.files = [URL(fileURLWithPath: "/tmp/a.md"), URL(fileURLWithPath: "/tmp/b.md")]; fmod.detected = "de"; fmod.targets = ["tr"]
let fa = fmod.command()?.1 ?? []; fmod.manualLang = "en"; let fb2 = fmod.command()?.1 ?? []
let perFile = !fa.contains("--source-lang") && fb2.contains("--source-lang")
let round1 = rec1 && rep && where1 && same1 && perFile ? "round1" : "no-round1 \(rec1) \(rep) \(where1) \(same1) \(perFile) \(mq.stateText(mj))"
// A reading file given again: its languages; the layout goes to the worker; Edit Text…'s Markdown replaces the page
let rfd = FileManager.default.temporaryDirectory.appendingPathComponent("rf-\(getpid())")
try? FileManager.default.createDirectory(at: rfd, withIntermediateDirectories: true)
let rfp = rfd.appendingPathComponent("brief.html")
try? "<html><body><article class=\"item\"><h3>x</h3><div class=\"v\" data-v=\"de\">a <span class=\"gl\" title=\"x\">(y)</span></div><div class=\"v\" data-v=\"tr\">b</div></article><script type=\"application/json\" id=\"audmap\">{\"de\": {\"voice\": \"de-DE-ChristophNeural\", \"t\": {}}}</script></body></html>".write(to: rfp, atomically: true, encoding: .utf8)
// a newer page says how it was made (buildinfo): Mac voices for both languages, terms on (and term equivalents in its text:
// buildinfo "terms" alone no longer switches Terms on)
let rfq = rfd.appendingPathComponent("neu.html")
try? "<html><body><article class=\"item\"><h3>x</h3><div class=\"v\" data-v=\"de\">a</div><div class=\"v\" data-v=\"tr\">b <span class=\"gl\">(x)</span></div></article><script type=\"application/json\" id=\"buildinfo\">{\"langs\": [\"de\", \"tr\"], \"audio\": \"mac\", \"audio_langs\": [\"de\", \"tr\"], \"terms\": true}</script></body></html>".write(to: rfq, atomically: true, encoding: .utf8)
Store.shared.languages = ["en", "de", "tr"]; Store.shared.outputLayout = "file"
let rm = Model(); rm.kind = .file; rm.targets = ["en"]; rm.audio = "none"; rm.terms = false; rm.manualLang = "en"
rm.files = [rfp]; rm.output = "source"
// the page's own settings: exactly its languages (en from before goes), its source language, its recorded audio (audmap: DE, Microsoft)
let pageOK1 = rm.terms && rm.targets == ["tr"] && rm.source == "de" && rm.audio == "microsoft" && rm.audioLangs == ["de"] && rm.audioOff == ["tr"]
let dropped0 = rm.audioDropped == nil; rm.audio = "none"
let dropped = dropped0 && (rm.audioDropped ?? "").contains("German") && (rm.audioDropped ?? "").contains("Microsoft"); rm.audio = "microsoft"
let ra = rm.command()?.1 ?? []
rm.editFolder = rfd.appendingPathComponent("edit"); rm.editOf = rfp
let rb = rm.command()?.1 ?? []
let rebuildOK = rm.readingFile?.source == "de" && rm.readingFile?.langs == ["de", "tr"] && rm.targets == ["tr"]
  && ra.contains(rfp.path) && ra.firstIndex(of: "--layout").map { ra[$0 + 1] } == "file"
  && rb.contains(rfd.appendingPathComponent("edit/de.md").path) && rb.firstIndex(of: "--hedef").map { rb[$0 + 1] } == rfd.path ? "rebuild" : "no-rebuild \(rm.targets) \(ra)"
let qm = Model(); qm.kind = .file; qm.targets = ["en"]; qm.audio = "none"; qm.terms = false; qm.files = [rfq]
let pageOK2 = qm.audio == "mac" && qm.audioLangs == ["de", "tr"] && qm.terms && qm.targets == ["tr"]
qm.files = []                                       // the reading file goes: the window's choices from before it come back
let pageOK3 = qm.targets == ["en"] && qm.audio == "none" && !qm.terms
let rebuildAll = rebuildOK == "rebuild" && pageOK1 && pageOK2 && pageOK3 && dropped && qm.audioDropped == nil ? "rebuild"
  : "no-rebuild(\(rebuildOK) page \(pageOK1) terms \(rm.terms) \(rm.page?.terms as Any) \(rm.targets) \(rm.audio) \(rm.audioLangs) | \(pageOK2) \(qm.audio) | \(pageOK3) \(qm.targets) | dropped \(dropped))"
try? FileManager.default.removeItem(at: rfd)
// Hand test 09.12: dragging reorders (the worker's order follows); the global hotkey's key is changeable; a folder as source
let ds = Store.shared; ds.engineOrder = ["api:groq", "claude", "codex", "apple"]; ds.fallback = ["claude", "codex", "apple"]
ds.moveEngine("apple", to: "claude")
let dm2 = Model(); dm2.kind = .text; dm2.typed = "Ein Satz hier."; dm2.targets = ["tr"]; dm2.engine = "api:groq"
let dfb = (dm2.command()?.1 ?? []).firstIndex(of: "--fallback").map { (dm2.command()?.1 ?? [])[$0 + 1] } ?? ""
let drag = ds.engineOrder == ["api:groq", "apple", "claude", "codex"] && dfb == "apple,claude,codex"
  && Store.move("a", to: "c", in: ["a", "b", "c"]) == ["b", "c", "a"] && Store.move("c", to: "a", in: ["a", "b", "c"]) == ["c", "a", "b"]
ds.fallback = ["apple"]; ds.save()
let hk = ShortcutState.read(["\(sid2) - Make Bilingual Reading File - makeReadingFile": ["key_equivalent": "^~$r"]], id: sid2, hotkey: true, hotkeyKey: "^~$r")
let hc = SelectionHotKey.carbon("^~$t")
let hotkeyOK = hk[1].viaHotkey && hk[1].key == "^~$r" && hk[1].others == ["Make Bilingual Reading File"]
  && hc?.code == UInt32(kVK_ANSI_T) && hc?.mods == UInt32(controlKey | optionKey | shiftKey) && SelectionHotKey.carbon("^~$#") == nil
let fdir = FileManager.default.temporaryDirectory.appendingPathComponent("fold-\(getpid())")
try? FileManager.default.createDirectory(at: fdir.appendingPathComponent("de"), withIntermediateDirectories: true)
try? "{\"name\": \"de\"}".write(to: fdir.appendingPathComponent("de/meta.json"), atomically: true, encoding: .utf8)
try? "<html><div class=\"v\" data-v=\"de\">a</div></html>".write(to: fdir.appendingPathComponent("de/de.html"), atomically: true, encoding: .utf8)
let fm2 = Model(); fm2.kind = .file; fm2.files = [fdir.appendingPathComponent("de")]
let fm3 = Model(); fm3.kind = .file; fm3.files = [fdir]
let folderOK = fm2.files == [fdir.appendingPathComponent("de/de.html")] && fm2.readingFile?.source == "de" && fm2.startBlocker == nil
  && fm3.startBlocker != nil && !fm3.canStart
try? FileManager.default.removeItem(at: fdir)
let hand = drag && hotkeyOK && folderOK ? "handtest" : "no-handtest \(drag) \(hotkeyOK) \(folderOK) \(dfb) \(hk[1].others)"
// Engine chips (ÖNERİ-226): one stored order; the switched-on engines translate in it (chip 1 first), a click switches any chip,
// one stays on; a drop or a move reorders; Settings changes the window's engine
let ks = Store.shared; ks.engineOrder = ["api:groq", "claude", "codex", "apple"]; ks.fallback = ["api:groq", "apple"]
let four = { (l: [String]) in l.filter { ["api:groq", "claude", "codex", "apple"].contains($0) } }   // providers with a key on this Mac join the list
let km = Model(); km.kind = .text; km.typed = "Ein Satz hier."; km.targets = ["tr"]; km.engine = "claude"; km.followOrder()
let kfb = { () -> String in let c = km.command()?.1 ?? []; return c.firstIndex(of: "--fallback").map { c[$0 + 1] } ?? "" }
var chipsOK = four(km.chipOrder) == ["api:groq", "claude", "codex", "apple"] && km.engine == "api:groq"
km.toggleChip("claude"); km.toggleChip("api:groq")                         // chip 1 off: the next one on translates
chipsOK = chipsOK && km.engine == "claude" && ks.fallback == ["claude", "apple"] && kfb() == "apple"
km.dropChip("apple", on: "claude")                                         // Apple before Claude: Apple translates
chipsOK = chipsOK && km.engine == "apple" && four(ks.engineOrder) == ["api:groq", "apple", "claude", "codex"] && kfb() == "claude"
km.toggleChip("claude"); let lastOff = km.toggleChip("apple")              // the last one on stays on
chipsOK = chipsOK && !lastOff && ks.fallback == ["apple"] && km.engine == "apple"
km.translateFirst("codex")
chipsOK = chipsOK && km.engine == "codex" && km.chipOrder.first == "codex" && ks.fallback == ["codex", "apple"]
km.moveChip("apple", by: -1); km.moveChip("apple", by: -1)                 // Move Left twice: Apple to the front
ks.moveEngine("claude", to: km.chipOrder.first!)                           // dragged to the top in Settings, but off: no change
chipsOK = chipsOK && km.engine == "apple" && ks.chain == ["apple", "codex"]
let chips = chipsOK ? "chips" : "no-chips \(km.engine) \(ks.engineOrder) \(ks.fallback) \(kfb())"
ks.engineOrder = ["api:groq"] + Store.cliEngines; ks.fallback = ["api:groq", "apple"]; ks.save()
// Reading page colours: nothing passed while they are the page's own; a changed colour and frame style go as --colors
ks.selectPalette(Palette.originalID)   // the default is Pastel; Original keeps the page's own colours
let pm = Model(); pm.kind = .text; pm.typed = "Ein Satz hier."; pm.targets = ["tr"]
let noColors = !(pm.command()?.1 ?? []).contains("--colors")
ks.pageColors.light[0] = "#123456"; ks.pageColors.style = "dashed"; ks.pageColors.text = "#112233"; ks.save()
let pa = pm.command()?.1 ?? []
let pj = pa.firstIndex(of: "--colors").map { pa[$0 + 1] } ?? ""
let pr = Store()
let colorsOK = noColors && pj.contains("\"#123456\"") && pj.contains("\"style\":\"dashed\"") && pj.contains("\"text\":\"#112233\"") && !pj.contains("dark") && !pj.contains("fill")
  && pr.pageColors.light[0] == "#123456" && pr.pageColors.text == "#112233"
  && autoHighlightText(fill: "#fff3b0ff", page: "#000000", text: "#d9d4c7") == "#000000" && autoHighlightText(fill: "#f4ce144d", page: "#000000", text: "#d9d4c7") == "#d9d4c7" && Color(hex: "#f4ce144d").hex(alpha: true) == "#f4ce144d"
// Palettes (ÖNERİ-290): a change to Original went into "Original copy" (selected), Original stays; the others go as --palettes;
// + copies the selected palette right after it; − selects the next; a name another palette has is refused; the colours of
// earlier versions (pageColors, pageColorsMine) become palettes, the one in use selected
let copy = ks.selectedPalette
let palOK1 = copy.title == "Original copy" && !copy.locked && Palette.original.colors == PageColors() && ks.allPalettes.first?.locked == true
  && ks.palettes.map(\.id).starts(with: ["pastel", "highContrast", "warm"]) && pr.paletteID == copy.id
let pp = pm.command()?.1 ?? [], pjs = pp.firstIndex(of: "--palettes").map { pp[$0 + 1] } ?? ""
let palOK2 = pjs.contains("\"name\":\"Original copy\"") && pjs.contains("\"id\":\"pastel\"") && pjs.contains("\"name\":\"Pastel\"") && !pjs.contains("\"id\":\"original\"")
ks.selectPalette("pastel"); let dup = ks.duplicatePalette("pastel")
let palOK3 = dup?.title == "Pastel copy" && ks.palettes.firstIndex { $0.id == dup?.id } == 1 && ks.paletteID == dup?.id && ks.duplicatePalette("pastel")?.title == "Pastel copy 2"
  && !ks.renamePalette(dup!.id, to: "Warm") && ks.renamePalette(dup!.id, to: "Mine") && ks.selectedPalette.title == "Pastel copy 2"
ks.selectPalette(dup!.id); let di = ks.palettes.firstIndex { $0.id == dup!.id } ?? 0; ks.removePalette(dup!.id)
let palOK4 = ks.paletteID == ks.palettes[di].id && !ks.palettes.contains { $0.id == dup!.id } && !ks.allPalettes.contains { $0.title == "Mine" }
ks.showMarks = false; ks.save(); let marksKept = !Store().showMarks; ks.showMarks = true
var praw = (try? JSONSerialization.jsonObject(with: Data(contentsOf: ks.url))) as? [String: Any] ?? [:]
var pg = praw["general"] as? [String: Any] ?? [:]
let oldMine = PageColors().sentences(from: ks.pageColors).follow(from: PageColors()), oldCur: PageColors = { var c = PageColors(); c.light[0] = "#654321"; c.style = "dotted"; return c }()
pg.removeValue(forKey: "palettes"); pg.removeValue(forKey: "palette")
pg["pageColorsMine"] = try? JSONSerialization.jsonObject(with: JSONEncoder().encode(oldMine)); pg["pageColors"] = try? JSONSerialization.jsonObject(with: JSONEncoder().encode(oldCur))
praw["general"] = pg; try? JSONSerialization.data(withJSONObject: praw).write(to: ks.url)
let mg = Store(); mg.save()
let mgRaw = ((try? JSONSerialization.jsonObject(with: Data(contentsOf: mg.url))) as? [String: Any])?["general"] as? [String: Any] ?? [:]
let palOK5 = mg.palettes.contains { $0.title == "My Default Colors" && $0.colors == oldMine } && mg.selectedPalette.title == "My Colors" && mg.pageColors == oldCur
  && mgRaw["pageColors"] == nil && mgRaw["pageColorsMine"] == nil && (mgRaw["palettes"] as? [Any])?.count == 6
let levelsOK = palOK1 && palOK2 && palOK3 && palOK4 && palOK5 && marksKept
let colors = colorsOK && levelsOK ? "colors" : "no-colors \(noColors) \(palOK1) \(palOK2) \(palOK3) \(palOK4) \(palOK5) \(pj) \(mg.allPalettes.map(\.title))"
ks.palettes = Palette.shipped; ks.paletteID = Palette.originalID; ks.save()
// Audio languages: a saved choice with every language off does not silence a new job (chips on, no warning); source only
// records its one language; a click is the user's choice and is kept, all off then shows the warning
let am = Model(); am.kind = .text; am.typed = "Bugün hava çok güzel ve biz dışarıda kalıyoruz. Yarın yine geleceğiz."; am.analyse(); am.manualLang = "tr"
am.audio = "microsoft"; am.audioOff = ["tr", "de"]; am.targets = []
let a1 = am.audioLangs; am.targets = ["de"]; let a2 = am.audioLangs
am.toggleAudio("de"); let a3 = am.audioLangs, s3 = am.audioOff; am.toggleAudio("tr"); let a4 = am.audioLangs
// source only (no target): the source is recorded (its one chip shown selected, a click does not switch it off); a source whose
// language is not known yet is recorded too (the worker finds it)
let so = Model(); so.kind = .text; so.typed = am.typed; so.analyse(); so.manualLang = "tr"; so.targets = []; so.audio = "microsoft"; so.audioOff = ["tr"]
let want = Components.shared.audioReady ? "microsoft" : "none", arg = { (a: [String]) in a.firstIndex(of: "--audio").map { a[$0 + 1] } ?? "" }
let soA = so.command()?.1 ?? []; so.toggleAudio("tr")
let soLangs = so.jobLangs.count < 2 ? so.audioLangs : []
so.manualLang = "auto"; so.detected = ""; let soB = so.command()?.1 ?? []
let soOK = arg(soA) == want && !soA.contains("--audio-langs") && soLangs == ["tr"] && arg(soB) == want
let audioL = a1 == ["tr"] && a2 == ["tr", "de"] && a3 == ["tr"] && s3 == ["de"] && a4.isEmpty && soOK ? "audiolangs" : "no-audiolangs \(a1) \(a2) \(a3) \(s3) \(a4) \(soOK) \(arg(soA)) \(arg(soB)) \(soLangs)"
// Output and web pages (19.12.2026): 00 BR Files is the default and the folder of a source without a file (OKUMA_BR_FOLDER in
// tests); a palette shipped later (Bright) joins an existing list once, after the shipped ones, and stays away once removed;
// Source details go as --source-info for every source
let ow = Model(); ow.kind = .text; ow.typed = "https://example.org/artikel"; ow.analyse(); ow.output = "source"
let owA = ow.command()?.1 ?? [], hedef = { (a: [String]) in a.firstIndex(of: "--hedef").map { a[$0 + 1] } ?? "" }
Store.shared.sourceInfo = "top"; let owB = ow.command()?.1 ?? []; Store.shared.sourceInfo = "none"
ow.output = "brfiles"; let owC = ow.command()?.1 ?? []; ow.store.rememberFolder("/tmp/x"); ow.remember()
let brOK = Choices().output == "brfiles" && hedef(owA) == Store.brFolder && FileManager.default.fileExists(atPath: Store.brFolder)
  && hedef(owC) == Store.brFolder && !ow.store.recentFolders.contains(Store.brFolder) && ow.outputLabel == "00 BR Files"
let sinfo = { (a: [String]) in a.firstIndex(of: "--source-info").map { a[$0 + 1] } ?? "" }
let webOK = sinfo(owA) == "none" && sinfo(owB) == "top" && sinfo(m.command()?.1 ?? []) == "none"
var sraw = (try? JSONSerialization.jsonObject(with: Data(contentsOf: Store.shared.url))) as? [String: Any] ?? [:]
var sg = sraw["general"] as? [String: Any] ?? [:]
let mine = Palette(id: "mine-1", name: "Mine", colors: PageColors())
sg["palettes"] = try? JSONSerialization.jsonObject(with: JSONEncoder().encode(Palette.shipped.filter { $0.id != "bright" } + [mine]))
sg.removeValue(forKey: "palettesSeen"); sraw["general"] = sg
try? JSONSerialization.data(withJSONObject: sraw).write(to: Store.shared.url)
let ps1 = Store(); let ids1 = ps1.palettes.map(\.id)
ps1.palettes.removeAll { $0.id == "bright" }; ps1.save(); let ids2 = Store().palettes.map(\.id)
let seenOK = ids1 == ["pastel", "highContrast", "warm", "bright", "mine-1"] && ids2 == ["pastel", "highContrast", "warm", "mine-1"]
Store.shared.palettes = Palette.shipped; Store.shared.save()
// the page's ⋯ More > Open in Bilingual Reader: bilingual-reader://open?file=<the page's path, encoded as the page does>
let opage = FileManager.default.temporaryDirectory.appendingPathComponent("Über die Stadt \(UUID().uuidString).html")
try? "<html></html>".write(to: opage, atomically: true, encoding: .utf8)
let oq = opage.path.addingPercentEncoding(withAllowedCharacters: .alphanumerics) ?? ""
// an address of this app can be written by any page: only an HTML file that exists is taken from it
let addr = { (s: String) in URL(string: "bilingual-reader://" + s)! }
let words1 = "&words=%5B%7B%22w%22:%22a%22,%22lang%22:%22de%22,%22s%22:%22%22,%22t%22:%22%22%7D%5D"
let other = "/bin/ls"
let evil = try! JSONSerialization.data(withJSONObject: ["results": [["html": "/System/Applications/Calculator.app", "folder": "/System/Applications/Calculator.app"]]])
let mixed = try! JSONSerialization.data(withJSONObject: ["results": [["html": opage.path, "folder": "/System/Applications/Calculator.app"]]])
let addrOK = RetranslateRequest.from(addr("retranslate?paras=a0-0:1&file=" + other)) == nil && RetranslateRequest.from(addr("retranslate?paras=a0-0:1&file=" + oq))?.page.path == opage.path
  && WordCardsRequest.from(addr("cards?file=" + other + words1)) == nil && WordCardsRequest.from(addr("cards?file=" + oq + words1))?.page.path == opage.path
  && ServiceProvider.finishedWorker(evil.base64EncodedString()) == nil
  && ServiceProvider.finishedWorker(mixed.base64EncodedString())?.resultFolder == opage.deletingLastPathComponent().path
let openOK = AppDelegate.openFile(URL(string: "bilingual-reader://open?file=" + oq)!)?.path == opage.path
  && AppDelegate.openFile(URL(string: "bilingual-reader://open?file=%2Ftmp%2Fno-such-file.html")!) == nil
  && AppDelegate.openFile(URL(string: "bilingual-reader://retranslate?file=" + oq + "&paras=a0-0:1")!) == nil
try? FileManager.default.removeItem(at: opage)
let outweb = brOK && webOK && seenOK && openOK && addrOK ? "outweb" : "no-outweb \(brOK) \(webOK) \(seenOK) \(openOK) \(addrOK) \(hedef(owA)) \(ids1) \(ids2)"
// A new user: who translates is known before the job starts, by the engine's name on the screen; the order itself does not change
let fu = Store.shared; fu.engineOrder = ["api:groq"] + Store.cliEngines; fu.fallback = ["api:groq", "apple"]
let fm1 = Model(); fm1.kind = .text; fm1.applePairsFixed = true; fm1.typed = "Wer eine neue Sprache lernt, braucht Geduld."; fm1.analyse(); fm1.targets = ["tr", "en"]; fm1.engine = "api:groq"; fm1.level = ""
func known(_ key: Bool, _ tr: LanguageAvailability.Status, _ en: LanguageAvailability.Status) -> [String] {
  Keychain.fixed = key ? ["bilingual-reader-groq"] : []; fm1.applePairs = ["tr": tr, "en": en]
  return [fm1.translator("tr") ?? "-", fm1.translator("en") ?? "-", fm1.obstacles(["tr", "en"]), EngineNote.routing(fm1).contains("Groq") ? "Groq" : "here"]
}
var firsts = [known(false, .supported, .supported), known(false, .installed, .supported), known(true, .supported, .unsupported)]
fm1.level = "B1"; firsts.append(known(false, .installed, .installed))           // a level: the worker leaves Apple out
let fuArgs = fm1.command()?.1 ?? []; fm1.level = ""
fu.apiPreset = "ollama"; fu.apiModels["ollama"] = "qwen3:8b"; var goes = [fu.whereTextGoes]; fu.apiModels["ollama"] = "gpt-oss:120b-cloud"; goes.append(fu.whereTextGoes)
fu.apiURLs["ollama"] = "http://studio.local:11434/v1"; fu.apiModels["ollama"] = "qwen3:8b"; goes.append(fu.whereTextGoes)
fu.apiURLs["ollama"] = nil; fu.apiModels["ollama"] = nil; fu.apiPreset = "groq"; Keychain.fixed = nil
let perm = [(26, 1), (27, 2), (27, 3), (28, 0)].map { SelectionHotKey.permission(OperatingSystemVersion(majorVersion: $0.0, minorVersion: $0.1, patchVersion: 0)) }
let firstWant = [["-", "-", "Groq: no key saved. Apple: language pack not downloaded.", "Groq"], ["apple", "-", "Groq: no key saved. Apple: language pack not downloaded.", "here"],
                 ["api:groq", "api:groq", "", "Groq"], ["-", "-", "Groq: no key saved.", "Groq"]]
let firstOK = firsts == firstWant && fuArgs.firstIndex(of: "--engine").map { fuArgs[$0 + 1] } == "api:groq"
  && goes[0].contains("stays here") && !goes[1].contains("stays") && goes[1].contains("Ollama's servers") && goes[2].contains("studio.local") && !goes[2].contains("stays")
  && perm == ["Accessibility", "Device Control and Data Access", "Accessibility or System & App Protection Override", "Accessibility or System & App Protection Override"]
let firstUse = firstOK ? "firstuse" : "no-firstuse \(firsts) \(goes) \(perm)"
print(auto, src(), ui, Store().skippedComponents.contains("node") ? "skip" : "no-skip", defaults, kept ? "keep" : "no-keep", notified ? "notify" : "no-notify", migrated ? "migrate" : "no-migrate", api, hotkey, sourceOnly, sizing, chain, handoff, shortcuts, autoOK, langs, recent, round1, rebuildAll, hand, chips, colors, audioL, outweb, firstUse)
exit(0)
