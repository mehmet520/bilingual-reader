// last-place.js - the place reading stopped at

// The last place, for this page: its block (the tool's key, else its id) and the sentence's first letters
const keyOf = cfg.keyOf || ((b) => b.id || b.dataset.wmKey || ''),
  head = (x) => x.text.slice(0, 40);
// of the items for which f holds the one nearest to place k, or -1: two sentences may begin alike
const nearest = (A, k, f) => A.reduce((m, q, i) => (f(q) && (m < 0 || Math.abs(i - k) < Math.abs(m - k)) ? i : m), -1);
const recP = keep((cfg.key || 'read-aloud') + '@' + page + '.readPlace', {
  page: true,
  valid: (v) => isObj(v) && typeof v.text === 'string' && typeof v.n === 'number',
  value: () => PLACE,
  merge: (t, w) => {
    if (JSON.stringify(PLACE) === JSON.stringify(w)) PLACE = t;
  },
  clear: () => {
    PLACE = null;
  },
  failed: () => {},
});
CHOICE = recV.load() || {};
BROKEN = recB.load() || {};
RECCHOICE = recR.load() || {};
PLACE = recP.load();
function savePlace(done) {
  const s = S.src,
    x = s && !s.L && !s.alt ? cur() : null;
  if (!x || (done && !lastPart(s))) return;
  const v = { block: keyOf(x.b) || '', n: x.n, text: head(x), lang: x.lang, done: !!done };
  if (JSON.stringify(v) !== JSON.stringify(PLACE)) {
    PLACE = v;
    recP.save();
  }
}
function findPlace() {
  if (!PLACE) return null;
  const L = allBlocks(),
    own = PLACE.block ? L.filter((b) => keyOf(b) === PLACE.block && readable(b)) : [];
  // the sentence by its words; one kept without them (an earlier version) by its number
  for (const b of own.length ? own : L.filter(readable)) {
    const A = itemsOf(b),
      k = nearest(
        A,
        A.findIndex((x) => x.n === PLACE.n),
        (x) => x.lang === PLACE.lang && (PLACE.text ? head(x) === PLACE.text : x.n === PLACE.n)
      );
    if (k >= 0) return { b, k: sentenceStart(A, k), done: PLACE.done };
  }
  return own[0] && itemsOf(own[0]).length ? { b: own[0], k: 0, done: false } : null;
}
