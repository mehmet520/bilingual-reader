// api.js - what the tool gets: PageNotes.create() gives it

var api = {
  add: function (rangeOrNull, text) {
    return add(rangeOrNull, text);
  },
  addAt: addAtBlock,
  edit: edit,
  remove: remove,
  go: go,
  notes: function () {
    return notes.slice();
  },
  list: list,
  markdown: function () {
    return doc.text();
  },
  fileName: doc.fileName,
  fileRef: doc.fileRef, // for the AI bridge record: extra.my_notes_file (relative to ai/)
  resetIcon: resetIcon,
  resetIcons: resetIcons,
  number: numOf,
  colors: COLOR_IDS.slice(),
  chooseFolder: function () {
    return doc.folder.choose();
  },
  resume: function () {
    return doc.folder.resume();
  },
  folderState: doc.state,
  write: doc.sync,
  load: file.load,
  doc: doc, // the document of klasordeki-belge-modulu: for the tool's window Saving and Backup…
  openFiles: file.open,
  toScratch: toScratch,
  refresh: function () {
    resolveAll();
    drawLists();
    return api;
  },
  redraw: drawMarks,
  selection: selRange,
  // both buttons for another module's row at the marked text (the AI bridge's barExtras), each with its switch (Settings > General)
  barExtras: function () {
    var on = function (k) {
        return !(SP && SP.get && SP.get(k) === false);
      },
      out = [];
    if (on('noteButton')) out.push(api.barExtra());
    if (file.parts.scratch && on('scratchButton'))
      out.push({
        label: '→ ' + mt('Scratchpad'),
        title: mt('Adds the marked text with its place to the Scratchpad ({key:scratchpad})'),
        run: function (x) {
          toScratch(x && x.range);
        },
      });
    return out;
  },
  barExtra: function () {
    return {
      label: '→ ' + mt('Sticky Note'),
      title: mt('Keeps a note at the marked place ({key:stickyNote})'),
      show: function () {
        return true;
      },
      run: function (x) {
        add(x && x.range ? x.range : null);
      },
    };
  },
  text: mt,
  lang: lang,
  storageKey: KEY,
};
