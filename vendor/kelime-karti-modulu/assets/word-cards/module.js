// module.js - what the module shares: the key, the texts, the page core, small helpers

var KEY = 'cards';
var TEXT = []; // [[en, tr, de]] (word-cards-text.json, pushed by head(); Gemini 33: the buttons in the page's language)
var PC = window.PageCore || null;
var esc = function (x) {
  return String(x == null ? '' : x).replace(/[&<>"]/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
  });
};
var clean = function (x) {
  return window.WordMeanings && WordMeanings.clean
    ? WordMeanings.clean(x || '')
    : String(x || '')
        .replace(/\s+/g, ' ')
        .trim();
};
var TRASH =
  '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 4.5h11M6.3 4.5V2.8h3.4v1.7M4 4.5l.7 8.7h6.6l.7-8.7M6.7 6.8v4.4M9.3 6.8v4.4"/></svg>';
