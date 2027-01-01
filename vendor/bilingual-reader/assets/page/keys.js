// Keys: what is open and takes Esc first (anyOpen), and the list in Keyboard Shortcuts (keyGroups). Every single key comes from a shared module, under a name of its own in the page
// core's registry (arayuz-tasarimi, references/ui-template.md 10.13 has the list). Uses: reading-view.js.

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

// Keyboard Shortcuts (⋯ More, ?; a view of the Contents panel), drawn by the settings module (SET.shortcutsList) with this page's order and explanations, only the keys that work in this
// file. A name stands for the key as it is now (a key changed or turned off follows; with Single-key shortcuts off the list says so); what the modules list besides follows at the end
function keyGroups() {
  const all = [...LANGS, ...Object.keys(EXTRA_VERSIONS)].slice(0, 9),
    many = TEXTS.length > 1,
    W = (k) => ({ key: k }),
    G = [];
  if (all.length > 1)
    G.push({
      title: T('Languages'),
      rows: [
        [
          T('Main language'),
          all.map((l, i) => 'languages.main' + (i + 1)),
          T('shows that language in the left column of all texts') +
            ': ' +
            all.map((l, i) => i + 1 + '\u00a0' + (EXTRA_VERSIONS[l] || langName(l))).join(' · '),
        ],
        [T('Second language'), 'languages.second', T('shows that language next to or under all texts')],
        [T('Layout'), 'languages.layout', T('side by side, under each paragraph, under each sentence in turn')],
      ],
    });
  G.push({
    title: T('Reading'),
    rows: [
      ...(many ? [[T('Next / Previous Text'), ['next', 'previous'], T('goes to the next or previous text')]] : []),
      ...(many && RV.view() === 'single'
        ? [[T('Single Page'), [W('←'), W('→')], T('previous or next text while not reading aloud')]]
        : []),
      [T('Find'), 'find', T('opens the search bar; Enter and ⇧ Enter go to the next and previous match')],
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
      [T('Read from here'), 'readAloud.fromHere', T('reads from the clicked sentence to the end')],
      [T('Play / Pause'), 'readAloud.space', T('while reading; otherwise the page scrolls')],
      [T('Sentence'), 'readAloud.sentence', T('previous or next sentence while reading')],
      [T('Paragraph'), 'readAloud.paragraph', T('previous or next paragraph while playing')],
      [T('Speed'), ['readAloud.slower', 'readAloud.faster'], T('slower or faster, while the player is open')],
      [T('Stop'), [W('Esc')], T('stops reading and closes the player (first closes an open panel)')],
    ],
  });
  G.push({
    title: T('Flags and Notes'),
    rows: [
      [
        T('Flag'),
        'corrections.flag',
        T(
          'flags the marked text, or the paragraph at the reading line: as wrong, or with a reason of its own, such as Look at it later'
        ),
      ],
      [T('Sticky Note'), 'stickyNote', T('keeps a note at the marked text, or at the line under the pointer')],
      [T('Scratchpad'), 'scratchpad', T('opens it; marked text goes in with its place')],
    ],
  });
  G.push({
    title: T('AI'),
    rows: [
      [T('Ask AI…'), 'ai.ask', T('opens the window for a question about the marked text, or the paragraph being read')],
      [
        T('Send to {name}', { name: svcName() }),
        'ai.send',
        T('hands the marked text, or the paragraph being read, to the AI service; you press Enter there'),
      ],
      [T('Save for the AI'), 'ai.save', T('saves the place at once, without the window')],
    ],
  });
  return G;
}
