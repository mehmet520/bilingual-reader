// given-text.js - a marked text, an element, a list

// the items of a range: the sentences it touches, cut at its ends
function itemsIn(r) {
  const e = elementOf(r.commonAncestorContainer),
    one = blockOf(e),
    inside = one && !one.querySelector(selBlocks),
    Bs = inside ? [one] : allBlocks().filter((b) => r.intersectsNode(b) && readable(b)),
    out = [];
  const own = (b) => (t) => blockOf(t) === b;
  let n = 0;
  Bs.forEach((b) => {
    let last = null;
    itemsOf(b).forEach((x) => {
      if (x.range === last || !crosses(x.range, r)) return;
      last = x.range;
      const c = x.range.cloneRange();
      if (c.compareBoundaryPoints(0, r) < 0) c.setStart(r.startContainer, r.startOffset);
      if (c.compareBoundaryPoints(2, r) > 0) c.setEnd(r.endContainer, r.endOffset);
      const P = spoken(c, b, own(b));
      if (P.length) n++;
      P.forEach((p) => out.push(Object.assign(p, { range: c, b, n })));
    });
  });
  if (!Bs.length)
    PC.sentences.of(e, { lang: langOf(e) }).forEach((s, i) => {
      if (crosses(s.range, r))
        spoken(s.range, e).forEach((p) => out.push(Object.assign(p, { range: s.range, b: null, n: i })));
    });
  return out;
}
const live = () => {
  const s = getSelection();
  return s &&
    !s.isCollapsed &&
    s.rangeCount &&
    scope().contains(s.getRangeAt(0).commonAncestorContainer) &&
    String(s).trim()
    ? s.getRangeAt(0)
    : null;
};
const selection = () => live() || (S.sel && S.sel.startContainer.isConnected ? S.sel : null);
function readList(L, from) {
  if (!L.length) {
    note(mt('There is nothing to read here.'));
    return false;
  }
  begin({ L, i: 0, k: 0, lim: null, from: from || '' });
  return true;
}
const readRange = (r) => readList(itemsIn(r.cloneRange()), String(r));
const one = (t, l) => {
  t = String(t || '')
    .replace(/\s+/g, ' ')
    .trim();
  return sayable(t) ? [{ text: t, lang: two(l || langOf(scope())), at: [], range: null, b: null, n: 0 }] : [];
};
function read(x, o) {
  o = o || {};
  if (x == null) {
    start();
    return true;
  }
  if (typeof x === 'string') return readList(one(x, o.lang));
  if (Array.isArray(x))
    return readList(
      x.flatMap((i, n) =>
        one(i.text, i.lang || (i.el && langOf(i.el))).map((q) =>
          Object.assign(q, { n, range: i.range || (i.el ? rangeOf(i.el) : null) })
        )
      )
    );
  if (x instanceof Selection) return x.rangeCount ? readRange(x.getRangeAt(0)) : false;
  if (x instanceof Range) return readRange(x);
  // from an element inside a block: from its sentence on
  const home = o.on && !x.matches(selBlocks) ? blockOf(x) : null;
  if (home && readable(home)) {
    const k = itemsOf(home).findIndex((i) => crosses(i.range, rangeOf(x)));
    if (k >= 0) {
      begin({ b: home, k: sentenceStart(itemsOf(home), k), lim: null });
      return true;
    }
  }
  const b = o.on
    ? [x, ...x.querySelectorAll(selBlocks)].find(
        (e) => e.matches(selBlocks) && scope().contains(e) && readable(e) && itemsOf(e).length
      )
    : null;
  if (b) {
    begin({ b, k: 0, lim: null });
    return true;
  }
  return readList(itemsIn(rangeOf(x)));
}
