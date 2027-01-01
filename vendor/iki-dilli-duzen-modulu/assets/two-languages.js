// two-languages.js - the same text in two languages on one page (iki-dilli-duzen-modulu skill): side by side, under each paragraph or under each
// sentence; one language alone; the two change places; the sentence being read stays where it is. A text stands in the page once in each language (its
// versions); nothing is copied: side by side the rows of one grid align both (CSS subgrid), under the text the second version's own paragraphs and
// sentences are moved, and go back to their place when the layout changes. A note, a word's mark or a search hit stays on the same element.
// The sentences, the place being read, texts, keys and notices are the page core's (sayfa-cekirdegi, PageCore); with the settings module
// (ayarlar-modulu) the languages and the layout are its rows. One global: TwoLanguages; needs PageCore (its head() brings it). No network.
// API and embedding: the skill's README.md.
// Its topics stand in two-languages/, one file each; they are put in here (sayfa-cekirdegi/scripts/page_core.py, joined) and share the scope they stand in.
var TwoLanguages = (function () {
  'use strict';
  var VERSION = '1.2.3';
  // @part two-languages/names.js           the layouts' names, what counts as a text

  // @part two-languages/elements.js        small questions to an element

  function create(cfg) {
    // @part two-languages/setup.js           the options, what the topics share, the names of the languages

    // @part two-languages/texts.js           the texts of the page, their versions and paragraphs
    // @part two-languages/matching.js        which paragraphs of two languages belong together
    // @part two-languages/sentences.js       the sentences of a paragraph as elements
    // @part two-languages/sentence-pairs.js  which sentences belong together
    // @part two-languages/layout.js          one text laid out: what is moved, and back
    // @part two-languages/side-by-side.js    two columns whose rows are level
    // @part two-languages/every-text.js      the layout there is room for, in all texts
    // @part two-languages/place.js           which text, language, paragraph and sentence a place is in, and its counterpart
    // @part two-languages/change.js          the sentence being read stays where it is, and shows itself
    // @part two-languages/choice.js          the languages and the layout chosen
    // @part two-languages/settings-rows.js   the choice as rows of the settings module
    // @part two-languages/record.js          the choice without the settings module; what a page opens with
    // @part two-languages/terms.js           a term's other language in brackets
    // @part two-languages/buttons.js         the language buttons
    // @part two-languages/keys.js            the keys
    // @part two-languages/text-changed.js    a text that the page has changed
    // @part two-languages/api.js             TL
    // @part two-languages/start.js           the page is read and laid out, and laid out again when its width changes
    api.start = begin;
    return cfg.start === false ? api : begin();
  }

  return { create: create, TEXT: TEXT, VERSION: VERSION, SKIP: SUB, LAYOUTS: LAYOUTS.slice() };
})();
