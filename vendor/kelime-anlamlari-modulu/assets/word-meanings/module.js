// module.js - the kinds of entries, names, what is never marked, small helpers

var KINDS = ['abbr', 'term', 'word'];
var LIST_NAMES = { abbr: 'Abbreviations', term: 'Terms', word: 'Words' };
var ALL_NAMES = { word: 'Off-list words', term: 'Off-list terms' }; // the candidates not shown (transfer lists)
var REQ_NAME = 'Requested'; // the words the reader asked a meaning for (cfg.requests: Add Meaning in the word box)
// why a request could not get a meaning when the page was made again (the data's "requested"[].why; engine.requested_meanings)
var REQ_WHY = {
  gone: 'The word is no longer in its paragraph.',
  listed: 'Already in the lists, marked where it first stands.',
  kind: 'Its kind is switched off for this file.',
  engine: 'No AI engine gave a meaning.',
  check: 'The meaning did not pass the check.',
  lang: 'Words of this text language are not marked in this file.',
};
var PER_NAMES = { word: 'Words per 1000 words', term: 'Technical terms per 1000 words' };
var SWITCH_NAMES = { word: 'Words', term: 'Technical terms', abbr: 'Abbreviations' }; // the same names as Bilingual Reader's Settings > Words
var SKIP =
  '.katex,.katex-display,.katex-mathml,math,mjx-container,code,pre,kbd,samp,svg,figcaption,.fig-label,' +
  'script,style,textarea,input,select,button,.wm,.gl,[data-wm-skip]';
// an engine's tags (a language code in brackets, with a level after a colon): never shown
var TRASH =
  '<svg class="wdel-ic" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 4.5h11M6.3 4.5V2.8h3.4v1.7M4 4.5l.7 8.7h6.6l.7-8.7M6.7 6.8v4.4M9.3 6.8v4.4"/></svg>';
var TAGS = /\[[a-z]{2,3}(?::[A-Za-z0-9]+)?\]\s*/g;
var clean = function (t) {
  return (t || '').replace(TAGS, '').trim();
};
var kindOf = function (e) {
  return e && (e.k === 'term' || e.k === 'abbr') ? e.k : 'word';
};
var LETTER = /[\p{L}\p{M}]/u;
var MAC = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
var COARSE = matchMedia('(pointer:coarse)').matches;
var esc = function (s) {
  return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
  });
};

// A word as a whole word in a text ("Haus" not in "Krankenhaus")
function hasWord(x, w) {
  var i = x.indexOf(w);
  while (i >= 0) {
    if (!LETTER.test(x[i - 1] || '') && !LETTER.test(x[i + w.length] || '')) return true;
    i = x.indexOf(w, i + 1);
  }
  return false;
}
// The explanation languages: "langs", else the one "lang" of a page made before the list
function langsOf(d) {
  return d ? (Array.isArray(d.langs) && d.langs.length ? d.langs : d.lang ? [d.lang] : []) : [];
}
// The kinds the data has switched on: "kinds", else words and terms, and abbreviations when "abbr" is true (pages made before)
function kindsOf(d) {
  if (!d) return [];
  if (Array.isArray(d.kinds))
    return KINDS.filter(function (k) {
      return d.kinds.indexOf(k) >= 0;
    });
  return KINDS.filter(function (k) {
    return k !== 'abbr' || !!d.abbr;
  });
}
// The interface strings: rows [en, tr, de] (word-meanings-text.json; the host gives them as cfg.text or WordMeanings.TEXT)
function table(rows) {
  var m = {};
  (rows || []).forEach(function (r) {
    m[r[0]] = { tr: r[1], de: r[2] };
  });
  return m;
}
