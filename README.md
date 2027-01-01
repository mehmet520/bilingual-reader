# Bilingual Reader

A macOS app that turns a document, a web text or a YouTube video into a bilingual reading file: one HTML page with the
original text and its translations side by side, sentence by sentence, with read-aloud.

| Main window | Settings > Components |
|---|---|
| ![The main window: source, languages, translation engines, audio and output](assets/screenshots/main-window.png) | ![Settings > Components: the external programs and their status](assets/screenshots/components.png) |

A reading file with German on the left and the Turkish translation on the right:

![A reading file with two languages side by side](assets/screenshots/reading-file.png)

A double-click on a word opens its meaning, the sentence it stands in and an example:

![The meaning of a word in a box over the text](assets/screenshots/word-meaning.png)

## Features

- **Sources:** a file (`.pdf`, `.docx`, `.pptx`, `.epub`, `.odt`, `.rtf`, `.md`, `.txt`, an image), the clipboard, typed text, a YouTube link or a web page link.
- **Books and presentations:** an EPUB book keeps the chapters of its contents, with each chapter's notes at its end; cover, contents, copyright page, index and bibliography
  are left out. A presentation gives its slides with titles, lists, tables and speaker notes. Books with copy protection (DRM) can't be opened.
- **Text recognition on the Mac:** scanned PDFs, images and text inside PDF pictures are read with Apple Vision, including Arabic.
- **PDF sentences kept whole:** paragraphs come from the page layout; **Join split sentences** (Settings > Translation)
  can also ask the first engine where a paragraph ends in the middle of a sentence, without changing the text.
- **YouTube:** the video's captions; automatic captions without punctuation can be punctuated first.
- **Web pages:** a link to an article or blog post gives its main text, with title, headings and lists, without
  menus, adverts and comments (trafilatura, installed from Settings > Components when first needed). A list or topic
  page gives its headlines in page order; MSN articles are read too. The app names itself when it downloads a page
  (`Bilingual-Reader/<version>`).
- **Source details:** Settings > General shows the source in the page (a file's name; YouTube: channel, date and
  address; a web page: author, date and address) at the beginning or the end, or not at all (the default), so a
  reading file can be shared without naming its source.
- **50 languages** in Latin, Cyrillic, Greek and Arabic script; the source language is detected automatically.
- **Several translation engines** in one ordered list: if the first one fails or is too slow, the next one takes over.
- **One self-contained HTML file** that works offline in any browser: language tabs, side by side or one under the
  other, contents, find, sticky notes and a Scratchpad, Ask AI with ready questions for a language learner, a timer, light and dark themes, colour palettes, Print… (Save as PDF from there).
  It opens at the line read last; a list of its few single keys opens with **?**.
- **Saving and backup:** notes, read marks, words, corrections and flags stay in the browser and, in Chrome and Edge, in files of a folder you choose;
  a note changed in its file comes into the page. **⋯ More > Saving and Backup…** saves all of it in one file and brings it back, in any browser.
- **Read-aloud** with the browser's voices, or with recorded audio (Mac or Microsoft voices) that keeps playing with the
  screen locked.
- **Shortcuts and Services:** make a reading file from Finder or from selected text without opening the window.
- **Rebuild:** give a reading file back to the app to add a language or audio, or to fix its text. Opened in the same browser, the new file goes on with the notes,
  read marks, picked words and corrections of the earlier one; on the page,
  **⋯ More > Open in Bilingual Reader** opens it in the app directly.
- **Corrections on the page:** flag a wrong place (**F**, ⚑ beside marked words or in the player) with a reason and a note, or correct the sentence or its
  translation where it stands; change, delete, merge or split sentences (⌘ click selects several). **Apply in Bilingual Reader** makes a new file: flagged
  paragraphs and changed sentences are translated and voiced again, a translation you corrected stays as you wrote it (a copy saved with its corrections
  works on another Mac; the page asks where to save it).
- **Second-engine check:** a second engine compares each sentence with its translation; what it reports, the first engine
  translates again (Settings > Translation, or **Check in Bilingual Reader** on the page). The text is not marked;
  the list Corrections names what was changed.
