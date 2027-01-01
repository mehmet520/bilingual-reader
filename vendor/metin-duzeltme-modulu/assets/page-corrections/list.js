// list.js - the list, and going to a place

const lists = new Set();
function render(el) {
  if (!el.isConnected && !el._tcNew) {
    lists.delete(el);
    return;
  }
  el._tcNew = false;
  el.classList.add('tc-list');
  el.lang = mt.lang();
  const all = listed();
  const f = document.activeElement && el.contains(document.activeElement) ? document.activeElement : null;
  const back = f && { id: (f.closest('.tc-card') || {}).dataset, a: f.dataset.a, s: f.dataset.s, m: f.dataset.m };
  const sw = (m, name, tip) =>
    `<button type="button" role="switch" class="tc-sw pc-hit" data-m="${m}" aria-checked="${MODE === m}" title="${esc(mt(tip))}"><span>${esc(mt(name))}</span><i aria-hidden="true"></i></button>`;
  const modes =
    cfg.modes === false
      ? ''
      : (canEdit ? sw('edit', 'Edit Text', 'Opens a clicked text for correcting') : '') +
        (canFlag ? sw('flag', 'Flag Text', 'Flags a clicked text') : '');
  el.innerHTML =
    `<p class="tc-hint">${esc(cfg.hint ? word(cfg.hint) : mt('What you correct or flag here waits until the page is made again.'))}</p>` +
    (modes ? `<div class="tc-modes pc-hits">${modes}</div>` : '') +
    `<div class="tc-send pc-hits">${sends()
      .map(
        (s) =>
          `<button type="button" class="pc-hit" data-s="${esc(s.id)}" title="${esc(word(s.title || s.label))}"${(s.when ? s.when(api) : api.count()) ? '' : ' disabled'}>${esc(word(s.label))}</button>`
      )
      .join(
        ''
      )}${all.some((x) => !isLater(x)) ? `<button type="button" class="pc-hit" data-s="*all">${esc(mt('Delete All…'))}</button>` : ''}</div>` +
    (all.length
      ? cards(all)
      : `<p class="tc-hint">${esc(mt(canFlag ? 'Nothing is corrected or flagged. {key:corrections.flag} flags the text being read.' : 'Nothing is corrected.'))}</p>`);
  if (cfg.listExtra) cfg.listExtra(el, api); // what the host has to say beside the list
  if (back) {
    const card_ =
      back.id && back.id.id
        ? Array.from(el.querySelectorAll('.tc-card')).find((c) => c.dataset.id === back.id.id)
        : null;
    const to = back.m
      ? el.querySelector(`[data-m="${back.m}"]`)
      : back.s
        ? Array.from(el.querySelectorAll('[data-s]')).find((b) => b.dataset.s === back.s)
        : card_ && card_.querySelector(`[data-a="${back.a}"]`);
    const first = el.querySelector('.tc-card button, button:not(:disabled)');
    (to && !to.disabled ? to : first || el).focus({ preventScroll: true });
  }
}
function list(el) {
  if (!lists.has(el)) {
    el._tcNew = true;
    lists.add(el);
    if (!el._tc) el.addEventListener('click', onList);
    el._tc = true;
  }
  render(el);
  return api;
}
function onList(e) {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.m) return mode(MODE === b.dataset.m ? null : b.dataset.m);
  if (b.dataset.s === '*all') return removeAll();
  if (b.dataset.s) {
    const s = sends().find((y) => y.id === b.dataset.s);
    return s && s.run(api.payload(), api);
  }
  const c = b.closest('.tc-card');
  const x = c && items[c.dataset.id];
  if (!x) return;
  const a = b.dataset.a;
  if (a === 'go') go(x.id);
  else if (a === 'remove') remove(x.id);
  else if (a === 'edit') editWindow(x, x.kind === 'flag');
  else if (a === 'mine') {
    const el = state[x.id].el;
    const y = Object.assign({}, x, { old: textOf(el) });
    delete y.parts;
    const was = put({ [x.id]: stamp(y) });
    say('Your version is shown now.', null, { undo: () => put(was) });
  }
}
function removeAll() {
  const all = listed().filter((x) => !isLater(x));
  PC.dialog({
    title:
      all.length === 1
        ? mt('Delete the correction or flag?')
        : mt('Delete all {n} corrections and flags?', { n: all.length }),
    html: '',
    lang: mt.lang(),
    buttons: [
      ['cancel', mt('Cancel')],
      ['ok', mt('Delete All'), 'pc-danger'],
    ],
    onClose: (v) => {
      if (v !== 'ok') return;
      const was = put(Object.fromEntries(all.map((x) => [x.id, null])));
      say('Deleted', null, { undo: () => put(was) });
    },
  });
}
function go(id) {
  const r = items[id] && rangeOf(items[id]);
  if (!r) return;
  const el = state[id].el;
  if (cfg.reveal) cfg.reveal(el);
  if (CP && CP.isPeek && CP.isPeek() && CP.close) CP.close();
  PC.places.ownScroll(900);
  el.scrollIntoView({
    block: 'center',
    behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
  });
  const m = marks(el).find((y) => y.dataset.id === id);
  if (m) m.focus({ preventScroll: true });
  el.classList.add('tc-glow');
  setTimeout(() => el.classList.remove('tc-glow'), 1600);
}
