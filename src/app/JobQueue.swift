// JobQueue.swift - every job the app runs, as rows of one list; the floating panel (JobPanel), the menu-bar menu and the
// window read it. A row's states:
//   starting -> running (the first step came) -> ready | failed
//   starting | running -> Stop -> stopping (until the process has really ended) -> stopped
//   queued (waits for the job in front; Stop or Remove) -> starting
// Jobs without the window (⌃⌥⇧T, ⌃⌥⇧R, the Services menu) run one at a time in the order of the presses; a job of the
// window starts at once (the window shows it). A press is never dropped: its row appears at once, and the same source
// again marks the row that already has it.
import Foundation
import Combine
import os

enum JobState: Equatable {
  case starting, running, stopping, queued, ready, failed, stopped
  var active: Bool { self == .starting || self == .running || self == .stopping }
  var over: Bool { self == .ready || self == .failed || self == .stopped }
}

final class Job: ObservableObject, Identifiable {
  typealias Command = () -> (python: String, arguments: [String], targets: [String])?
  let id = UUID()
  let label: String
  var key = ""                                  // source and settings: a second press with the same key marks this row
  let fromWindow: Bool
  let worker: Worker
  let command: Command                          // nil result: the command could not be made, the job fails
  @Published fileprivate(set) var state: JobState
  @Published var note = ""                      // "Already working on this"
  fileprivate(set) var launched = false         // the worker was started (a job stopped in the queue never was)
  fileprivate(set) var notice = false           // not a job: what waits in the main window (it could not come forward)
  fileprivate var subs: Set<AnyCancellable> = []
  init(label: String, fromWindow: Bool, worker: Worker, command: @escaping Command, state: JobState) {
    self.label = label; self.fromWindow = fromWindow; self.worker = worker; self.command = command; self.state = state
  }
}

final class JobQueue: ObservableObject {
  static let shared = JobQueue()
  static let log = Logger(subsystem: AppPaths.appID, category: "jobs")
  @Published private(set) var jobs: [Job] = []
  /// Starts a job's worker; the model tests replace it and drive the progress and the end by hand
  var launch: ((Job) -> Void)?
  /// Stops a job's process; the tests replace it
  var halt: ((Job) -> Void)?
  /// A job ended (ready, failed or stopped after it ran)
  var onEnd: ((Job) -> Void)?
  /// A job made its reading files (the app puts them into the recent list)
  var onReady: ((Job) -> Void)?
  private var observers: [() -> Void] = []

  /// Called after every change of the list or of a row's state (the menu-bar icon, the panel's size)
  func observe(_ f: @escaping () -> Void) { observers.append(f) }
  private func changed() { objectWillChange.send(); DispatchQueue.main.async { self.observers.forEach { $0() } } }
  private func set(_ j: Job, _ s: JobState) {
    guard j.state != s else { return }
    JobQueue.log.notice("job \(j.label.prefix(30), privacy: .public): \(String(describing: j.state), privacy: .public) -> \(String(describing: s), privacy: .public)")
    j.state = s; changed()
  }

  /// The job without the window that runs (or starts, or is stopping): the next one waits for its end
  var current: Job? { jobs.first { !$0.fromWindow && $0.state.active } }
  var waiting: [Job] { jobs.filter { $0.state == .queued } }
  /// Jobs that run or wait: the count next to the menu-bar icon
  var busy: [Job] { jobs.filter { $0.state.active || $0.state == .queued } }
  /// Place in line, the running job being the 1st: "Queued (2nd)"
  func position(_ j: Job) -> Int { (waiting.firstIndex { $0 === j } ?? 0) + (current == nil ? 1 : 2) }

  /// A press: a new row at once (starting, or queued behind a running job); the same source again marks its row.
  /// The worker starts with pump(), after the caller has shown the row.
  @discardableResult
  func add(label: String, key: String = "", command: @escaping Job.Command, worker: Worker = Worker()) -> Job {
    let k = key.isEmpty ? label : key
    if let same = jobs.first(where: { !$0.fromWindow && ($0.key.isEmpty ? $0.label : $0.key) == k && ($0.state == .queued || $0.state == .starting || $0.state == .running) }) {
      same.note = same.state == .queued ? L("Already in the queue") : L("Already working on this")
      changed()
      return same
    }
    let j = Job(label: label, fromWindow: false, worker: worker, command: command, state: current == nil ? .starting : .queued)
    j.key = k; worker.source = label
    JobQueue.log.notice("job \(label.prefix(30), privacy: .public): added \(String(describing: j.state), privacy: .public)")
    jobs.append(j); changed()
    return j
  }

