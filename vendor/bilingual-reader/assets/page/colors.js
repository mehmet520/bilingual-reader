// Coloring: the 12 sentence and paragraph colours on the text (cSet, cRecolor, setCol), and the colour palettes: the theme module's (tema-modulu, palettes.js), which
// keeps them, draws the list and Edit Colors in Settings, and writes --c0 … --c11 and the values of the read-aloud highlight (--spf … --spt2, hla-… on <body>).
// Uses: storage.js, settings.js, sentences.js (coloring by sentence), read-highlight.js (drawn again after a change).

setRow('appearance:color', {
  key: 'coloring',
  id: 'col',
  type: 'segmented',
  default: 'p',
  options: [
    ['', 'Off'],
    ['p', 'Paragraphs'],
    ['s', 'Sentences'],
  ],
  label: 'Coloring',
  tip: 'Colors the same paragraph or sentence alike in every language (pastel background)',
});
SET.migrate({ col: was.val('coloring') });
RESETKEYS.push(FK('palette'), 'lastPalette', /^f:.*:palette$/);

// Default: colours by paragraph, read-aloud on; the user's choice (off included) is saved and wins
let col = SET.get('coloring');
// The palettes: File Colors (the colours the file was made with in the app; only when they differ from Original), Original, and this browser's, shared by every reading
// file. Each file remembers its palette; one without a choice opens with File Colors when it has them, else with the palette chosen last in this browser, else Pastel
// when the app brought it. Older data become palettes once: the browser's Set as Default (myColors) and this file's own change (FK colors).
// ink: every text that stands on a sentence colour (Night and Quiet have a tone of their own, --cink; terms and glosses are in their language's colour)
const L3 = (s) => Object.assign({ en: s }, I18N[s]);
let PAL = null,
  palWas = '',
  onWas = '';
PAL = ThemeEditor.palettes({
  storageKey: 'palettes',
  choiceKey: FK('palette'),
  lastKey: 'lastPalette',
  first: 'pastel',
  legacy: { all: 'myColors', file: FK('colors'), flag: 'palettesIn', seen: ['pastel', 'highContrast', 'warm'] },
  title: () => (document.querySelector('header strong') || {}).textContent,
  ink: ['--cink', '--g-en', '--g-de', '--g-tr', '--g-es', '--g-nl', '--g-ar'],
  fields: __HIGHLIGHT__,
  themes: SET,
  tip: L3('Saves a change to the selected palette at once; it applies to every reading file that uses it'),
  editTip: L3(
    'Changes the sentence and paragraph colors and the read-aloud highlight of the selected palette; a change is saved in it at once'
  ),
  onChange: (s) => {
    if (!PAL) return; // the first time: nothing is coloured or read yet
    if (onWas !== (onWas = s.on.join())) cRecolor();
    if (palWas !== (palWas = JSON.stringify(PAL.current())) && hlBox.length) hlDraw();
  },
});
palWas = JSON.stringify(PAL.current());
onWas = PAL.shown().on.join();
RESET.push((file) => {
  if (!file) PAL.reset(); // Clear This File's Browser Data…: the module takes this file's choice back itself
});
// the n-th paragraph or sentence gets the n-th colour that is on: data-cn keeps the number, data-c the colour
function cSet(e, n) {
  e.dataset.cn = n;
  e.dataset.c = PAL.slot(n);
}
function cRecolor() {
  document.querySelectorAll('[data-cn]').forEach((e) => (e.dataset.c = PAL.slot(+e.dataset.cn)));
}
function setCol(v) {
  const fresh = v === 's' && ensureSentences();
  col = v;
  const b = document.body.classList;
  keep(topAnchor(), () => {
    b.toggle('col-p', v === 'p');
    b.toggle('col-s', v === 's');
    if (fresh) document.querySelectorAll('article').forEach(sideOf);
  });
  SET.set('coloring', v);
}
SET.on('coloring', (v) => {
  if (v !== col) setCol(v);
});
