// word-cards.js - the page part of the word cards module (kelime-karti-modulu skill): the words and terms a reader picks on a page,
// kept per page in the browser, and the word box's Add to Word Cards (added through the word meanings module's actions hook, so it
// is there only when this file is on the page). Writing the cards themselves is the module's Python part (word_cards): an AI
// engine or an agent; a host sends the picked items there (Bilingual Reader: its app) or offers them to copy for an AI.
// One global: WordCards. No dependencies, no network. README.md of the skill: API and embedding.
var WordCards = (function () {
  'use strict';
  var KEY = 'cards';

  // cfg: {store: {get(k), set(k, v)} (default localStorage), key (default 'cards'; a page's own key keeps pages apart), t(s, vars),
  // onChange(items)}
  function create(cfg) {
    cfg = cfg || {};
    var store = cfg.store || {get: function (k) { return localStorage.getItem(k); }, set: function (k, v) { localStorage.setItem(k, v); }};
    var key = cfg.key || KEY, T = cfg.t || function (s, o) { return String(s).replace(/\{(\w+)\}/g, function (m, k) { return o && k in o ? o[k] : m; }); };
    var items = (function () { try { return JSON.parse(store.get(key) || '[]') || []; } catch (e) { return []; } })();
    var wc = {items: items};
    var same = function (a, w, lang) { return a.w.toLowerCase() === String(w).toLowerCase() && (a.lang || '') === (lang || ''); };
    wc.has = function (w, lang) { return items.some(function (a) { return same(a, w, lang); }); };
    wc.save = function () { store.set(key, JSON.stringify(items)); if (cfg.onChange) cfg.onChange(items); return wc; };
    // an item: {w: the word as it stands, lang, s: its sentence, t: the sentence's translation, tl: its language, l: dictionary
    // form, m: the meaning the page has, k: "term" for a term, x: the page's example}; false when it is already there
    wc.add = function (it) {
      if (!it || !it.w || wc.has(it.w, it.lang)) return false;
      items.push(it); wc.save(); return true;
    };
    wc.remove = function (i) { items.splice(i, 1); return wc.save(); };
    wc.clear = function () { items.length = 0; return wc.save(); };
    // the picked items as text for an AI chat that writes the cards in the Kelime Kartı format
    wc.copyText = function (title) {
      return ['Word cards — ' + (title || document.title) + ' (write a card for each word in the word-list format of the dil-koclugu skill, kelime-listesi-bicimi.md)', '']
        .concat(items.map(function (c) { return '- ' + (c.l || c.w) + ' (' + c.lang + (c.k === 'term' ? ', term' : '') + ') — ' + c.s + (c.t ? ' — ' + c.t : ''); })).join('\n');
    };
    // The word box's Add to Word Cards through the word meanings module's hook: pick() gives the item of the word in the box
    // (the host knows its sentence and translation), after(item, added) tells the reader
    wc.attach = function (WM, o) {
      o = o || {};
      if (!WM || !WM.addAction) return wc;
      WM.addAction({id: o.id || 'wadd', label: 'Add to Word Cards', title: 'Adds this word with its sentence to Word Cards',
        onClick: function (cur) { var it = o.pick ? o.pick(cur) : null; if (!it) return; var ok = wc.add(it); if (o.after) o.after(it, ok); }});
      return wc;
    };
    wc.T = T;
    return wc;
  }

  return {create: create, VERSION: '1.0.0'};
})();
