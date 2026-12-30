// word-cards.js - the page part of the word cards module (kelime-karti-modulu skill): the words and terms a reader picks on a page,
// kept per page in the browser, and the word box's Add to Word Cards (added through the word meanings module's actions hook, so it
// is there only when this file is on the page). Writing the cards themselves is the module's Python part (word_cards): an AI
// engine or an agent; a host sends the picked items there (Bilingual Reader: its app) or offers them to copy for an AI.
// One global: WordCards. No dependencies, no network. README.md of the skill: API and embedding.
var WordCards = (function () {
  'use strict';
  var KEY = 'cards';
  var TEXT = [];                         // [[en, tr, de]] (word-cards-text.json, pushed by head(); Gemini 33: the buttons in the page's language)
  var PC = window.PageCore || null;

  // cfg: {store: {get(k), set(k, v)} (default localStorage), key (default 'cards@<this page's path>': each page its own list; a key
  // given here is used as it is, e.g. one list shared on purpose), t(s, vars), onChange(items)}
  function create(cfg) {
    cfg = cfg || {};
    var store = cfg.store || {get: function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
      set: function (k, v) { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } }};
    var key = cfg.key || KEY + '@' + (PC && PC.safeDecode ? PC.safeDecode(location.pathname || '') : decodeURIComponent(location.pathname || ''));
    // the host's translator, else the module's own table in the page's language (the page core's), else the English text
    var T = cfg.t || function (s, o) { return PC ? PC.T(TEXT, s, o) : String(s).replace(/\{(\w+)\}/g, function (m, k) { return o && k in o ? o[k] : m; }); };
    var items = (function () { try { return JSON.parse(store.get(key) || '[]') || []; } catch (e) { return []; } })();
    var wc = {items: items};
    var same = function (a, w, lang) { return a.w.toLowerCase() === String(w).toLowerCase() && (a.lang || '') === (lang || ''); };
    wc.has = function (w, lang) { return items.some(function (a) { return same(a, w, lang); }); };
    wc.save = function () { store.set(key, JSON.stringify(items)); if (cfg.onChange) cfg.onChange(items); return wc; };
    // Clear This File's Browser Data… (the page core's 'clear' event): the picked words of this page go from memory too
    if (PC && PC.pageKeys) PC.pageKeys.add(key);   // removed by Clear This File's Browser Data… with the page's own keys
    if (PC && PC.onClear) PC.onClear(function (info) { if (info.keys && info.keys.indexOf(key) < 0) return; items.length = 0; if (cfg.onChange) cfg.onChange(items); });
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
    // without the host's after / afterMany the page core's notice says what happened
    var tell = function (t) { if (PC && PC.notify) PC.notify(t); };
    wc.attach = function (WM, o) {
      o = o || {};
      if (!WM || !WM.addAction) return wc;
      var after = o.after || function (it, ok) { tell(ok ? T('Added to Word Cards: {w}', {w: it.w}) : T('Already in Word Cards: {w}', {w: it.w})); };
      var afterMany = o.afterMany || (o.after ? null : function (added, already) { tell(T('Added to Word Cards: {n}', {n: added.length}) + (already.length ? ' · ' + T('{n} already in Word Cards', {n: already.length}) : '')); });
      // the labels in the page's language: translated here and again when the display language changes (the word meanings module keeps
      // the objects and reads their labels when it draws)
      var one = {id: o.id || 'wadd', label: T('Add to Word Cards'), title: T('Adds this word with its sentence to Word Cards'),
        onClick: function (cur) { var it = o.pick ? o.pick(cur) : null; if (!it) return; var ok = wc.add(it); after(it, ok); },
        // only for a word with a meaning (a card needs one; a word without gets the word meanings module's Add Meaning)
        when: function (cur) { return WM.hasMeaning ? WM.hasMeaning(cur) : true; }};
      WM.addAction(one);
      // the selected rows of Words and Terms at once (ui-template 10.5 "Seçilebilir liste"): "Add 12 to Word Cards" at the list's top;
      // pickRow(row) gives the item of a list row (default: the word meanings module's rowItem), afterMany(added, already) tells the reader
      var many = {id: (o.id || 'wadd') + '-many', kinds: ['word', 'term'], empty: T('Add Selected to Word Cards'),
        label: T('Add {n} to Word Cards'),
        title: T('Adds the chosen words with their sentences to Word Cards; one already there is skipped'),
        item: function (row) { return o.pickRow ? o.pickRow(row) : WM.rowItem(row); },
        run: function (items) {
          var added = [], already = [];
          items.forEach(function (it) { if (!it || !it.w) return; (wc.add(it) ? added : already).push(it); });
          if (afterMany) afterMany(added, already); else added.forEach(function (it) { after(it, true); });
        }};
      if (WM.addListAction) WM.addListAction(many);
      if (PC && PC.onLang && !cfg.t) PC.onLang(function () {
        one.label = T('Add to Word Cards'); one.title = T('Adds this word with its sentence to Word Cards');
        many.empty = T('Add Selected to Word Cards'); many.label = T('Add {n} to Word Cards'); many.title = T('Adds the chosen words with their sentences to Word Cards; one already there is skipped');
        var b = document.getElementById(one.id); if (b) { b.textContent = one.label; b.title = one.title; }
      });
      return wc;
    };
    wc.T = T;
    return wc;
  }

  return {create: create, TEXT: TEXT, VERSION: '1.3.0', version: '1.3.0'};
})();
