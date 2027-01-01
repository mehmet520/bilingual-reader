// saved-files.js - the windows of the folder document module (klasordeki-belge-modulu): Saving and Backup… (where the files are kept, what is not in them
// yet, a backup and its way back), Compare… (places whose text was changed here and elsewhere) and the question before a backup is restored.
//   SavedFiles.create({documents, backup, folder, lang}) -> {open(), label(), title()}: the tool puts one line into its ⋯ menu
//   SavedFiles.compare(document)                          -> the window of Compare… alone (the notice's button)
// The windows are the page core's dialogs: their name, Esc, a click beside them, the focus back. API: README.md. One global: SavedFiles
var SavedFiles = (function () {
  'use strict';
  const PC = window.PageCore;
  const FC = window.FolderChoice;
  const esc = PC.esc;
  const ALL = []; // the documents of every window made, for a notice's Compare…
  // @part saved-files/wording.js           texts, buttons and dates as the windows write them
  // @part saved-files/live-window.js       a window drawn again in place, when something in it or the display language changed
  // @part saved-files/compare.js           the window of Compare…
  // ---- Saving and Backup…
  function create(cfg) {
    // @part saved-files/setup.js             the documents, the backup, the language
    // @part saved-files/folder-state.js      what the window says of the folder and of each file
    // @part saved-files/window.js            the window Saving and Backup…, what its buttons do
    // @part saved-files/save-backup.js       Back Up This Page…
    // @part saved-files/pick-backup.js       the file the reader picks
    // @part saved-files/restore-question.js  the question before a backup is restored
    const api = {
      open: open,
      label: () => T('Saving and Backup…'),
      title: () => T('Where this page keeps your files, a backup of everything and the way back'),
      backUp: back, // for the settings module's Clear This File's Browser Data…
      restore: question,
      compare: () => compare(docs),
      isOpen: () => !!w,
    };
    return api;
  }

  return { create: create, compare: compare };
})();
