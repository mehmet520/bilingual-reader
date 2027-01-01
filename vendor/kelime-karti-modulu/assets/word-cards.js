// word-cards.js - the page part of the word cards module (kelime-karti-modulu skill): the words and terms a reader picks on a page,
// kept per page in the browser, and the word box's Add to Word Cards (added through the word meanings module's actions hook, so it
// is there only when this file is on the page), and the Word Cards list: each picked word with its sentence, Remove (Undo), Copy for an
// AI, Clear List… and the host's own buttons. Writing the cards themselves is the module's Python part (word_cards): an AI engine or
// an agent; a host sends the picked items there (Bilingual Reader: its app) or offers them to copy for an AI.
// One global: WordCards. Needs PageCore for the list (notices, dialog, copy). No network. README.md of the skill: API and embedding.
var WordCards = (function () {
  'use strict';
  var VERSION = '1.10.1';
  // @part word-cards/module.js        what the module shares: the key, the texts, the page core, small helpers

  // cfg: {store: {get(k), set(k, v)} (default localStorage), key (default 'cards@<this page's path>': each page its own list; a key
  // given here is used as it is, e.g. one list shared on purpose), t(s, vars), onChange(items)}
  function create(cfg) {
    // @part word-cards/setup.js         one list: its storage, its keys, the texts
    // @part word-cards/record.js        the picked words in the browser: a record of the page core, safe with two open pages; a damaged one, one of an older version
    // @part word-cards/changes.js       add, remove, bring back, empty; who hears of it; Clear This File's Browser Data…
    // @part word-cards/document.js      the words as a part of the page's document in a folder and of its backup
    // @part word-cards/copy.js          the words as text for an AI chat; what a notice says
    // @part word-cards/word-box.js      Add to Word Cards in the word box and in the lists of Words and Terms
    // @part word-cards/list.js          the Word Cards list
    // @part word-cards/sentence.js      a card's sentence on its two lines, the word in bold
    // @part word-cards/list-actions.js  the list's buttons: Copy for an AI, Remove with Undo, Clear List…
    // @part word-cards/view.js          the list as a view of the Contents panel
    wc.T = T;
    return wc;
  }

  return { create: create, TEXT: TEXT, VERSION: VERSION, version: VERSION };
})();
