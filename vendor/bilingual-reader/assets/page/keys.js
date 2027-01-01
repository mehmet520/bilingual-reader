// Keys: the keys that are no single keys (the listener here), what Esc closes first (anyOpen) and the list in Keyboard Shortcuts (keyGroups). A single key is
// registered in the file of its topic (setKey, settings.js), as 'reader.<name>' in the page core's registry.
// Uses: two-languages.js (langKey, KEYS), single-page.js, read-aloud.js, read-player.js (ttsKey).

// Shortcuts (ÖNERİ-254): a language's letter (T, D, E, I Spanish, L Dutch, B Arabic) or its number (1-9, menu order) makes it the main
// language of all texts; ⇧ + the letter or number makes it the second language (on if it was off). Choosing the other column's
// language swaps the two. Every change is said in a note. V the layout of the second language (side by side → under each paragraph →
// under each sentence), N/P next/previous text, R read aloud from the reading line (with text selected: the selection), F wrong
// translation flag, X the other column, H the toolbar, + / - text size, < > speech speed (ÖNERİ-304), A / G Ask AI. They are names in
// the page core's registry (setKey, in the file of their topic); the shared modules bring / Find, ? Keyboard Shortcuts, "," Settings,
// C Contents, S / ⇧ S sticky note / Scratchpad, Z / ⇧ Z the timer. Here only the keys that are not single keys of the registry: with
// reading on (playing or paused) space play/pause, ← → sentence; ↑ ↓ paragraph while playing (ttsKey); ← → in Single Page; ⇧ + a digit
// (its character depends on the keyboard layout: matched by the key's code); Esc stops reading when nothing else was open.
let escOpen = false;
addEventListener(
  'keydown',
  (e) => {
    if (e.key === 'Escape') escOpen = anyOpen();
  },
  true
);
document.addEventListener('keydown', (e) => {
  if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || e.isComposing) return;
  if (e.key === 'Escape') {
    if (!escOpen) userStop();
    return;
  }
  // a panel's or a window's own keys (the settings, contents and timer panels, a menu, a dialog, the note window) and text fields
  if (
    PC.editable(e.target) ||
    e.target.closest?.('.spm-panel,.cpm-panel,.ptm-panel,[role=menu],[role=dialog],dialog,[role=listbox]')
  )
    return;
  const k = e.key.toLowerCase();
  if (ttsKey(e, k)) return;
  if (SP.on && (k === 'arrowleft' || k === 'arrowright')) {
    e.preventDefault();
    goText(k === 'arrowright' ? 1 : -1);
    return;
  }
  const dig = e.shiftKey && /^Digit[1-9]$/.test(e.code || '') ? e.code.slice(5) : null;
  if (dig && LANGS.length > 1 && PC.keys.enabled() !== false) {
    const v = KEYS[dig];
    if (v && LANGS.includes(v)) {
      e.preventDefault();
      langKey(v, true);
    }
  }
});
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
    !byId('moremenu').hidden ||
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
  const ids = (p) => LANGS.map((l) => 'reader.' + p + '.' + l),
    digits = LANGS.map((l, i) => 'reader.lang' + (i + 1)),
    n = LANGS.length;
  if (two)
    G.push({
      title: T('Languages'),
      rows: [
        [T('Main language'), [...ids('lang'), ...digits], T('shows that language in the left column of all texts')],
        [
          T('Second language'),
          [...ids('side'), ...(PC.keys.shown('reader.lang1') ? [W('⇧ 1' + (n > 1 ? ' – ' + n : ''))] : [])],
          T('shows that language next to or under all texts'),
        ],
        [T('Layout'), 'reader.layout', T('side by side, under each paragraph, under each sentence in turn')],
      ],
    });
  G.push({
    title: T('Reading'),
    rows: [
      ...(many
        ? [
            [T('Next / Previous Text'), ['reader.next', 'reader.previous'], T('goes to the next or previous text')],
            [T('Single Page'), [W('←'), W('→')], T('previous or next text while not reading aloud')],
          ]
        : []),
      [T('Find'), 'find', T('opens the search bar; Enter and ⇧ Enter go to the next and previous match')],
      [T('Text size'), ['reader.bigger', 'reader.smaller'], T('larger or smaller text')],
      [T('Speed'), ['reader.slower', 'reader.faster'], T('slower or faster reading aloud')],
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
      [T('Always show toolbar'), 'reader.toolbar', T('shows or hides the toolbar')],
      [T('Flag Translation'), 'reader.flag', T('marks the paragraph at the reading line as badly translated')],
      [T('Keyboard Shortcuts'), 'shortcutList', T('opens this list')],
    ],
  });
  G.push({
    title: T('Read aloud'),
    rows: [
      [T('Read aloud'), 'reader.read', T('reads from the reading line to the end; with text selected, the selection')],
      [T('Read from here'), [W(ALTK + T('click'))], T('reads from the clicked sentence to the end')],
      [T('Play / Pause'), [W(T('Space bar'))], T('while reading; otherwise the page scrolls')],
      [T('Sentence'), [W('←'), W('→')], T('previous or next sentence while reading')],
      [T('Paragraph'), [W('↑'), W('↓')], T('previous or next paragraph while playing')],
      ...(two ? [[T('Other column'), 'reader.otherColumn', T('goes on reading in the other language')]] : []),
      [T('Stop'), [W('Esc')], T('stops reading (first closes an open panel)')],
    ],
  });
  return G;
}
