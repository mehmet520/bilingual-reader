// folder-document.js - what the reader made on a page, kept the same in a file of the folder he chose (klasordeki-belge-modulu): read when the page opens,
// when he comes back to its tab and before every write, written a second after he stopped. One document is one file; its parts (answers, notes, quiz
// results) say what their units are and take changes back. What becomes of a unit: document-merge.js; how the file looks: document-formats.js; the folder:
// FolderChoice.folder (klasor-secimi-modulu). Nothing is thrown away: what cannot stand on the page is in a dated copy beside the file and in the list of
// Compare… (saved-files.js). API: README.md of the skill. One global: FolderDocument; needs PageCore, FolderChoice, DocumentMerge, DocumentFormats
var FolderDocument = (function () {
  'use strict';
  const PC = window.PageCore;
  const FC = window.FolderChoice;
  const DM = window.DocumentMerge;
  const DF = window.DocumentFormats;
  const MK = window.DocumentMarks;
  const V = DM.version;
  const obj = DM.obj;
  const TEXT = []; // [[en, tr, de]] (folder-document-text.json, set by head())
  const DOCS = new Map();
  const PLACES = new Map(); // folder object -> what its documents say and ask together
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const LOOK = [1500, 6000]; // after a write the file is looked at again: a browser on another computer may have written in the same moment

  // one document per page, tool and name; a second call adds its parts to the same one
  function of(cfg) {
    const page = cfg.page || PC.pagePath();
    const k = (cfg.key || 'page') + '@' + page + '.doc.' + cfg.name;
    if (!DOCS.has(k)) DOCS.set(k, make(cfg, page, k));
    return DOCS.get(k);
  }

  // @part folder-document/together.js     what the documents of one folder say and ask together: one notice, one question
  function make(cfg, PAGE, KEY) {
    // @part folder-document/state.js        the options, and what the topics share and change
    // @part folder-document/on-the-page.js  what has stood on this page, and what was written again with the same value
    // @part folder-document/memory.js       what this copy of the page remembers of its file, and what has stood on the page
    // @part folder-document/events.js       the events of the document, its state
    // @part folder-document/page-side.js    the units that stand on the page, and those not in the file yet
    // @part folder-document/whose-file.js   whether a file is this page's, and the files of the page in a folder
    // @part folder-document/where.js        where the file stands: its sub-folder, or where the reader has put it
    // @part folder-document/copies.js       copies under a dated name
    // @part folder-document/one-text.js     page and file laid together, unit by unit; what the file will hold
    // @part folder-document/file-text.js    the text of the file, with its readable part
    // @part folder-document/step.js         one step: the file read, laid together, taken onto the page, given back to be written
    // @part folder-document/by-hand.js      what a person changed in the file, said with Undo
    // @part folder-document/after-step.js   after a step: what is remembered, and what the reader has to know
    // @part folder-document/work.js         the work itself: one step under way, one waiting; a second file of the page; files made from the parts
    // @part folder-document/when.js         when it reads and writes; Clear This File's Browser Data…
    // @part folder-document/api.js          what the tool and the windows call
    G.docs.push(api);
    // the folder is known already (another module asked for it first): after the parts are registered
    Promise.resolve(place.ready).then(() => {
      if (place.state() === 'live' && wrote === null && !running) sync();
    });
    return api;
  }

  // @part folder-document/record-part.js  a part made from a value the page core keeps; a second unit beside the first; what Undo takes back
  return {
    of: of,
    recordPart: recordPart,
    beside: beside,
    alike: alike,
    takeBack: takeBack,
    TEXT: TEXT,
    documents: () => [...DOCS.values()],
  };
})();
