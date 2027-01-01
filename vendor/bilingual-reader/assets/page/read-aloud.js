// Read aloud (RA): the read-aloud module (sesli-okuma-modulu) reads the texts, marks the sentence and the word, and brings the player, its keys and the Audio tab of
// Settings. Here: what it needs to know of this page (the sentences, the two languages, one text at a time, the recorded audio) and the frame around the matching
// sentence (matchDraw). Uses: two-languages.js (TL), reading-view.js (RV), sentences.js. Used by every file that asks what is being read (readingEl).

// Recorded audio (build_reader.py --audio): #audmap, the table of each language, and #aud-<language>, its sound
const AUD = (() => {
  try {
    return JSON.parse(byId('audmap')?.textContent || '{}');
  } catch (e) {
    return {};
  }
})();
Object.keys(AUD).forEach((l) => (AUD[l].b64 = () => byId('aud-' + l).textContent));
// Automatic takes a man's voice first where the name tells
const MEN = new Set(
  'andrew brian christopher eric guy roger steffan ryan thomas conrad florian killian ahmet alvaro maarten cem yannick evan jamie daniel xander alex aaron arthur oliver tom nathan jorge diego markus martin lee rishi luca'.split(
    ' '
  )
);
const isMan = (v) =>
  !/female/i.test(v.name) &&
  v.name
    .toLowerCase()
    .split(/[^a-z]+/)
    .some((w) => MEN.has(w));
const PARA = '.v [data-p]';
// the text that Single Page shows or would show next, in one of its languages on the screen
function readNext(b) {
  if (!onePage()) return false;
  const x = TL.textOf(b),
    s = x && TL.shown(x.text);
  return (
    !!s &&
    (x.lang === s.main || x.lang === s.second) &&
    x.text !== RV.section()?.el &&
    !x.text.classList.contains('hidden')
  );
}
// reading goes on in its column: the main or the second language; a text without the second one is read in its main one
function sameColumn(b, from) {
  const x = TL.textOf(b),
    f = TL.textOf(from);
  if (!x || !f) return false;
  if (x.text === f.text) return x.lang === f.lang;
  const s = TL.shown(x.text);
  return !!s && x.lang === ((f.role === 'second' && s.second) || s.main);
}
const artwork = byId('artwork')?.textContent.trim();
const RA = ReadAloud.create({
  key: 'reading-page',
  page: WEBF ? PAGE : undefined,
  settings: SET,
  scope: 'main',
  button: '#readbtn',
  blocks: PARA,
  skip: '.gl',
  // the sentences are the page's own elements, wherever they stand; a verse with a recording of its own is one
  sentences: (b) => (ayWhole(b) ? [b] : TL.cuts(b, true)),
  blockOf: (e) => TL.textOf(e)?.unit,
  parts: (b) => TL.parts(b),
  keyOf: placeKey,
  lang: langOf,
  textLang: (b) => TL.textOf(b)?.lang,
  languages: () => [...new Set([...LANGS, ...Object.keys(AUD)])],
  locales: __LOCALES__, // the countries whose voices a language offers
  prefer: isMan,
  click: 'always',
  // with Look up words on a click waits for a second one, which opens the word's box (macOS: about 250 ms; a double tap: 350 ms)
  wait: () => (LOOKUP ? (COARSE ? 350 : 250) : 0),
  starts: (b) => TL.textOf(b)?.role !== 'second',
  // the second language under the first: a click reads that line, or that paragraph
  alone: (b) => {
    const x = TL.textOf(b),
      how = x && x.role === 'second' && TL.shown(x.text)?.how;
    return how === 'sentence' ? 's' : how === 'paragraph' ? 'b' : false;
  },
  pair: LANGS.length > 1 ? (range) => TL.pair(range) : undefined,
  paired: () => !!TL.get().second,
  column: sameColumn,
  section: (b) => {
    const a = b.closest('article');
    return a && { id: a.id, title: titleOf(a), el: a };
  },
  stopAtSection: () => TEXTS.length > 1 && onePage(),
  away: readNext,
  reveal: (e) => void RV.show(textOf(e), { history: 'replace', by: 'reading' }),
  mark: 'frame',
  audio: AUD,
  artwork: artwork ? [{ src: artwork, sizes: '256x256', type: 'image/png' }] : [],
  buttons: [
    {
      id: 'flag',
      icon: '⚑\uFE0E',
      label: () => T('Flag'),
      title: () => T('Flags the sentence being read as wrong; again to remove the flag'),
      run: () => TC.flag(readingEl()),
      shown: () => !!readingEl(),
    },
  ],
  busy: anyOpen,
  // what earlier versions kept; it stays there for the older reading files in this browser. Voice and speed are for all files, older ones too (both)
  migrate: [
    ...LANGS.flatMap((lang) => [
      { from: 'ttsVoice:' + lang, to: 'voice', lang, both: true },
      { from: 'ttsRate:' + lang, to: 'rate', lang, both: true },
      { from: FK('voice:' + lang), to: 'recorded', lang, read: (v) => (v === 'rec' ? '' : v) },
    ]),
    {
      from: FK('ttsPos'),
      to: 'place',
      read: (raw) => {
        const q = raw && JSON.parse(raw);
        return q && q.a && { block: q.a + ':' + q.p, n: +q.k || 0, text: '', lang: q.l, done: !!q.d };
      },
    },
  ],
});
// the sentence being read (its paragraph where that is not cut), null when nothing is
const readingEl = () => {
  const x = RA.state().unit;
  return (x && (x.sentence || x.el)) || null;
};
RA.on('scroll', (e) => RV.holdBar(e.ms));
// a click can read one sentence: the sentences are elements
document.body.classList.toggle('tts', SET.get('readAloud'));
SET.on('readAloud', (on) => {
  document.body.classList.toggle('tts', on);
  if (!on) RA.close();
  else {
    TL.sentences(true);
    RA.refresh();
  }
});
// The settings of earlier versions
SET.migrate({
  tts: was.on('readAloud'),
  ttsCont: was.on('continuous'),
  ttsBoth: was.off('bothLanguages'),
  ttsDocEnd: was.off('toDocumentEnd'),
  ttsGapOn: was.off('pause'),
  ttsGap: (raw) => {
    const g = parseFloat(raw);
    return g > 0
      ? Object.assign({ pauseLength: Math.max(0.3, g) }, store.get('ttsGapOn') === null ? { pause: true } : {})
      : {};
  },
  ttsRep: was.off('repeat'),
  ttsRepX: was.num('repeatTimes'),
  ttsRepN: (raw) =>
    store.get('ttsRepX') === null ? { repeatTimes: Math.max(1, Math.round(parseFloat(raw) || 2) - 1) } : {},
  ttsRepAll: (raw) => ({ repeatWhat: raw === '1' ? 'whole' : 'each' }),
});
// Reset All Settings… takes those of older reading files and of the files that are not open too
RESETKEYS.push(
  'ttsBroken',
  'ttsFail',
  'ttsErr',
  'recNote',
  /^ttsRate:|^ttsVoice:|^f:.*:voice:/,
  /^reading-page@.*[.]recordedVoice$/
);

