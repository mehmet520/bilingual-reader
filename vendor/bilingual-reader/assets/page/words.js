// Words: looking up a word, its sentence and the sentence's translation (sentOf, pairOf) for the word meanings module (WM) and the word cards module (WC).
// Uses: two-languages.js (blockOf), sentences.js, edit-text.js (srcEl, showEdits), buildinfo "words".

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
      onChange: () => {
        if (window.moreSync) moreSync();
      },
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
// The translation of a word's sentence comes from the column the reader sees opposite the word: the second language on screen when
// the word is in the main one, the main language when it is in the second (an inline copy under a paragraph is the second); with
// one language on screen the meaning language, else the next column. -> {t: the text, l: its language code}
function pairOf(el) {
  const s = el.closest('.s[data-s]'),
    x = blockOf(el),
    no = { t: '', l: '' };
  if (!x || !x.v) return no;
  const { a, ic, p: pk, v: mine } = x,
    main = a.querySelector(':scope>.v.on')?.dataset.v || root.dataset.lang,
    side = a.querySelector(':scope>.v.side')?.dataset.v || a.querySelector('.ilc')?.dataset.ilv || '',
    cols = [...a.querySelectorAll(':scope>.v')].map((x) => x.dataset.v);
  const ml = typeof WORDS !== 'undefined' && WORDS && WORDS.lang,
    want =
      mine === main && side && side !== mine
        ? side
        : mine === side && main !== mine
          ? main
          : ml && ml !== mine && cols.includes(ml)
            ? ml
            : cols.find((c) => c !== mine);
  const other = want && a.querySelector(':scope>.v[data-v="' + want + '"]'),
    op = other && other.querySelector('[data-p="' + pk + '"]');
  if (!op) return no;
  const out = (t) => ({ t, l: want }),
    sk = s && s.dataset.s,
    cg = ic && ic.classList.contains('s') ? ic.dataset.g : null;
  // a line under a sentence: the sentences of the other column it stands with
  if (cg != null) {
    const g = sp(op).filter((x) => x.dataset.g === cg);
    if (g.length) return out(g.map((x) => cleanText(x).trim()).join(' '));
  }
  if (sk == null) return out(cleanText(op).trim());
  const os = op.querySelector(':scope>.s[data-s="' + sk + '"]');
  if (os) return out(cleanText(os).trim());
  // the other paragraph is not split: its sentence at the same place when both have as many sentences, never the whole paragraph
  const host = ic || el.closest('[data-p]'),
    mn = [...host.querySelectorAll(':scope>.s[data-s]')],
    P = sents(cleanText(op), langOf(op));
  return out(P.length === mn.length ? P[mn.indexOf(s)] || '' : '');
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
  const i = k.indexOf('@');
  if (i < 0) return srcEl(k);
  const [id, p] = k.slice(0, i).split(':'),
    a = document.getElementById(id);
  return a && a.querySelector(':scope>.v[data-v="' + k.slice(i + 1) + '"] [data-p="' + p + '"]');
}
function wmKey(el) {
  const x = blockOf(el);
  if (!x) return null;
  const k = x.a.id + ':' + x.p;
  return !x.v || x.v === LANGS[0] ? k : k + '@' + x.v;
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
  segment: 'main .v [data-p],main .ilc',
  canOpen: () => {
    if (!LOOKUP || REVIEW || EDITING) return false;
    needS();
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
    const a = textOf(el);
    if (SP.on && a && a !== SP.cur) showText(a, true);
  },
  place: (p, w) => [...p.querySelectorAll('.s[data-s]')].find((x) => hasWord(cleanText(x), w)) || p,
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
// sentence span, or in a paragraph not split yet the same cuts (sents: Intl.Segmenter with the abbreviation rule)
// -> [sentence, its translation, the translation's language]; a word found in no sentence gives no sentence, never the paragraph
function sentOf(unit, w) {
  const one = (x) => {
    const p = pairOf(x);
    return [cleanText(x).trim(), p.t, p.l];
  };
  if (unit.matches?.('.s[data-s]')) return one(unit);
  const sp = [...unit.querySelectorAll(':scope>.s[data-s]')].find((x) => hasWord(cleanText(x), w));
  if (sp) return one(sp);
  const S = sents(cleanText(unit), langOf(unit)),
    i = S.findIndex((x) => hasWord(x, w));
  if (i < 0) return ['', '', ''];
  const pr = pairOf(unit),
    P = pr.t ? sents(pr.t, pr.l || langOf(unit)) : [];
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
