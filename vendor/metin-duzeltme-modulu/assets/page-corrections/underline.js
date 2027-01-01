// underline.js - the flagged words, underlined

// the flagged words: the sentence, or what was marked when it was flagged
function highlight() {
  if (!HL) return;
  const h = new Highlight();
  const l = new Highlight();
  for (const x of Object.values(items)) {
    const s = state[x.id];
    if (x.kind !== 'flag' || !s || s.state !== 'waiting' || !s.el) continue;
    const r = x.quote ? rangeOf(x, true) : null; // a whole text has its mark only
    if (r) (isLater(x) ? l : h).add(r);
  }
  CSS.highlights.set('tc-flag', h);
  CSS.highlights.set('tc-later', l);
}
// the words in one element, also in one the other modules leave out (a translation under a sentence)
function within(e, words) {
  let s = '';
  const at = [];
  for (const n of PC.textNodes(e, { base: CT.BASE, skip: '.tc-mark' }))
    for (let i = 0; i < n.length; i++) {
      const c = /\s/.test(n.data[i]) ? ' ' : n.data[i];
      if (c === ' ' && (!s || s.endsWith(' '))) continue;
      s += c;
      at.push([n, i]);
    }
  const i = s.indexOf(words);
  if (i < 0 || !words) return null;
  const r = document.createRange();
  r.setStart(...at[i]);
  r.setEnd(at[i + words.length - 1][0], at[i + words.length - 1][1] + 1);
  return r;
}
// part: only the words, null when they are not found
function rangeOf(x, part) {
  const s = state[x.id];
  if (!s || !s.el) return null;
  if (x.sentence != null) {
    const list = sentencesOf(s.el, true);
    const t = list[sentenceOfFlag(x, list)];
    if (t) return t.range;
  } else if (x.quote) {
    for (const e of cfg.standsIn ? cfg.standsIn(s.el) : []) {
      const r = within(e, x.quote);
      if (r) return r;
    }
    const f = !cfg.standsIn && PC.places.find({ quote: x.quote, key: '0' }, { scope: s.el, byKey: () => s.el });
    if (f) return f.range;
  }
  if (part) return null;
  const r = document.createRange();
  r.selectNodeContents((cfg.standsIn && cfg.standsIn(s.el)[0]) || s.el);
  return r;
}
