// The languages of the texts: the two-languages module (TL, iki-dilli-duzen-modulu) lays them out (side by side, under each paragraph or sentence, one alone), with its
// buttons, keys and rows in Settings. Every file asks it for a place: TL.textOf(el) which text, paragraph and language, TL.unit a paragraph, TL.pair its counterpart,
// TL.mates what belongs to it on the screen. Here: how this page sets it up, and what follows a change. Uses: sentences.js, colors.js (cSet), read-highlight.js (refocus).

// buildinfo "layout" (side, paragraph, sentence): what this file opens with. The reader's choice then belongs to this file alone
const OPENS = (() => {
  try {
    return JSON.parse(byId('buildinfo').textContent).layout || '';
  } catch (e) {
    return '';
  }
})();
// versions of a text beside the file's languages (a collection's original subtitles): {code: name}
const EXTRA_VERSIONS = {};
document.querySelectorAll('main article>.v[data-name]').forEach((e) => (EXTRA_VERSIONS[e.dataset.v] = e.dataset.name));
const TL = TwoLanguages.create({
  key: 'reading-page',
  page: WEBF ? PAGE : undefined,
  settings: SET,
  settingsGroup: 'languages:reader',
  layoutGroup: 'appearance:view',
  scope: 'main article',
  versionAt: '.v[data-v]',
  unit: '[data-p]',
  languages: [...LANGS, ...Object.keys(EXTRA_VERSIONS)],
  labels: Object.assign({}, LNAME, EXTRA_VERSIONS),
  main: LANGS[0],
  // Turkish; German when Turkish is the main language; the module takes the first other one where that is not in the file
  second: (main) => (main === 'tr' ? 'de' : 'tr'),
  layout: OPENS || 'side',
  rememberLayout: OPENS ? 'page' : 'tool',
  // the layout is one choice for all reading files of this browser: those made with version 1.2 and earlier know it by these names
  layoutNames: { side: 'sbs', paragraph: 'p', sentence: 's' },
  // from a window of 700 px on: the contents beside the text go away for two columns (CP's minText)
  room: () => innerWidth,
  // a text without the language chosen shows English, else the first one it has
  fallback: ['en'],
  keys: { tr: 't', de: 'd', en: 'e', nl: 'l', ar: 'b', es: 'i' },
  numbers: true,
  layoutKey: 'v',
  sentenceClass: 's',
  skip: '.gl',
  whole: '.wm, .gl',
  uncut: ayWhole,
  onPair: (els, n, kind) => els.forEach((e) => (kind === 'sentence' || e.matches('p,li')) && cSet(e, n)),
  // while the page follows the reading, the sentence being read stays in place, else the line at the reading line
  reading: () => {
    const x = TS.st === 'play' && TS.follow && TS.src ? ttsCur() : null;
    return x && x.el && x.el.isConnected ? x.el : null;
  },
  // the language that stands there already: back to the sentence being read
  same: () => {
    refocus();
    return true;
  },
  start: false, // opening.js
});
// the choices of earlier versions
SET.migrate({
  [OPENS ? FK('lay') : 'lay']: (raw) => ({ layout: { sbs: 'side', p: 'paragraph', s: 'sentence' }[raw] || raw }),
  [FK('lang')]: was.val('lang'),
  [FK('side')]: (raw) => (raw ? { side: raw, two: true } : { two: false }),
});
// Reset All Settings… takes those of the files that are not open too
RESETKEYS.push(/^reading-page@.*[.](lang|two|side|layout)$/);

const mainLang = () => TL.get().main || LANGS[0];
// a paragraph by its key "<text>:<number>" in a language (default: the main one)
const paraOf = (k, lang) => {
  const i = k.lastIndexOf(':'),
    a = byId(k.slice(0, i));
  return a && TL.unit(a, k.slice(i + 1), lang);
};
// Changes the page around the line being read: it stays, and shows itself for a moment
function hold(change) {
  const at = PC.places.atLine();
  PC.places.keep(change);
  if (at) TL.flash(at.range || at.el);
}
TL.on('change', (x) => {
  if (x.source === 'start') return;
  ttsColumn(x);
  findAgain();
  drawFlags();
  if (CP) CP.fit(); // two columns need more room than one: the contents beside the text go or come back
});
// ⇄ in the player names the language reading moves to: the main language while the second one is read, else the second
function otherLang() {
  const x = ttsCur(),
    w = x && x.el && TL.textOf(x.el);
  return w && w.role === 'second' ? mainLang() : TL.get().second || '';
}
