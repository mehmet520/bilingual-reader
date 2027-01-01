// page-corrections.js - the reader corrects a text of the page or flags it as wrong (metin-duzeltme-modulu skill). A correction and a flag are one
// kind of record: with a new text it is a correction, without one a flag; both may carry a reason and a note. A record belongs to a text the host
// has a key for, and carries the old text: it is shown only where that text still is, and who writes it into the source (text_corrections) finds
// the same text or writes nothing. It waits until the page is made again with it, then it is done: hidden, not deleted, because an older
// copy of the page may still be open. Where the records go (an app, the chosen folder, the clipboard) the host decides. One global:
// PageCorrections. Needs PageCore (record, places, popover, dialogs) and corrections-text.js. API and decisions: the skill's README.md
// Its topics stand in page-corrections/, one file each; they are put in here (sayfa-cekirdegi/scripts/page_core.py, joined) and share the scope they stand in.
var PageCorrections =
  window.PageCorrections ||
  (function () {
    'use strict';
    const VERSION = '1.2.6';
    // @part page-corrections/module.js        the version, the signs, the reasons of a flag
    // @part page-corrections/sound.js         checks a record that comes from the storage or a file

    function create(cfg) {
      // @part page-corrections/setup.js         options, texts, helpers
      // @part page-corrections/state.js         what the topics share and change
      // @part page-corrections/texts.js         the texts of the page, as they were made and as sentences
      // @part page-corrections/record.js        the records in the browser
      // @part page-corrections/other-tab.js     the same text changed in another tab
      // @part page-corrections/places.js        where each record stands now, and what of it is in the page already
      // @part page-corrections/new-record.js    a record made for a text
      // @part page-corrections/draw.js          corrected texts and their marks drawn on the page
      // @part page-corrections/marks.js         the ✎, ⚑ or clock before a text
      // @part page-corrections/underline.js     the flagged words, underlined
      // @part page-corrections/flagging.js      flag, flag all, remove
      // @part page-corrections/window.js        the window: text, reason, note
      // @part page-corrections/window-save.js   what Save, Split, Merge and Delete Sentence make of the record
      // @part page-corrections/before-after.js  the box of a mark: the text before and after
      // @part page-corrections/modes.js         a click corrects or flags; the bar; sentences picked
      // @part page-corrections/keyboard.js      a mode without a pointer: the marked sentence and its keys
      // @part page-corrections/several.js       several sentences deleted or merged at once
      // @part page-corrections/list.js          the list, and going to a place
      // @part page-corrections/cards.js         a record in the list, and the buttons that send
      // @part page-corrections/sent.js          what is sent, and the same as text for an AI
      // @part page-corrections/document.js      a part of the page's document in the chosen folder
      // @part page-corrections/modules.js       the key, the settings, the contents, printing, languages and clearing
      // @part page-corrections/api.js           TC, and the records read
      return api;
    }

    return { create: create, sound: sound, isLater: isLater, REASONS: REASONS, TEXT: TEXT, version: VERSION };
  })();
