// modes.js - a click corrects or flags; the bar; sentences picked

let MODE = null;
let bar = null;
let picked = []; // [{el, i}]
const SUP = HL;
function mode(m) {
  m = m === 'edit' && canEdit ? 'edit' : m === 'flag' && canFlag ? 'flag' : null;
  if (m === MODE) return api;
  const keys = m && !at && document.activeElement && document.activeElement.matches(':focus-visible');
  MODE = m;
  picked = [];
  if (!m) leave();
  document.documentElement.classList.toggle('tc-editing', m === 'edit');
  document.documentElement.classList.toggle('tc-flagging', m === 'flag');
  drawBar();
  lists.forEach(render);
  if (cfg.onMode) cfg.onMode(m);
  // turned on with the keyboard: it goes on in the text, once the menu it was chosen in has given the focus back
  if (keys) setTimeout(() => MODE === m && !at && !PC.modalOpen() && show(start()), 60);
  return api;
}
// a finger has no ⌘: where a text has sentences its tap picks one, and the bar opens what is picked
const tapPicks = () => !!cfg.parts && matchMedia('(pointer: coarse)').matches;
function drawBar() {
  if (!MODE && !bar) return;
  if (!bar) {
    bar = document.createElement('div');
    bar.className = 'tc-bar pc-hits';
    bar.setAttribute('role', 'region');
    bar.innerHTML =
      '<span class="tc-bt" role="status"></span><button type="button" class="pc-hit" data-b="go"></button><button type="button" class="pc-hit" data-b="clear"></button><button type="button" class="pc-hit" data-b="done"></button>';
    document.body.appendChild(bar);
    bar.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.b === 'done') mode(null);
      else if (b.dataset.b === 'clear') pick(null);
      else many();
    });
  }
  bar.hidden = !MODE;
  bar.lang = mt.lang();
  room();
  const n = picked.length;
  bar.setAttribute('aria-label', mt(MODE === 'flag' ? 'Flag Text' : 'Edit Text'));
  const t = n
    ? mt('Selected: {n}', { n: n })
    : at
      ? mt(
          MODE === 'flag'
            ? 'Enter flags the marked text, ← → go to the next, Esc ends.'
            : cfg.parts
              ? 'Enter opens the marked sentence, ← → go to the next, Space selects it, Esc ends.'
              : 'Enter opens the marked text, ← → go to the next, Esc ends.'
        )
      : mt(
          MODE === 'flag'
            ? 'A click on a text flags it.'
            : tapPicks()
              ? 'A tap on a text selects it.'
              : 'A click on a text opens it.'
        );
  if (bar.querySelector('.tc-bt').textContent !== t) bar.querySelector('.tc-bt').textContent = t;
  bar.querySelector('[data-b="go"]').hidden = bar.querySelector('[data-b="clear"]').hidden = !n;
  bar.querySelector('[data-b="go"]').textContent = mt('Edit Selected…');
  bar.querySelector('[data-b="clear"]').textContent = mt('Clear Selection');
  bar.querySelector('[data-b="done"]').textContent = mt('Done');
  if (SUP) {
    const h = new Highlight();
    for (const p of picked) {
      const s = sentencesOf(p.el)[p.i];
      if (s) h.add(s.range);
    }
    CSS.highlights.set('tc-picked', h);
    const s = at && sentenceAt(at); // a sentence that is no element of its own: the frame stands around its whole text
    CSS.highlights.set('tc-at', s && !s.el ? new Highlight(s.range) : new Highlight());
  }
}
// the bar stands above the page's own bar at the bottom, and the notices above both (the core's --bar-bottom)
let inline = null; // what the page had written there itself
function room() {
  const s = document.body.style;
  if (inline != null) s.setProperty('--bar-bottom', inline);
  inline = null;
  if (bar.hidden) return;
  inline = s.getPropertyValue('--bar-bottom');
  const base = getComputedStyle(document.body).getPropertyValue('--bar-bottom').trim() || '0px';
  bar.style.setProperty('--tc-base', base);
  s.setProperty('--bar-bottom', `calc(${base} + ${bar.offsetHeight + 16}px)`);
}
// ⌘ or ⇧ click: one sentence more, or all up to it
function pick(t, range) {
  if (!t) picked = [];
  else {
    const all = units().flatMap((el) => sentencesOf(el).map((s, i) => ({ el: el, i: i })));
    const at = (p) => all.findIndex((q) => q.el === p.el && q.i === p.i);
    const p = { el: t.el, i: t.sentence || 0 };
    const last = picked[picked.length - 1];
    const has = picked.findIndex((q) => q.el === p.el && q.i === p.i);
    if (range && last) {
      const [a, b] = [at(last), at(p)].sort((x, y) => x - y);
      for (const q of all.slice(a, b + 1)) if (!picked.some((r) => r.el === q.el && r.i === q.i)) picked.push(q);
    } else if (has >= 0) picked.splice(has, 1);
    else picked.push(p);
  }
  drawBar();
}
document.addEventListener(
  'click',
  (e) => {
    if (!MODE || e.button || !e.target.closest) return;
    if (e.target.closest('.tc-mark, .tc-bar, .pc-pop, .pc-ns, dialog, header, nav')) return;
    const u = unitOf(e.target);
    const control = e.target.closest('a, button, input, textarea, select, summary, label');
    if (!u || (control && !control.contains(u))) return; // a text that is a button itself (an answer option) is a text here
    if (!getSelection().isCollapsed) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    let x = e.target;
    const c = document.caretPositionFromPoint ? document.caretPositionFromPoint(e.clientX, e.clientY) : null;
    const old = !c && document.caretRangeFromPoint ? document.caretRangeFromPoint(e.clientX, e.clientY) : null;
    if (c && unitOf(c.offsetNode) === u) {
      x = document.createRange();
      x.setStart(c.offsetNode, c.offset);
    } else if (old && unitOf(old.startContainer) === u) x = old;
    if (MODE === 'flag') flag(x);
    else if (cfg.parts && (e.metaKey || e.ctrlKey || e.shiftKey || tapPicks())) pick(target(x), e.shiftKey);
    else edit(x);
  },
  true
);
