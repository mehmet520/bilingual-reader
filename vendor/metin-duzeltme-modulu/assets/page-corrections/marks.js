// marks.js - the ✎, ⚑ or clock before a text

const MARKS = new Map(); // element -> its marks, wherever they stand
function unmark(el) {
  (MARKS.get(el) || []).forEach((m) => m.remove());
  MARKS.delete(el);
}
function markAll(el, xs) {
  for (const x of xs || []) if (state[x.id].state === 'waiting' && (x.kind === 'flag' || state[x.id].old)) mark(el, x);
}
const marks = (el) => MARKS.get(el) || [];
function mark(el, x) {
  const b = document.createElement('button');
  b.type = 'button';
  const later = isLater(x);
  b.className = 'tc-mark pc-hit tc-' + (later ? 'later' : x.kind);
  b.dataset.id = x.id;
  b._el = el;
  b.lang = mt.lang();
  b.setAttribute('aria-label', mt(later ? 'Look at it later' : x.kind === 'edit' ? 'Corrected text' : 'Flagged text'));
  b.title =
    x.kind === 'edit'
      ? mt('Shows the text before and after your correction')
      : mt('Shows what you said about this text');
  b.innerHTML = icon(later ? 'later' : x.kind);
  if (el.matches('button')) {
    b.classList.add('tc-beside'); // no button stands in a button
    el.before(b);
  } else {
    // before its sentence, else before the first one: inside that sentence's element, where the host makes some
    const list = sentencesOf(el, x.sentence != null);
    const s = list[x.sentence != null ? Math.max(0, sentenceOfFlag(x, list)) : 0];
    const r = s && !s.el && s.range.cloneRange();
    if (s && s.el) s.el.prepend(b);
    else if (r && r.startContainer.isConnected) {
      // not into a word or a bold part that begins there, only into the sentence's own element
      const own = (e) => e === el || (!!cfg.sentenceClass && e.classList.contains(cfg.sentenceClass));
      let n = r.startContainer;
      if (n.nodeType === 1 && !own(n)) n = r.startOffset ? null : n;
      else if (n.nodeType === 1) n = n.childNodes[r.startOffset] || null;
      else if (r.startOffset) n = null;
      while (n && !n.previousSibling && n.parentElement && !own(n.parentElement)) n = n.parentElement;
      if (n) n.parentNode.insertBefore(b, n);
      else {
        r.collapse(true);
        r.insertNode(b);
      }
    } else ((cfg.standsIn && cfg.standsIn(el)[0]) || el).prepend(b);
  }
  MARKS.set(el, marks(el).concat([b]));
}
