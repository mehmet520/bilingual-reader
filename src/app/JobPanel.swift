// JobPanel.swift - the floating list of jobs (JobQueue): one row per press, shown at once (also while an older job is
// still stopping). A row shows its source and state: Starting…, the steps with ✓ and Stop, Stopping… until the process
// has ended, Queued (2nd) with Remove, Ready with Open and Show in Finder, Failed with Open Log, Stopped. At the bottom
// Stop all and Close. It never takes the focus from the app in front (non-activating NSPanel, above other windows, top
// right like a HUD) and stays until Close; a job that ends while the panel is closed posts a notification.
import AppKit
import SwiftUI

final class JobPanel: ObservableObject {
  static let shared = JobPanel()
  private var panel: NSPanel?
  private(set) var closedByUser = false

  init() {
    JobQueue.shared.onEnd = { [weak self] j in self?.finished(j) }
    JobQueue.shared.observe { [weak self] in self?.fit() }
  }

  /// Short name of a job's source: the file name(s), or the first words of the text
  static func label(_ m: Model) -> String {
    if m.kind == .file { return m.files.map(\.lastPathComponent).joined(separator: ", ") }
    let words = m.typed.split(whereSeparator: \.isWhitespace).prefix(6).joined(separator: " ")
    return m.typed.split(whereSeparator: \.isWhitespace).count > 6 ? words + " …" : words
  }

  /// The same job: the same source (files, text, link) with the same languages, engine, audio and folder
  static func identity(_ m: Model) -> String {
    let src = m.kind == .file ? m.files.map(\.path).joined(separator: "|") : (m.ytURL.isEmpty ? String(m.typed.hashValue) : m.ytURL)
    return [src, m.source, m.targets.joined(separator: ","), m.engine, m.audio, m.output].joined(separator: "·")
  }

  static var pressedAt: Date?                     // the key press or service call (the log gives press -> row)

  func show() {
    closedByUser = false
    if panel == nil {
      let p = NSPanel(contentRect: NSRect(x: 0, y: 0, width: 400, height: 150),
                      styleMask: [.nonactivatingPanel, .titled, .fullSizeContentView, .utilityWindow], backing: .buffered, defer: false)
      p.titlebarAppearsTransparent = true; p.titleVisibility = .hidden
      p.standardWindowButton(.closeButton)?.isHidden = true
      p.standardWindowButton(.miniaturizeButton)?.isHidden = true; p.standardWindowButton(.zoomButton)?.isHidden = true
      p.isFloatingPanel = true; p.level = .floating; p.hidesOnDeactivate = false; p.becomesKeyOnlyIfNeeded = true
      p.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary]
      p.isMovableByWindowBackground = true
      p.contentView = NSHostingView(rootView: JobPanelView(q: JobQueue.shared, close: { JobPanel.shared.close() }))
      panel = p
      let area = (NSScreen.main ?? NSScreen.screens[0]).visibleFrame
      p.setFrameTopLeftPoint(NSPoint(x: area.maxX - 400 - 16, y: area.maxY - 16))
    }
    fit()
    panel?.orderFrontRegardless()
    if let t = JobPanel.pressedAt {
      ServiceProvider.log.notice("row shown \(Int(Date().timeIntervalSince(t) * 1000), privacy: .public) ms after the press")
      JobPanel.pressedAt = nil
    }
  }

  /// The list grew or shrank: the panel keeps its top edge where it is (it may have been moved)
  private func fit() {
    guard let p = panel, let host = p.contentView as? NSHostingView<JobPanelView> else { return }
    host.layoutSubtreeIfNeeded()
    let size = host.fittingSize, top = p.frame.maxY
    p.setFrame(NSRect(x: p.frame.minX, y: top - size.height, width: size.width, height: size.height), display: true)
  }

  /// A job ended: its row shows the result; a notification only when the panel is closed (not for the window's jobs)
  private func finished(_ j: Job) {
    if !j.fromWindow && (closedByUser || panel?.isVisible != true) { Notifier.shared.post(j.worker) }
    if closedByUser && JobQueue.shared.busy.isEmpty { ServiceProvider.panelClosed() }
  }

  /// Close: the panel goes, the finished rows with it; running and queued jobs go on (the menu-bar icon shows them)
  func close() {
    closedByUser = true
    panel?.orderOut(nil)
    JobQueue.shared.clearFinished()
    ServiceProvider.panelClosed()
  }
}

struct JobPanelView: View {
  @ObservedObject var q: JobQueue
  var close: () -> Void
  var body: some View {
    VStack(alignment: .leading, spacing: 10) {
      HStack(spacing: 8) {
        Image(nsImage: NSApp.applicationIconImage).resizable().frame(width: 22, height: 22)
        Text(L("Reading Files")).font(.headline)
      }
      // more than four rows scroll inside at most 60 % of the screen's height (the panel never grows off the screen)
      if q.jobs.count > 4 {
        ScrollView { rows }.frame(height: (NSScreen.main?.visibleFrame.height ?? 800) * 0.6)
      } else { rows }
      HStack {
        Spacer()
        Button(L("Stop All")) { q.stopAll() }
          .disabled(!q.jobs.contains { $0.state == .starting || $0.state == .running || $0.state == .queued })
        Button(L("Close")) { close() }
      }.controlSize(.small)
    }
    .padding(14)
    .frame(width: 400, alignment: .leading)
    .background(.regularMaterial)
  }
}

