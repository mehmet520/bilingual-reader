// Settings (the settings module): the panel (SET), this page's rows, the choices of earlier versions carried over once, and the variables of the other
// shared modules' instances (CP, FIND, PRN, NOTES, SCR, AI, TMR: made in modules.js). A file acts on a row with SET.on where its function stands.
// Uses: storage.js, display-language.js; ends by putting the page into the display language.

// ⚙ Settings is the settings module (ayarlar-modulu): its panel, Single-key shortcuts, Notices, Display language, Reset All Settings…
// and Clear This File's Browser Data…; the palettes, the voice and the sleep timer are its own controls mounted as custom rows (modules.js). key
// 'reading-page': its values are stored as 'reading-page.<row>' (the theme edits already were 'reading-page.themes')
// Light · Dark · System, the theme tiles and ✎ Edit Theme are the module's theme row (its value 'reading-page.theme'; edits 'reading-page.themes').
// The editor's part that is this page's: the language colours and --err are re-derived with the theme, the sentence colours of the palette
// are constraints (text and language colours keep 7.2:1 on them; Night and Quiet set text on them in a tone of its own, --cink); both read without the edit
function themeEditor(id, preset) {
  const own = ['g-en', 'g-de', 'g-tr', 'g-es', 'g-nl', 'g-ar', 'err'],
    hx = /^#[0-9a-f]{6}$/i,
    st = root.getAttribute('style'),
    o = {},
    x = {};
  Object.keys(SET.themeEdit(id) || {}).forEach((k) => root.style.removeProperty('--' + k));
  const cs = getComputedStyle(root),
    v = (k) =>
      cs
        .getPropertyValue('--' + k)
        .trim()
        .toLowerCase();
  own.forEach((k) => {
    if (hx.test(v(k))) o[k] = v(k);
  });
  for (let i = 0; i < 12; i++) if (hx.test(v('c' + i))) x['c' + i] = v('c' + i);
  if (st === null) root.removeAttribute('style');
  else root.setAttribute('style', st);
  return {
    profile: 'reader',
    preset: Object.assign({}, preset, o),
    extra: x,
    extraInk: v('cink'),
    fileTokens: Object.keys(preset),
  };
}
const SET = SettingsPanel.create({
  key: 'reading-page',
  page: WEBF ? PAGE : undefined,
  button: '#menubtn',
  shortcuts: true,
  displayLanguage: true,
  themes: { attr: 'data-theme', editorOptions: themeEditor, swatch: { card: 'side', box: 'code' } },
  texts: Object.keys(I18N).map((k) => [k, I18N[k].tr || k, I18N[k].de || k]),
  pagePrefixes: [FK('')],
  resetNote: 'Your palettes, read marks, flags, the reading position, sticky notes and the Scratchpad stay.',
  busy: () => {
    const m = document.getElementById('moremenu');
    return !!m && !m.hidden;
  },
  onReset: () => resetRun(false),
  onClearPage: () => {
    resetRun(true);
    if (AI) AI.forgetFolder();
  }, // the folder forgotten too: its files stay, the notes in them do not come back into this page
  onLang: (l) => {
    UIL = l;
    if (LANG_READY) setUIL(l);
  },
  showShortcuts: () => {
    if (CP) CP.show('keys');
  },
});
// the reader's earlier choices, once: Single-key shortcuts, Notices and Display language had keys of their own
SET.migrate({
  keys: (raw) => ({ keys: raw !== '0' }),
  notices: (raw) => (['standard', 'longer', 'closed'].includes(raw) ? { notices: raw } : {}),
  uiLang: (raw) => (['en', 'tr', 'de'].includes(raw) ? { uiLang: raw } : {}),
});
UIL = SET.lang();
// ---- this page's rows in ⚙ Settings, of the settings module's own kinds: their values are the module's ('reading-page.<key>'; those of one
// file 'reading-page@<path>.<key>'), read with SET.get and changed with SET.set by the panel, the keys and the page alike; what a change does is
// bound in the file of its topic (SET.on). Labels and tips are keys of ui_text.json. The palettes, the voice of the language being
// read and the sleep timer are the page's own elements (custom rows): a list that is edited in place, a list that follows the language read, a
// state of the reading going on now
const twoOn = (get) => LANGS.length > 1 && get('two');
// The order of the panel: its tabs and groups. The rows stand in the file of their topic, which adds them with setRow; here only the two that come first in a group
// several topics share
const manyTexts = () => document.querySelectorAll('main article:not(.empty)').length > 1,
  setRow = (group, o) => SET.row(Object.assign({ group }, o));
