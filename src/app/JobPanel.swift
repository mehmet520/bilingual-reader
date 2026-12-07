// JobPanel.swift - a small floating panel for jobs started without the window (⌃⌥⇧T, ⌃⌥⇧R, the Services menu).
// Right after the press it shows the source and the current step with a Stop button; at the end "Reading file ready"
// with Open, Show in Finder and Close, or the error with Open Log and Close. It never takes the focus from the app in
// front (non-activating NSPanel, above other windows, top right like a HUD); it stays until Close (nothing opens by
// itself: Open does). A second press while a job runs shows "Already working on …" for
// the same selection and queues a different one. The notification comes only when the panel was closed before the end.
import AppKit
import SwiftUI

final class JobPanel: ObservableObject {
  static let shared = JobPanel()
  @Published var worker: Worker?
  @Published var source = ""
  @Published var queued: [String] = []            // sources waiting for their turn
  @Published var note = ""                        // "Already working on …"
  private var panel: NSPanel?
  private(set) var closedByUser = false

  /// Short name of a job's source: the file name(s), or the first words of the text
  static func label(_ m: Model) -> String {
    if m.kind == .file { return m.files.map(\.lastPathComponent).joined(separator: ", ") }
    let words = m.typed.split(whereSeparator: \.isWhitespace).prefix(6).joined(separator: " ")
    return m.typed.split(whereSeparator: \.isWhitespace).count > 6 ? words + " …" : words
  }

  static var pressedAt: Date?                     // the key press or service call (the log gives press -> panel)

  func begin(_ w: Worker, source s: String) {
    worker = w; source = s; note = ""; closedByUser = false
    show()
  }

  func show() {
    if panel == nil {
      let p = NSPanel(contentRect: NSRect(x: 0, y: 0, width: 380, height: 150),
                      styleMask: [.nonactivatingPanel, .titled, .fullSizeContentView, .utilityWindow], backing: .buffered, defer: false)
      p.titlebarAppearsTransparent = true; p.titleVisibility = .hidden
      p.standardWindowButton(.closeButton)?.isHidden = true
      p.standardWindowButton(.miniaturizeButton)?.isHidden = true; p.standardWindowButton(.zoomButton)?.isHidden = true
      p.isFloatingPanel = true; p.level = .floating; p.hidesOnDeactivate = false; p.becomesKeyOnlyIfNeeded = true
      p.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary]
      p.isMovableByWindowBackground = true
      let host = NSHostingView(rootView: JobPanelView(j: self))
      p.contentView = host
      panel = p
    }
    guard let p = panel else { return }
    let size = (p.contentView as? NSHostingView<JobPanelView>)?.fittingSize ?? NSSize(width: 380, height: 150)
    let area = (NSScreen.main ?? NSScreen.screens[0]).visibleFrame
    p.setFrame(NSRect(x: area.maxX - size.width - 16, y: area.maxY - size.height - 16, width: size.width, height: size.height), display: true)
    p.orderFrontRegardless()
    if let t = JobPanel.pressedAt {
      ServiceProvider.log.notice("panel shown \(Int(Date().timeIntervalSince(t) * 1000), privacy: .public) ms after the press")
      JobPanel.pressedAt = nil
    }
  }

  /// The job ended: the panel shows the result; "When finished" opens the file, then the panel closes after 30 s
  func finished(_ w: Worker) {
    guard w === worker else { return }
    note = ""
    if closedByUser || panel?.isVisible != true { Notifier.shared.post(w); return }
    show()                                        // it stays until Close: the result opens with Open
  }

  /// Another press while a job runs: the same source is not started twice
  func alreadyWorking(on s: String, queuedNow: Bool) {
    note = queuedNow ? LF("Queued: %@", s) : LF("Already working on %@", source)
    show()
  }

  func close(user: Bool) {
    if user { closedByUser = true }
    panel?.orderOut(nil)
    if worker?.phase != .running { worker = nil; ServiceProvider.panelClosed() }
  }
}

struct JobPanelView: View {
  @ObservedObject var j: JobPanel
  var body: some View {
    if let w = j.worker { JobPanelContent(j: j, w: w) } else { Color.clear.frame(width: 380, height: 10) }
  }
}

