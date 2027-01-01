// InfoTopics.swift - the texts of How This App Works, one topic after another.
import SwiftUI

extension InfoView {
  static var readingFile: InfoTopic {
    InfoTopic(title: L("Reading file"), summary: L("One HTML page: the text and its translations side by side, sentence by sentence."), details: [
      L("Choose a source, the languages under [[Translate into]] and the engines, then click [[Make Reading File]]."),
      L("The page works offline in any browser. Nothing opens by itself: click [[Open]], [[Show in Finder]] or [[Share…]]."),
      L("No language under [[Translate into]]: a page with the source text only."),
      L("To change a reading file (languages, engines, audio): on the page choose [[⋯ More]] > [[Open in Bilingual Reader]]; the browser asks once whether it may. The file opens here as the source; click [[Make Reading File]]."),
      L("The source file is never changed.")])
  }

  static var sources: InfoTopic {
    InfoTopic(title: L("Sources"), summary: L("Files, the clipboard, typed text, YouTube and web page links."), details: [
      L("[[File]]: PDF, Word (.docx), PowerPoint (.pptx), a book (EPUB), OpenDocument (.odt), RTF, Markdown, text or a picture (PNG, JPEG, HEIC, TIFF, WebP). Drop it on the window or the Dock icon, or click [[Choose File…]]. Several files make one reading file each."),
      L("Books keep the chapters of their contents; cover, contents, copyright page, index and bibliography are left out. In presentations the speaker notes stand after each slide. Pictures in Word, PowerPoint, OpenDocument, RTF and EPUB files are not read; save the file as PDF to have their text read."),
      L("Scanned pages and pictures: the text is recognized on this Mac. [[Read text in pictures]] also reads pictures inside PDFs that have text."),
      L("[[Clipboard]]: copied text or a screenshot (⌃ ⇧ ⌘ 4). After copying something new, click [[Refresh]] in the window."),
      L("[[Text]]: type or paste."),
      L("YouTube link: paste it under [[Clipboard]] or [[Text]], or drag it from the browser; the video's captions are used. For automatic captions, [[Fix punctuation first]] adds punctuation."),
      L("Web page link: paste it under [[Clipboard]] or [[Text]], or drag it from the browser; the app downloads the page itself (without your browser's login) and uses its main text, without menus and adverts. A page that shows its text only after logging in: open it in Safari, Edge or Chrome and press ⌃ ⌥ ⇧ T or ⌃ ⌥ ⌘ R there with nothing selected."),
      L("Reading file: to add a language or audio, open the file again in the app. [[Edit Text…]] fixes its text before rebuilding; [[Export Markdown…]] saves each language's text as a separate .md file."),
      L("A missing program (pandoc for Word, Poppler for PDF, yt-dlp for YouTube) is offered when needed; see [[Settings]] > [[Components]].")])
  }

  static var translation: InfoTopic {
    InfoTopic(title: L("Translation"), summary: L("The switched-on engines work in order: 1 translates, the next ones take over."), details: [
      L("Click an engine to switch it on or off; one always stays on."),
      L("The number is the order. A sentence engine 1 can't translate, or the rest after a very slow part, goes to 2, then to 3."),
      L("To change the order, drag an engine onto another, or Control-click it and choose [[Translate First]], [[Move Left]] or [[Move Right]]."),
      L("The ⓘ next to the engines says where the text is sent."),
      L("Set API keys and models in [[Settings]] > [[Translation]]. A change to the engines in the window also changes them in Settings."),
      L("[[Join split sentences]] (in [[Settings]] > [[Translation]]) asks the first engine where a paragraph of a PDF or a picture ends in the middle of a sentence.")])
  }

  static var audio: InfoTopic {
    InfoTopic(title: L("Audio"), summary: L("Every reading page reads aloud; recorded audio in the file is optional."), details: [
      L("Every reading page reads aloud with the browser's voices."),
      L("[[Mac Voice (Offline)]] or [[Microsoft Voice (Online)]] records the audio into the file; it keeps playing with the screen locked. [[Record audio for:]] chooses the languages."),
      L("[[Mac Voice (Offline)]] uses only high-quality voices installed on this Mac. [[Microsoft Voice (Online)]] sends the text to Microsoft; if that fails, Mac voices are used."),
      L("Recording needs Node.js and Chrome or Edge ([[Settings]] > [[Components]]).")])
  }