// a choice kept under an older name, taken over once: SET.migrate({old: was.on('row')}) for '0' │ other, off: '1' │ other, num: a number above 0, val: as it is
const was = {
  on: (k) => (raw) => ({ [k]: raw !== '0' }),
  off: (k) => (raw) => ({ [k]: raw === '1' }),
  num: (k) => (raw) => (parseFloat(raw) > 0 ? { [k]: parseFloat(raw) } : {}),
  val: (k) => (raw) => ({ [k]: raw }),
};
// a single key of this page, in the page core's registry as 'reader.<id>'; the file of its topic registers it
const setKey = (k, fn, id, label) =>
  SET.key(k, fn, {
    id: 'reader.' + id,
    label: label ? (typeof label === 'function' ? label : () => T(label)) : undefined,
    owner: 'bilingual-reader',
  });
SET.group({ id: 'appearance:view', tab: 'appearance' });
SET.group({ id: 'appearance:text', tab: 'appearance' });
SET.group({ id: 'appearance:color', tab: 'appearance' });
setRow('appearance:view', {
  key: 'view',
  id: 'view',
  type: 'segmented',
  scope: 'page',
  default: 'seamless',
  options: [
    ['single', 'Single Page'],
    ['seamless', 'Continuous Scroll'],
  ],
  label: 'View',
  showIf: manyTexts,
  wrap: true,
  tip: 'Decides whether you scroll through all texts at once or read one text at a time; one at a time, the ← → buttons and keys, swiping, the contents and N / P change the text.',
});
setRow('appearance:color', {
  key: 'marks',
  id: 'marks',
  type: 'switch',
  default: true,
  label: 'Differentiate without color',
  tip: 'Adds marks besides colour, so that nothing depends on colour alone: ✓ on chosen items, the matching sentence framed on click',
});
SET.tab({
  id: 'audio',
  label: () => T('Audio'),
  info: () => [
    [
      T('Voice'),
      T('Chosen separately for each language, and for a reading file with recorded audio separately for that file.'),
    ],
    [T('Speed'), T('Kept separately for each language, in the player.')],
  ],
});
['on', 'voice', 'order', 'gap', 'repeat', 'sleep'].forEach((g) => SET.group({ id: 'audio:' + g, tab: 'audio' }));
SET.tab({ id: 'words', label: () => T('Words') });
SET.group({ id: 'words:lookup', tab: 'words' });
SET.group({ id: 'languages:reader', tab: 'languages' });
SET.migrate({ marks: was.on('marks'), [FK('view')]: was.val('view') });
// The player's ⚙ and the repeat counter open its Audio tab
function openTools(t) {
  SET.open(t);
}

// the shared modules' instances (made in modules.js, once the page's own code is there): Contents, Find, Print…, sticky notes, the
// Scratchpad, the AI bridge, the timer
// What is no part of a text for every module (a note's quote, Ask AI, a word's sentence): the term glosses and, between the sentences, the lines of the second language
PC.textRules({ skip: '.gl,.ilc' });
let CP = null,
  FIND = null,
  PRN = null,
  NOTES = null,
  SCR = null,
  AI = null,
  TMR = null,
  WLISTS = [];

retranslate('en', UIL, false);
SHOWN = UIL;
LANG_READY = true;
