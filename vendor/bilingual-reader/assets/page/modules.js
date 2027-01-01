// The shared page modules, made when the page's own code is there: Contents with its views, Find, Print…, Ask AI, sticky notes and the Scratchpad, the
// timer; the page's own elements in Settings; the ⋯ entries whose text changes (moreSync). Must stay the last file.

// ---- ⚙ Settings: the page's own elements in custom rows (#brset: the voice, the sleep timer), the palettes' row, the Words tab's content (the word meanings module's)
{
  const BS = {};
  document.querySelectorAll('#brset>.brset').forEach((e) => {
    BS[e.id.slice(3)] = e;
  }); // kept: a panel drawn again mounts the same elements
  // on a touch screen the module puts an ⓘ next to the label of a row with a tip: drawn again, the kept element loses the one of the time before
  const put = (id, group, o) =>
    SET.row(
      Object.assign(
        {
          key: 'br.' + id,
          type: 'custom',
          group,
          render: (el) => {
            const b = BS[id];
            if (!b) return;
            if (o) b.querySelectorAll('.spm-lw').forEach((w) => w.replaceWith(w.querySelector('.spm-l')));
            el.appendChild(b);
          },
        },
        o
      )
    );
  SET.group({
    id: 'appearance:palette',
    tab: 'appearance',
    note: () =>
      T(
        "The palette you choose is saved for this reading file; changing a palette's colors applies to every reading file."
      ),
  });
  SET.row({ key: 'palette', type: 'custom', group: 'appearance:palette', render: PAL.mount });
  put('voice', 'audio:voice', {
    tip: 'Chooses the voice that reads this language aloud; each language has its own voice, and a reading file with recorded audio keeps its own choice',
  });
  put('sleep', 'audio:sleep');
  if (WORDS && WORDS.items) SET.tab({ id: 'words', render: (el) => WM.settings(el), info: () => WM.info() });
}

