// view-setup.js - one drawn copy: its state and its frame

const V = { el, was: false };
let later = (from && from.ren) || null; // a name being typed, taken up again once the list stands on the page
const U = 'tp' + ++uid;
let lang = '';
let k = (from && from.k) || null; // the colours shown in the editor: 'light' or 'dark', null: those of the theme shown
let darkWas = from ? from.dark : null;
let ren = null; // {id, input, end}
let M = null; // the menu of ⋯ (the page core's)
let at = {};
const rows = new Map();
const slotName = (i) => (names ? ht(names[i].name) : mt('Color {n}', { n: i + 1 }));
const mode = () => k || (look.dark ? 'dark' : 'light');

function build() {
  const keep = lang ? V.state() : from || {};
  later = keep.ren || later;
  if (ren) ren.end(false, true);
  lang = PC.lang();
  rows.clear();
  el.textContent = '';
  el.classList.add('tp-palettes');
  at = {};
  at.list = h('div', {
    class: 'tp-list',
    role: 'radiogroup',
    'aria-labelledby': U + '-l',
    title:
      o.edit === false
        ? null
        : o.tip
          ? ht(o.tip)
          : mt('Saves a change to the selected palette at once; it applies to every page that uses this palette'),
    onclick: (e) => {
      const r = e.target.closest('.tp-row');
      if (r && !e.target.closest('input') && r.dataset.id !== cur) select(r.dataset.id);
    },
    onkeydown: listKey,
  });
  el.append(h('span', { class: 'tp-h', id: U + '-l' }, mt('Color Palettes')), at.list);
  if (o.edit === false) return;
  at.add = h('button', {
    type: 'button',
    class: 'tp-b pc-hit',
    'data-act': 'add',
    html: icon('plus'),
    'aria-label': mt('Add palette'),
    title: mt('Adds a copy of the selected palette: change only what you want'),
    onclick: addCopy,
  });
  at.del = h('button', {
    type: 'button',
    class: 'tp-b pc-hit',
    'data-act': 'remove',
    html: icon('minus'),
    'aria-label': mt('Remove palette'),
    title: mt('Removes the selected palette after asking'),
    onclick: ask,
  });
  if (M) M.destroy();
  at.dots = h('button', { type: 'button', class: 'tp-b pc-hit', 'data-act': 'more' });
  M = PC.menu(at.dots, {
    className: 'tp-menu',
    label: () => mt('More'),
    title: () => mt('Duplicates or renames the selected palette'),
    items: [
      { id: 'duplicate', label: () => mt('Duplicate Palette'), run: addCopy },
      { id: 'rename', label: () => mt('Rename…'), disabled: () => !!byId(cur).locked, run: () => startRename() },
    ],
  });
  el.append(h('div', { class: 'tp-bar' }, at.add, at.del, at.dots));
  const seg = (v, t) => h('button', { type: 'button', role: 'radio', 'data-k': v, onclick: () => show(v) }, t);
  at.mode = h(
    'div',
    { class: 'spm-seg spm-seg3 tp-seg', role: 'radiogroup', 'aria-label': mt('Palette'), onkeydown: segKey },
    seg('light', mt('Light Appearance')),
    seg('dark', mt('Dark Appearance'))
  );
  at.grid = h('div', {
    class: names ? 'tp-grid tp-named' : 'tp-grid',
    title: mt(
      'Changes the order when you drag a number ({k} on a color); a switched-off color keeps its place and is skipped',
      { k: PC.MAC ? '⌥ ← →' : 'Alt+← →' }
    ),
  });
  at.slots = FACTORY.light.map((c, i) => slot(i));
  at.grid.append(...at.slots.map((s) => s.box));
  at.notes = h('ul', { class: 'tp-notes' });
  const more = h('div', { class: 'tp-in' }, at.mode, at.grid, at.notes);
  at.fields = F.length ? fieldsBox() : [];
  if (F.length) more.append(at.fbox);
  at.more = h(
    'details',
    { class: 'tp-more' },
    h(
      'summary',
      {
        title: o.editTip
          ? ht(o.editTip)
          : mt('Changes the colors of the selected palette; a change is saved in it at once'),
      },
      mt('Edit Colors')
    ),
    more
  );
  at.more.open = !!keep.open;
  el.append(at.more);
  if (later)
    setTimeout(() => {
      const x = later;
      later = null;
      if (x && el.isConnected) startRename(x.id, x.v);
    }, 0);
}
