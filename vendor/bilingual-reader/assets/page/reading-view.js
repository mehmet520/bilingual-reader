// The texts of the file (TEXTS, titleOf, textOf, textNow) and the reading view module (RV, okuma-duzeni-modulu): View > Single Page or Continuous Scroll, the
// place read last, Mark as Read, the toolbar that moves away, progress, Skip to Text, next and previous text. Uses: settings.js, two-languages.js (TL),
// read-aloud.js. Used by every file that goes to a place (goToBlock) or asks which text is read. opening.js starts it, once the languages are laid out.

// A text is an article with words in it; an item without a text (a quiz, a discussion) is none
const TEXTS = [...document.querySelectorAll('main article:not(.empty)')];
// the lesson a text stands under (a collection): its title is shown with the text in Single Page
const lessonOf = (a) => {
  let n = a.previousElementSibling;
  while (n && n.tagName === 'ARTICLE') n = n.previousElementSibling;
  return n && n.matches('h2.lesson') ? n : null;
};
const titleOf = (a) => PC.plainText(a.querySelector(':scope>:is(h2,h3)'), { flat: true, skip: '.src' });
// The element's text: itself or the article in it; for a section or an element without text the next text
function textOf(n) {
  const a = n.closest?.('article');
  if (a && TEXTS.includes(a)) return a;
  return TEXTS.find((t) => n.compareDocumentPosition(t) & Node.DOCUMENT_POSITION_FOLLOWING) || null;
}
const onePage = () => RV.view() === 'single';
// The text being read: the one shown in Single Page, else the one at the reading line
function textNow() {
  const at = onePage() ? null : PC.places.atLine();
  return (at && textOf(at.el)) || RV.section()?.el || TEXTS[0];
}

// A paragraph's name in a kept place: text and number, the same in every language, so the place is found again after a language change
const placeKey = (e) => (e.matches('.v [data-p]') ? e.closest('article').id + ':' + e.dataset.p : null);
const placeEl = (k) => {
  const [id, p] = k.split(':'),
    at = (v) => byId(id)?.querySelector(v + ' [data-p="' + p + '"]');
  return at('[data-tl=main]') || at('.v'); // before the languages are laid out no one is the main one
};
// the place being read (PC.places): the letters at the reading line, in the main language's column
PC.places.line({
  bar: 'header',
  scope: 'main',
  blocks: 'h1,h2,h3,h4,h5,h6,p,li,pre',
  accept: (el) => !el.closest('[data-tl=second],.hidden'),
});
const RV = ReadingView.create({
  key: 'reading-page',
  page: WEBF ? PAGE : undefined,
  settings: SET,
  settingsGroup: 'appearance:view',
  bar: 'header',
  scope: 'main',
  sections: () =>
    TEXTS.map((el) => ({ id: el.id, el, with: [el.closest('section.module'), lessonOf(el)].filter(Boolean) })),
  title: titleOf,
  // the word lists stand in the last text but belong to the whole file: Mark as Read comes before them
  footBefore: (el) => el.querySelector(':scope>#wm-lists'),
  pagerTop: TEXTS.length > 1,
  swipe: true,
  said: (s, at) => T('Text {i} / {n}', { i: at.index, n: at.count }) + ': ' + titleOf(s.el),
  keyOf: placeKey,
  byKey: placeEl,
  busy: () => (!!CP && CP.state() === 'peek') || (!!FIND && FIND.isOpen()) || (!!PRN && PRN.isOpen()),
  // what earlier versions kept: the read marks (the oldest without the file's name: taken by the file that has all of them), View for each file, the paragraph
  // read last and the text shown in Single Page
  former: {
    read: [
      FK('readMarks'),
      { key: 'readMarks', when: (ids) => ids.length > 0 && ids.every((id) => TEXTS.some((a) => a.id === id)) },
    ],
    view: ['reading-page@' + PAGE + '.view', FK('view')],
    toView: (t) => (/single/.test(t) ? 'single' : 'scroll'),
    place: [FK('pos'), FK('spText')],
    toPlace: (was) => {
      const pos = JSON.parse(was[FK('pos')] || 'null'),
        shown = was[FK('spText')],
        one = SET.get('view') === 'single',
        id = one && shown ? shown : pos && pos.a,
        el = pos && pos.a === id && pos.p != null && placeEl(id + ':' + pos.p);
      if (!byId(id)) return null;
      return el
        ? { section: id, place: PC.places.make(el, { scope: 'main', keyOf: placeKey }) }
        : { section: id, top: one };
    },
  },
  start: false,
});
SET.migrate({ pin: was.off('toolbar') }); // Always show toolbar of an earlier version
RV.reveal('main .wpan', (p) => openList(p));
// a lesson or a module without any text: out of sight in Single Page, as the items without a text
document.querySelectorAll('main h2.lesson,main section.module').forEach((e) => {
  if (!TEXTS.some((a) => e.contains(a) || lessonOf(a) === e)) e.classList.add('no-text');
});
// two scripts side by side are brought to one line once their text is shown
RV.on('view', () => TL.fit(onePage() ? RV.section().el : null));
RV.on('section', (e) => {
  if (onePage()) {
    TL.fit(e.section.el);
    // the reader went to another text while this one was read aloud; ▶ reads from the start of the new one
    if (e.by === 'go' && e.was && TS.st === 'play') pauseSpeak();
  }
  if (CP) CP.marks();
});
RV.on('marks', () => CP && CP.refresh());
// the position under the file name: "2 / 5 · 38 %" (Single Page: "2 / 5"; a file with one text: "38 %")
RV.on('progress', (s) => {
  const many = TEXTS.length > 1;
  const txt = [many ? s.index + ' / ' + s.count : '', onePage() && many ? '' : s.percent + ' %']
    .filter(Boolean)
    .join(' · ');
  if (byId('hpos').textContent !== txt) byId('hpos').textContent = txt;
});

// Goes to a paragraph or sentence (a flag, an edit, a place of the second engine's check): its text shown, the place in the middle, a short flash
function goToBlock(e) {
  RV.show(e, { history: 'replace', scroll: false });
  PC.places.ownScroll(300);
  e.scrollIntoView({ block: 'center' });
  e.classList.add('flash');
}
// the text an element stands in comes into sight, the caller scrolls itself (Find, a note, a word's sentence)
const openText = (e) => void RV.show(e, { history: 'replace', scroll: false });
// Read aloud goes on into the next text: Single Page shows it
function readingInto(el) {
  const a = onePage() && textOf(el);
  if (!a || a === RV.section().el) return;
  RV.show(a, { history: 'replace', by: 'reading' });
  TS.follow = true;
}
// Reset All Settings… takes the choices of files not opened since View became one for all files, too
RESETKEYS.push(/^reading-page@.*[.]view$/);
