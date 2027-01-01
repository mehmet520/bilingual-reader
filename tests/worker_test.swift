// worker_test.swift - runs the real worker through Worker.swift with the mock engine and checks the final state.
// Modes: (none) one job; stop; stop-next (Stop, then a new job runs); multi (two sources, one fails); runfail (no python);
// stop-late (Stop when the last file is done); stop-deaf (a worker that does not answer Stop); skipwait (a provider's limit); ocrwait (text recognition that takes long)
import Foundation
let a = CommandLine.arguments            // <python> <script> <input.md> <out dir> [mode]
let mode = a.count > 5 ? a[5] : ""
setenv("OKUMA_CACHE", "off", 1)
var ends = 0                              // onFinish calls: exactly one per job
func job(_ w: Worker, inputs: [String], out: String, python: String = a[1]) {
  w.onFinish = { _ in ends += 1 }
  w.start(python: python, arguments: [a[2]] + inputs + ["--hedef", out, "--langs", "tr,en", "--engine", "mock", "--fallback", "none"],
          targets: ["tr", "en"])
}
func waitEnd(_ w: Worker, _ s: Double = 120) {
  let end = Date(timeIntervalSinceNow: s)
  while (w.phase == .running || ends == 0) && Date() < end { RunLoop.main.run(until: Date(timeIntervalSinceNow: 0.2)) }
  RunLoop.main.run(until: Date(timeIntervalSinceNow: 0.5))
}
let w = Worker()
switch mode {
case "skipwait":
  // ÖNERİ-275: a fake worker reports a limit wait with the engines after it; "Continue with Apple" reaches it through the
  // control file (it writes what it read into <out dir>/control.txt)
  let fake = a[4] + "/fake.py"
  try? FileManager.default.createDirectory(atPath: a[4], withIntermediateDirectories: true)
  try! """
  import json, os, sys, time
  print(json.dumps({"event": "waiting", "engine": "Groq", "seconds": 40, "reason": "limit", "next": [{"name": "apple", "label": "Apple"}]}), flush=True)
  f = os.environ["OKUMA_CONTROL"]; t = ""
  for _ in range(100):
      t = open(f).read().strip()
      if t: break
      time.sleep(0.1)
  open(os.path.join(sys.argv[1], "control.txt"), "w").write(t)
  print(json.dumps({"event": "progress", "stage": "translate", "lang": "tr", "done": 1, "total": 1, "engine": "apple"}), flush=True)
  """.write(toFile: fake, atomically: true, encoding: .utf8)
  w.onFinish = { _ in ends += 1 }
  w.start(python: a[1], arguments: [fake, a[4]], targets: ["tr"])
  let until = Date(timeIntervalSinceNow: 10)
  while w.waitNext.isEmpty && Date() < until { RunLoop.main.run(until: Date(timeIntervalSinceNow: 0.1)) }
  let shown = w.waitNext.map { $0.label } == ["Apple"] && !w.waiting.isEmpty
  w.continueWith("apple")
  waitEnd(w, 15)
  let got = (try? String(contentsOfFile: a[4] + "/control.txt", encoding: .utf8)) ?? ""
  print("shown=\(shown) control=\(got) waiting=\(w.waiting.isEmpty ? "cleared" : w.waiting)")
  exit(shown && got == "skip apple" && w.waiting.isEmpty ? 0 : 1)
case "stop-deaf":
  // a worker that does not answer Stop, and a helper of its own that keeps its output open: the job ends all the same, once, as stopped
  let fake = a[4] + "/fake.py"
  try? FileManager.default.createDirectory(atPath: a[4], withIntermediateDirectories: true)
  try! """
  import json, os, signal, subprocess, time
  os.setpgrp(); signal.signal(signal.SIGTERM, signal.SIG_IGN)
  subprocess.Popen(["/bin/sleep", "25"], start_new_session=True)
  print(json.dumps({"event": "progress", "stage": "read"}), flush=True); time.sleep(60)
  """.write(toFile: fake, atomically: true, encoding: .utf8)
  w.onFinish = { _ in ends += 1 }
  w.start(python: a[1], arguments: [fake], targets: [])
  let until = Date(timeIntervalSinceNow: 15)
  while w.stage.isEmpty && Date() < until { RunLoop.main.run(until: Date(timeIntervalSinceNow: 0.1)) }
  w.stop(); let t0 = Date(); let waits = w.stopping && w.phase == .running
  while ends == 0 && Date().timeIntervalSince(t0) < 15 { RunLoop.main.run(until: Date(timeIntervalSinceNow: 0.1)) }
  let took = Date().timeIntervalSince(t0)
  print("waits=\(waits) phase=\(w.phase) ends=\(ends) \(took < 15 ? "ended" : "still waiting")")
  exit(waits && w.phase == .stopped && ends == 1 && took >= 2 && took < 10 ? 0 : 1)
case "ocrwait":
  // text recognition that takes long: the line without buttons, gone with the next progress
  let fake = a[4] + "/fake.py"
  try? FileManager.default.createDirectory(atPath: a[4], withIntermediateDirectories: true)
  try! """
  import json, time
  for e in ({"event": "progress", "stage": "read"}, {"event": "waiting", "reason": "ocr"}, {"event": "progress", "stage": "read"}):
      print(json.dumps(e), flush=True); time.sleep(1)
  """.write(toFile: fake, atomically: true, encoding: .utf8)
  w.onFinish = { _ in ends += 1 }
  w.start(python: a[1], arguments: [fake], targets: [])
  var seen: [String] = []
  let until = Date(timeIntervalSinceNow: 15)
  while ends == 0 && Date() < until { RunLoop.main.run(until: Date(timeIntervalSinceNow: 0.1)); if seen.last != w.waiting && ends == 0 { seen.append(w.waiting) } }
  print("line=\(seen) buttons=\(w.waitNext.count) steps=\(w.steps)")
  exit(seen == ["", L("macOS is preparing its text recognition; this can take a few minutes."), ""] && w.waitNext.isEmpty && w.steps == ["read"] ? 0 : 1)
case "stop-late":
  // Stop when the last file is already in its place: the worker ends as done (exit code 0), the window shows the result
  let fake = a[4] + "/fake.py"
  try? FileManager.default.createDirectory(atPath: a[4], withIntermediateDirectories: true)
  try! """
  import json, os, signal, time
  os.setpgrp(); got = []; signal.signal(signal.SIGTERM, lambda *_: got.append(1))
  print(json.dumps({"event": "progress", "stage": "page"}), flush=True)
  while not got: time.sleep(0.05)
  print(json.dumps({"event": "file_done", "source": "a.md", "html": "/tmp/a.html", "folder": "/tmp", "langs": ["tr"]}), flush=True)
  print(json.dumps({"event": "finished", "ok": 1, "failed": 0}), flush=True)
  """.write(toFile: fake, atomically: true, encoding: .utf8)
  w.onFinish = { _ in ends += 1 }
  w.start(python: a[1], arguments: [fake], targets: ["tr"])
  let ready = Date(timeIntervalSinceNow: 10)
  while w.stage != "page" && Date() < ready { RunLoop.main.run(until: Date(timeIntervalSinceNow: 0.05)) }
  w.stop(); waitEnd(w, 15)
  print("phase=\(w.phase) html=\(w.resultHTML) ends=\(ends)")
  exit(w.phase == .done && w.resultHTML == "/tmp/a.html" && ends == 1 ? 0 : 1)
case "stop", "stop-next":
  job(w, inputs: [a[3]], out: a[4])
  RunLoop.main.run(until: Date(timeIntervalSinceNow: 2.0))
  w.stop()
  let until = Date(timeIntervalSinceNow: 10)
  while ends == 0 && Date() < until { RunLoop.main.run(until: Date(timeIntervalSinceNow: 0.2)) }
  let left = (try? FileManager.default.contentsOfDirectory(atPath: a[4])) ?? []
  if mode == "stop" {
    print("phase=\(w.phase) left=\(left) ends=\(ends)")
    exit(w.phase == .stopped && left.isEmpty && ends == 1 ? 0 : 1)
  }
  // the next job on the same Worker: its result is its own, the stopped job's late end changes nothing
  setenv("OKUMA_MOCK_DELAY", "0", 1)
  ends = 0
  job(w, inputs: [a[3]], out: a[4] + "-next")
  waitEnd(w)
  print("phase=\(w.phase) ends=\(ends) html=\(w.resultHTML.isEmpty ? "-" : (w.resultHTML as NSString).lastPathComponent)")
  exit(w.phase == .done && ends == 1 && !w.resultHTML.isEmpty ? 0 : 1)
case "multi":
  job(w, inputs: [a[3], a[3] + "-missing.md"], out: a[4])
  waitEnd(w)
  print("phase=\(w.phase) ends=\(ends) results=\(w.results.count) errors=\(w.fileErrors.count) warnings=\(w.warnings.count)")
  exit(w.phase == .done && ends == 1 && w.results.count == 1 && w.fileErrors.count == 1 && !w.warnings.isEmpty ? 0 : 1)
case "firstuse":
  // the real worker with engines that can't (first_use_worker.py): Groq at its limit, Apple goes on; then no key and no language pack
  func run(_ plan: String) -> Worker {
    setenv("FIRST_USE", plan, 1); ends = 0
    let x = Worker(); x.onFinish = { _ in ends += 1 }
    x.start(python: a[1], arguments: [a[2], a[3], "--hedef", a[4], "--langs", "tr", "--engine", "api:groq", "--fallback", "apple", "--source-lang", "de", "--ui-lang", "en"], targets: ["tr"])
    waitEnd(x); return x
  }
  let one = run("groq=limit apple=ok"), two = run("groq=no_key apple=no_pack"), three = run("groq=no_key apple=ok")
  print("\(one.warnings) | \(two.error) | \(two.errorCode) \(two.warnings) | \(three.phase) \(three.warnings) \(three.langs["tr"]?.engine ?? "-")")
  exit(one.warnings == ["Turkish: Groq failed (its limit is reached); Apple took over."] && two.phase == .failed && two.errorCode == "no_engine" && two.warnings.isEmpty
       && two.error.contains("Groq: no key is saved.") && !two.error.contains("api:") && three.phase == .done && three.warnings.isEmpty && three.langs["tr"]?.engine == "Apple" ? 0 : 1)
case "runfail":
  job(w, inputs: [a[3]], out: a[4], python: "/nonexistent/python3")
  RunLoop.main.run(until: Date(timeIntervalSinceNow: 0.5))
  print("phase=\(w.phase) ends=\(ends) error=\(w.error.prefix(40))")
  exit(w.phase == .failed && ends == 1 && !w.error.isEmpty ? 0 : 1)
default:
  job(w, inputs: [a[3]], out: a[4])
  waitEnd(w)
  let tr = w.langs["tr"]
  print("phase=\(w.phase) html=\(w.resultHTML.isEmpty ? "-" : (w.resultHTML as NSString).lastPathComponent) tr=\(tr?.done ?? -1)/\(tr?.total ?? -1) warnings=\(w.warnings.count) ends=\(ends)")
  exit(w.phase == .done && !w.resultHTML.isEmpty && tr?.done == tr?.total && ends == 1 ? 0 : 1)
}
