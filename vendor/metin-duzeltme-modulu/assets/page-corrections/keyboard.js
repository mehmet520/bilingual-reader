// keyboard.js - a mode without a pointer: one sentence is marked; ← → go to the one beside it, Enter opens or flags it, Space selects it, Esc ends the mode. The keys work
// only while a mode is on, so they are none of the page's shortcuts. It starts at the marked text, the sentence being read or the reading line

let at = null; // {el, i}: the marked sentence; null until a key asks for it
const sentenceAt = (p) => sentencesOf(p.el, true)[p.i] || null;
const count = (el) => Math.max(1, sentencesOf(el, true).length);
// as target() names it: a text of one sentence has no number
const named = (p) => ({ el: p.el, sentence: count(p.el) > 1 ? p.i : undefined });
const boxOf = (p) => {
  const s = sentenceAt(p);
  return Array.from((s ? s.range : p.el).getClientRects()).find((r) => r.width) || null;
};
function start() {
  const s = getSelection();
  const line = PC.places.atLine && PC.places.atLine();
  const marked = s && s.rangeCount && !s.isCollapsed ? s.getRangeAt(0) : null;
  for (const x of [marked, line && (line.range || line.el), here()]) {
    const t = x && target(x);
    if (t) return { el: t.el, i: t.sentence || 0 };
  }
  return null;
}
// the one the keys go on from: the reader may have scrolled away from it
function going() {
  const r = at && at.el.isConnected && boxOf(at);
  return r && r.bottom > 0 && r.top < innerHeight ? at : null;
}
function show(p) {
  leave();
  if (!p) return;
  at = { el: p.el, i: Math.min(p.i, count(p.el) - 1) };
  const s = sentenceAt(at);
  const e = (s && s.el) || at.el; // a screen reader says what has the focus
  if (!e.hasAttribute('tabindex')) e.tabIndex = -1;
  e.setAttribute('data-tc-at', '');
  e.focus({ preventScroll: true });
  const r = boxOf(at);
  const low = bar ? bar.getBoundingClientRect().top : innerHeight;
  if (r && (r.top < 80 || r.bottom > low - 8)) {
    PC.places.ownScroll(300); // the page scrolls, not the reader: the top bar stays as it is
    e.scrollIntoView({ block: 'center' });
  }
  drawBar();
}
function leave() {
  for (const e of document.querySelectorAll('[data-tc-at]')) {
    e.removeAttribute('data-tc-at');
    if (e.getAttribute('tabindex') === '-1') e.removeAttribute('tabindex');
  }
  at = null;
}
// after a window: to the sentence it was opened for (the page's core gives the focus back to what may not be there any more)
const back = () => {
  const p = at;
  if (MODE && p) setTimeout(() => MODE && !PC.modalOpen() && show(p), 0);
};
function beside(p, d) {
  if (p.i + d >= 0 && p.i + d < count(p.el)) return { el: p.el, i: p.i + d };
  const all = units();
  for (let n = all.indexOf(p.el) + d; all[n]; n += d) {
    const q = { el: all[n], i: d > 0 ? 0 : count(all[n]) - 1 };
    if (boxOf(q)) return q; // not one of a language or a section that is not shown
  }
  return null;
}
// a control keeps its own keys: Enter and Space a button, the arrows a row of choices
const CONTROL = 'a[href], button, input, select, summary, audio, video, [role]:not([role="region"]):not([role="main"])';
const ROW =
  'input, select, audio, video, [role="radio"], [role="tab"], [role="slider"], [role="menu"], [role="separator"]';
document.addEventListener(
  'keydown',
  (e) => {
    if (!MODE || e.metaKey || e.ctrlKey || e.altKey || PC.editable(e.target) || PC.modalOpen()) return;
    const on = e.target.closest ? e.target : document.body;
    const own = (list) => !on.hasAttribute('data-tc-at') && on.closest(list);
    const arrow = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    const was = going();
    if (arrow && !e.shiftKey && !own(ROW)) {
      const p = was || start();
      if (!p) return;
      const d = getComputedStyle(p.el).direction === 'rtl' ? -arrow : arrow;
      show(was ? beside(was, d) || was : p);
    } else if (e.key === 'Enter' && !e.repeat && !own(CONTROL)) {
      if (picked.length) many();
      else {
        const p = was || start();
        if (!p) return;
        show(p);
        if (MODE === 'flag') flag(named(p));
        else edit(named(p));
      }
    } else if (e.key === ' ' && was && MODE === 'edit' && cfg.parts && !own(CONTROL)) pick(named(was), e.shiftKey);
    else return;
    e.preventDefault();
    e.stopImmediatePropagation();
  },
  true
);
// last, after what else Esc closes (a box, a notice)
addEventListener('keydown', (e) => {
  if (!MODE || e.key !== 'Escape' || e.defaultPrevented || PC.modalOpen() || PC.editable(e.target)) return;
  e.preventDefault();
  if (picked.length) pick(null);
  else mode(null);
});
