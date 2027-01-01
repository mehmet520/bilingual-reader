// Words: looking up a word, its sentence and the sentence's translation (sentOf, pairOf) for the word meanings module (WM) and the word cards module (WC).
// Uses: two-languages.js (TL), sentences.js, edit-text.js (srcEl, showEdits), buildinfo "words".

setRow('words:lookup', {
  key: 'lookUpWords',
  id: 'lookup',
  type: 'switch',
  default: true,
  label: 'Look up words',
  tip: "Shows a word's meaning in context on a double-click or double-tap; a single click still reads aloud",
});
SET.migrate({ lookup: was.on('lookUpWords') });

// Word cards: with Look Up Words on (Settings > Words), a click or tap on a word opens a small window: the word, its
// sentence, that sentence in the other language on screen (the meaning in context) and a term gloss when the page has one.
// Add to Word Cards collects it per file in this browser; Add to Word Cards in Bilingual Reader sends the list to the app
// (bilingual-reader://cards), whose AI engine writes complete cards into the page's card file beside the reading file (reader_cards.py
// with the word cards module, the Kelime Kartı format); Copy for an AI is the way without the app (phone, another computer). On a touch screen the window sits at the bottom.
// The picked words are the word cards module's (WordCards, kelime-karti-modulu skill), kept per file in this browser; without the module
// the page has Look Up Words only
let LOOKUP = SET.get('lookUpWords');
const WC = window.WordCards
  ? WordCards.create({
      store,
      key: FK('cards'),
      t: T,
      settings: SET,
    })
  : null;
