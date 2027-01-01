// open.js - a word opened: with or without a meaning; the first note

// the segment element a word at this place belongs to, or null: not in a control, the page's furniture, a formula or code
var segment = cfg.segment || '[data-wm-key]',
  CAPTION = 'figcaption,.fig-label',
  NOWORD =
    'a,label,summary,[contenteditable="true"],.wpop,.wpan,' +
    (window.PageCore.FURNITURE || 'button') +
    ',' +
    cskip
      .split(',')
      .filter(function (s) {
        return CAPTION.split(',').indexOf(s) < 0;
      })
      .join(',');
var NOMARK = NOWORD + ',' + skip;
// a caption is no segment (nothing is marked in it), but its words are read: a double-click opens them too
function wordHost(t) {
  var h = control(t) || (t && t.closest && !t.closest(NOWORD) ? t.closest(segment) || t.closest(CAPTION) : null);
  return h && h.closest(scope) ? h : null;
}
// the key of a place that is no segment: ~ and the nearest id around it
function placeKey(el) {
  var k = keyOf(el);
  if (k) return k;
  var i = el && el.closest && el.closest('[id]');
  return '~' + (i && i.closest(scope) ? i.id : '');
}
// The module's opener: a marked word with its entry; with cfg.requests any other word too, its meanings from the host (cfg.gloss) or none (Add Meaning)
wm.openWord = function (x, y, target, hov, wd) {
  if (target && target.closest && target.closest(scope + ' .wm')) return wm.openMarked(x, y, target, hov, wd);
  // on purpose only (a double-click, a double tap, the host): resting the pointer and ⌥ open marked words alone, whatever Show meaning says
  var host = !hov && (reqOn || control(target)) ? wordHost(target) : null;
  if (!host || (cfg.canOpen && !cfg.canOpen(target))) return false;
  var w = wd || wm.wordAt(x, y);
  var found = w && wm.entryAt(w, host);
  if (!w || (!reqOn && !found.entry)) return false; // without requests a word in a control (nothing is marked there) opens only with a meaning
  var p = w.node.parentElement,
    m = p.closest('.wm');
  if (m) return wm.openMarked(x, y, m, hov);
  var unit = p.closest('.s[data-s]') || host,
    st = sentAt(unit, w.w, p, w);
  wm.fill({
    word: found.word,
    wordLang: w.lang,
    entry: found.entry,
    plain: cfg.gloss ? cfg.gloss(w, unit) || '' : '',
    sentence: st[0],
    translation: clean(st[1]),
    translationLang: st[2],
  });
  return wm.present(x, y, unit, w, hov, unit);
};
// The opener of a marked word (its entry)
wm.openMarked = function (x, y, target, hov, wd) {
  if (cfg.canOpen && !cfg.canOpen(target)) return false;
  var m = target.closest && target.closest('.wm');
  if (!m || !m.closest(scope)) return false;
  var w = wd || wm.wordOf(m);
  if (!w) return false;
  var e = markEntry(m) || wm.entry(w.w, m),
    unit = m.closest('.s[data-s]') || m.closest(segment) || m.parentElement;
  var st = sentAt(unit, w.w, m.parentElement, w);
  wm.fill({
    word: w.w,
    wordLang: w.lang,
    entry: e,
    sentence: st[0],
    translation: clean(st[1]),
    translationLang: st[2],
  });
  return wm.present(x, y, unit, w, hov, m);
};
// a word at a place the page cannot reach itself (an answer of the AI in its sandboxed frame): q {word, lang, text: the paragraph (its sentence is cut
// here, as everywhere) or sentence, key ("~…"), el: the element on the page, line: the word's rectangle in the window}
wm.openAt = function (q) {
  if (!q || !q.word || (cfg.canOpen && !cfg.canOpen(q.el))) return false;
  var s = q.sentence || sentIn(String(q.text || ''), q.word, q.lang),
    e = ownEntry(q.word, s);
  if (!e && !reqOn) return false;
  wm.box();
  wm.fill({ word: q.word, wordLang: q.lang || '', entry: e, sentence: s, key: q.key });
  wm.current.unit = q.el;
  wm.current.key = q.key;
  syncActs();
  PP.el.setAttribute('lang', uiLang());
  var L = q.line || q.el.getBoundingClientRect();
  PP.show(q.el, { x: (L.left + L.right) / 2, line: L, block: L }, 'dblclick');
  return true;
};
wm.open = function (x, y, target, hov, wd) {
  if (!hov && !wd && target && target.closest && target.closest('.katex')) {
    var u = wordUnder(x, y);
    if (u) target = u.node.parentElement;
  } // the word seen there, not the formula's invisible part above it
  return (cfg.open || wm.openWord)(x, y, target, hov, wd);
};
// closes with Esc, a click or tap outside it, or × (Space stays the host's); the focus goes back to the word (the page core's popover)
wm.close = function (why) {
  if (PP) PP.close(why || 'host');
};
wm.isOpen = function () {
  return !!PP && PP.isOpen();
};
// the triggers (hook 4) are the page core popover's: hover, hover with ⌥, double-click, double tap, Enter / Space; its light dismiss,
// Esc and the closing of a box opened by a key when the focus leaves it (the module's own copies are gone)
function listen() {
  wm.box();
}
// The first-use note: how a meaning opens on this device with the reader's choice
wm.hint = function () {
  return COARSE
    ? T('Words with a dotted underline have a meaning: double-tap one.')
    : wm.show() === 'dblclick'
      ? T('Words with a dotted underline have a meaning: double-click one.')
      : wm.show() === 'alt'
        ? T('Words with a dotted underline have a meaning: hold {k} and point at one.', { k: MAC ? '⌥' : 'Alt' })
        : T('Words with a dotted underline have a meaning: rest the pointer on one.');
};

// cfg.firstNote: the first page with word meanings in this browser shows that sentence once in a line at the bottom of the page, until its ×
// (ui-template §10.12; kept as "wordsTip" in the store). --wm-note-bottom: the room a host's own bar at the bottom takes
var tip = null;
function tipText() {
  if (tip) {
    tip.setAttribute('lang', uiLang());
    tip.firstChild.textContent = wm.hint();
    var x = tip.lastChild;
    x.title = T('Close');
    x.setAttribute('aria-label', T('Close'));
  }
}
wm.firstNote = function () {
  if (tip || !D.items || !Object.keys(D.items).length || store.get('wordsTip') === '1' || !document.body) return wm;
  tip = document.createElement('div');
  tip.className = 'wm-tip';
  tip.setAttribute('role', 'status');
  tip.innerHTML = '<span></span><button type="button">×</button>';
  tip.lastChild.addEventListener('click', function () {
    store.set('wordsTip', '1');
    tip.remove();
    tip = null;
  });
  document.body.appendChild(tip);
  tipText();
  return wm;
};
