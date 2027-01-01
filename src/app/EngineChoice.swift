// EngineChoice.swift - the engines as ordered chips (the form and Settings > Translation), their ⓘ and what is missing for the first one.
import SwiftUI

// The engines as ordered chips: the switched-on ones are numbered in order; 1 translates, the next ones take over what it
// can't translate. A click switches a chip on or off (one stays on), dragging or ⌥← ⌥→ reorders.
struct EngineChips: View {
  @ObservedObject var m: Model
  @ObservedObject var s: Store
  @State private var refused = false             // the last switched-on engine was clicked
  @State private var help = false                // ⓘ next to the chips: how they work (once learnt, a fixed line is clutter)
  var body: some View {
    let order = m.chipOrder, chain = s.chain
    VStack(alignment: .leading, spacing: 4) {
      HStack(alignment: .top, spacing: 6) {
        FlowLayout(spacing: 6) {
          ForEach(order, id: \.self) { e in chip(e, order: order, rank: chain.firstIndex(of: e).map { $0 + 1 }) }
        }
        Button { help.toggle() } label: { Image(systemName: "info.circle") }
          .buttonStyle(.borderless).foregroundStyle(Color.subtle).frame(minHeight: 30)
          .accessibilityLabel(L("About the engines"))
          .popover(isPresented: $help, arrowEdge: .bottom) { EngineHelp(m: m) }
      }
      if refused { Warn(L("One engine stays on: it translates the text. Switch another one on first.")) }
    }
    .onChange(of: chain) { _, _ in refused = false }
  }
  func chip(_ e: String, order: [String], rank: Int?) -> some View {
    let first = rank == 1, i = order.firstIndex(of: e) ?? 0
    return Button { refused = !m.toggleChip(e) } label: {
      look(e, rank: rank)
    }
    .buttonStyle(.plain)
    .pointerStyle(.grabIdle)                     // the open hand: it can be dragged
    .draggable(e)
    .dropDestination(for: String.self) { items, _ in
      guard let x = items.first, order.contains(x) else { return false }
      m.dropChip(x, on: e); return true
    }
    .contextMenu {
      Button(L("Translate First")) { m.translateFirst(e) }.disabled(first)
      Button(L("Move Left")) { m.moveChip(e, by: -1) }.disabled(i == 0)
      Button(L("Move Right")) { m.moveChip(e, by: 1) }.disabled(i == order.count - 1)
    }
    .onKeyPress(keys: [.leftArrow, .rightArrow], phases: .down) { k in
      guard k.modifiers.contains(.option) else { return .ignored }
      m.moveChip(e, by: k.key == .leftArrow ? -1 : 1); return .handled
    }
    .accessibilityLabel(s.engineName(e))
    .accessibilityValue(first ? L("translates first") : rank.map { LF("fallback %d", $0) } ?? L("off"))
    .accessibilityAddTraits(rank != nil ? .isSelected : [])
    .accessibilityAction(named: L("Translate First")) { m.translateFirst(e) }
    .accessibilityAction(named: L("Move Left")) { m.moveChip(e, by: -1) }
    .accessibilityAction(named: L("Move Right")) { m.moveChip(e, by: 1) }
    .help((first ? L("Translates first. Click to switch it off: the next one translates.")
                 : rank != nil ? L("Takes over the sentences the engines before it can't translate. Click to switch it off.")
                               : L("Off. Click to switch it on.")) + " " + L("Drag or ⌥← ⌥→ to change the order."))
  }

  /// Its place in the order, its name and ⚠ when it is not set up; filled: it translates first, outlined: it is off
  private func look(_ e: String, rank: Int?) -> some View {
    let first = rank == 1
    let warn = s.provider(e) != nil && !s.apiReady(for: String(e.dropFirst(4)))
    return HStack(spacing: 4) {
      Image(systemName: "line.3.horizontal").font(.caption2).opacity(0.75).accessibilityHidden(true)   // ≡: it can be dragged
      if let r = rank { Text("\(r)").font(.caption.weight(.bold)).monospacedDigit() }
      Text(s.engineName(e)).fontWeight(first ? .semibold : .regular)
      if warn { Image(systemName: "exclamationmark.triangle.fill").foregroundStyle(Color.warnYellow) }
    }
    .fixedSize()
    .padding(.horizontal, 10).padding(.vertical, 6)
    .frame(minHeight: 30)
    .background(RoundedRectangle(cornerRadius: 8).fill(first ? Color.chipFill : rank != nil ? Color.chipBorder.opacity(0.14) : Color.clear))
    .overlay(RoundedRectangle(cornerRadius: 8).stroke(rank != nil ? Color.chipBorder : Color.subtle, lineWidth: 1.5))
    .foregroundStyle(first ? Color.white : rank != nil ? Color.primary : Color.subtle)
    .contentShape(RoundedRectangle(cornerRadius: 8))
  }
}