const CARDS = WC ? WC.items : [];
// the Word Cards view is the module's (WC.addView, with the other views in modules.js): its list and this page's own button there, Add to Word
// Cards in Bilingual Reader (the app writes the cards; only from a file on this Mac)
const CARDAPP = {
  id: 'cardapp',
  label: T('Add to Word Cards in Bilingual Reader'),
  title: T(
    "Opens Bilingual Reader on this Mac: an AI engine writes a card for each word into this page's card file beside the reading file"
  ),
  disabled: () => location.protocol !== 'file:',
  run: (items) => {
    location.href =
      'bilingual-reader://cards?file=' +
      encodeURIComponent(PC.safeDecode(location.pathname)) +
      '&words=' +
      encodeURIComponent(JSON.stringify(items));
  },
};
RELANG.push(() => {
  CARDAPP.label = T('Add to Word Cards in Bilingual Reader');
  CARDAPP.title = T(
    "Opens Bilingual Reader on this Mac: an AI engine writes a card for each word into this page's card file beside the reading file"
  );
});
function setLookup(on) {
  LOOKUP = on;
  SET.set('lookUpWords', on);
  if (on) {
    if (REVIEW) setReview(false);
    if (EDITING) setEditing(false);
  }
  document.body.classList.toggle('lookup', on);
  if (!on && window.WM) WM.close();
  note(T(on ? 'Look up words is on: double-click or double-tap a word.' : 'Look up words is off.'));
}
SET.on('lookUpWords', (on) => {
  if (on !== LOOKUP) setLookup(on);
});
document.body.classList.toggle('lookup', LOOKUP);
// The translation of a word's sentence comes from the language the reader sees beside the word's own: the second one when the word is in the main one and the other
// way round; with one language on screen the meaning language, else the first other one of the text. -> {t: the text, l: its language code}
function pairOf(el) {
  const x = TL.textOf(el),
    no = { t: '', l: '' };
  if (!x) return no;
  const has = (l) => l && l !== x.lang && TL.unit(x.text, x.key, l),
    ml = typeof WORDS !== 'undefined' && WORDS && WORDS.lang,
    want = [x.role === 'second' ? x.main : x.role === 'main' ? x.second : '', ml, ...LANGS].find(has),
    one = el.closest('.s[data-s]'),
    p = want && TL.pair(one || x.unit, { lang: want });
  if (!p) return no;
  // a sentence whose counterpart is not cut has no translation of its own: never the whole paragraph
  return { t: one && !TL.cuts(p.el, true).length ? '' : tidy(p.text), l: want };
}
// A word as a whole word in a text ("Haus" not in "Krankenhaus")
const hasWord = WordMeanings.hasWord;
// Word meanings, technical terms and abbreviations (buildinfo "words", written by the AI engine while the file was made:
// reader_words.py with the shared module word_meanings). The module's page part (WordMeanings, kelime-anlamlari-modulu skill) marks
// them, opens the word box, draws the lists at the end of the file, the Words settings tab and the print options; this page
// fills its hooks: the segments (a paragraph key; "@<lang>" for a text language other than the source), the store and the
// strings, when a word may be looked up (LOOKUP, not while checking or editing), a word's term gloss (glossOf), the sentence and its translation (sentOf), the Contents headings, the
// row buttons ↩ and +, and one Apply in Bilingual Reader for every edit of the word lists. Works offline and on the phone.
const WORDS = (() => {
  try {
    return JSON.parse(byId('buildinfo')?.textContent || '{}').words || null;
  } catch (e) {
    return null;
  }
})();
function wmEl(k) {
  const [key, l] = k.split('@');
  return paraOf(key, l || LANGS[0]);
}
function wmKey(el) {
  const x = TL.textOf(el);
  return x && x.section + ':' + x.key + (x.lang === LANGS[0] ? '' : '@' + x.lang);
}
var WM = WordMeanings.create({
  // var: Edit Text asks for the list edits before this line runs
  data: WORDS || {},
  requests: true,
  settings: SET,
  elOf: (k) => wmEl(k),
  keyOf: wmKey,
  t: T,
  store,
  scope: 'main .v',
  // any word opens the box (requests): a marked one with its entry, another one with its term gloss or Add Meaning; the sentences are split first, a waiting click does not read
  segment: 'main .v [data-p],main ' + TwoLanguages.SKIP,
  // under each sentence a paragraph of the second language stands in parts in the other one
  partsOf: (el) => TL.parts(el),
  foreign: TwoLanguages.SKIP,
  canOpen: () => {
    if (!LOOKUP || REVIEW || EDITING) return false;
    TL.sentences(true);
    clearTimeout(clickT);
    return true;
  },
  canHover: () => LOOKUP,
  gloss: (w) => glossOf(w),
  sentence: (u, w) => sentOf(u, w),
  langsOrder: 'ui-first',
  uiLang: () => UIL, // several explanation languages: the display language's first
  edits: FK('wordEdits'), // the key in store: the module reads and writes the text itself
  onEdit: () => {
    if (typeof showEdits === 'function') showEdits();
  },
  firstNote: true, // the first page with word meanings in this browser: how to open them, a line at the bottom until its ×
  // ↩ Go to the Sentence in the lists: a text hidden by Single Page shows first, the sentence is marked as after a language change
  reveal: (el) => {
    openText(el);
  },
  place: (p, w) => sp(p).find((x) => hasWord(cleanText(x), w)) || TL.parts(p)[0] || p,
  foundClass: 'flash',
  // one Apply in Bilingual Reader for every list edit together (removals, moves between a list and its off-list, new places)
  listActions: () =>
    '<button type="button" class="wallapp" onclick="document.getElementById(\'edapp\').click()" title="' +
    T('Opens Bilingual Reader on this Mac with every change to the word lists; it makes a new reading file') +
    '">' +
    T('Apply in Bilingual Reader') +
    '</button>',
  contents: (L) => {
    WLISTS = L;
    if (CP) CP.refresh();
    if (typeof showEdits === 'function') showEdits();
  },
});
// Show meaning and Word box position (the Words tab): the reader's choice, else the file's (the app's Settings > Words)
function wShow() {
  return WM.show();
}
function meaningOf(w, host) {
  return WM.entry(w, host);
}
// The one sentence a word stands in and its translation, for the word box, the list rows and Word Cards alike: the page's
// sentence span, or in a paragraph not split yet the same cuts
// -> [sentence, its translation, the translation's language]; a word found in no sentence gives no sentence, never the paragraph
function sentOf(unit, w) {
  const one = (x) => {
    const p = pairOf(x);
    return [cleanText(x).trim(), p.t, p.l];
  };
  if (unit.matches?.('.s[data-s]')) return one(unit);
  const s = sp(unit).find((x) => hasWord(cleanText(x), w));
  if (s) return one(s);
  const S = PC.sentences.cut(cleanText(unit), langOf(unit)),
    i = S.findIndex((x) => hasWord(x, w));
  if (i < 0) return ['', '', ''];
  const pr = pairOf(unit),
    P = pr.t ? PC.sentences.cut(pr.t, pr.l || langOf(unit)) : [];
  return [S[i], P.length === S.length ? P[i] : '', pr.l];
}
// A term gloss's meanings, each with its own language ((<span lang="en">accessibility</span> – <span lang="tr">erişilebilirlik</span>)):
// the box shows each in its colour, the display language first
function glossParts(gl) {
  const L = [...gl.querySelectorAll('[lang]')].map((s) => [s.textContent.trim(), s.lang]).filter((p) => p[0]);
  return L.length ? L : [[gl.textContent.replace(/^[(]|[)]$/g, ''), langOf(gl)]];
}
function glossOf(w) {
  const n = w.node,
    gl =
      n.parentElement.closest('.gt')?.querySelector('.gl') ||
      (n.nextSibling?.classList?.contains('gl') ? n.nextSibling : null);
  return gl ? glossParts(gl) : '';
}
// Add to Word Cards in the word box: the module adds it through the word meanings module's actions hook (WM.addAction)
// (its default pick: the opened occurrence's sentence and translation from the box; its notice; the box closes)
if (WC) WC.attach(WM, { rowButton: true }); // + on each row of Words and Terms too
window.wordHoverNote = () => WM.hint();
// The word lists' edits (the module keeps them per file in this browser: removals, moves between a list and its off-list, new
// places): the lists' one Apply in Bilingual Reader, Edit Text's and Save Copy with Changes… send them; a rebuild marks exactly
// the entries the lists show, removed ones are never shown
function wedCount() {
  return WM ? WM.editCount() : 0;
}
function wedPayload() {
  return WM ? WM.editPayload() : null;
}
// the marks, the lists with their Contents headings, the Words tab (only on a page with word meanings), the print options
function markWords() {
  return WM.mark();
}
markWords();
if (WORDS && WORDS.items) WM.buildLists(byId('wm-lists')); // the Words tab and the print options: the settings and print modules mount them (modules.js)
// Clear This File's Browser Data… and Reset All Settings… take the reader's choices and the list edits from the browser again:
// the marks, the lists, their counts and Undo follow at once; a new display language draws the module's texts again
RESETKEYS.push(
  'wordShow',
  'wordPos',
  'wordKindsOff',
  'wordLangsOff',
  'wordPrintOff',
  'wordsPer1000:word',
  'wordsPer1000:term'
);
RESET.push((file) => {
  if (file) WM.reloadEdits();
  if (WORDS && WORDS.items) {
    WM.refresh();
    WM.settings();
  }
  showEdits(); // the text edits are gone by now (edit-text.js): the buttons count both
});
RELANG.push(() => {
  if (WORDS && WORDS.items) WM.relabel();
});
