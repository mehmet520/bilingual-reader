// page-notes.js - notes at places of a single-file page (notlar-modulu skill). The reader selects a place and chooses "→ Notes" (a
// button beside the selection, S, or a row of the AI bridge's selection bar), or the "+" beside a paragraph: a note is kept with the
// place, the quote, a little text around it and the date. A sticky-note icon in the note's colour (yellow unless the reader chose
// another) with the note's number shows it at the height of its line in the space right of the text (ÖNERİ-531); a click opens the
// note, ⌥ over it shows its first lines (ÖNERİ-528 B); the reader may put the icon anywhere on the page (dragged, or ⌥ + arrow keys),
// its place is kept relative to the element it was put on. The note window, a floating panel that
// stays where it is while the page scrolls under it, opens beside its paragraph (in the right margin, like comments in Word or Google
// Docs; without room, under the paragraph), moves by its title bar, resizes from every edge, and keeps what is typed as it is typed.
// In the interface the place notes are "Sticky Notes" (tr Yapışkan Not, de Haftnotiz) and the scratch pad "Scratchpad" (tr Not Defteri,
// de Notizblock; ÖNERİ-518 A, 519 A). The note window works without the mouse: ⌘ ↩ or Esc is Done, Tab to its buttons, then ⌫ / Delete,
// G, P, 1–6 (ÖNERİ-524, 525; each key named noteWindow.…). The Notes list (a part of the page, and a view of the Contents panel) goes to each place; notes are edited, deleted with Undo,
// loaded from a notes file. Kept in the browser (two open copies of the page merge their notes) and, with a folder, in the page's notes
// file (NotesFile). A note finds its place again by its anchor, else by its quote and the text around it; a note whose place is gone is
// listed under "Place not found" and is never lost. The page's text is never changed. The texts, notices, single keys and one panel at
// a time are the page core's (sayfa-cekirdegi). One global: PageNotes; needs PageCore and NotesFile (head() brings them). No network.
var PageNotes = (function () {
  'use strict';
  var VERSION = '3.1.4';
  var PC = window.PageCore,
    TEXT = NotesFile.TEXT;
  // @part page-notes/icons.js             the sticky note in its six colours, the other icons
  // @part page-notes/measures.js          what every topic uses: the blocks of a text, Reduce Motion, a touch screen
  function create(cfg) {
    // @part page-notes/setup.js             the options, the storage, the text the notes belong to
    // @part page-notes/version.js           a note's text, its version, the form it is kept in
    // @part page-notes/stored.js            the notes in the browser
    // @part page-notes/two-copies.js        notes from another open copy, from the file or a backup come onto the page
    // @part page-notes/file-part.js         the page's part of the notes file
    // @part page-notes/page-text.js         the page's text as one string, with the way back to its nodes
    // @part page-notes/find-place.js        a note's place is found again
    // @part page-notes/add.js               a note added at marked text or at a paragraph
    // @part page-notes/line-at.js           the visual line of a paragraph at a height of the window
    // @part page-notes/note-here.js         S without marked text: at which line the note is added
    // @part page-notes/marks-layer.js       the layer the icons lie in, a note's number
    // @part page-notes/icon-place.js        the place the reader gave an icon: kept at the letter beside it, found again, reset
    // @part page-notes/draw-marks.js        the icons drawn, each beside its line
    // @part page-notes/show-place.js        a note's words marked while its icon is pointed at; going to a note's place
    // @part page-notes/window-place.js      where the note's window stands
    // @part page-notes/window.js            the note's window
    // @part page-notes/window-end.js        the window closes: deleted, Done, the focus afterwards
    // @part page-notes/window-keys.js       the window's single keys
    // @part page-notes/delete-note.js       the window as a panel of the page; a note deleted, with Undo
    // @part page-notes/list.js              the list of the notes, where they are kept
    // @part page-notes/selection-button.js  the button beside marked text
    // @part page-notes/plus.js              the + beside a line
    // @part page-notes/drag.js              an icon dragged or moved by keys; a click opens the note
    // @part page-notes/preview.js           the first lines of a note when its icon is pointed at
    // @part page-notes/settings-rows.js     the rows of the settings module
    // @part page-notes/keys.js              the page's keys for notes, and their list
    // @part page-notes/language.js          another display language while a window is open
    // @part page-notes/contents-view.js     Clear This File's Browser Data…, and the view in the Contents panel
    // @part page-notes/start.js             the icons are kept in place; the notes are drawn
    // @part page-notes/api.js               what the tool gets: PageNotes.create() gives it
    return api;
  }

  return { create: create, TEXT: TEXT, icon: icon, COLORS: COLORS, version: VERSION };
})();
