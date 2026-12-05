// command_test.swift - the worker command built by the window (test_all.sh, part 11).
// Prints the --source-lang value for a detected German text, then for Turkish chosen by hand, then "ui" if --ui-lang is
// passed with de, tr or en, then "skip" if a skipped component is remembered, then "defaults" if a service uses the saved defaults, then "keep" if
// "Use as default" saves and updates the defaults without a job, then "notify" if the notification payload is right.
import Foundation
let m = Model()
m.kind = .text
m.typed = "Nach zwanzig Jahren als Lehrer habe ich eine Umschulung zum Fachinformatiker begonnen. Das war eine gute Entscheidung."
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
let dm = Model(); dm.targets = ["de", "ar"]; dm.engine = "groq"; dm.audio = "none"; dm.makeDefault = true
let s1 = Store(); dm.targets = ["en"]; let s2 = Store(); dm.makeDefault = false; let s3 = Store()
let kept = s1.defaults.targets == ["de", "ar"] && s1.defaults.engine == "groq" && s1.useAsDefault && s2.defaults.targets == ["en"] && !s3.useAsDefault
// The notification the app posts when a job ends: a finished file (Open, Show in Finder) and an error (Open Log)
let nw = Worker(); nw.phase = .done; nw.resultHTML = "/tmp/x/x.html"; nw.resultFolder = "/tmp/x"
let ok1 = Notifier.content(for: nw); nw.phase = .failed; nw.error = "pandoc is missing"
let ok2 = Notifier.content(for: nw)
let notified = ok1.categoryIdentifier == "done" && ok1.userInfo["html"] as? String == "/tmp/x/x.html" && ok1.body.hasPrefix("x.html")
  && ok2.categoryIdentifier == "failed" && ok2.body == "pandoc is missing" && ok2.userInfo["log"] != nil
print(auto, src(), ui, Store().skippedComponents.contains("node") ? "skip" : "no-skip", defaults, kept ? "keep" : "no-keep", notified ? "notify" : "no-notify")
exit(0)
