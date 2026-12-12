# Bilingual Reader

A macOS app that turns a document, a web text or a YouTube video into a bilingual reading file: one HTML page with the
original text and its translations, paragraph by paragraph or sentence by sentence, with language tabs, a side-by-side
view and read-aloud.

## Contents

1. [What it does](#what-it-does)
2. [Install](#install)
3. [Components](#components)
4. [Usage](#usage)
5. [Translation engines and privacy](#translation-engines-and-privacy)
6. [Build from source](#build-from-source)
7. [Project structure](#project-structure)
8. [License](#license)

---

## What it does

You give the app a source (a file, the clipboard, typed text or a YouTube link) and choose the languages. It reads the
text, detects its language, splits it into sentences, translates every sentence and builds a single HTML file that
works offline in any browser. **Settings > Languages** holds the languages you work with (English, German, Turkish and Arabic
at first; + adds any of 50 languages in Latin, Cyrillic, Greek and Arabic script, − removes one). The main window lists the
last reading files; a click opens one.

| Main window | Settings > Components |
|---|---|
| ![The main window: source, languages, engine, audio and output](assets/screenshots/main-window.png) | ![Settings > Components: the external programs and their status](assets/screenshots/components.png) |

A reading file with German on the left and the Turkish translation on the right:

![A reading file with two languages side by side](assets/screenshots/reading-file.png)

---

## Install

**Requirements:** macOS 26 or later on Apple Silicon (the app is built for arm64 only).

1. Download `Bilingual-Reader-1.1.dmg` from the [Releases](../../releases) page and open it.
   **Verify the download** (optional): `shasum -a 256 Bilingual-Reader-1.1.dmg` must print the same value as
   `Bilingual-Reader-1.1.dmg.sha256` on the Releases page.
2. The window shows Bilingual Reader, an arrow and the Applications folder: drag the app onto Applications. If macOS
   asks "Install this app?" instead, click **Install** (a checkbox there installs it into the Applications folder of your
   home folder; the app works in both places).
3. Open the app. The first launch is blocked because the app is signed with the author's own certificate, not notarized by Apple:
   - Open **System Settings > Privacy & Security**, scroll to the message about Bilingual Reader and click
     **Open Anyway**. Confirm once more; from then on the app opens normally.
   - Alternative in Terminal: `xattr -dr com.apple.quarantine /Applications/Bilingual-Reader.app`. This removes the
     download mark for the whole app, so macOS no longer checks it. Only do this for a copy you downloaded from this
     repository's Releases page.

**Updates** come inside the app: it looks for a new release once a day, and **Bilingual Reader > Check for Updates…**
looks at once; an update is installed only when it is signed with the release's key.

On first launch a short sheet shows how to start (text, languages, Make Reading File) and names a missing program a
reading file can't do without; the full list of programs is in **Settings > Components**.

---

## Components

The app carries Python, its scripts and the reading-page builder. A few external programs are needed only for some
sources or for recorded audio. The app looks for them each time they are needed. When one is missing, it says what it is
for and offers **Download** (or **Install**) or **Skip**; nothing is installed without your click. A program installed
later is found by the next job.

| Component | What it is for | Without it |
|---|---|---|
| pandoc | reading `.docx` files | `.docx` files can't be read |
| Poppler | reading the text of PDF files | PDF files can't be read |
| yt-dlp | getting the subtitles of YouTube videos | YouTube links can't be used |
| edge-tts | recording audio with Microsoft's natural voices | the Mac voice is used |
| Node.js | recording audio into the reading file, so it can be read aloud with the screen locked | no recorded audio; the browser reads the file aloud, but not with a natural voice and not while the screen is locked |
| Chrome or Edge | recording audio (the page is read the way the browser reads it aloud) | no recorded audio, as above |
| Codex CLI | the Codex translation engine | that engine can't be used; the others work |
| Arabic font (Shaikh Hamdullah Mushaf) | the mushaf script for Arabic text in reading files | the built-in Amiri font is used |

Homebrew's and the system's copies come first; a copy the app downloaded is used only when there is none. Components
shows each program's version and path and looks again whenever the window comes to the front. Once a week the app's own
copies of pandoc and Node.js are compared with their latest official release; a newer one shows **Update to …** (the same
checked download).

How they are installed:

- **pandoc** and **Node.js** are downloaded from their official releases into the app's own folder in
  `~/Library/Application Support`; no administrator password is needed. The download is checked against the
  release's SHA-256 checksum.
- **yt-dlp** and **edge-tts** are installed with pip into the same folder.
- **Poppler** is installed with Homebrew (`brew install poppler`). If Homebrew is missing, the app opens Homebrew's
  official installer first; it asks for your password.
- **Chrome or Edge** and the **Codex CLI** can't be installed by the app; the window links to their download pages.
- **Shaikh Hamdullah Mushaf**: its terms allow no redistribution, so the app carries Amiri. **Get font…** downloads it
  from its publisher, Diyanet İşleri Başkanlığı, for your own use after showing its license line; **Add font file…**
  takes a `.ttf`, `.otf` or `.woff2` you already have. A copy installed with Font Book is found too. If the download
  fails, Amiri stays in use. The link is in `downloads.json`.

---

## Usage

### The window

| Setting | Choices |
|---|---|
| Source | **File** (drop or choose `.md`, `.txt`, `.docx`, `.pdf` or an image), **Clipboard** (text, a YouTube link or a screenshot), **Text** (type or paste) |
| Source language | detected automatically; can be set by hand |
| Translate into | the target languages; the source language is always included; none makes a source-only reading file |
| Translation | an OpenAI-compatible API (Groq by default), Claude, Codex or Apple (see [Translation engines and privacy](#translation-engines-and-privacy)) |
| Audio | none, Mac voice (offline) or Microsoft voice (online); you can choose which languages get recorded audio |
| Output | next to the source file, in Downloads or in a folder you choose |

- **YouTube:** the captions are used: the uploader's captions first, otherwise the automatic ones. Automatic captions
  without punctuation can be punctuated first by the chosen engine or by Apple Intelligence; the words stay as spoken.
- **Images and scanned PDFs:** the text is read on the Mac with Apple Vision, including Arabic.
- **PDF pictures:** text inside pictures on pages that have text is read too; this can be turned off.
- **Use these settings for the shortcuts:** this button saves the window's current choices for ⌃⌥⇧R, ⌃⌥⇧T and the
  Services menu, which run without the window. "✓ Saved as shortcut defaults" confirms it until something in the window
  changes; a line shows what the shortcuts use, for example "Shortcuts use: DE, AR · Groq · no audio · next to the source"
  (Groq is the API engine's provider).
- **A provider's limit:** when an engine has to wait for its limit ("Groq limit: waiting 40 s"), the progress shows
  **Continue with …** for each switched-on engine after it (the remaining parts go to that one at once, also for the next
  languages) and **Wait**. Without a press the job waits and goes on as before.
- **The result** stays in the window, or in the panel for shortcut jobs, with **Open** and **Show in Finder**; nothing
  opens by itself.

### Shortcuts and the Services menu

The shortcuts are the app's own macOS Services. They also appear in the Services menu and, for files, in Finder's
Quick Actions.

| Key | Service | What it does |
|---|---|---|
| ⌃⌥⇧R | Make Bilingual Reading File | makes a reading file from the files selected in Finder, without the window, with the saved defaults |
| ⌃⌥⇧T | Make Bilingual Reading File from Selection | the same for the text selected in an app that supports Services (Safari, TextEdit, Mail…) |
| ⌃⌥⌘R | Open Bilingual Reader | opens the window; in Finder, the selected files become the source |

The menu names follow the interface language (English, German, Turkish). **Settings > Shortcuts** shows
each shortcut's state: **On**, or **Off** with **Turn On**; **Change…** records another key (for ⌃⌥⇧T in every app
too). If another service uses the same key, it names that service
and opens **System Settings > Keyboard > Keyboard Shortcuts… > Services**, where one of them can be turned off. Shortcuts
that other apps define in their own menus can't be seen there.

**Jobs without the window** (⌃⌥⇧R, ⌃⌥⇧T, the Services menu) appear in a job list at the top right of the screen
right away, one row per press, also while an earlier job is still stopping. A row shows the source and its state:
**Starting…**; **Running** with one line per step (✓ done, a spinner for the current one) and **Stop**; **Stopping…**
until the process has really ended, then **Stopped**; **Queued (2nd)** with **Remove**; **Ready** with **Open** and
**Show in Finder**; **Failed** with the reason and **Open Log**. Jobs run one at a time in the order of the presses;
the same selection again marks its row instead of starting twice. **Stop all** stops the running job and empties the
queue; **Close** hides the list and clears the finished rows. The list does not take the focus from the app you work
in. A job that ends while the list is closed posts a notification. Jobs started in the window appear in the list too.
With the ⌃⌥⇧T option on, the menu-bar icon shows the number of running and queued jobs; its menu lists them, and a
click opens the list.

**No target language** is allowed: the reading file then shows the source text only and nothing is translated. Two
services can still be used: fixing the punctuation of automatic YouTube captions (with the chosen engine) and recorded
audio with the Microsoft voice (Microsoft's speech service).
New jobs start with no target; choose the languages in the window ("Use these settings for the shortcuts" keeps them for
the shortcuts).

**⌃⌥⇧T in every app.** Chrome, Edge, Warp, VS Code and many other apps don't pass the Services shortcut on (Chrome
lists the service in its Services menu, but the key never reaches the app). The option **Make reading files from
selected text in every app** (Settings > General, also offered on first launch; off by default) makes ⌃⌥⇧T a global
shortcut instead:

- it reads the selection of the app in front (its accessibility text, else a copy with ⌘C; the clipboard gets its
  previous contents back) and makes a reading file with the saved defaults;
- it needs **Device Control and Data Access** for Bilingual Reader; without it a press says so and opens that pane;
  with no text selected a notification says so;
- while it is on, a small icon stays in the menu bar, the app starts at login, and the Services entry keeps its menu
  item without the key, so one press makes one file.

### Output

- **Settings > Reading Page** holds the **color palettes**, like the profiles of macOS Terminal. A palette is the twelve
  sentence and paragraph colours used in turn (light and dark, each changeable, drag to reorder, each with an on/off switch:
  an off colour keeps its place, shows faded and is skipped; two stay on) and the highlight of the sentence being read aloud
  (fill, opacity, frame colour, width and style, text colour, animation). The list has a radio button per palette, **+** (a
  copy of the selected palette, "Pastel copy", its name ready to change), **−** (removes it after asking) and **⋯**
  (**Duplicate Palette**, **Rename…**; the name is changed in its row). **Original**, the developer's colours, is locked: a
  change to it goes into a new copy ("Original copy"), which is then selected. The app ships **Pastel**, **High Contrast**
  and **Warm** besides it; they can be changed and removed. Every change is saved at once. New reading files and rebuilt
  ones get the selected palette's colours (in the page: **File Colors**); the app's other palettes go into the file too.
  Reading files made earlier keep their colours. Saved defaults of earlier versions became palettes ("My Default Colors",
  "My Colors"). The highlight is opaque: it looks the same on every sentence colour. Only the sentence being read fades in; its counterpart in the other language gets its frame at once (the other animations to choose from: `docs/highlight-animations.html`). A sentence over several lines gets
  one outline, like a text selection; the frame lies in the sentence's own line spacing and in the space between two
  sentences, so it covers neither its own letters nor those of the lines above and below (measured at 1, 2 and 4 px). The
  text on it is **Auto** (dark on a light fill, light on a dark one, at least 7:1 where a colour reaches it) or a chosen colour.
- Text in the app and the reading page reaches 7:1 contrast, chip borders and marks 4.5:1, in light and dark mode
  (`docs/contrast-decisions.md`). **Show marks besides colours (✓, ★, labels)** (Settings > General; in the reading page ⚙ > General)
  is on by default: a ✓ on chosen chips; in the page on/off on switches, item types in the contents and, with Colours on, a
  frame around the matching sentence of the other language when a sentence is clicked.
- **Settings > General > Output** chooses what is saved: **Reading file only (.html)** (the default) or **Folder (HTML,
  Markdown and settings)**.
- Reading file only: a file becomes `<name>.html` next to it; selected text, typed text and YouTube links go to
  `~/Downloads/<name>.html` (the name comes from the first line or the video title). An existing file is never
  overwritten: `<name>-2.html`, `<name>-3.html` and so on. If the folder can't be written to, the output goes to
  `~/Downloads`. The page is built in a temporary folder; only the .html is put into the chosen folder.
- Folder: the same in a folder `<name>/` that also holds the text as Markdown (`<language>.md`) and `meta.json`.
- The .html holds everything (languages, recorded audio, fonts) and how it was made (languages, engines, audio type,
  voices, recorded languages, terms). Give a reading file to the app again (drop it, Choose File, ⌃⌥⇧R) to rebuild it:
  the window takes its settings (exactly its languages, its source language, its recorded audio; an older page without
  these settings: its languages and recorded audio); the chosen languages and audio are added. Its text is taken as it is:
  kept languages are not translated again, and if they do not match the source the job stops with an error (only a text
  fixed with **Edit Text…** has the kept languages translated again). The new file keeps the page's name and goes to the
  Output folder (`<name>-2.html` next to the old one). With the page's audio type its recordings are reused as they are
  (only new or changed sentences are recorded); with None the new version has no audio, and the window warns about it. **Export Markdown…** saves each language's text as Markdown with
  `meta.json` into a chosen folder, without translating. pandoc reads the page (Components).
- The original file is never changed.

### The reading page

- language tabs, two languages side by side or one under the other, paragraph or sentence mode;
- read-aloud with the browser's voice, or with the recorded audio, which keeps playing with the screen locked;
  speed and repeat;
- contents, search, text size, light and dark colours;
- a flag on a sentence whose translation looks wrong, with a list to copy;
- "Mark as read" per text, and Save as PDF.

- **⚙ Settings** (toolbar) has four tabs, the same as the app's Settings: **Languages** (main and second language, layout),
  **Appearance** (theme, font System or Serif, text size with **Reset Text Size**, line spacing, Colors, Color Palettes, Edit Colors…),
  **Audio** (Read aloud, voice, continuous reading, pause, repeat, sleep timer) and **General** (view, Always show toolbar,
  Differentiate without color, Single-key shortcuts, Display language with Browser Language first, and at the end
  **Reset All Settings…**). The last tab opened comes back. Each tab says what its settings apply to (this file, every
  reading file in this browser, per language). The player's ⚙ (**Audio Settings**) opens the same panel on its Audio tab.
- **Color Palettes** (⚙ > **Appearance**): **File Colors** (the colours the file was made with in the app, locked, with the
  app palette's name; only when they differ from Original), **Original** (locked) and this browser's palettes, with the same
  + − ⋯ as in the app. **Edit Colors…** changes the selected palette; a change to File Colors or Original goes into a copy. The
  browser's palettes are shared by every reading file in it (localStorage; Safari 27 and Edge share it between all local
  files, measured); a browser without palettes takes the ones embedded in the file once. Each file remembers its palette; a
  file without a choice opens with File Colors when it has them, else with the palette chosen last in this browser. A
  browser's earlier **Set as Default** and a file's own colour change became palettes ("My Default Colors", "Colors of
  “title”"). **Reset All Settings…** resets the choices, not the palettes. The highlight's **Animation**: Fade In (default), Pulse Once, Underline Sweep, Wipe,
  Glow or None; only the sentence read moves, nothing moves when the device asks for reduced motion.
- **⋯ More** (toolbar) holds the commands: **Save as PDF…** (a small dialog: orientation, paper, range), **Translation
  Issues (n)**, Hide Empty Items, **Keyboard Shortcuts**, **How This Page Works** and **Clear Website Data…** (this file's
  data in this browser). Translation Issues, Keyboard Shortcuts and How This Page Works open in the side panel where the
  contents are (‹ Contents goes back). Reset All Settings…, Clear Website Data… and a new display language apply at
  once, without reloading the page (a file moved since it was opened would reload as "File not found").
- **Sizes:** on every screen the controls look like the app's (13 px text, 24 px controls, 8 px corners, 16 px symbols,
  36 × 20 switches), also the language buttons, headings (title ×1.31, text title ×1.15 of the text size), contents,
  player and bar. On a touch screen every control keeps an invisible hit area of at least 44 × 44 px (Apple HIG), and
  text in a field stays 16 px.
- **Search:** 🔍 in the bar or `/` opens a find bar: `3 / 35`, ↑ ↓ (Enter, ⇧ Enter), the current match in its own colour,
  the number of matches of each text in the contents. Esc closes it.
- **Keys:** a language's letter (or number) makes it the main language, ⇧ + the letter the second one; a note says
  which language went where. "All texts" next to the language buttons: they change every text. R reads from the reading
  line (with text selected: the selection). Space plays and pauses only while reading; otherwise it scrolls. `?` lists
  every key of the file.
- **Player:** one row (▶, speed, ⚙) until reading starts; while reading a line on its top edge and `12 / 38 · −3:40`
  (time left with recorded audio) show where reading is in the text; a click on the line goes to that sentence. ⚙ opens
  the Audio tab. The voice list is grouped: the recorded voice (reads with the screen locked too), the voices of this
  device, online voices. With recorded audio the lock screen shows the app icon.
- **Text:** at most 68 characters per line in one column; under each paragraph the first line of the second language
  says its language (`TR`); the bar shows "Text 2 / 5 · 38 %"; in Single Page a horizontal swipe changes the text. Arabic
  verses keep the mushaf script, other Arabic text is set in Naskh (Amiri). The icons are one embedded SVG set.

| Date | Decision (reading page) |
|---|---|
| 11.12.2026 | The page keeps theme colours for its chips (language buttons, tabs); the ✓ on a chosen one and the label style are the app's. The app's chips stay blue: the page follows its theme (ÖNERİ-266) |
| 11.12.2026 | English buttons, menu and list items in Title Case, labels in sentence case (Apple); Turkish in sentence case in the page and the app (ÖNERİ-270, 271) |
| 11.12.2026 | Names from platform terms (Apple, Safari, Microsoft): Differentiate without color (Apple), Clear Website Data… (Safari), Display language with Browser Language (app: System Default), Always show toolbar, Translation Issues, When Text Ends (tr Metnin sonunda), Sleep timer (Uyku sayacı) |
| 11.12.2026 | The display language changes in place: reloading a file that was moved since it was opened showed "File not found" |
| 11.12.2026 | Color palettes instead of Set as Default / Reset to Default / Restore Original, in the app and the page (ÖNERİ-290; Terminal profiles, Apple's Colors panel names): Original locked, a change to it goes into a copy, + copies the selected palette, Pastel / High Contrast / Warm shipped (text ≥ 7:1, frame ≥ 4.5:1 in every theme: `scripts/palette_contrast.py`) |
| 11.12.2026 | Settings research (docs/page-review/I-settings-research.md, ÖNERİ-280…289): ⚙ Settings and ⋯ More in the toolbar, the player's ⚙ is Audio Settings; one Reset All Settings…, Reset Text Size; Set as Default / Reset to Default only for the file's colours, Restore Original only with the app's own colours; commands in ⋯ More, Translation Issues in the side panel; resets in place; touch screens look like the app with a 44 px hit area |

---

## Translation engines and privacy

| Engine | Where the text goes | What it needs |
|---|---|---|
| API: Groq (default), OpenAI, OpenRouter, Mistral, Gemini | sent to that provider's API | an API key of that provider, entered in **Settings > Translation** |
| API: Ollama, LM Studio | stays on this computer (a local server at `http://localhost:11434/v1` or `http://localhost:1234/v1`) | the server running with a model loaded; no key |
| API: Custom | sent to the base URL you enter | that server; a key if it asks for one |
| Claude | sent to Anthropic through the Claude Code command-line tool (`claude -p`), on this Mac or on another computer over SSH | Claude Code installed and logged in on that computer; no API key |
| Codex | sent to OpenAI through the Codex command-line tool (`codex exec`), on this Mac or on another computer over SSH | the Codex CLI installed and logged in with your ChatGPT account (`codex login`); no API key |
| Apple | stays on the Mac (Apple's Translation framework) | the language packs, installed in System Settings |

- **Settings > Translation** shows the state of Claude and Codex next to their names as soon as it opens or a computer
  is chosen: **Active**, **Login required** (with the command to run once in Terminal) or **Not installed** (with the
  install page). The check uses the tool's own login status, so it costs nothing; **Test** checks again.
- **Test** in the API section sends one tiny request and says what is wrong: the key, the model name, or a server that
  is not running. With **Auto** it lists every model it tried, one per line: the seconds of the ones that answered
  (fastest first), the reason for the others (rate limit, no answer in 30 s …).
- Every API provider with a key (Groq, Gemini, OpenAI …) is its own engine, so a chain like Groq → Gemini → Claude →
  Apple works.
- The engines are one ordered list, shown in the window as chips and in **Settings > Translation > If the engine fails**
  as rows. The switched-on engines are numbered in order: chip 1 translates; if it fails, or a part of the text takes
  longer than 90 seconds, chips 2, 3 … take over. A click switches any chip on or off (chip 1 too: the next one becomes
  1); one engine always stays on. Drag a chip or a row to reorder; on a chip, ⌥← ⌥→ and the VoiceOver actions Move Left, Move Right and Translate First do the same. The result
  says which engine translated how many sentences ("Translated by: Groq 38 · Apple 2").
- **Auto** is the model of Gemini, Groq and OpenRouter unless you pick one: at the start of a job the newest models get
  a one-line test at once, the first that answers translates; the answer is remembered for a day. A model that fails
  during the job (gone, busy, too slow) hands over to the next one that answered. Picking a model in Settings turns Auto off.
- API keys are stored only in the macOS Keychain (one entry per provider, `bilingual-reader-<provider>`), never in a file.
  A Groq or Gemini key that File Namer already keeps (`Dosya-Adlandirma-Groq`, `Dosya-Adlandirma-Gemini`) is used when the
  app has none, and copied once into the app's own entry.
- Translated sentences are cached on the Mac, so a second run of the same text is fast; the cache can be emptied in
  Settings.
- Recorded audio with the Microsoft voice sends the text to Microsoft's speech service; the Mac voice stays on the Mac.
- Text detection, sentence splitting and OCR always run on the Mac.

---

## Build from source

Requirements:

- macOS 26 on Apple Silicon and **Xcode** (selected with `sudo xcode-select --switch /Applications/Xcode.app`): the
  macOS 27 SDK's SwiftUI needs Xcode's macro plugin. The Command Line Tools alone are enough only while they still include a
  macOS 26 SDK.
- Nothing else: the reading-page builder, the OCR tool's source and the shared build scripts are in `vendor/`
  (`vendor/bilingual-reader/scripts`, `vendor/icerik-cikarma/ocr.swift`, `vendor/arac-gelistirme`). `build_app.sh`
  builds from `vendor/` as it is; `bash build_app.sh --sync-vendor` first refreshes it from the agent skills it comes
  from (`~/.agent-skills`, the author's Mac; `install.sh` and `scripts/make_release.sh` pass the flag when that folder
  exists). The tests use `vendor/` too.
- Network for the first build: Python (about 27 MB from python-build-standalone) is downloaded once and kept in
  `~/Library/Caches/io.github.mehmet520.bilingual-reader`; later builds work offline.

```bash
bash install.sh              # builds the app in a temporary folder, installs it into /Applications, registers its Services
```

`install.sh` keeps one copy of the app on the Mac: the build happens in a temporary folder, which goes to the Trash after
the app is copied to `/Applications` (about 15 seconds). `install.sh` signs the app with Bilingual Reader's own
identity "Mehmet Yilmaz (mehmet520)", the same as the releases, so privacy permissions survive installs and updates
(`BR_SIGN_IDENTITY` for another; without it the script stops and prints the `imza-kur.sh --identity` command). Signing needs the unlocked keychain: run it in Terminal. `bash build_app.sh <folder>` builds into a folder of your choice
without installing; the tests use it. `bash scripts/make_release.sh 1.1` builds a release from the committed state (it stops on uncommitted
changes or a `vendor/` that does not come from committed skills, `vendor/SOURCES.txt`): `dist/Bilingual-Reader-1.1.dmg`
(the app, `LICENSE` and `THIRD_PARTY_LICENSES`), its `.sha256`, `dist/appcast.xml` (the update feed entry, signed with the
EdDSA key in the login keychain) and `….source.txt` (the commit). The app is signed with the release identity
"Mehmet Yilmaz (mehmet520)" (set up once: `bash ~/Agent-Works/00_Ortak/imza-kur.sh --identity "Mehmet Yilmaz (mehmet520)"`),
so an update keeps the privacy permissions; run it in Terminal (the keychain). The update key is made once with
`bash scripts/sparkle_keys.sh` (private key in the keychain, public key in `sparkle_public_key.txt`).

**Developer mode.** To run the installed app with the worker scripts of your working copy (the bundled Python stays):

```bash
defaults write io.github.mehmet520.bilingual-reader devScripts /path/to/bilingual-reader
defaults delete io.github.mehmet520.bilingual-reader devScripts      # back to the bundled scripts
```

In developer mode **Settings > Advanced > Developer** shows which Python and which copy of the scripts the app runs.

Changes to the Python scripts then take effect with the next job. Settings > Advanced shows the folder in orange while
this is on. Changes to the Swift code still need `install.sh`.

`build_app.sh`:

- compiles the SwiftUI app and the `apple-text` and `ocr` helpers with `swiftc`;
- downloads Python 3.14 from [python-build-standalone](https://github.com/astral-sh/python-build-standalone) once,
  checks it against the release's `SHA256SUMS`, removes IDLE and Tk, and puts it into the app;
- copies the scripts and `THIRD_PARTY_LICENSES`, compiles the scripts to `.pyc` and signs the app ad hoc.

`THIRD_PARTY_LICENSES` is written by `python3 make_licenses.py` (from the Python release's own license data); run it
again when the Python release in `build_app.sh` changes.

Tests:

```bash
bash test_all.sh             # prints "Passed: N   Failed: 0"
bash test_all.sh --offline   # without the internet: Microsoft's voices and the first dmgbuild download are skipped
```

The suite runs in temporary folders and never touches your files; no API key is used (the engines are tested against a
local mock server and fake command-line tools). It needs Xcode (or the Command Line Tools with a macOS 26 SDK), a Python
3.11 or newer (`OKUMA_PYTHON`, else `python3` on the PATH), pandoc, Poppler, yt-dlp, Node.js, edge-tts importable by that
Python, and Chrome or Edge for the page tests (a hidden browser). The YouTube test only reports when YouTube can't be reached.

On a GitHub macOS runner (macOS 26 image, Apple Silicon), in this order:

```bash
brew install pandoc poppler yt-dlp node python@3.14
"$(brew --prefix python@3.14)/bin/python3.14" -m pip install --break-system-packages edge-tts
OKUMA_PYTHON="$(brew --prefix python@3.14)/bin/python3.14" bash test_all.sh
```

The runner has Chrome and Edge already. The first run downloads Python for the app, Sparkle and dmgbuild into
`~/Library/Caches` (cache that folder between runs to save about a minute).

---

## Project structure

| Path | What it is |
|---|---|
| `make_reader.py` | the worker: reads the source, builds Markdown, detects the language, translates, builds the page |
| `translate_doc.py` | splits sentences, chooses the source language of each sentence, validates and caches translations |
| `translate_engines.py` | the engines: OpenAI-compatible API, Claude, Codex, Apple (and a mock engine for tests); the status and Test checks |
| `api_presets.json` | the providers of the API engine (URL, default model, key or not), read by the worker and the Settings window |
| `punctuate.py` | punctuation for automatic YouTube captions |
| `youtube_source.py` | YouTube video facts and captions |
| `voice_catalog.py` | Mac and Microsoft voices for the Settings window |
| `components.py` | status and installation of the external components |
| `app_paths.py` | where everything is: inside the app or in the development folders |
| `messages.json` | German and Turkish versions of the worker's messages |
| `apple_text.swift` | `bin/apple-text`: Apple's language detection, sentence splitting, translation, voices |
| `src/app/` | the SwiftUI app: window, settings, components, services, worker connection; `Resources/` holds the interface texts and the icon |
| `build_app.sh`, `install.sh` | build the app; install it into `/Applications` |
| `make_icon.py`, `make_menubar_icon.swift`, `assets/` | the app icon, the menu-bar icon (`swift make_menubar_icon.swift src/app/Resources`) and the screenshots |
| `vendor/` | the reading-page builder (bilingual-reader skill, without the Shaikh Hamdullah Mushaf font), the OCR tool's source and the shared build scripts (`bundle_python.sh`, `make_dmg.sh`) |
| `scripts/make_release.sh` | a release: `dist/Bilingual-Reader-<version>.dmg` and its `.sha256` |
| `downloads.json` | the publisher's link of the optional Arabic font (Components > Get font…) |
| `make_licenses.py`, `THIRD_PARTY_LICENSES`, `LICENSE` | the licenses: third-party texts and this project's own |
| `test_all.sh`, `tests/`, `make_samples.sh`, `single_lang_test.mjs` | the test suite and its samples |
| `scripts/palette_contrast.py` | contrast of colour palettes in every theme of the reading page (the shipped ones are checked by `test_all.sh`) |
| inside the app: `bilingual-reader/scripts` | the reading-page builder (HTML, CSS, JavaScript), the Amiri font and recorded audio |

---

## License

- **Bilingual Reader's own code:** all rights reserved; published for viewing only. See [LICENSE](LICENSE).
- **Third-party software in the app** (CPython and the libraries linked into it, pip, the Amiri font) keeps its own
  license; the full texts are in [THIRD_PARTY_LICENSES](THIRD_PARTY_LICENSES), which is also inside the app
  (`Contents/Resources`). It also lists the components you download yourself (pandoc, Poppler, Node.js, yt-dlp,
  edge-tts, Shaikh Hamdullah Mushaf), which are not distributed with the app.
