// page-backup.js - everything the reader made on a page in one file, and back (klasordeki-belge-modulu): the parts of the page's documents, further parts a
// tool gives, and, when he wants them, the page's settings. Works without a folder (Safari). The file is made to hold several pages; today it holds the
// one that is open. Nothing of the browser's storage is taken that no part gave: no keys, no paths of this computer.
//   PageBackup.create({key, id, title, page, documents, parts, settings, shared, tool, lang}) -> {text(), save(), read(text), restore(found, how, o), last()}
// The file: pages: [{id, file, title, documents: {document: {part: {unit: value}}}, parts: {part: …} of no document, others: [{document, part, unit, value, at}]: the
// other texts of Compare…, titles: {part: its name}}]; a part with nothing in it is there as {}. Two documents may have a part of one
// name (the Scratchpad of a page and the one of its folder)
//   read(text)  -> {page: {title, saved}, parts: [{part, units, n, add, differ, gone}], left: [{what, n}]: what has no place on this page, missing:
//     [{what, n}]: what stands here and the backup says nothing of, others: the other texts of Compare…, settings, other: the file is another page's, none: no backup, newer}
//   restore(found, 'add' | 'replace', {settings}) -> {added, changed, removed, differ, left, undo()}
//   moment() -> {around(clear)}: clear() empties the page, and what the reader has added or changed since the moment stands there again
// A file of a document of this page (_my answers.md, _my notes.md, also of earlier versions) is read like a backup of its parts. API: README.md.
// One global: PageBackup; needs PageCore, FolderChoice, DocumentMerge, FolderDocument
var PageBackup = (function () {
  'use strict';
  const PC = window.PageCore;
  const DM = window.DocumentMerge;
  const obj = DM.obj;
  const VERSION = 2; // of the file: 2 keeps the parts under the name of their document, 1 had them all side by side
  const nfc = (x) => String(x || '').normalize('NFC');

  function create(cfg) {
    // @part page-backup/setup.js       the documents and parts, their names, the last backup
    // @part page-backup/write.js       the file: every part, the other texts of Compare…, the settings; where it is saved
    // @part page-backup/read.js        a backup read, or the file of one of the documents
    // @part page-backup/find-parts.js  where each part of the page finds its units in a backup, what is new and what differs
    // @part page-backup/restore.js     what is missing added, or the page brought back; Undo
    return {
      text: text,
      save: save,
      read: read,
      restore: restore,
      moment: moment,
      fileName: fileName,
      lang: lang,
      last: () => last,
      counts: () => parts().map((x) => ({ part: x.part, n: Object.keys(obj(x.part.units())).length })),
    };
  }

  return { create: create };
})();
