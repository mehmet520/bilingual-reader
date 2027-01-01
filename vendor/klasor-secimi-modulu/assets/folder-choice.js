// folder-choice.js - where a page saves a file it makes (klasor-secimi-modulu skill): one list with the folder chosen before for this
// purpose, the page's own folder, Downloads and another folder. A folder is picked with the browser's own window (File System
// Access: showDirectoryPicker) and the reader allows the access there; a browser without it (Safari, Firefox) saves into Downloads.
// The chosen folder is kept per purpose (IndexedDB), so the next save offers it first. The texts and the window's behaviour (its name,
// Esc, focus back, an outside click closes it like Cancel) are the page core's (sayfa-cekirdegi, PageCore). One global: FolderChoice;
// needs PageCore (its head() brings it). No network. README.md of the skill: API and embedding; the pattern: arayuz-tasarimi ui-template.md ("Kaydetme yeri").
var FolderChoice = (function () {
  'use strict';
  var VERSION = '1.14.0';
  // @part folder-choice/module.js   what the module shares: the texts, the page core, whether the browser can choose a folder

  // @part folder-choice/folders.js  the folders chosen before (IndexedDB), the page's own folder, the access to a folder

  // @part folder-choice/window.js   the window that asks for the place

  // @part folder-choice/write.js    one file written into the chosen place, or into Downloads

  // @part folder-choice/file.js     a file the page writes again and again: one writer after the other, read, written whole, changed

  // @part folder-choice/save.js     ask and write in one step

  return {
    choose: choose,
    write: write,
    save: save,
    supported: picker,
    page: pageOf,
    update: update,
    read: read,
    put: put,
    inTurn: inTurn,
    again: again,
    kindOf: kindOf,
    TEXT: TEXT,
    db: db,
    pick: function (o) {
      return window.showDirectoryPicker(o);
    },
    download: download,
    VERSION: VERSION,
    version: VERSION,
  };
})();
