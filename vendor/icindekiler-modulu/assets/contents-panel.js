// contents-panel.js - the Contents side panel of a single-file page (icindekiler-modulu skill): Keep Open (beside the text, the text
// moves) and Peek (over the text; closes when a part is chosen, the text is clicked, Esc or ✕); one ☰ button opens the panel in its last
// mode, 📌 Keep Sidebar Open in the panel changes the mode (ÖNERİ-521 A, 522 A); a narrow window has Peek only. A tree of the page's headings (or the host's list) with Collapse All / Expand All, the part being read
// highlighted, read marks, per-row counts, rows added by other modules, other views in the same panel ("‹ Contents" back) and the
// "↩ Back" chip after a link inside the page. Keys C and ⌃ ⌘ S. The texts, the single key C, light dismiss and one panel at a time
// are the page core's (sayfa-cekirdegi, PageCore); with the settings module (ayarlar-modulu) on the page Keep Open is its Settings
// row. One global: ContentsPanel; needs PageCore (its head() brings it). No network.
// API and embedding: the skill's README.md; the rules: arayuz-tasarimi skill, references/ui-template.md §2.
// Its topics stand in contents-panel/, one file each; they are put in here (sayfa-cekirdegi/scripts/page_core.py, joined) and share the scope they stand in.
var ContentsPanel = (function () {
  'use strict';
  var VERSION = '1.8.2';
  var TEXT = []; // [[en, tr, de]] (contents-panel-text.json, pushed by head() or the host)
  // @part contents-panel/icons.js        the drawings of the buttons
  var PC = window.PageCore,
    esc = PC.esc; // the page core's (no copies; Gemini 34)
  var N = 0;
  var reduce = function () {
    return !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  };

  function create(cfg) {
    // @part contents-panel/setup.js        the options, what the topics share, the storage, the widths
    // @part contents-panel/texts.js        texts, and Keep Open as a row of the settings
    // @part contents-panel/tree.js         the tree (the host's list, else the page's headings) and the part being read
    // @part contents-panel/draw.js         the panel drawn
    // @part contents-panel/states.js       the states: closed, kept (beside the text), peek (over it); other views in the panel
    // @part contents-panel/input.js        presses, the keys inside the tree, the edge that is dragged
    // @part contents-panel/keys.js         C and ⌃ ⌘ S
    // @part contents-panel/back.js         ↩ Back after a link inside the page
    // @part contents-panel/page-events.js  scrolling, the window's size, the page's headings
    // @part contents-panel/start.js        the host's buttons, languages, clearing
    // @part contents-panel/api.js          the panel's calls
    return api;
  }

  return { create: create, TEXT: TEXT, icon: icon, version: VERSION };
})();
// @part contents-panel/declaration.js  what the page set-up (sayfa-kurulumu-modulu) has to know
