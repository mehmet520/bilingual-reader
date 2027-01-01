// view-list.js - the list of palettes

function row(id) {
  const r = h('div', { class: 'tp-row', role: 'radio', 'data-id': id });
  r.append(
    h('span', { class: 'tp-dot', 'aria-hidden': 'true' }),
    h('span', { class: 'tp-name' }),
    h('span', { class: 'tp-sub' }),
    h('span', { class: 'tp-lock', html: icon('lock') }),
    h('span', { class: 'tp-sw', 'aria-hidden': 'true' })
  );
  return r;
}
function syncList() {
  const list = all();
  const ids = new Set(list.map((p) => p.id));
  rows.forEach((r, id) => {
    if (ids.has(id)) return;
    if (ren && ren.id === id) ren.end(false, true);
    r.remove();
    rows.delete(id);
  });
  let before = null;
  list.forEach((p) => {
    let r = rows.get(p.id);
    if (!r) rows.set(p.id, (r = row(p.id)));
    const place = before ? before.nextSibling : at.list.firstChild;
    if (place !== r) {
      const f = r.contains(document.activeElement) ? document.activeElement : null;
      at.list.insertBefore(r, place);
      if (f) f.focus();
    }
    before = r;
    const on = p.id === cur;
    attr(r, 'aria-checked', on);
    attr(r, 'tabindex', on ? 0 : -1);
    attr(r, 'aria-label', p.name + (p.sub ? ' (' + p.sub + ')' : '') + (p.locked ? ', ' + mt('Locked') : ''));
    attr(
      r,
      'title',
      p.locked && o.edit !== false
        ? mt('Keeps File Colors and Original unchanged: a change to them goes into a copy')
        : null
    );
    const [, name, sub, lock, sw] = r.children;
    if (!ren || ren.id !== p.id) put(name, 'textContent', p.name);
    put(sub, 'textContent', p.sub || '');
    sub.hidden = !p.sub;
    lock.hidden = !p.locked || o.edit === false;
    const q = full(p, FACTORY)[look.dark ? 'dark' : 'light'];
    const cs = onOf(p)
      .slice(0, 6)
      .map((i) => readable(q[i], look.inks).hex);
    if (sw.dataset.c !== cs.join()) {
      sw.dataset.c = cs.join();
      sw.replaceChildren(...cs.map((c) => h('i', { style: 'background:' + c })));
    }
  });
  if (o.edit === false) return;
  const lk = !!byId(cur).locked;
  at.del.disabled = lk;
  M.refresh();
}
const focusRow = () => {
  const r = at.list.querySelector('[aria-checked="true"]');
  if (r) r.focus();
};
function listKey(e) {
  if (e.target.tagName === 'INPUT') return;
  const r = e.target.closest('.tp-row');
  if (!r || e.altKey || e.ctrlKey || e.metaKey) return;
  const ids = all().map((p) => p.id);
  const i = ids.indexOf(r.dataset.id);
  const to = {
    ArrowDown: i + 1,
    ArrowRight: i + 1,
    ArrowUp: i - 1,
    ArrowLeft: i - 1,
    Home: 0,
    End: ids.length - 1,
  }[e.key];
  if (to != null) select(ids[(to + ids.length) % ids.length]);
  else if (e.key === ' ') select(r.dataset.id);
  else if (e.key === 'Enter' && o.edit !== false) {
    select(r.dataset.id);
    e.preventDefault();
    e.stopPropagation();
    startRename();
    return;
  } else return;
  e.preventDefault();
  e.stopPropagation(); // the settings panel has arrow keys for its own rows
  focusRow();
}
