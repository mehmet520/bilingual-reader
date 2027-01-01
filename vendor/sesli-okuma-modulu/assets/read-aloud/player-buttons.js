// player-buttons.js - the player and its buttons

const B = document.createElement('div'),
  BT = {},
  rates = cfg.rates || [0.5, 0.75, 1, 1.25, 1.5, 2];
B.className = 'ra-bar';
B.hidden = true;
B.setAttribute('role', 'region');
B.innerHTML =
  '<div class="ra-line" role="slider" tabindex="0" aria-valuemin="1"><span></span></div><div class="ra-row"></div>';
const row = B.querySelector('.ra-row'),
  line = B.querySelector('.ra-line'),
  count = document.createElement('span');
const num = (r) => {
  try {
    return new Intl.NumberFormat(mt.lang(), { maximumFractionDigits: 2 }).format(r);
  } catch (e) {
    return String(r);
  }
};
const tip = (t) =>
  mt(t).replace(/\{key:([\w.]+)\}/g, (m, id) => {
    const k = PC.keys.shown(id);
    return k ? ' (' + k + ')' : '';
  });
function btn(id, icon, run, label, title, wide) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'ra-b ra-' + id + ' pc-hit' + (wide ? ' ra-wide' : '');
  BT[id] = { el: b, icon, label, title, wide };
  b.addEventListener('mousedown', (e) => e.preventDefault()); // the mouse takes no focus: a marked text stays marked, Space does not press the button
  b.addEventListener('click', run);
  row.appendChild(b);
}
btn('prev', 'prev', () => nav(-1), 'Previous sentence', 'Goes back one sentence (←); ↑ goes back one paragraph');
btn('play', 'play', () => toggle(), 'Play', '');
btn('next', 'next', () => nav(1), 'Next sentence', 'Goes forward one sentence (→); ↓ goes forward one paragraph');
btn(
  'other',
  'swap',
  () => other(),
  'Other language',
  'Goes on in the other language from the same sentence{key:readAloud.other}',
  true
);
btn('again', 'repeat', () => again(), 'Read Again', 'Reads the same text once more from where it began', true);
btn(
  'sel',
  '',
  () => {
    const r = selection();
    if (r) readRange(r);
  },
  'Speak Selection',
  'Reads the marked text aloud{key:readAloud}',
  true
);
btn(
  'back',
  '',
  () => backTo(),
  'Back to the Reading',
  'Scrolls back to the sentence being read and follows it again',
  true
);
count.className = 'ra-count';
row.appendChild(count);
btn(
  'rep',
  'repeat',
  () => settingsOpen(),
  'Repeat',
  'Opens the repeat settings; the numbers say how often this was read again',
  true
);
(cfg.buttons || []).forEach((x) => {
  btn('own-' + x.id, '', () => x.run(cur()), x.label, x.title || x.label);
  BT['own-' + x.id].own = x;
});
btn(
  'rate',
  '',
  () => (speed.hidden ? speedOpen() : speedClose()),
  'Speed',
  'Changes how fast this language is read{key:readAloud.slower}{key:readAloud.faster}',
  true
);
BT.rate.el.setAttribute('aria-haspopup', 'dialog');
btn(
  'set',
  'gear',
  () => settingsOpen(),
  'Audio settings',
  'Opens the settings for the voice, the pause, repeating and the sleep timer'
);
btn('close', 'close', () => close(), 'Close', 'Stops reading and closes the player; the place is kept (Esc)');
