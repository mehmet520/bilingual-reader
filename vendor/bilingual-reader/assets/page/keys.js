// Keys: what is open and takes Esc first (anyOpen), and the list in Keyboard Shortcuts (keyGroups). A single key is registered in the file of its topic (setKey,
// settings.js), as 'reader.<name>' in the page core's registry; the shared modules bring their own. Uses: reading-view.js.

// The keys of this page: + / - text size, F wrong translation flag, A / G Ask AI. From the modules: a language's letter (T, D, E, I Spanish, L Dutch, B Arabic) or its
// number (1-9, menu order) makes it the main language, ⇧ + it the second one, V the layout (two-languages.js); N/P next/previous text, H the toolbar
// (reading-view.js); R read aloud, X the other language, < > speed, and while reading Space, ← →, ↑ ↓, Esc (read-aloud.js); / Find, ? Keyboard Shortcuts,
// "," Settings, C Contents, S / ⇧ S sticky note / Scratchpad, Z / ⇧ Z the timer.
// something open takes Esc first (ui-template.md 10.8): a panel, the menu, a dialog, a popover, the find bar
function anyOpen() {
  const q = (s) => {
    try {
      return !!document.querySelector(s);
    } catch (e) {
      return false;
    }
  };
  return (
    SET.isOpen() ||
    (!!CP && CP.state() === 'peek') ||
    (!!FIND && FIND.isOpen()) ||
    (!!PRN && PRN.isOpen()) ||
    q('[role=menu]:not([hidden])') ||
    q('dialog[open]') ||
    q('.ptm-panel:not([hidden])') ||
    q('[popover]:popover-open')
  );
}
const ALTK = PC.MAC ? '⌥-' : 'Alt+';

// ÖNERİ-252: Keyboard Shortcuts (⋯ More, ?; a view of the Contents panel), drawn by the settings module (SET.shortcutsList) with this page's order and explanations, only the keys that work in this
// file. The single keys come from the page core's registry (a key changed or turned off follows; with Single-key shortcuts off the list
// says so); the keys of the player and the shared modules' panels follow. A short "How this page works" for what cannot be guessed.
function keyGroups() {
  const two = LANGS.length > 1,
    many = TEXTS.length > 1,
    W = (k) => ({ key: k }),
    G = [];
  const ids = (p) => LANGS.map((l) => 'languages.' + p + '.' + l),
    digits = LANGS.slice(0, 9).map((l, i) => 'languages.main' + (i + 1)),
    n = LANGS.length;
  if (two)
    G.push({
      title: T('Languages'),
      rows: [
        [T('Main language'), [...ids('main'), ...digits], T('shows that language in the left column of all texts')],
        [
          T('Second language'),
          [...ids('second'), ...(PC.keys.shown('languages.main1') ? [W('⇧ 1' + (n > 1 ? ' – ' + n : ''))] : [])],
          T('shows that language next to or under all texts'),
        ],
        [T('Layout'), 'languages.layout', T('side by side, under each paragraph, under each sentence in turn')],
      ],
    });
  G.push({
    title: T('Reading'),
    rows: [
      ...(many
        ? [
            [T('Next / Previous Text'), ['next', 'previous'], T('goes to the next or previous text')],
            [T('Single Page'), [W('←'), W('→')], T('previous or next text while not reading aloud')],
          ]
        : []),
      [T('Find'), 'find', T('opens the search bar; Enter and ⇧ Enter go to the next and previous match')],
      [T('Text size'), ['reader.bigger', 'reader.smaller'], T('larger or smaller text')],
      [T('Speed'), ['readAloud.slower', 'readAloud.faster'], T('slower or faster reading aloud')],
      ...(WORDS && WORDS.items
        ? [
            [
              T('Word box'),
              [W(T('double-click'))],
              T('the meaning of a word and Add to Word Cards') +
                (wShow() === 'hover'
                  ? '; ' + T('rest the pointer on a word with a dotted underline')
                  : wShow() === 'alt'
                    ? '; ' + T('⌥ + point at a word with a dotted underline')
                    : ''),
            ],
          ]
        : []),
      [T('Contents'), 'contents', T('shows or hides the list of texts')],
      [T('Always show toolbar'), 'toolbar', T('keeps the toolbar in sight while you scroll down, or lets it go')],
      [
        T('Flag'),
        'corrections.flag',
        T(
          'flags the marked text, or the paragraph at the reading line: as wrong, or with a reason of its own, such as Look at it later'
        ),
      ],
      [T('Keyboard Shortcuts'), 'shortcutList', T('opens this list')],
    ],
  });
  G.push({
    title: T('Read aloud'),
    rows: [
      [
        T('Read aloud'),
        'readAloud',
        T('starts at the sentence on the screen, pauses and goes on; with text selected, the selection'),
      ],
      [T('Read from here'), [W(ALTK + T('click'))], T('reads from the clicked sentence to the end')],
      [T('Play / Pause'), [W(T('Space bar'))], T('while reading; otherwise the page scrolls')],
      [T('Sentence'), [W('←'), W('→')], T('previous or next sentence while reading')],
      [T('Paragraph'), [W('↑'), W('↓')], T('previous or next paragraph while playing')],
      ...(two ? [[T('Other column'), 'readAloud.other', T('goes on reading in the other language')]] : []),
      [T('Stop'), [W('Esc')], T('stops reading and closes the player (first closes an open panel)')],
    ],
  });
  return G;
}