// Contents is the contents module (icindekiler-modulu): one ☰ opens it in its last state, 📌 Keep Sidebar Open in
// its head switches between Keep Open (beside the text, ⌃ ⌘ S) and Peek (over the text, C); Collapse All, the text being read, ✓ read,
// the matches of Find per text, ↩ Back after a link inside the page. Translation Issues, Word Cards, Keyboard Shortcuts, How This Page
// Works and AI Answers open in the same panel (its views, "‹ Contents" back).
// ---- Contents (icindekiler-modulu): the tree is the page's list of texts (<ol id="toc">: texts, and the sections of a collection
// with their texts), then the word lists the page shows (WLISTS, from the word meanings module's contents hook)
function tocItems() {
  const it = (li) => {
    if (li.classList.contains('wl')) return null;
    const a = li.querySelector(':scope>a'),
      mh = li.querySelector(':scope>.mh'),
      sub = li.querySelector(':scope>ol'),
      h = a || mh;
    const id = h ? (h.dataset.href || h.getAttribute('href') || '').replace(/^#/, '') : '';
    return id
      ? {
          id,
          title: h.textContent.replace(/\s+/g, ' ').trim(),
          children: sub ? [...sub.children].map(it).filter(Boolean) : [],
        }
      : null;
  };
  const out = [...byId('toc').children].map(it).filter(Boolean);
  WLISTS.forEach((x) => out.push({ id: x.id, title: T(x.name), children: [] }));
  return out;
}
// a word list's panel opens by its chip (the word meanings module draws a closed list when it opens)
function openList(el) {
  const p = el && el.closest('.wpan');
  if (!p || !p.hidden) return;
  const b = document.querySelector('.wallbtn[aria-controls="' + p.id + '"]');
  if (b) b.click();
}
{
  const fk = 'reading-page@' + PAGE + '.contentsFold',
    old = store.get(FK('folded'));
  if (old && store.get(fk) === null)
    try {
      store.set(fk, JSON.stringify((JSON.parse(old) || []).map((x) => String(x).replace(/^#/, ''))));
    } catch (e) {}
}
CP = ContentsPanel.create({
  key: 'reading-page',
  page: WEBF ? PAGE : undefined,
  button: '#navbtn',
  bar: 'header',
  scope: 'main',
  items: tocItems,
  settings: SET,
  keepDefault: true,
  narrowAt: 860,
  // side by side the two columns together keep 900 px (about 45 letters a line each at the normal size); without that room the contents open over the text
  minText: () => (document.body.classList.contains('sbs') ? 900 : 320),
  read: (id) => read.has(id),
  current: () => {
    const a = SP.on ? SP.cur : (lastAn && lastAn.a) || null;
    return a ? a.id : curText;
  },
  count: (id) => (FIND ? FIND.count(id) : 0),
  countLabel: { en: '{n} found', tr: '{n} bulundu', de: '{n} gefunden' },
  // Single Page: a text is shown first, a closed word list opens; the module then brings it under the bar (the bar does not hide)
  onNavigate: (id) => {
    hold();
    const t = document.getElementById(id);
    if (!t) return false;
    if (t.closest('.wpan')) openList(t);
    const a = textOf(t);
    if (SP.on && a && a !== SP.cur) showText(a, false, true);
    return false;
  },
  busy: () => !byId('moremenu').hidden,
});
// Keep Open was this page's own key: carried over once
SET.migrate({ navKeep: (raw) => (raw === '0' ? { contentsKeep: false } : raw === '1' ? { contentsKeep: true } : {}) });
// the panel's other views: Translation Issues is this page's own section (its buttons and counters are found by id: it goes back to its holder when the panel draws
// something else), Keyboard Shortcuts the settings module's list, Word Cards, AI Answers and Sticky Notes the views of their modules
{
  const s = byId('sv-flags'),
    home = byId('brviews'),
    mo = new MutationObserver(() => {
      if (s.isConnected) return;
      s.hidden = true;
      home.appendChild(s);
      mo.disconnect();
    }); // the page is watched only while the panel shows the section
  CP.addView({
    id: 'flags',
    title: () => T('Translation Issues'),
    render: (el) => {
      s.hidden = false;
      el.appendChild(s);
      mo.observe(document.body, { childList: true, subtree: true });
      showFlags();
    },
  });
}
CP.addView({
  id: 'keys',
  title: () => T('Keyboard Shortcuts'),
  render: (el) => {
    const d = document.createElement('div');
    d.id = 'keylist';
    el.appendChild(d);
    SET.shortcutsList(d, { groups: keyGroups, rest: () => T('Notes, AI, Timer and Settings') });
  },
});
CP.addView({
  id: 'how',
  title: () => T('How This Page Works'),
  render: (el) => {
    const d = document.createElement('div');
    d.id = 'howlist';
    d.innerHTML = howHtml();
    el.appendChild(d);
  },
});
CP.addView({
  id: 'answers',
  title: () => T('AI Answers'),
  render: (el) => {
    const d = document.createElement('div');
    el.appendChild(d);
    AI.answerList(d);
  },
});
if (WC) WC.addView(CP, { buttons: [CARDAPP] });
else byId('mCards').hidden = true;

// Find (ÖNERİ-251) is the find module (bul-modulu): 🔍 or / opens its bar as a row of the
// top bar; every match in the languages shown, "3 / 35", Enter / ⇧ Enter, Esc; accents and capitals do not matter (Turkish İ/ı too).
// The texts are not filtered: the Contents show each text's matches. A match in another text of Single Page shows that text, a match
// in a closed word list (Abbreviations, Terms, Words, the off-lists) opens that list. A language change searches again.
function findAgain() {
  if (FIND && FIND.isOpen() && FIND.query()) {
    FIND.invalidate();
    FIND.search(FIND.query());
  }
}
// ---- Find (bul-modulu): every text and language shown, the word lists too; a hidden text of Single Page or a closed word list opens
FIND = PageFind.create({
  button: '#findbtn',
  container: 'header',
  bar: 'header',
  scope: 'main',
  skip: '.v:not(.on):not(.side),.tabs,.tabs2,.pager,.readrow,.wallb,.wacts',
  revealable: 'main article,main .wpan,main section.module,main h2.lesson',
  reveal: (el) => {
    openList(el);
    const a = textOf(el);
    if (SP.on && a && a !== SP.cur) {
      showText(a, false, false);
      hold();
    }
  },
  settings: SET,
  contents: CP,
  busy: () => !byId('moremenu').hidden,
});
// the word lists are drawn when the find bar opens (a closed list is drawn only when it opens): their words are found too
document.addEventListener('focusin', (e) => {
  if (!e.target.closest || !e.target.closest('[role=search]') || !window.WM) return;
  document.querySelectorAll('main .wpan').forEach((p) => {
    WM.open_(p);
    const k = p.dataset.kind,
      l = k && byId('wall-' + k + '-l');
    if (l && !l.children.length) WM.draw(k);
  });
});

// ---- Print… (yazdirma-modulu): ⋯ More and ⌘ P open its window: the range (This Text / All Texts; until the reader chooses it follows
// View), the word lists, the sticky notes and the AI's answers are the module's rows; orientation and paper size are this page's block; then the browser's print window (Save as PDF is there)
PRN = PagePrint.create({
  key: 'reading-page',
  page: WEBF ? PAGE : undefined,
  settings: SET,
  scope: 'main',
  range:
    TEXTS.length > 1
      ? {
          tip: () =>
            T(
              'Decides whether the print holds only the text you are reading, with its headings, or the whole file; until you choose it follows View, then your choice stays for this file and also applies to ⌘ P.'
            ),
          default: () => (SP.on ? 'this' : 'all'),
          names: { this: 'This Text', all: 'All Texts', some: 'Selected Texts…' },
          sections: printSections,
          current: () => (SP.on ? SP.cur : textAt())?.id,
          with: 'main>.muted',
        }
      : null,
}); // the light theme for print and its edit come from the theme row
// the range chosen before it was the module's: carried over once
{
  const w = store.get(FK('pdfwhat'));
  if (w) {
    if (w === 'this' || w === 'all') PRN.setRange(w);
    if (store.get(PRN.rangeKey) === w || (w !== 'this' && w !== 'all')) store.remove(FK('pdfwhat'));
  }
} // the old one goes only when the new one is kept
{
  const b = byId('brprint');
  PRN.slot((el) => {
    b.hidden = false;
    el.appendChild(b);
  });
} // it stays in the closed print window, where preparePrint reads it
// the word lists are parts of Print…'s one "Include in print" list (the word meanings module's printWith)
if (WORDS && WORDS.items) WM.printWith(PRN);
PRN.on('before', () => {
  preparePrint();
  const f = [...document.querySelectorAll('main>p.muted:not(#src-top)')].pop();
  if (f) f.parentElement.append(f);
}).on('after', clearRows); // the source line stays last, under the notes and the AI's answers
// after the range is taken: the rows built for print move the text at the reading line
byId('mPrint').addEventListener('click', () => PRN.open());

// ---- Ask AI (yapay-zeka-koprusu-modulu): a place is the paragraph (in the language marked) with the same paragraph in the other
// languages; the record's extra fields name the text language and the paragraph key (bilingual-reader skill)
function aiPar(x) {
  const el = x && x.el && (x.el.nodeType === 1 ? x.el : x.el.parentElement);
  return el && el.closest('main .ilc,main .v [data-p]');
}
function aiLang(x) {
  return blockOf(aiPar(x))?.v || '';
}
function aiPlace(x) {
  const p = aiPar(x);
  if (!p) return null;
  const a = p.closest('article'),
    k = flagKey(p),
    l = aiLang(x),
    pk = blockOf(p)?.p;
  const others = a
    ? [...a.querySelectorAll(':scope>.v')]
        .filter((v) => v.dataset.v !== l)
        .map((v) => [v.dataset.v, v.querySelector('[data-p="' + pk + '"]')])
        .filter((y) => y[1])
    : [];
  return {
    place: a ? titleOf(a) : '',
    anchor: a ? a.id : '',
    context: cleanText(wmEl(wmKey(p)) || p),
    context_label: T('the paragraph'),
    extra: { text_language: l, reader_level: levelOf(l) || null, paragraph: k || '' },
    sections: others.map(([v, e]) => ({
      label: T('Translation ({l})', { l: langName(v) }),
      text: cleanText(e),
      fence: true,
    })),
  };
}
// the reader's level in a language (Settings > Languages > Your language level); '' while it is not set
function levelOf(l) {
  return LANGS.includes(l) ? SET.get('level.' + l) : '';
}
// Ready questions for a language learner, the default question and what the AI is told about this page (ai_questions.json, en, tr, de). Every question is offered at every place,
// always in the same order (understand, see how it is built, the words around it, examples, a text, one's own sentence), and marked as recommended where it suits; it has a text for each
// kind of place (word, sentence, paragraph; a phrase counts as a word) with the language and the reader's level filled in,
// and one for any place (Settings, a place without a language): what the reader changes there is kept for every file, so it names no language
const AIQ = __AIQ__,
  aiKind = (x) => (x && x.kind === 'phrase' ? 'word' : (x && x.kind) || '');
function aiText(t, x, l) {
  const g = aiLang(x),
    v = (g && t[aiKind(x)]) || t.any,
    n = levelOf(g);
  return (v[l] || v.en).replace(' ({level})', () => (n ? ' (' + n + ')' : '')).replace(/\{lang\}/g, () => langName(g));
}
function aiAbout(l) {
  const A = AIQ.page,
    s = (k) => A[k][l] || A[k].en,
    v = LANGS.filter(levelOf)
      .map((c) => langName(c) + ' ' + levelOf(c))
      .join(', ');
  return [s('about'), v ? s('levels').replace('{levels}', () => v) : s('noLevel'), s('translation')];
}
function svcName() {
  return AI ? AI.service().name : 'ChatGPT';
}
AI = AiBridge.create({
  tool: 'bilingual-reader',
  key: 'reading-page.ai',
  settings: SET,
  print: PRN,
  questions: AIQ.questions.map((q) => ({
    id: q.id,
    name: q.name,
    text: (x, l) => aiText(q.text, x, l),
    suits: q.suits,
    chatOnly: q.chatOnly,
  })),
  styles: ['brief', 'detail', 'example'],
  prompts: {
    en: {
      def: (x, l) => {
        const v = AIQ.default[aiKind(x)] || AIQ.default.sentence;
        return v[l] || v.en;
      },
    },
  },
  preambleExtra: aiAbout,
  chatExtra: (l) => aiAbout(l).join(' '),
  onAnswers: () => {
    if (window.moreSync) moreSync();
  },
  // the folder window says what this page keeps there (the module's title stays general)
  folder: {
    description: () =>
      T(
        'Your questions to the AI, its answers and your notes are kept here, each in its own sub-folder (ai, output, notes).'
      ),
  },
  root: () => document.querySelector('main'),
  lang: () => UIL,
  subfolders: ['notes'],
  current: () => {
    const an = topAnchor();
    return an && an.el;
  },
  placeOf: aiPlace,
  beforeOpen: () => PC.panels.closeOthers(null),
  topInset: () => Math.max(0, document.querySelector('header').getBoundingClientRect().bottom),
  // one row near the marked text: → Sticky Note and → Scratchpad (notlar-modulu, each with its switch in Settings > General) and ✦ Ask AI
  barExtras: () => (NOTES ? NOTES.barExtras() : []),
  showAnswer: (anchor, doc, title) => {
    CP.addView({
      id: 'ai-answer',
      title: () => T('AI Answers') + ' · ' + (title || anchor),
      render: (el) => {
        el.innerHTML = '<iframe class="aians-frame" sandbox="allow-scripts allow-popups"></iframe>';
        const f = el.querySelector('iframe');
        f.title = T('AI Answers');
        f.srcdoc = doc;
      },
    });
    CP.show('ai-answer');
  },
  goTo: (anchor) => {
    const a = document.getElementById(anchor);
    if (!a) return;
    if (SP.on && TEXTS.includes(a)) showText(a, true, true);
    else a.scrollIntoView({ block: 'start' });
  },
});
SET.tab({
  id: 'ai',
  label: { en: 'AI', tr: 'YZ', de: 'KI' },
  render: (el) => AI.settings(el),
  info: () => AI.info().map((x) => [x.title, x.text]),
});
SET.row({ key: 'aiLanguage', type: 'custom', tab: 'languages', render: (el) => AI.languageSetting(el) });
// one row for each language of this file; the value belongs to the language, not to the file. Reset All Settings… clears the levels of the languages
// this file does not have too (resetKeysAll), as it does with the voices
RESETKEYS.push(/^reading-page[.]level[.]/);
SET.group({
  id: 'languages:level',
  tab: 'languages',
  title: 'Your language level',
  note: 'The AI writes its answers at this level. A level belongs to the language: it applies to every reading file in this browser that has this language.',
});
LANGS.forEach((l) =>
  SET.row({
    key: 'level.' + l,
    id: 'level-' + l,
    group: 'languages:level',
    type: 'select',
    default: '',
    options: [['', 'Not set'], ...['A1', 'A2', 'B1', 'B2', 'C1'].map((x) => [x, x])],
    label: () => langName(l),
    tip: () =>
      T(
        'Tells the AI how difficult the {l} in its answers may be; while it is not set, the AI does not know your level',
        { l: langName(l) }
      ),
  })
);
byId('mAsk').addEventListener('click', () => AI.ask('save'));
byId('mSend').addEventListener('click', () => AI.ask('send'));
byId('mCopyAi').addEventListener('click', () => AI.ask('copy'));
byId('mAnswers').addEventListener('click', () => CP.show('answers'));
moreBtn.addEventListener('pointerdown', () => AI.capture()); // the marked text, before the menu's click may take it away

// ---- sticky notes and the Scratchpad (notlar-modulu): their buttons near the marked text are in the AI bridge's row (above); the
// notes file goes into the folder chosen in Settings > AI (notes/<title>_my notes.md)
NOTES = PageNotes.create({
  key: 'reading-page',
  page: WEBF ? PAGE : undefined,
  scope: 'main',
  title: document.title,
  settings: SET,
  contents: CP,
  print: PRN,
  ai: AI,
  selectionButton: false,
  skip: '.tabs,.tabs2,.pager,.readrow,.wall',
  reveal: (el) => {
    const a = textOf(el);
    if (SP.on && a && a !== SP.cur) showText(a, false, false);
  },
});
SCR = PageScratch.create({
  key: 'reading-page',
  page: WEBF ? PAGE : undefined,
  title: document.title,
  settings: SET,
  contents: CP,
  ai: AI,
});
byId('mScratch').addEventListener('click', () => SCR.open());

// ---- the timer (zamanlayici-modulu): Countdown, Stopwatch and Pomodoro (Exam divides its time among tasks, a reading file has none); its chip left of 🔍 while it runs, Timer in ⋯ More
{
  const mb = document.createElement('button');
  mb.type = 'button';
  mb.id = 'mTimer';
  mb.setAttribute('role', 'menuitem');
  byId('empty').before(mb);
  TMR = PageTimer.create({
    key: 'reading-page',
    page: WEBF ? PAGE : undefined,
    settings: SET,
    modes: ['down', 'up', 'pomo'],
    mountChip: (c) => byId('findbtn').before(c),
    menuItem: (it) => {
      const s = () => {
        mb.textContent = it.label();
        mb.title = it.title();
      };
      s();
      mb.addEventListener('click', () => it.run());
      RELANG.push(s);
      mb.sync = s;
    },
    returnFocus: '#morebtn',
  });
}
// the ⋯ entries that change: the AI service's name, the timer's state, the answers' number
window.moreSync = () => {
  byId('mSend').textContent = T('Ask {name}…', { name: svcName() });
  byId('mSend').title = T(
    'Puts your question, the place and the marked text into the input field of {name}; you send it ({k})',
    { name: svcName(), k: PC.keys.shown('reader.send') }
  );
  byId('mAsk').title = T(
    'Saves the marked text (or the paragraph being read) with your question for the AI: ai-question.md in the chosen folder and the clipboard ({k})',
    { k: PC.keys.shown('reader.ask') }
  );
  if (WC) byId('mCards').textContent = WC.label();
  byId('mCopyAi').title = T(
    'Copies the marked text (or the paragraph being read) with its place, for pasting into any chat'
  );
  const n = AI.answers ? AI.answers().length : 0;
  byId('mAnswers').textContent = T('AI Answers') + (n ? ' (' + n + ')' : '');
  const tb = byId('mTimer');
  if (tb && tb.sync) tb.sync();
};

textKeys();
setKey('a', () => AI.ask('save'), 'ask', 'Ask AI…');
setKey(
  'g',
  () => AI.ask('send'),
  'send',
  () => T('Ask {name}…', { name: svcName() })
);
// the ⋯ entries that change are written at once and again in a new display language (not only when the menu opens)
moreSync();
RELANG.push(() => moreSync());
onScroll();
