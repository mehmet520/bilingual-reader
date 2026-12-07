// command_test.swift - the worker command built by the window (test_all.sh, part 11).
// Prints the --source-lang value for a detected German text, then for Turkish chosen by hand, then "ui" if --ui-lang is
// passed with de, tr or en, then "skip" if a skipped component is remembered, then "defaults" if a service uses the saved defaults, then "keep" if
// "Use these settings for the shortcuts" saves them (no job), its "saved" line goes with the next change, then "notify" if the notification payload is right, then "migrate" if the first version's folders move,
// then "api" if the API engine passes its preset, URL and model and an older "groq" choice becomes that engine,
// then "hotkey" if the pasteboard comes back after ⌘C and the Services key is removed and restored,
// then "sourceonly" if no target makes a source-only command and summary and targetOrder is gone from settings.json.
import Foundation
import AppKit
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
let ui = u != nil && u! + 1 < a.count && ["de", "tr", "en"].contains(a[u! + 1]) ? "ui" : "no-ui"
Components.shared.skip("node")                       // saved in settings.json, read again by a new Store
// A service (no window) builds its command from the saved defaults, not from the last choices
Store.shared.defaults = Choices(targets: ["es"], engine: "apple", audio: "none", terms: false, output: "downloads")
let sm = ServiceProvider.modelWithDefaults(); sm.files = [URL(fileURLWithPath: "/tmp/x.md")]; sm.kind = .file
let sa = sm.command()?.1.joined(separator: " ") ?? ""
let defaults = sa.contains("--langs es --engine apple") && sa.contains("--audio none") && sa.contains("--hedef") ? "defaults" : "no-defaults"
// "Use as default": turning it on saves the choices at once (no job), a later change updates them, the toggle is kept
let dm = Model(); dm.targets = ["de", "ar"]; dm.engine = "openai"; dm.audio = "none"; dm.useForShortcuts()
let s1 = Store(); let savedShown = dm.savedAsDefaults; dm.targets = ["en"]; let s2 = Store()
let kept = s1.defaults.targets == ["de", "ar"] && s1.defaults.engine == "openai" && savedShown && !dm.savedAsDefaults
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
try? fm.trashItem(at: URL(fileURLWithPath: mh), resultingItemURL: nil)
// The API engine: preset, URL and model go to the worker; a saved "groq" choice (older versions) is the API engine
m.engine = "openai"; let aa = m.command()?.1 ?? []
let apiArgs = aa.firstIndex(of: "--api-preset").map { aa[$0 + 1] == Store.shared.apiPreset } == true
  && aa.firstIndex(of: "--api-url").map { aa[$0 + 1] == Store.shared.apiURL && !aa[$0 + 1].isEmpty } == true && aa.contains("--api-model")
Store.shared.last.engine = "groq"; Store.shared.save()
let api = apiArgs && Store().last.engine == "openai" ? "api" : "no-api"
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
print(auto, src(), ui, Store().skippedComponents.contains("node") ? "skip" : "no-skip", defaults, kept ? "keep" : "no-keep", notified ? "notify" : "no-notify", migrated ? "migrate" : "no-migrate", api, hotkey, sourceOnly)
exit(0)