  /// A job of the window: its worker is started by the window right after this; it does not wait for the others
  @discardableResult
  func addWindow(worker: Worker, label: String) -> Job {
    let j = Job(label: label, fromWindow: true, worker: worker, command: { nil }, state: .starting)
    worker.source = label
    j.launched = true
    jobs.append(j); changed()
    wire(j)
    return j
  }

  /// A job that ran outside the app (the command line) and ended: a finished row (Ready or Failed) in the list
  @discardableResult
  func addFinished(label: String, worker: Worker) -> Job {
    let j = Job(label: label, fromWindow: false, worker: worker, command: { nil }, state: worker.phase == .done ? .ready : .failed)
    j.launched = true
    jobs.append(j); changed()
    if j.state == .ready { onReady?(j) }
    return j
  }

  /// A line about the main window, which macOS did not bring forward (⌃⌥⌘R from Finder): its Open brings it; one at a time
  func addNotice(_ label: String) {
    jobs.removeAll { $0.notice }
    let j = Job(label: label, fromWindow: false, worker: Worker(), command: { nil }, state: .ready)
    j.notice = true; jobs.append(j); changed()
  }
  func removeNotices() { if jobs.contains(where: { $0.notice }) { jobs.removeAll { $0.notice }; changed() } }

  /// Starts the next job when none runs
  func pump() {
    if let c = current { if !c.launched { start(c) }; return }
    guard let n = waiting.first else { return }
    set(n, .starting)
    start(n)
  }

  private func start(_ j: Job) {
    j.launched = true
    if let launch { launch(j); return }
    guard let c = j.command() else {
      if j.worker.error.isEmpty { j.worker.error = L("The job could not be started.") }
      j.worker.phase = .failed
      ended(j, .failed)
      return
    }
    wire(j)
    j.worker.start(python: c.python, arguments: c.arguments, targets: c.targets)
  }

  /// The worker tells the row: the first step makes it running, Stop (also the window's own) makes it stopping, the end
  /// (once per job) makes it ready, failed or stopped
  private func wire(_ j: Job) {
    j.worker.$steps.sink { [weak self, weak j] s in
      guard let self, let j, !s.isEmpty else { return }
      DispatchQueue.main.async { self.progressed(j) }
    }.store(in: &j.subs)
    j.worker.$stopping.sink { [weak self, weak j] s in
      guard let self, let j, s, j.state == .starting || j.state == .running else { return }
      DispatchQueue.main.async { if j.state == .starting || j.state == .running { self.set(j, .stopping) } }
    }.store(in: &j.subs)
    let previous = j.worker.onFinish
    j.worker.onFinish = { [weak self] w in
      w.onFinish = previous
      previous?(w)
      self?.ended(j, w.phase)
    }
  }

  func progressed(_ j: Job) { if j.state == .starting { set(j, .running) } }

  func ended(_ j: Job, _ p: Phase) {
    j.subs.removeAll()
    set(j, p == .done ? .ready : p == .stopped ? .stopped : .failed)
    if j.state == .ready { onReady?(j) }
    onEnd?(j)
    pump()
  }

  /// Stop on a row: a queued job leaves the line; a running one shows "Stopping…" until its process has ended
  func stop(_ j: Job) {
    switch j.state {
    case .queued: set(j, .stopped)
    case .starting, .running:
      guard j.launched else { set(j, .stopped); return }
      set(j, .stopping)
      if let halt { halt(j) } else { j.worker.stop() }
    default: break
    }
  }

  func stopAll() {
    waiting.forEach { set($0, .stopped) }       // first, so none of them starts when the running one ends
    jobs.filter { $0.state == .starting || $0.state == .running }.forEach { stop($0) }
  }

  /// Remove on a row: only a queued or finished one; a running job is stopped first
  func remove(_ j: Job) {
    guard j.state == .queued || j.state.over else { return }
    jobs.removeAll { $0 === j }; changed()
  }

  /// Close: the finished rows go, the running and queued stay
  func clearFinished() {
    guard jobs.contains(where: { $0.state.over }) else { return }
    jobs.removeAll { $0.state.over }; changed()
  }

  /// The row's state in words (the panel and the menu-bar menu)
  func stateText(_ j: Job) -> String {
    switch j.state {
    case .starting: return L("Starting…")
    case .running: return L("Running")
    case .stopping: return L("Stopping…")
    case .queued:
      let f = NumberFormatter(); f.numberStyle = .ordinal
      f.locale = Locale(identifier: Bundle.main.preferredLocalizations.first ?? "en")
      return LF("Queued (%@)", f.string(from: NSNumber(value: position(j))) ?? "\(position(j))")
    case .ready: return j.worker.untranslated > 0 ? LF("Ready, %d sentences untranslated", j.worker.untranslated) : L("Ready")
    case .failed: return L("Failed")
    case .stopped: return L("Stopped")
    }
  }
}
