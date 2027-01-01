// counterpart.js - the other language of a sentence

// the other language of a sentence: the tool's pair(range, block) says where it stands; two sentences with one counterpart are read before it
function pairOf(x) {
  if (!cfg.pair || !x || !x.b || !x.range || (cfg.paired && !cfg.paired())) return null;
  let p = null;
  try {
    p = cfg.pair(x.range, x.b);
  } catch (e) {
    console.error(e);
  }
  if (p && p.nodeType) p = { el: p };
  return p && (p.range || p.el || p.text) ? p : null;
}
const samePair = (p, q) =>
  !!p &&
  !!q &&
  (p.range && q.range
    ? p.range.compareBoundaryPoints(0, q.range) === 0 && p.range.compareBoundaryPoints(2, q.range) === 0
    : p.el
      ? p.el === q.el
      : p.text === q.text);
const crosses = (a, r) => a.compareBoundaryPoints(3, r) < 0 && a.compareBoundaryPoints(1, r) > 0; // a begins before r ends and ends after r begins
function pairItems(p) {
  const r = p.range || (p.el ? rangeOf(p.el) : null);
  if (!r) return p.text ? [{ text: p.text, lang: two(p.lang), at: [], range: null, b: null, n: 0 }] : [];
  const e = elementOf(r.startContainer),
    b = blockOf(e) || p.el || e,
    own = p.sentences ? itemsOf(b).filter((x) => x.el && p.sentences.includes(x.el)) : [],
    A = own.length ? own : itemsOf(b).filter((x) => crosses(x.range, r));
  return A.length ? A : spoken(r, b).map((q) => Object.assign(q, { range: r, b, n: 0 }));
}
// where a counterpart stands: one range, or one for each of its sentences where others lie between them
function pairRanges(p) {
  const r = p.range || (p.el ? rangeOf(p.el) : null),
    L = p.sentences || [];
  return !r ? [] : L.length > 1 && !r.intersectsNode(L[L.length - 1]) ? L.map(rangeOf) : [r];
}
const both = (s) => !!cfg.pair && !!get('bothLanguages') && !s.L;
// the other language goes on from the same sentence, and it is the first one from now on
function other() {
  const s = S.src,
    x = cur();
  if (!s || !x) {
    note(mt('Nothing is being read.'));
    return;
  }
  const to = across(s, x);
  if (!to) {
    note(mt('This sentence has no other language here.'));
    return;
  }
  const { b, k } = to;
  S.src = { b, k, lim: s.lim, rep: s.rep, st: { b, k } };
  moved();
}
// where ⇄ goes on, and in which language: at the counterpart; while that is being read, at the sentence it belongs to (the first of two that share it)
function across(s, x) {
  if (s.alt) {
    const A = U(s),
      p = pairOf(A[s.k]);
    let k = s.k;
    while (k > 0 && samePair(p, pairOf(A[k - 1]))) k--;
    return { b: s.b, k: sentenceStart(A, k), lang: A[k].lang };
  }
  const p = pairOf(x),
    [q] = p ? pairItems(p) : [];
  return q && q.b ? { b: q.b, k: Math.max(0, itemsOf(q.b).indexOf(q)), lang: two(p.lang) || q.lang } : null;
}