- **Who translated it:** How This Page Works names the engine that translated the page and the one that checked it.
- **Language level:** translate at CEFR A1–C2 or in everyday spoken language, or simplify the source to that level first
  and translate it faithfully (AI engines only; the window's Level row, Settings > Translation for the shortcuts).
- **Word meanings:** with Settings > Words > Word meanings, the AI engine picks the words, technical terms and abbreviations
  worth learning, marks them in the text and lists them at the end (Abbreviations, Terms, Words, each opened by its chip) with
  their meaning in the explanation language and an example (a term: its equivalent and its explanation in the text's language and
  in the explanation languages); hovering or a double-click (double-tap on a phone) shows the
  meaning, offline too. Each kind can be switched off; other text languages can be marked too. The reading page's ⚙ Settings >
  Words and Print…'s Include in print hold the reader's choices. A reading file made without them gets them when it is made
  again. Words a reader at the chosen word level already knows are left out after the engine: those that a level list puts below
  that level (English: CEFR-J, built in, and the Oxford 3000/5000; German: the Goethe-Zertifikat lists A1–B1; the Oxford and Goethe
  lists are fetched in Settings > Components > Level Lists for your own use and never shipped). The feature is a shared module
  (`vendor/kelime-anlamlari-modulu` with its core `vendor/kelime-verisi`); themes and language colours come from
  `vendor/tema-modulu`.
- **Word cards:** double-click or double-tap a word to see its meaning, its sentence and the translated
  sentence (Settings > Words > Look up words switches this off); a word without a meaning offers **Add Meaning**: it joins the Requested list, and Apply in Bilingual Reader writes its meaning when the file is made again; **Add to Word Cards in Bilingual Reader** writes complete cards (meaning, example, distractors, tests) into the page's
  card file beside the reading file (`<title>_kelime-kartlari.md`, the format the Kelime Kartı tool reads; the shared module
  `vendor/kelime-karti-modulu`); without the app, **Copy for an AI**.
- **Interface** in English, German and Turkish.

## Install

**Requirements:** macOS 26 or later on Apple Silicon.

1. Download `Bilingual-Reader-<version>.dmg` from the [Releases](../../releases) page.
   Optional check: `shasum -a 256 Bilingual-Reader-<version>.dmg` prints the value in the `.sha256` file next to it.
2. Open the `.dmg` and drag **Bilingual Reader** onto **Applications**. If macOS asks "Install this app?" instead, click
   **Install**.
3. Open the app. The first launch is blocked: the app is signed with the author's own certificate and is not notarized
   by Apple. Open **System Settings > Privacy & Security**, find the message about Bilingual Reader and click
   **Open Anyway**, then confirm. From then on the app opens normally.

On first launch a short sheet shows how to start and names any program a reading file can't do without.

**Updates:** the app checks for a new release once a day; **Bilingual Reader > Check for Updates…** checks at once. An
update is installed only when it is signed with the release key.

**Optional programs** (Settings > Components): pandoc (`.docx`), Poppler (PDF), yt-dlp (YouTube), edge-tts (Microsoft
voices), Node.js and Chrome or Edge (recorded audio), Claude Code and the Codex CLI (AI engines), an Arabic mushaf font and the
level lists of the word meanings.
Copies from Homebrew or the system are used first. When one is missing, the app says what it is for and offers
**Download**, **Install** or a link to its install page; nothing is installed without your click.

**AI engines** (Settings > Translation): choose one or more; if one fails, the next one takes over.

| Engine | What you need |
|---|---|
| Apple | nothing; macOS downloads the language once |
| Claude | [Claude Code](https://code.claude.com/docs/en/setup) (**Install** in Settings > Components), logged in with a paid Claude plan or a Console account |
| Codex | Codex CLI (install page linked in Settings > Components), logged in with your ChatGPT account |
| Groq, OpenAI, OpenRouter, Mistral, Gemini | an API key from the provider |
| Ollama, LM Studio | the program running on your computer, with a model |

## Usage

1. Choose a source: **File**, **Clipboard** or **Text**.
2. Choose the languages under **Translate into** (none makes a source-only reading file).
3. Choose the translation engines, audio and the output folder, then click **Make Reading File**.

The result shows **Open**, **Show in Finder** and **Share…**; nothing opens by itself.

**Shortcuts** (the app's own macOS Services; they also appear in the Services menu and in Finder's Quick Actions):

| Key | What it does |
|---|---|
| ⌃⌥⌘R | opens the window with the selection as the source: the files selected in Finder, or the text or link selected in another app; in Safari, Edge or Chrome with nothing selected, the page in the front tab |
| ⌃⌥⇧R | makes a reading file from the files selected in Finder, without the window |
| ⌃⌥⇧T | makes a reading file from the text selected in an app that supports Services; in Safari, Edge or Chrome with nothing selected, the page in the front tab (with your login) |

The two keys without the window use the choices saved with **Use These Settings for the Shortcuts**. Their jobs appear
in a small job list at the top right of the screen. **Settings > Shortcuts** shows each key's state, lets you change it
and has the option to use ⌃⌥⇧T in every app (it needs the permission that System Settings > Privacy & Security calls
Device Control and Data Access, on macOS 26 Accessibility).

**Output:** `<name>.html` in `~/Downloads/00 BR Files` (the default, created at launch when missing), next to the source file,
in Downloads or in a folder you choose; text, clipboard, web page and YouTube sources go to `00 BR Files` unless a
folder is chosen. **Clear Menu** removes the recent folders from the Output menu. An existing file is never overwritten (`<name>-2.html`). The original file is never changed. Settings >
General can save a folder with each language's text as Markdown instead.

## Privacy

| Engine | Where the text goes |
|---|---|
| API: Groq, OpenAI, OpenRouter, Mistral, Gemini | to that provider's API |
| API: Ollama, LM Studio | stays on this computer (local server); a model of Ollama with "cloud" in its name runs on Ollama's servers |
| API: Custom (any OpenAI-compatible server) | to the server whose address you enter |
| Claude | to Anthropic, through the Claude Code command-line tool (`claude -p`) |
| Codex | to OpenAI, through the Codex command-line tool (`codex exec`) |
| Apple | stays on the Mac (Apple's Translation framework) |

- API keys are stored only in the macOS Keychain, never in a file. Claude and Codex use their own login; no key.
- Recorded audio with the Microsoft voice sends the text to Microsoft's speech service; the Mac voice stays on the Mac.
- Language detection, sentence splitting and text recognition always run on the Mac.
- With nothing selected in Safari, Edge or Chrome, the shortcuts read the page of the front tab on this Mac (macOS asks
  once for the Automation permission); a link given to the app is downloaded by the app, without the browser's login.
- Translated sentences are cached on the Mac; Settings > Advanced empties the cache.
- The reading page makes no network request. **Ask AI** on the page saves the place into the folder chosen in its Settings > AI and the
  clipboard; **Ask <service>** opens that AI service in a new tab with the question (ChatGPT and Claude put it into their input field for you to send; Perplexity and Le Chat send it at once). An AI
  answer file with formulas loads KaTeX from jsDelivr when it is opened.
- The update check reads this repository's release feed; programs the app downloaded itself are compared with their
  latest official release once a week.

## Build from source

**Requirements:** macOS 26 on Apple Silicon and Xcode (`sudo xcode-select --switch /Applications/Xcode.app`). The first
build downloads Python (python-build-standalone) and Sparkle once into `~/Library/Caches`; later builds work offline.
Everything else the app carries is in `vendor/`.

```bash
bash build_app.sh            # builds Bilingual-Reader.app in a temporary folder and prints its path
bash install.sh              # builds, signs and installs into /Applications, registers the Services
```

`install.sh` signs with the code-signing identity named in `BR_SIGN_IDENTITY`, and `scripts/make_release.sh` with the
one named in `BR_RELEASE_IDENTITY`; both stop if the identity is not in your keychain. `bash install.sh --adhoc` signs
ad hoc instead (macOS then asks for privacy permissions again after each install). Signing needs the unlocked login
keychain, so run these in Terminal.

Tests (temporary folders only, no API key) need:

- **Programs:** pandoc, Poppler, yt-dlp, Node.js, typst and Ghostscript (the sample PDFs), img2pdf and qpdf (damaged and protected PDFs), all from Homebrew;
  Microsoft Edge.
- **Python 3.14** with edge-tts, named in `OKUMA_PYTHON`. Without it `test_all.sh` takes `~/Agent-Works/00_Ortak/python3`, and stops when that is not there.

```bash
brew install pandoc poppler yt-dlp node python@3.14 typst ghostscript img2pdf qpdf
export OKUMA_PYTHON="$(brew --prefix python@3.14)/bin/python3.14"
"$OKUMA_PYTHON" -m pip install --break-system-packages edge-tts

bash test_all.sh             # prints a time per group and "Passed: N   Failed: 0   Skipped: N"
bash test_all.sh --offline   # skips the tests that need the internet
bash test_all.sh --serial    # one test after another (default: as many side by side as this Mac's cores and memory allow; -j N for another number)
bash test_all.sh --only pages1,py   # only these groups, or single tests of them
```

What this Mac lacks is printed as "skipped" with the reason and counted; a skipped test never counts as passed, and a test that checks nothing has failed.
The suite has eight groups (formats, misc, pipeline, pages1, pages2, webkit, app, py) of about a hundred tests that run by themselves. Each has its own temporary
folder, browser profile and browser port, so they run side by side; the log is printed group by group. The group webkit opens the page in the engine of Safari;
`ENGINE=webkit bash test_all.sh --only pages1,pages2` runs all page tests there.

## License

All rights reserved; the code is published for viewing only. See [LICENSE](LICENSE). Third-party software in the app
keeps its own license: [THIRD_PARTY_LICENSES](THIRD_PARTY_LICENSES).