struct JobPanelContent: View {
  @ObservedObject var j: JobPanel
  @ObservedObject var w: Worker
  var body: some View {
    VStack(alignment: .leading, spacing: 8) {
      HStack(spacing: 8) {
        Image(nsImage: NSApp.applicationIconImage).resizable().frame(width: 28, height: 28)
        VStack(alignment: .leading, spacing: 1) {
          Text(title).font(.headline)
          Text(j.source).font(.callout).foregroundStyle(.secondary).lineLimit(1).truncationMode(.middle)
        }
      }
      // one line per step the job went through: ✓ done, a spinner for the current one, ✗ for the one that failed
      VStack(alignment: .leading, spacing: 4) {
        ForEach(Array(w.steps.enumerated()), id: \.offset) { i, st in
          let current = i == w.steps.count - 1
          HStack(spacing: 6) {
            if current && (w.phase == .running || w.phase == .idle) { ProgressView().controlSize(.mini).frame(width: 14) }
            else if current && w.phase != .done { Image(systemName: "xmark.circle.fill").foregroundStyle(.red).frame(width: 14) }
            else { Image(systemName: "checkmark").foregroundStyle(.green).frame(width: 14) }
            Text(stepName(st)).font(.callout)
            Spacer()
            if st == "translate", let p = translating, p.total > 0 { Text("\(p.done)/\(p.total)").font(.caption).monospacedDigit().foregroundStyle(.secondary) }
          }
        }
        if w.steps.isEmpty && w.phase == .running {
          HStack(spacing: 6) { ProgressView().controlSize(.mini).frame(width: 14); Text(stepName("read")).font(.callout) }
        }
      }
      switch w.phase {
      case .done:
        Label(w.results.count > 1 ? LF("%d reading files ready", w.results.count) : L("Reading file ready"), systemImage: "checkmark.circle.fill")
          .foregroundStyle(.green).font(.callout.weight(.semibold))
        if w.results.count > 1 || !w.fileErrors.isEmpty { ResultList(w: w) }
        else { Text((w.resultHTML as NSString).lastPathComponent).font(.caption).foregroundStyle(.secondary).lineLimit(1).truncationMode(.middle) }
      case .failed, .stopped:
        Text(w.phase == .stopped ? L("Stopped; nothing is left behind.") : w.error).font(.callout).foregroundStyle(.orange)
          .lineLimit(4).fixedSize(horizontal: false, vertical: true)
      default: EmptyView()
      }
      if !j.note.isEmpty { Text(j.note).font(.caption).foregroundStyle(.secondary) }
      if !j.queued.isEmpty { Text(LF("Queued: %@", j.queued.joined(separator: " · "))).font(.caption).foregroundStyle(.secondary).lineLimit(2) }
      HStack {
        Spacer()
        switch w.phase {
        case .running, .idle:
          Button(L("Stop")) { w.stop() }
        case .done:
          Button(L("Show in Finder")) { NSWorkspace.shared.activateFileViewerSelecting([URL(fileURLWithPath: w.resultHTML)]) }
          Button(L("Open")) { NSWorkspace.shared.open(URL(fileURLWithPath: w.resultHTML)) }.keyboardShortcut(.defaultAction)
          Button(L("Close")) { j.close(user: true) }
        case .failed, .stopped:
          if w.phase == .failed { Button(L("Open Log")) { NSWorkspace.shared.open(URL(fileURLWithPath: AppPaths.log(script: Store.shared.workerScript))) } }
          Button(L("Close")) { j.close(user: true) }
        }
      }.controlSize(.small)
    }
    .padding(14)
    .frame(width: 380, alignment: .leading)
    .background(.regularMaterial)
  }

  var title: String {
    switch w.phase {
    case .done: return L("Finished")
    case .failed: return L("The reading file could not be made")
    case .stopped: return L("Stopped")
    default: return L("Making the reading file…")
    }
  }
  var translating: LangProgress? { w.stage == "translate" ? w.langOrder.compactMap { w.langs[$0] }.first { $0.done < $0.total } ?? w.langOrder.compactMap { w.langs[$0] }.last : nil }
  func stepName(_ st: String) -> String {
    switch st {
    case "captions": return L("Getting the captions from YouTube")
    case "punctuate": return L("Fixing punctuation")
    case "language": return L("Detecting the language")
    case "split": return L("Finding sentences")
    case "translate":
      if let p = translating { return LF("Translating into %@", langName(p.id)) }
      return L("Translating")
    case "check": return L("Checking the structure")
    case "audio": return L("Recording audio and building the page")
    case "page": return L("Building the page")
    default: return L("Reading")
    }
  }
}
