// setup.js - the options, what the topics share, the names of the languages

cfg = cfg || {};
var P = cfg.key || 'two-languages',
  SP = cfg.settings && cfg.settings.row ? cfg.settings : null,
  PAGE = cfg.page || PC.pagePath(),
  html = document.documentElement,
  mt = PC.texts(TEXT, cfg),
  hooks = [],
  groups = [],
  UNIT = new WeakMap(), // element -> unit {el, key, lang, v: the version's language, g: its group, i, raw, spans, cuts}
  ROWS = new WeakMap(), // a row of a table that stands in the other language's table -> its unit
  SPAN = new WeakMap(), // sentence element -> {u: unit, raw: [first, last sentence in it]}
  languages = (cfg.languages || []).slice(),
  layouts = (cfg.layouts || LAYOUTS).filter(function (x) {
    return LAYOUTS.indexOf(x) >= 0;
  }),
  sideFrom = cfg.sideFrom == null ? 700 : +cfg.sideFrom,
  siblings = cfg.versions === 'siblings',
  wantSentences = !!cfg.sentences,
  state = { main: '', second: '', layout: 'side' },
  shown = '',
  lastSecond = '',
  lastWidth = 0,
  printing = false,
  ready = false;
if (!layouts.length) layouts = ['paragraph'];

function langName(l) {
  var x = cfg.labels && cfg.labels[l];
  return x ? (typeof x === 'string' ? x : x[mt.lang()] || x.en || ownName(l)) : ownName(l);
}

// a language named inside a sentence: in the interface language (the buttons and lists keep its own name)
function sayName(l) {
  try {
    return new Intl.DisplayNames([mt.lang()], { type: 'language' }).of(l) || langName(l);
  } catch (e) {
    return langName(l);
  }
}