extension JobPanelView {
  var rows: some View {
    VStack(alignment: .leading, spacing: 10) {
      ForEach(Array(q.jobs.enumerated()), id: \.element.id) { i, j in
        if i > 0 { Divider() }
        JobRow(q: q, j: j, w: j.worker)
      }
    }
  }
}

/// One job: source and state, then what belongs to the state, then its buttons
struct JobRow: View {
  @ObservedObject var q: JobQueue
  @ObservedObject var j: Job
  @ObservedObject var w: Worker
  var body: some View {
    if j.notice { notice } else { job }
  }
  /// The main window waits behind the other apps: Open brings it forward
  var notice: some View {
    HStack(spacing: 6) {
      Image(systemName: "macwindow").foregroundStyle(Color.infoBlue).frame(width: 14)
      Text(j.label).font(.callout.weight(.semibold)).lineLimit(1)
      Spacer(minLength: 8)
      Button(L("Open")) { q.removeNotices(); ServiceProvider.openWindow() }.controlSize(.small)
    }
  }
  var job: some View {
    VStack(alignment: .leading, spacing: 5) {
      HStack(spacing: 6) {
        mark.frame(width: 14)
        Text(j.label).font(.callout.weight(.semibold)).lineLimit(1).truncationMode(.middle)
        Spacer(minLength: 8)
        Text(q.stateText(j)).font(.caption.weight(.medium)).foregroundStyle(color).fixedSize()
      }
      switch j.state {
      case .running:
        StepList(w: w).padding(.leading, 20)
        if !w.waiting.isEmpty { WaitBanner(w: w).font(.caption).padding(.leading, 20) }
      case .ready:
        Group {
          if w.results.count > 1 || !w.fileErrors.isEmpty { ResultList(w: w) }
          else { Text((w.resultHTML as NSString).lastPathComponent).font(.caption).foregroundStyle(Color.subtle).lineLimit(1).truncationMode(.middle) }
          let by = engineSummary(w.report)
          if !by.isEmpty { Text(by).font(.caption).foregroundStyle(Color.subtle) }
          ForEach(w.warnings.prefix(2), id: \.self) { Banner(.warn, $0).font(.caption).fixedSize(horizontal: false, vertical: true) }
          if w.warnings.count > 2 {                   // the rest, whole, on request
            DisclosureGroup(LF("%d more warnings", w.warnings.count - 2)) {
              ForEach(w.warnings.dropFirst(2), id: \.self) { Banner(.warn, $0).font(.caption).fixedSize(horizontal: false, vertical: true) }
            }.font(.caption)
          }
        }.padding(.leading, 20)
      case .failed:
        Banner(.error, w.error).font(.callout).fixedSize(horizontal: false, vertical: true).textSelection(.enabled).padding(.leading, 20)
      case .stopped:
        Text(j.launched ? L("Stopped; nothing is left behind.") : L("Stopped before it started.")).font(.caption).foregroundStyle(Color.subtle).padding(.leading, 20)
      default: EmptyView()
      }
      if !j.note.isEmpty && !j.state.over { Text(j.note).font(.caption).foregroundStyle(Color.infoBlue).padding(.leading, 20) }
      HStack {
        Spacer()
        switch j.state {
        case .starting, .running: Button(L("Stop")) { q.stop(j) }
        case .queued: Button(L("Remove")) { q.remove(j) }
        case .ready:
          Button(L("Show in Finder")) { NSWorkspace.shared.activateFileViewerSelecting([URL(fileURLWithPath: w.resultHTML)]) }
          Button(L("Open")) { NSWorkspace.shared.open(URL(fileURLWithPath: w.resultHTML)) }
          ShareLink(item: URL(fileURLWithPath: w.resultHTML)) { Text(L("Share…")) }
        case .failed: Button(L("Open Log")) { NSWorkspace.shared.open(URL(fileURLWithPath: AppPaths.log(script: Store.shared.workerScript))) }
        default: EmptyView()
        }
      }.controlSize(.small)
    }
  }

  @ViewBuilder var mark: some View {
    switch j.state {
    case .starting, .running, .stopping: ProgressView().controlSize(.mini)
    case .queued: Image(systemName: "clock").foregroundStyle(Color.subtle)
    case .ready: Image(systemName: "checkmark.circle.fill").foregroundStyle(Color.okGreen)
    case .failed: Image(systemName: "xmark.circle.fill").foregroundStyle(Color.errRed)
    case .stopped: Image(systemName: "stop.circle").foregroundStyle(Color.subtle)
    }
  }
  var color: Color {
    switch j.state {
    case .ready: return .okGreen
    case .failed: return .errRed
    case .stopping: return .warnMark
    default: return .subtle
    }
  }
}

/// The steps of a running job: ✓ done, a spinner for the current one; the translation with its count
struct StepList: View {
  @ObservedObject var w: Worker
  var body: some View {
    VStack(alignment: .leading, spacing: 3) {
      ForEach(Array(w.steps.enumerated()), id: \.offset) { i, st in
        HStack(spacing: 6) {
          if i == w.steps.count - 1 { ProgressView().controlSize(.mini).frame(width: 14) }
          else { Image(systemName: "checkmark").foregroundStyle(Color.okGreen).frame(width: 14) }
          Text(stepName(st)).font(.callout)
          Spacer()
          if st == "translate", let p = translating, p.total > 0 { Text("\(p.done)/\(p.total)").font(.caption).monospacedDigit().foregroundStyle(Color.subtle) }
        }
      }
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