  static var shortcuts: InfoTopic {
    InfoTopic(title: L("Shortcuts"), summary: L("Make reading files from Finder or another app without opening this window."), details: [
      L("⌃ ⌥ ⌘ R opens this window with the selection as the source: the files selected in Finder, or the text or link selected in another app. In Safari, Edge or Chrome with nothing selected: the page in the front tab, as you see it (also behind a login). Then click [[Make Reading File]]."),
      L("⌃ ⌥ ⇧ R makes a reading file at once from each file selected in Finder."),
      L("⌃ ⌥ ⇧ T makes a reading file at once from the text selected in an app (a selected YouTube or web link: from the video or the page). In Safari, Edge or Chrome with nothing selected: from the page in the front tab. Edge and Chrome ask once for View > Developer > Allow JavaScript from Apple Events; macOS asks once for the Automation permission."),
      L("⌃ ⌥ ⇧ R and ⌃ ⌥ ⇧ T use the choices saved with [[Use These Settings for the Shortcuts]]; the line under the button lists them. Their jobs appear in a list at the top right of the screen."),
      L("The same commands are in the Services menu and in Finder's Quick Actions."),
      L("To check or change a key, or to use ⌃ ⌥ ⇧ T in every app: [[Settings]] > [[Shortcuts]].")])
  }

  static var output: InfoTopic {
    InfoTopic(title: L("Output"), summary: L("In 00 BR Files (in Downloads), next to the source file or in a folder; nothing is overwritten."), details: [
      L("[[Output]] offers [[Next to the Source File]], [[00 BR Files]] (in Downloads), [[Downloads]] or a folder ([[Choose Folder…]]); [[Clear Menu]] removes the recent folders from it."),
      L("Clipboard, typed text, web pages and YouTube go to 00 BR Files unless a folder is chosen; the name comes from the first line or the title."),
      L("If the source file's folder can't be written to, the file is saved in Downloads."),
      L("An existing file stays; the new one gets a number (name-2.html). A rebuilt reading file is saved next to the old one. What you made in the old one in the browser (notes, read marks, word cards) is taken over when you open the new one; the old one keeps its own."),
      L("[[Settings]] > [[General]] > [[Output]] > [[Folder (HTML, Markdown and Settings)]] also saves each language's text as Markdown."),
      L("[[Settings]] > [[General]] > [[Source details]]: the file name, or for YouTube and web pages the author or channel, date and address, at the beginning or the end of the page. [[None]] (the default): the page doesn't name its source, so it can be shared as it is. A rebuilt reading file keeps its own.")])
  }

  static var readingPage: InfoTopic {
    InfoTopic(title: L("Reading page"), summary: L("Language tabs, side by side or one under the other, read-aloud, search."), details: [
      L("Its own help is on the page: [[⋯ More]] > [[How This Page Works]]; [[⋯ More]] > [[Keyboard Shortcuts]] (or the ? key) lists its keys.")])
  }

  static var wrongTranslations: InfoTopic {
    InfoTopic(title: L("Wrong translations"), summary: L("Correct or flag them on the page, then apply that here or copy it for an AI."), details: [
      L("On the page, mark the wrong words (or read up to the paragraph) and press F. A ⚑ appears in the text. To write the right text yourself, choose [[⋯ More]] > [[Corrections]], turn on [[Edit Text]] and click the sentence or its translation."),
      L("[[Apply in Bilingual Reader]] (in [[Corrections]]) opens this app with what you corrected and flagged; the browser asks once whether it may. Flagged paragraphs and changed sentences are translated again, a translation you corrected stays as you wrote it. A new file is saved next to the old one; the corrections are in it and the flags are gone."),
      L("On a computer without the app: [[Save Copy with Corrections…]] saves a copy with the corrections and flags inside. Open that copy in Bilingual Reader on a Mac that has it; the same window opens."),
      L("[[Copy for the AI]] copies everything you corrected or flagged, in all languages; paste it into an AI chat to have it fixed."),
      L("A reading file made with version 1.2 has [[⋯ More]] > [[Translation Issues]] instead of [[Corrections]]. To get what the new files have, make it again: on the page choose [[⋯ More]] > [[Open in Bilingual Reader]], then click [[Make Reading File]].")])
  }
}
