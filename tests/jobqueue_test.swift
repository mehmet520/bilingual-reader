// jobqueue_test.swift - the job list's state machine (JobQueue.swift).
// No arguments: the model alone, launch and halt replaced; every transition, Stop while queued, Stop all, Remove.
// <python> <script> <input.md> <out dir>: the real worker with the mock engine: Stop shows "stopping" until the
// process has ended, a press meanwhile waits in line and then runs to "ready".
import Foundation
var fails: [String] = []
func check(_ c: Bool, _ what: String) { if !c { fails.append(what) } }
func spin(_ s: Double) { RunLoop.main.run(until: Date(timeIntervalSinceNow: s)) }
let a = CommandLine.arguments

if a.count < 5 {
  let q = JobQueue()
  var launched: [String] = [], halted: [String] = [], ends: [String] = []
  q.launch = { launched.append($0.label) }
  q.halt = { halted.append($0.label) }
  q.onEnd = { ends.append("\($0.label)=\($0.state)") }
  let none: Job.Command = { nil }
  let A = q.add(label: "A", command: none)
  check(A.state == .starting && launched.isEmpty, "first press: starting, the worker waits for pump")
  q.pump(); check(launched == ["A"], "pump starts A")
  let B = q.add(label: "B", command: none); q.pump()
  check(B.state == .queued && q.position(B) == 2 && launched == ["A"], "second press: queued 2nd")
  let A2 = q.add(label: "A", command: none)
  check(A2 === A && A.note == "Already working on this" && q.jobs.count == 2, "same source: its row is marked, no new row")
  q.progressed(A); check(A.state == .running, "first step: running")
  let C = q.add(label: "C", command: none); check(q.position(C) == 3, "third press: queued 3rd")
  q.remove(C); check(!q.jobs.contains { $0 === C }, "Remove takes a queued row away")
  q.remove(A); check(q.jobs.contains { $0 === A }, "Remove leaves a running row")
  q.stop(A); check(A.state == .stopping && halted == ["A"] && B.state == .queued, "Stop: stopping, the next one waits")
  let D = q.add(label: "D", command: none)
  check(D.state == .queued && q.position(D) == 3, "a press while stopping: a queued row, not dropped")
  q.ended(A, .stopped)
  check(A.state == .stopped && B.state == .starting && launched == ["A", "B"], "process ended: stopped, the next starts")
  q.stop(D); check(D.state == .stopped && !D.launched, "Stop while queued: stopped, never started")
  q.progressed(B); q.ended(B, .done); check(B.state == .ready && launched.count == 2, "done: ready, nothing left to start")
  let E = q.add(label: "E", command: none); q.pump(); q.ended(E, .failed)
  check(E.state == .failed && E.launched, "starting -> failed")
  let F = q.add(label: "F", command: none); q.pump(); q.progressed(F)
  let G = q.add(label: "G", command: none), H = q.add(label: "H", command: none)
  q.stopAll()
  check(F.state == .stopping && G.state == .stopped && H.state == .stopped, "Stop all: running stopping, queued stopped")
  q.ended(F, .stopped); check(F.state == .stopped && !launched.contains("G") && !launched.contains("H"), "Stop all: none of the queued starts")
  let W = q.addWindow(worker: Worker(), label: "W")
  let I = q.add(label: "I", command: none); q.pump()
  check(W.state == .starting && I.state == .starting && launched.last == "I", "a window job does not hold the line")
  q.stop(W); check(W.state == .stopping, "a window job: Stop -> stopping")
  q.ended(W, .stopped); q.ended(I, .done)
  check(q.busy.isEmpty, "all over: nothing busy")
  q.clearFinished(); check(q.jobs.isEmpty, "Close clears finished rows")
  check(ends == ["A=stopped", "B=ready", "E=failed", "F=stopped", "W=stopped", "I=ready"], "one end per job that ran: \(ends)")
  print(fails.isEmpty ? "states ok" : "FAIL: " + fails.joined(separator: "; "))
  exit(fails.isEmpty ? 0 : 1)
}

// The real worker: Stop -> stopping until the process ended -> stopped; the press meanwhile -> queued -> ready
setenv("OKUMA_CACHE", "off", 1)
let q = JobQueue()
var seen: [String: [JobState]] = [:]
q.observe { for j in q.jobs where seen[j.label]?.last != j.state { seen[j.label, default: []].append(j.state) } }
func cmd(_ out: String) -> Job.Command {
  { (python: a[1], arguments: [a[2], a[3], "--hedef", out, "--langs", "tr", "--engine", "mock", "--fallback", "none"], targets: ["tr"]) }
}
let one = q.add(label: "one", command: cmd(a[4] + "/one")); q.pump()
let until = Date(timeIntervalSinceNow: 90)   // on a Mac that is very busy the worker needs more than 20 s to start
while one.state != .running && Date() < until { spin(0.1) }
q.stop(one)
let stoppingAtOnce = one.state == .stopping
setenv("OKUMA_MOCK_DELAY", "0", 1)
let two = q.add(label: "two", command: cmd(a[4] + "/two")); q.pump()
let queuedAtOnce = two.state == .queued
let end = Date(timeIntervalSinceNow: 120)
while !(one.state.over && two.state.over) && Date() < end { spin(0.1) }
spin(0.3)
let left = (try? FileManager.default.contentsOfDirectory(atPath: a[4] + "/one")) ?? []
print("one=\((seen["one"] ?? []).map { "\($0)" }.joined(separator: ",")) two=\((seen["two"] ?? []).map { "\($0)" }.joined(separator: ",")) left=\(left.count)")
exit(stoppingAtOnce && queuedAtOnce && one.state == .stopped && two.state == .ready && left.isEmpty
     && seen["one"] == [.starting, .running, .stopping, .stopped] && seen["two"] == [.queued, .starting, .running, .ready] ? 0 : 1)
