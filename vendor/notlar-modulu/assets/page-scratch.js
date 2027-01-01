// page-scratch.js - the Scratchpad of a single-file page (notlar-modulu skill, its second part; ÖNERİ-508; in the interface "Scratchpad",
// tr "Not Defteri", de "Notizblock"; ÖNERİ-519 A): several named notes in tabs, written straight into the formatted view (like Apple Notes,
// Bear, Obsidian's live preview: one editing surface) with a toolbar (B, I, S, list, checklist, quote) and ⌘ B / ⌘ I, kept as Markdown.
// Lists and checklists behave as in Apple Notes: the List and To-Do buttons turn a line into an item and back, Enter goes on with a new
// item, Enter on an empty item and Backspace at an item's start end it; a quote goes on the same way. Enter starts a paragraph, ⇧ Enter
// breaks the line inside it (Word, Pages, Google Docs); the caret keeps about three lines below it while typing (ÖNERİ-526 f, g, h). A
// tab is renamed where it is (double-click or Return, as in Finder); 🗑 Delete Note in the toolbar, with Undo (ÖNERİ-529, 530). Marked text comes in with its place (⇧ S, or ▾ Add to Scratchpad
// beside the selection): the pad opens at the added line. Copy All, Download; with a folder the notes file of the page holds a
// "Scratchpad" section (NotesFile). Scope: this page (default) or every page in this folder (<folder>/notes/_folder notes.md); the two pads
// are kept side by side, each with its own storage key and file. Two open copies, and the file another browser wrote, merge their notes;
// when both changed the same note, the other text becomes a note of its own. A floating window that
// moves by its title bar and resizes from its edges; on a narrow screen a view of the Contents panel. The texts, notices, dialogs and the
// helpers (move, download, copy) are the page core's (sayfa-cekirdegi). One global: PageScratch; needs PageCore and NotesFile (head()
// brings them). No network.
var PageScratch = (function () {
  'use strict';
  var VERSION = '2.0.0';
  var PC = window.PageCore,
    TEXT = NotesFile.TEXT,
    esc = PC.esc;
  var NARROW = 720;
  // 🗑 of Delete Note: a boxed icon button, its name in the tooltip and the aria-label (ui-template §10.2), drawn like the page core's icons
  var TRASH =
    '<svg class="pc-ic" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">' +
    NotesFile.TRASH +
    '</svg>';
  // @part page-scratch/markdown.js       Markdown and the formatted view, both ways
  function create(cfg) {
    // @part page-scratch/setup.js          the options, the scope, the file
    // @part page-scratch/version.js        a note's name everywhere, its version
    // @part page-scratch/mend.js           a stored pad without its broken notes
    // @part page-scratch/pads.js           the pad of this page and the one of its folder
    // @part page-scratch/two-copies.js     two open copies of a pad become one
    // @part page-scratch/file-part.js      a pad and its part of the notes file
    // @part page-scratch/window-html.js    the window's tabs and toolbar
    // @part page-scratch/window.js         the window drawn, its place
    // @part page-scratch/lines.js          the lines of a note: items, text lines, the caret in them
    // @part page-scratch/lists.js          the buttons List and To-Do; a quote left
    // @part page-scratch/typing.js         Enter, Delete and Tab in lists and quotes; the caret stays in sight
    // @part page-scratch/tab-name.js       a tab's name edited where it is
    // @part page-scratch/commands.js       Delete Note, bold and italic, Copy All, Download
    // @part page-scratch/open-close.js     opened, closed; marked text goes in with its place
    // @part page-scratch/settings-rows.js  the settings module: the scope, Clear This File's Browser Data…
    // @part page-scratch/contents-view.js  the view in the Contents panel
    // @part page-scratch/page-events.js    the tool's own button, the display language, the size of the window, another open page
    // @part page-scratch/keys.js           its key; the pad cleared
    // @part page-scratch/api.js            what the tool gets: PageScratch.create() gives it
    section(pads.page);
    if (at !== pads.page) section(at);
    // a backup may have notes for the folder's pad while this page shows its own
    file.doc().companion('folder-notes', function () {
      section(pads.folder);
      return file.folderDoc();
    });
    return api;
  }
  return { create: create, toHtml: toHtml, toMd: toMd, version: VERSION };
})();
