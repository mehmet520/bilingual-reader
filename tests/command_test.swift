// command_test.swift - the worker command built by the window (test_all.sh, part 11).
// Prints the --source-lang value for a detected German text, then for Turkish chosen by hand.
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
print(auto, src())
exit(0)
