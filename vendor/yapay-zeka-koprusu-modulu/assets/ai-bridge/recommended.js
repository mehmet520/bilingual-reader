// recommended.js - which questions suit a place

// what a question suits: one of 'word', 'phrase', 'sentence', 'paragraph' (x.kind; a phrase counts as a word too), 'formula' (one in the marked text; with
// nothing marked, in the block asked about), 'answer' (the tool gives a section {kind: 'answer'}), a list of them, or a function (x) -> true, or the reason as a text
var MATH = 'math,.katex,mjx-container,.MathJax';
// the marked text decides, not the text around it: on a page with many formulas nearly every place would be marked. Nothing marked: the block; a
// heading stands for what is under it (the place's context)
function hasFormula(x, place) {
  var R = /\$\$|\$(?=[^\s$])[^$\n]*[^\s$]\$(?!\d)|\\\(|\\\[|\s[=≈≤≥∝]\s/;
  if (x.text) {
    if (R.test(quoteOf(x))) return true;
    var c = x.range && x.range.commonAncestorContainer;
    if (c && c.nodeType !== 1) c = c.parentElement;
    return !!(
      c &&
      (c.closest(MATH) ||
        [].some.call(x.range.cloneContents().querySelectorAll(MATH), function (e) {
          return e.textContent.trim();
        }))
    ); // not a formula the marking only touches
  }
  var el = x.el;
  if (!el || !el.closest) return R.test(place().context || '');
  if (el.closest('h1,h2,h3,h4,h5,h6'))
    return R.test(place().context || '') || !!el.closest('h1,h2,h3,h4,h5,h6').querySelector(MATH);
  var bl = el.closest('p,li,dd,dt,blockquote,td,th,figure') || el;
  return !!(bl.closest(MATH) || bl.querySelector(MATH)) || R.test(textOf(bl, { tex: true }));
}
var SUITS = {
  word: 'Suits a marked word',
  phrase: 'Suits a few marked words',
  sentence: 'Suits a marked sentence',
  paragraph: 'Suits a marked paragraph',
  here: 'Suits this paragraph',
  formula: 'Suits a place with a formula',
  answer: 'Suits a place with your answer',
};
function kindReason(x) {
  return T(SUITS[x.kind === 'paragraph' && !x.text ? 'here' : x.kind] || SUITS.here);
}
// {id: why} of the questions to mark for a place. When every one suits it, a mark says nothing: none
function recommended(qs, x) {
  var out = {},
    n = 0,
    p = null,
    place = function () {
      return p || (p = placeInfo(x));
    };
  withKind(x);
  qs.forEach(function (q) {
    var why = '',
      s = q.suits;
    if (!s) return;
    if (typeof s === 'function') {
      try {
        s = s(x);
      } catch (e) {
        console.error(e);
        s = false;
      }
      why = s === true ? kindReason(x) : word(s || '', x, lang());
    } else
      [].concat(s).some(function (w) {
        if (w === 'answer') {
          if (
            (place().sections || []).some(function (c) {
              return c && c.kind === 'answer' && String(c.text || '').trim();
            })
          )
            why = T(SUITS.answer);
        } else if (w === 'formula') {
          if (hasFormula(x, place)) why = T(SUITS.formula);
        } else if (w === x.kind || (w === 'word' && x.kind === 'phrase')) why = kindReason(x);
        return why;
      });
    if (why) {
      out[q.id] = why;
      n++;
    }
  });
  return n === qs.length ? {} : out;
}
