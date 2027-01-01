// control.js - a word in a button: the text of an answer

// a control whose text is the page's: a button that is a segment (data-wm-key: an answer of a quiz) and the line of an explanation (summary). It does its own work at every click, and
// a double-click or double tap on a word in it opens the box. Then it gets the event 'word-box-open' (it bubbles; detail {word, lang, key, pointer: 'mouse' | 'touch'}): the page takes back
// what the clicks did; an explanation is put back here. Any other button is none of ours
function control(t) {
  var b = t && t.closest ? t.closest('a,label,input,select,textarea,button,summary') : null;
  return b &&
    (b.localName === 'summary' ? !b.matches(cskip) : b.localName === 'button' && b.matches(segment)) &&
    !b.parentElement.closest(NOWORD)
    ? b
    : null;
}
// both presses were on this control (two answers one after the other are two choices); the word as it stood at the first one: the click between them may move the text (a ✓ in front)
var presses = [],
  tapped = false;
document.addEventListener(
  'pointerdown',
  function (e) {
    tapped = false;
    var b = trig.dblclick === 'open' || trig.dblclick === true || trig.touch ? control(e.target) : null;
    presses = presses.slice(-1).concat({
      b: b,
      w: b && wordDrawn(b, e.clientX, e.clientY),
      open: !!b && b.parentElement.open,
      touch: e.pointerType === 'touch',
      x: e.clientX,
      y: e.clientY,
    });
  },
  true
);
function pressed(b) {
  var p = presses[0],
    q = presses[1];
  presses = [];
  return q && p.w && p.b === b && q.b === b && b.contains(p.w.node) ? p : null; // the last: the page did not draw the control anew
}
// the page core opens nothing at a double-click while several words are marked, because it may have drawn them. A button whose text cannot be marked leaves those marked before in other text
if (trig.dblclick === 'open' || trig.dblclick === true)
  document.addEventListener('dblclick', function (e) {
    var b = control(e.target),
      s = getSelection();
    if (!b || !PP || !presses[1] || presses[1].touch || (s.rangeCount && s.getRangeAt(0).intersectsNode(b))) return;
    if (Math.hypot(e.clientX - presses[1].x, e.clientY - presses[1].y) > 6) return; // drawn on over more words, as in the page core
    triggered('dblclick', e.target, e.clientX, e.clientY);
  });
// a finger's second click has not come yet and must not (it would answer again): the end of the touch is ours. The box is placed again, the page may have moved the text back
document.addEventListener(
  'touchend',
  function (e) {
    if (tapped && e.cancelable) e.preventDefault();
    tapped = false;
  },
  { capture: true, passive: false }
);
function tellPage(b, how, x, y, p) {
  tapped = how === 'touch';
  if (b.localName === 'summary' && b.parentElement.open !== p.open) b.parentElement.open = p.open; // as it was before the first click
  b.dispatchEvent(
    new CustomEvent('word-box-open', {
      bubbles: true,
      detail: {
        word: wm.current.word,
        lang: p.w.lang || '',
        key: wm.current.key,
        pointer: how === 'touch' ? 'touch' : 'mouse',
      },
    })
  );
  if (PP.isOpen()) wm.place(PP.el, x, y, b, p.w);
}
function wordsIn(n) {
  // the words of a text node: [{w, i}] (Intl.Segmenter in the text's language)
  var t = n.nodeValue,
    out = [],
    m,
    L = /[\p{L}\p{M}\p{N}'’-]+/gu;
  try {
    if (window.Intl && Intl.Segmenter) {
      for (var g of new Intl.Segmenter(langAt(n.parentElement) || undefined, { granularity: 'word' }).segment(t))
        if (g.isWordLike) out.push({ w: g.segment, i: g.index });
      return out.filter(letter);
    }
  } catch (e) {
    out = [];
  }
  while ((m = L.exec(t))) out.push({ w: m[0], i: m.index });
  return out.filter(letter);
}
function letter(g) {
  return /\p{L}/u.test(g.w);
}
function drawnAt(n, a, z, x, y, d) {
  var r = document.createRange();
  r.setStart(n, a);
  r.setEnd(n, z);
  return [].some.call(r.getClientRects(), function (q) {
    return q.width > 0 && x >= q.left - d && x <= q.right + d && y >= q.top - d && y <= q.bottom + d;
  });
}
function wordUnder(x, y) {
  var L = document.elementsFromPoint ? document.elementsFromPoint(x, y) : [],
    k = L[0] && L[0].closest('.katex'),
    t;
  if (!k) return null;
  var tw = document.createTreeWalker(k.querySelector('.katex-html') || k, NodeFilter.SHOW_TEXT);
  while ((t = tw.nextNode()))
    if (/[^\s\u200b]/.test(t.nodeValue) && drawnAt(t, 0, t.nodeValue.length, x, y, 0)) return null; // the formula itself is drawn here
  for (var i = 0; i < L.length; i++)
    if (!L[i].closest('.katex'))
      for (t = L[i].firstChild; t; t = t.nextSibling) {
        if (t.nodeType !== 3 || !t.nodeValue.trim() || !drawnAt(t, 0, t.nodeValue.length, x, y, 0)) continue;
        var w = wordsIn(t).filter(function (g) {
          return drawnAt(t, g.i, g.i + g.w.length, x, y, 0);
        })[0];
        if (w) return Object.assign(w, { node: t, lang: langAt(L[i]) });
      }
  return null;
}