// On a change of the languages reading follows its column: of the left one its new language, of the right one the right's (the main one when that closed), from the same
// sentence. A change of the layout alone leaves it where it is
function readingFollows(x) {
  const was = x.was || {},
    lang = x.main !== was.main || x.second !== was.second,
    role = { [was.main]: 'main', [was.second]: 'second' };
  RA.refresh(
    lang &&
      ((b, range) => {
        const w = TL.textOf(b),
          to = role[w.lang] === 'second' ? w.second || w.main : w.main;
        return to !== w.lang ? (range && TL.pair(range, { lang: to })) || TL.pair(b, { lang: to }) : null;
      })
  );
}

// The matching sentence of the other language (a click with Differentiate without color and Colours on): a frame in the text colour, one shape over its lines; a
// paragraph keeps the outline of its class
const MATCH = ReadAloudFrame.create({ cls: 'match-frame', width: 1.5, style: 'solid', fill: false });
function matchDraw() {
  const S = [...document.querySelectorAll('span.match')],
    all = (e) => {
      const r = document.createRange();
      if (e) r.selectNodeContents(e);
      return e ? r : null;
    };
  MATCH.draw(
    S.map((e) => {
      const L = sp(TL.textOf(e).unit),
        i = L.indexOf(e);
      return { b: e.closest('[data-p]'), range: all(e), before: all(L[i - 1]), after: all(L[i + 1]) };
    })
  );
  S.forEach((e) => e.classList.add('mboxed'));
}
