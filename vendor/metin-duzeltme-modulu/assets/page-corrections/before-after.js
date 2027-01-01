// before-after.js - the box of a mark: the text before and after

const pop = PC.popover({
  className: 'tc-pop',
  role: 'dialog',
  label: mt('Correction'),
  place: () => 'below',
  clickTarget: (t) => (t && t.closest ? t.closest('.tc-mark') : null),
  open: (how, m, px, py) => {
    const x = items[m.dataset.id];
    if (!x) return false;
    const why = [reasonText(x), x.note].filter(Boolean);
    const later = isLater(x);
    pop.el.lang = mt.lang();
    pop.el.setAttribute('aria-label', x.kind === 'edit' ? mt('Corrected text') : mt('Flagged text'));
    pop.el.innerHTML =
      (x.kind === 'edit'
        ? beforeAfter(x)
        : `<p class="tc-q${later ? ' tc-ql' : ''}" lang="${esc(x.lang || '')}">${esc(short(quoteOf(x), 300))}</p>`) +
      why.map((w) => `<p class="tc-why">${esc(w)}</p>`).join('') +
      `<div class="tc-row pc-hits"><button type="button" class="pc-hit" data-a="edit">${esc(mt(x.kind === 'edit' ? 'Edit…' : x.reason || x.note ? 'Change Details…' : 'Add Details…'))}</button>` +
      `<button type="button" class="pc-hit" data-a="remove">${esc(mt(later ? 'Done' : x.kind === 'edit' ? 'Undo Change' : 'Remove Flag'))}</button></div>`;
    const r = m.getBoundingClientRect();
    pop.show(m, { x: px || r.left, line: r, block: r, right: r }, how);
    return true;
  },
});
pop.el.addEventListener('click', (e) => {
  const b = e.target.closest('button[data-a]');
  const m = pop.trigger();
  if (!b || !m) return;
  const id = m.dataset.id;
  pop.close('act');
  if (b.dataset.a === 'remove') remove(id);
  else if (items[id]) editWindow(items[id], items[id].kind === 'flag');
});
const reasonText = (x) => {
  const r = (cfg.reasons || REASONS).concat(LATER).find((y) => y.id === x.reason);
  return r ? word(r.label) : x.reason || '';
};
function quoteOf(x) {
  if (x.quote) return x.quote;
  const s = state[x.id];
  const t = x.sentence != null && s && s.el ? sentencesOf(s.el)[x.sentence] : null;
  return t ? t.text : x.old;
}
function beforeAfter(x) {
  const l = esc(x.lang || '');
  // the changed words marked in both lines (a shape too, not only a colour)
  const a = [];
  const b = [];
  const D = CT.diff(x.old, x.new);
  // of a long text the words around the changes
  const cut = D.length && D[0][0] > 140 ? x.old.lastIndexOf(' ', D[0][0] - 80) + 1 : 0;
  let at = cut;
  for (const [from, to, put_] of D) {
    const same = (at === cut && cut ? '… ' : '') + esc(x.old.slice(at, from));
    a.push(same, to > from ? `<del>${esc(x.old.slice(from, to))}</del>` : '');
    b.push(same, put_ ? `<ins>${esc(put_)}</ins>` : '');
    at = to;
  }
  const end = x.old.length - at > 140 ? x.old.indexOf(' ', at + 80) : -1;
  const rest = esc(x.old.slice(at, end < 0 ? undefined : end)) + (end < 0 ? '' : ' …');
  return (
    `<p class="tc-ba"><b>${esc(mt('Before'))}</b> <span lang="${l}">${a.join('')}${rest}</span></p>` +
    `<p class="tc-ba"><b>${esc(mt('After'))}</b> ${x.new ? `<span lang="${l}">${b.join('')}${rest}</span>` : `<span class="tc-none">${esc(mt('(deleted)'))}</span>`}</p>`
  );
}
