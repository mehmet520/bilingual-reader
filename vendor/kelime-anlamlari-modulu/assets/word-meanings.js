// word-meanings.js - the page part of the word meanings module (kelime-anlamlari-modulu skill). It brings everything of its own: the
// marks in the text (words, technical terms, abbreviations), the word popover (the page core's popover, sayfa-cekirdegi: hover, hover
// with ⌥, double-click, double tap or Enter; Auto, Below, Above), the lists Abbreviations, Terms, Words (the marked entries: ↓ moves one to its off-list, 🗑 Remove removes)
// and Off-list words, Off-list terms (the candidates not shown: ↑ moves one into the list, ≡ or ⌥↑ ⌥↓ reorders, 🗑 Remove removes; Undo), the Words settings tab with its ⓘ topics, and the
// print options, and (cfg.requests) Add Meaning with the Requested list. The host only fills five hooks (README.md "Hooks"): a mount point for the settings tab, Contents headings,
// the segments and their languages, the default triggers, a slot in its print dialog. One global: WordMeanings.
// Never marked: formulas (KaTeX, MathML), code, figure labels (SKIP); the host adds its own places with cfg.skip. Needs PageCore (the
// page core: page.head() brings it).
var WordMeanings = (function () {
  'use strict';
  // @part word-meanings/module.js         the kinds of entries, names, what is never marked, small helpers
  function create(cfg) {
    cfg = cfg || {};
    // @part word-meanings/setup.js          one page: its data, its texts, its store
    // @part word-meanings/hooks.js          what the host gives: triggers, segments, their keys and languages; the object it gets back (wm)
    // @part word-meanings/choices.js        the reader's choices: kinds and languages shown, triggers, what is printed
    // @part word-meanings/entries.js        an entry: its languages, its order, its text as a tooltip
    // @part word-meanings/mark.js           the marks in the text
    // @part word-meanings/word-box.js       the word box: the page core's popover, its actions
    // @part word-meanings/card.js           an entry as the lists and the box show it
    // @part word-meanings/place.js          where the box stands
    // @part word-meanings/sentence.js       the sentence a word stands in, and its translation
    // @part word-meanings/word-at.js        the word under the pointer
    // @part word-meanings/control.js        a word in a button: the text of an answer
    // @part word-meanings/open.js           a word opened: with or without a meaning; the first note
    // @part word-meanings/list-order.js     the lists: which entries, in which order
    // @part word-meanings/list-actions.js   selecting in a list, and the actions of other modules
    // @part word-meanings/list-draw.js      a list on the page; Go to the Sentence
    // @part word-meanings/edits-store.js    the reader's changes of the lists in the browser: read, mended, merged
    // @part word-meanings/edits.js          those changes as others need them: a number, a payload; kept and shown
    // @part word-meanings/requests.js       Requested: the words the reader wants a meaning for, and which ones are settled
    // @part word-meanings/requests-file.js  the requests in a file of the chosen folder
    // @part word-meanings/requests-save.js  the requests by hand: a download, a copy for an AI
    // @part word-meanings/request.js        a request made and taken back; the list
    // @part word-meanings/undo.js           undo for the lists; the changes read again, cleared
    // @part word-meanings/document.js       the requests and the list changes as a part of the page's document in a folder and of its backup
    // @part word-meanings/move.js           an entry moved, removed, put in another order
    // @part word-meanings/list-input.js     what the reader does in a list
    // @part word-meanings/lists.js          the chips, the panels and their numbers
    // @part word-meanings/print.js          the lists on paper, and the print module
    // @part word-meanings/settings.js       the Words tab of Settings
    // @part word-meanings/about.js          what the module says about itself
    // @part word-meanings/print-options.js  which lists are printed
    // @part word-meanings/start.js          drawn again, in another language; the start
    return wm;
  }

  // @part word-meanings/box-html.js       the word box as HTML
  return {
    create: create,
    boxHTML: boxHTML,
    clean: clean,
    kindOf: kindOf,
    hasWord: hasWord,
    langsOf: langsOf,
    kindsOf: kindsOf,
    KINDS: KINDS,
    LIST_NAMES: LIST_NAMES,
    ALL_NAMES: ALL_NAMES,
    SKIP: SKIP,
    TEXT: [],
  };
})();
