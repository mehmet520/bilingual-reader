// worker_test.swift - runs the real worker through Worker.swift with the mock engine and checks the final state.
import Foundation
let a = CommandLine.arguments            // <python> <script> <input.md> <out dir> [stop]
let w = Worker()
setenv("OKUMA_CACHE", "off", 1)
w.start(python: a[1], arguments: [a[2], a[3], "--hedef", a[4], "--langs", "tr,en", "--engine", "mock", "--fallback", "none"],
        targets: ["tr", "en"])
if a.count > 5 && a[5] == "stop" {
  RunLoop.main.run(until: Date(timeIntervalSinceNow: 2.0))
  w.stop()
  RunLoop.main.run(until: Date(timeIntervalSinceNow: 3.0))
  let left = (try? FileManager.default.contentsOfDirectory(atPath: a[4])) ?? []
  print("phase=\(w.phase) left=\(left)")
  exit(w.phase == .stopped && left.isEmpty ? 0 : 1)
}
let end = Date(timeIntervalSinceNow: 120)
while (w.phase == .running) && Date() < end { RunLoop.main.run(until: Date(timeIntervalSinceNow: 0.2)) }
RunLoop.main.run(until: Date(timeIntervalSinceNow: 0.5))
let tr = w.langs["tr"]
print("phase=\(w.phase) html=\(w.resultHTML.isEmpty ? "-" : (w.resultHTML as NSString).lastPathComponent) tr=\(tr?.done ?? -1)/\(tr?.total ?? -1) warnings=\(w.warnings.count)")
exit(w.phase == .done && !w.resultHTML.isEmpty && tr?.done == tr?.total ? 0 : 1)
