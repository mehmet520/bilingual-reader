// command_test.swift - the worker command built by the window (test_all.sh, part 11).
// Prints the --source-lang value for a detected German text, then for Turkish chosen by hand, then "ui" if --ui-lang is
// passed with de, tr or en.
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
print(auto, src(), ui)
exit(0)