/// ⓘ next to the engine chips: what the numbers mean and how to change the order
struct EngineHelp: View {
  var m: Model? = nil
  var body: some View {
    InfoBox(title: L("Engine Order"), topics: (m.map { [InfoTopicLine(name: L("Where the text goes"), text: EngineNote.routing($0))] } ?? []) + [
      InfoTopicLine(name: L("Numbers"), text: L("Engine 1 translates; a sentence it can't translate goes to engine 2, then 3.")),
      InfoTopicLine(name: L("On and off"), text: L("Click an engine to switch it on or off; one always stays on.")),
      InfoTopicLine(name: L("Order"), text: L("Drag an engine by ≡, or Control-click it: [[Translate First]], [[Move Left]], [[Move Right]]."))])
  }
}

struct EngineNote: View {
  @ObservedObject var m: Model
  @Environment(\.openSettings) private var openSettings
  var setUp: some View {
    Button(L("Set Up Translation…")) { UserDefaults.standard.set("translation", forKey: "settingsTab"); openSettings() }
      .help(L("Opens Settings > Translation"))
  }
  var body: some View {
    let missingApple = m.targets.filter { m.appleReady[$0] == false }
    VStack(alignment: .leading, spacing: 4) {
      if m.targets.isEmpty {
        Note(L("No target language: a reading page of the source text only; nothing is translated."))
      } else {
      switch m.engine {
      case let e where e.hasPrefix("api:"):
        let p = APIPreset.get(String(e.dropFirst(4)))
        if p.key && !Keychain.hasKey(service: p.service) { Warn(LF("No %@ key in the Keychain. Add it in Settings > Translation.", p.name)); setUp }
        else if m.store.apiModel(for: p.id).isEmpty { Warn(LF("No model chosen for %@. Choose one in Settings > Translation.", p.name)); setUp }
      case "codex", "claude": EmptyView()
      default:
        if !missingApple.isEmpty {
          Warn(LF("Language pack missing: %@. Download it in Settings > Translation.", missingApple.map { langName($0) }.joined(separator: ", ")))
        }
      }
      }
    }
  }
}

extension EngineNote {
  /// Where the text goes and how long it takes, with the engines that take over: a topic of the Translation ⓘ box
  static func routing(_ m: Model) -> String {
    guard !m.targets.isEmpty else { return L("No target language: a reading page of the source text only; nothing is translated.") }
    var out: [String] = []
    switch m.engine {
    case let e where e.hasPrefix("api:"):
      let p = APIPreset.get(String(e.dropFirst(4)))
      out.append(m.store.apiIsLocal(for: p.id) ? LF("The text stays on this computer (%@). About %d s.", p.name, m.secondsEstimate)
                                               : LF("The text is sent to %@. About %d s.", m.store.destination(e) ?? p.name, m.secondsEstimate))
    case "codex":
      out.append(LF("The text is sent to OpenAI with your ChatGPT login (Codex runs on %@). About %d s.",
                    m.store.codexHost.isEmpty ? L("this Mac") : m.store.codexHost, m.secondsEstimate))
    case "claude":
      out.append(LF("The text is sent to Anthropic (Claude runs on %@). Best quality, slowest: about %d s.",
                    m.store.claudeHost.isEmpty ? L("this Mac") : m.store.claudeHost, m.secondsEstimate))
    default: out.append(LF("The text stays on this Mac. About %d s.", m.secondsEstimate))
    }
    let fb = Array(NSOrderedSet(array: m.store.fallback.filter { $0 != m.engine }.compactMap { m.store.destination($0) })) as? [String] ?? []
    if !fb.isEmpty { out.append(LF("If it fails, the text may be sent to %@ (Settings > Translation > Engine Order).", fb.joined(separator: ", "))) }
    return out.joined(separator: " ")
  }
}
