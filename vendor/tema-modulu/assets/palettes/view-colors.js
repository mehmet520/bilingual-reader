// view-colors.js - the numbered colours

function show(v) {
  k = v;
  V.sync();
}
function segKey(e) {
  if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return;
  e.preventDefault();
  e.stopPropagation();
  show(mode() === 'dark' ? 'light' : 'dark');
  at.mode.querySelector('[aria-checked="true"]').focus();
}
function slot(i) {
  const no = h('b', { 'aria-hidden': names ? null : 'true', id: U + '-n' + i }, names ? slotName(i) : String(i + 1));
  const input = h('input', { type: 'color', class: 'tp-col', 'aria-label': slotName(i) });
  const sw = h('button', { type: 'button', class: 'tp-on pc-hit', role: 'switch', 'aria-label': slotName(i) });
  const box = h('span', { class: 'tp-slot', draggable: 'true' }, no, input, sw);
  if (minOn >= N) sw.hidden = true;
  input.addEventListener('input', () => edit((p) => (p[mode()][i] = input.value)));
  input.addEventListener('change', () => say(at.slots[i].note));
  input.addEventListener('keydown', (e) => {
    if (!e.altKey || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
    e.preventDefault();
    e.stopPropagation();
    move(i, i + (e.key === 'ArrowLeft' ? -1 : 1), true);
  });
  sw.addEventListener('click', () => {
    const off = offOf(byId(cur).off);
    if (!off.includes(i) && N - off.length <= minOn) {
      PC.notify(mt('At least {n} colors stay on, so that neighbors can be told apart.', { n: minOn }), {
        lang: PC.lang(),
      });
      return;
    }
    edit((p) => (p.off = off.includes(i) ? off.filter((x) => x !== i) : offOf(off.concat(i))));
  });
  box.addEventListener('dragstart', (e) => e.dataTransfer.setData('text/plain', String(i)));
  box.addEventListener('dragover', (e) => {
    e.preventDefault();
    box.classList.add('tp-drop');
  });
  box.addEventListener('dragleave', () => box.classList.remove('tp-drop'));
  box.addEventListener('drop', (e) => {
    e.preventDefault();
    box.classList.remove('tp-drop');
    const a = parseInt(e.dataTransfer.getData('text/plain'), 10);
    if (!isNaN(a)) move(a, i);
  });
  return { box, input, sw, note: '' };
}
function move(a, b, focus) {
  if (b < 0 || b >= N || a < 0 || a >= N || a === b) return;
  const m = mode();
  edit((p) => p[m].splice(b, 0, p[m].splice(a, 1)[0]));
  if (focus) at.slots[b].input.focus();
}
const say = (t) => {
  if (t) PC.say(t, { lang: PC.lang() });
};
// "Shown as #7cadde in Ivory: text on the chosen color would be hard to read (1.9:1)."
function adapted(hex, ratio, what) {
  const th = themeName(look.theme);
  const s =
    what === 'text'
      ? th
        ? 'Shown as {c} in {theme}: the chosen color would be hard to read there ({r}:1).'
        : 'Shown as {c}: the chosen color would be hard to read there ({r}:1).'
      : th
        ? 'Shown as {c} in {theme}: text on the chosen color would be hard to read ({r}:1).'
        : 'Shown as {c}: text on the chosen color would be hard to read ({r}:1).';
  return mt(s, { c: hex, theme: th, r: num(ratio, 1) });
}
function syncSlots(p) {
  const m = mode();
  const live = m === (look.dark ? 'dark' : 'light');
  at.mode.querySelectorAll('button').forEach((b) => {
    attr(b, 'aria-checked', b.dataset.k === m);
    attr(b, 'tabindex', b.dataset.k === m ? 0 : -1);
  });
  const notes = [];
  at.slots.forEach((s, i) => {
    const c = p[m][i];
    const off = p.off.includes(i);
    put(s.input, 'value', c);
    attr(s.sw, 'aria-checked', !off);
    put(s.sw, 'textContent', mt(off ? 'Off' : 'On'));
    s.box.classList.toggle('tp-off', off);
    const x = live && !off ? shown.detail.colors[i] : null;
    const bad = x && x.hex !== x.chosen;
    s.note = bad ? adapted(x.hex, x.ratio) : '';
    s.box.classList.toggle('tp-adapted', !!bad);
    if (bad) s.box.style.setProperty('--tp-shown', x.hex);
    attr(s.input, 'aria-describedby', bad ? U + '-a' + i : null);
    if (bad) notes.push([i, x.hex, slotName(i) + ': ' + s.note]);
  });
  const key = JSON.stringify(notes);
  if (at.notes.dataset.k !== key) {
    at.notes.dataset.k = key;
    at.notes.replaceChildren(
      ...notes.map((n) => h('li', { id: U + '-a' + n[0] }, h('i', { style: 'background:' + n[1] }), n[2]))
    );
  }
  at.notes.hidden = !notes.length;
}
