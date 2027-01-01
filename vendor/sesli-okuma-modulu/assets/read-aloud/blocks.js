// blocks.js - the blocks of the page, their sentences and sections

const skip = [SILENT, cfg.skip].filter(Boolean).join(', ');
const openAll = cfg.hidden === 'open';
// the block a place in the page belongs to, and the elements its text stands in now (cfg.parts: a layout may put the sentences of a block elsewhere)
const blockOf = (n) => (cfg.blockOf ? cfg.blockOf(elementOf(n)) || null : elementOf(n).closest(selBlocks));
const partsOf = (b) => (cfg.parts && cfg.parts(b)) || [b];
const shown = (b) =>
  b.isConnected && partsOf(b).some((e) => e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden');
const closed = (b) => {
  const d = b.closest('details:not([open])');
  return (
    !!d && !(b.localName === 'summary' && b.parentElement === d && !d.parentElement.closest('details:not([open])'))
  );
};
const allowed = (b) => !b.closest(skip) && !b.closest(PC.FURNITURE);
// a block the page hides only because another section is shown (cfg.away): read when reading goes on there; cfg.reveal shows its section
const away = (b) => !!cfg.away && !!cfg.away(b);
const readable = (b) =>
  allowed(b) && ((!closed(b) && (shown(b) || away(b))) || (openAll && !!b.closest('details, [hidden]')));
const allBlocks = () => [...scope().querySelectorAll(selBlocks)];
const langOf = (n) => {
  const e = elementOf(n);
  return two((cfg.lang && cfg.lang(e)) || (e.closest('[lang]') || document.documentElement).lang || 'en');
};
let UNITS = new WeakMap(); // block -> its items, made once (itemsOf); anew after a change of the page (refresh)
// the items of a block: one a sentence, or several with one range where a sentence holds words of another language (each with its own voice). n: the sentence's place
function itemsOf(b) {
  let U = UNITS.get(b);
  if (U) return U;
  U = [];
  // the tool's own sentences: an element each, wherever it stands
  const E = cfg.sentences && cfg.sentences(b);
  if (E && E.length) {
    E.forEach((el, n) => {
      const range = rangeOf(el);
      spoken(range, b, null, range).forEach((p) => U.push(Object.assign(p, { range, b, n, el })));
    });
    if (b.isConnected) UNITS.set(b, U);
    return U;
  }
  const own = (t) => blockOf(t) === b; // <li>Top<ul><li>Below: each is read once
  const SS = PC.sentences.of(b, { lang: langOf(b), skip, accept: own, long: cfg.long }),
    ends = rangeOf(b);
  SS.forEach((s, n) => {
    const all = s.range.cloneRange(); // an empty gap before the first or behind the last letter belongs to the sentence too
    if (!n) all.setStart(ends.startContainer, ends.startOffset);
    else all.setStart(SS[n - 1].range.endContainer, SS[n - 1].range.endOffset);
    if (n === SS.length - 1) all.setEnd(ends.endContainer, ends.endOffset);
    spoken(s.range, b, own, all).forEach((p) => U.push(Object.assign(p, { range: s.range, b, n })));
  });
  if (b.isConnected) UNITS.set(b, U);
  return U;
}
const secOf = (b) => {
  const s = b && cfg.section ? cfg.section(b) : null;
  return s && s.nodeType ? { id: s.id, title: '', el: s } : s || null;
};
const secId = (b) => {
  const s = secOf(b);
  return s ? s.id : '';
};
// the next or previous block with something to read, in the order of the page (cfg.column(block, from): only those of its column)
function blockStep(b, d) {
  const L = allBlocks();
  for (let i = L.indexOf(b) + d; i >= 0 && i < L.length; i += d)
    if ((!cfg.column || cfg.column(L[i], b)) && readable(L[i]) && itemsOf(L[i]).length) return L[i];
  return null;
}
