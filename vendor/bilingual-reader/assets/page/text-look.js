// The look of the text: text size, Arabic text size, line spacing and the font. Uses: settings.js, reading-place.js (keep), two-languages.js (align).

const FS0 = parseInt(getComputedStyle(root).getPropertyValue('--fs')) || 17;
setRow('appearance:text', {
  key: 'font',
  id: 'fontseg',
  type: 'segmented',
  default: 'sans',
  options: [
    ['sans', 'System'],
    ['serif', 'Serif'],
  ],
  label: 'Font',
  tip: 'Shows the texts in the system font of the device or in a book font with serifs; choose the one you read more easily',
});
setRow('appearance:text', {
  key: 'textSize',
  id: 'fsin',
  type: 'number',
  min: 6,
  step: 1,
  default: FS0,
  unit: 'px',
  reset: (l) => T('Reset text size'),
  label: 'Text size',
  tip: 'Makes the text larger or smaller for comfortable reading; type any size in px',
});
if ('arabic' in root.dataset)
  setRow('appearance:text', {
    key: 'arabicSize',
    id: 'fsain',
    type: 'number',
    min: 6,
    step: 1,
    default: () => Math.round(SET.get('textSize') * 1.3),
    unit: 'px',
    reset: true,
    label: 'Arabic text size',
    tip: 'Sizes Arabic script on its own, since it reads smaller than Latin letters at the same size; type any size in px',
  });
setRow('appearance:text', {
  key: 'lineSpacing',
  id: 'lsin',
  type: 'number',
  min: 0.5,
  step: 0.1,
  default: 1,
  unit: '×',
  reset: true,
  label: 'Line spacing',
  tip: 'Gives lines, paragraphs and lists more or less room together, for easier reading; 1 is normal',
});
SET.migrate({
  font: was.val('font'),
  fs: was.num('textSize'),
  fsAr: was.num('arabicSize'),
  ls: was.num('lineSpacing'),
});

// Text size (no upper limit; a floor of 6 px so the text does not vanish), Arabic text size (not chosen: 1.3 times the text size, CSS --fs-ar) and
// line spacing (one factor, --ls, grows line, paragraph and list spacing together); the place being read is kept
function fontStep(d) {
  SET.set('textSize', SET.get('textSize') + d);
}
function sizeVar(k, v, dflt) {
  if (v === dflt) root.style.removeProperty(k);
  else root.style.setProperty(k, v);
}
function sizes() {
  sizeVar('--fs', SET.get('textSize') + 'px', FS0 + 'px');
  sizeVar('--ls', SET.get('lineSpacing'), 1);
  const a = SET.get('arabicSize');
  if (a) sizeVar('--fs-ar', a + 'px', Math.round(SET.get('textSize') * 1.3) + 'px');
}
['textSize', 'arabicSize', 'lineSpacing'].forEach((k) =>
  SET.on(k, () =>
    keep(topAnchor(), () => {
      sizes();
      document.querySelectorAll('article.sbs').forEach(align);
    })
  )
);
sizes();
// Body text font System or Serif (no font is embedded: New York / Iowan / Charter / Georgia of the device)
function setFont() {
  document.body.classList.toggle('serif', SET.get('font') === 'serif');
}
SET.on('font', () =>
  keep(topAnchor(), () => {
    setFont();
    document.querySelectorAll('article.sbs').forEach(align);
  })
);
setKey('+', () => fontStep(1), 'bigger', 'Larger text');
setKey('=', () => fontStep(1), 'bigger2');
setKey('-', () => fontStep(-1), 'smaller', 'Smaller text');
