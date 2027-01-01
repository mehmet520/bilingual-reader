// where-to-start.js - the sentence at the reading line, at a point, the last place

// Where reading starts: the sentence at a point, in an element, at the reading line (a third below the bar), the last place
const topEdge = () => {
  const h = el0(cfg.bar) || document.querySelector('header');
  if (!h) return 0;
  const r = h.getBoundingClientRect(),
    p = getComputedStyle(h).position;
  return p === 'sticky' || p === 'fixed' ? Math.max(0, r.bottom) : 0;
};
const bottomEdge = () => innerHeight - (B.hidden ? 0 : B.offsetHeight);
const rectOf = (x) => {
  const r = x && x.range ? x.range.getBoundingClientRect() : null;
  return r && r.height ? r : null;
};
const visible = (x) => {
  const r = rectOf(x);
  return !!r && r.bottom > topEdge() && r.top < bottomEdge();
};
function atLine() {
  const line = topEdge() + (bottomEdge() - topEdge()) / 3,
    L = allBlocks().filter((b) => (!cfg.starts || cfg.starts(b)) && readable(b) && shown(b)),
    ok = (b) => itemsOf(b).length > 0;
  const b = L.find((x) => x.getBoundingClientRect().bottom > line && ok(x)) || L.reverse().find(ok);
  if (!b) return null;
  const A = itemsOf(b),
    k = A.findIndex((x) => {
      const r = rectOf(x);
      return r && r.bottom > line;
    });
  return { b, k: sentenceStart(A, Math.max(0, k)) };
}
function atPoint(b, x, y) {
  const A = itemsOf(b),
    c = document.caretPositionFromPoint
      ? document.caretPositionFromPoint(x, y)
      : document.caretRangeFromPoint
        ? document.caretRangeFromPoint(x, y)
        : null,
    n = c && (c.offsetNode || c.startContainer);
  const on = (i) =>
    [...i.range.getClientRects()].some((r) => y >= r.top && y <= r.bottom && x >= r.left - 2 && x <= r.right + 2);
  const k =
    n && blockOf(n) === b ? A.findIndex((i) => on(i) && i.range.isPointInRange(n, c.offset ?? c.startOffset)) : -1;
  return k >= 0 ? k : A.findIndex(on);
}
function start() {
  const q = selection();
  if (q) {
    readRange(q);
    return;
  }
  const p = findPlace();
  let s = null;
  if (p && visible(itemsOf(p.b)[p.k])) {
    s = { b: p.b, k: p.k };
    if (p.done && !step(1, false, s)) s = null;
  }
  s = s || atLine();
  if (!s) {
    note(mt('There is nothing to read here.'));
    return;
  }
  s.lim = null;
  begin(s);
}
