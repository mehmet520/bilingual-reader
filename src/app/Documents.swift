// Documents.swift - books (EPUB), presentations (PowerPoint), OpenDocument and RTF texts as the source. The window asks the worker's own reader for the
// beginning and the number of words (document_source.py --preview), so that it counts what the reading file will have and says at once why a file can't be read.
import AppKit

let documentExts: Set<String> = ["epub", "pptx", "odt", "rtf"]

struct DocumentPreview: Equatable { var text = "", words = 0, error = "" }

extension Model {
  private func documentKey(_ u: URL) -> String {
    let d = (try? FileManager.default.attributesOfItem(atPath: u.path))?[.modificationDate] as? Date
    return u.path + "|\(d?.timeIntervalSince1970 ?? 0)"
  }

  /// What is known about the file; nil while it is being read (analyse() runs again when it is ready)
  func documentPreview(_ u: URL) -> DocumentPreview? {
    let key = documentKey(u)
    if let p = documentCache[key] { return p }
    if documentBusy.contains(key) { return nil }
    documentBusy.insert(key)
    let script = (store.workerScript as NSString).deletingLastPathComponent + "/document_source.py"
    let python = store.workerPython, lang = Model.uiLanguage
    DispatchQueue.global().async {
      let p = Process(); let o = Pipe(); p.standardOutput = o; p.standardError = FileHandle.nullDevice
      p.executableURL = URL(fileURLWithPath: python); p.arguments = ["-B", script, "--ui-lang", lang, "--preview", u.path]
      var found = DocumentPreview()                       // nothing came back: as a file without text; the job says what is wrong
      if (try? p.run()) != nil {
        let d = o.fileHandleForReading.readDataToEndOfFile(); p.waitUntilExit()
        if let j = (try? JSONSerialization.jsonObject(with: d)) as? [String: Any] {
          found = DocumentPreview(text: j["text"] as? String ?? "", words: j["words"] as? Int ?? 0, error: j["error"] as? String ?? "")
        }
      }
      DispatchQueue.main.async { self.documentCache[key] = found; self.documentBusy.remove(key); self.analyse() }
    }
    return nil
  }

  /// The first chosen file, when it is such a document
  private var document: URL? { kind == .file ? files.first.flatMap { documentExts.contains($0.pathExtension.lowercased()) ? $0 : nil } : nil }
  var documentLoading: Bool { document.map { documentBusy.contains(documentKey($0)) } ?? false }
  var documentError: String { document.flatMap { documentCache[documentKey($0)]?.error } ?? "" }

  /// The time the job may take: seconds, from two minutes on minutes, then hours and minutes
  var durationEstimate: String {
    let s = secondsEstimate, f = DateComponentsFormatter()
    var c = Calendar.current; c.locale = Locale(identifier: Model.uiLanguage); f.calendar = c
    f.unitsStyle = .short
    f.allowedUnits = s < 120 ? [.second] : s < 3600 ? [.minute] : [.hour, .minute]
    let t = (f.string(from: TimeInterval(s < 120 ? s : (s + 59) / 60 * 60)) ?? "\(s) s").replacingOccurrences(of: ",", with: "")
    return t.hasSuffix(".") ? String(t.dropLast()) : t     // "3 Min." at the end of a sentence
  }
}

/// A text file as the worker decodes it: UTF-8, UTF-16 with its mark, else Turkish or Western Windows letters
func plainText(_ d: Data) -> String {
  if d.starts(with: [0xFF, 0xFE]) || d.starts(with: [0xFE, 0xFF]) { return String(data: d, encoding: .utf16) ?? "" }
  return String(data: d, encoding: .utf8) ?? String(data: d, encoding: .windowsCP1254) ?? String(decoding: d, as: UTF8.self)
}
