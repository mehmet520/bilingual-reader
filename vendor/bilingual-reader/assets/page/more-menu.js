// ⋯ More: the page core's menu (PC.menu) with the commands of this page. An entry is {id, group, label, title, key, run, hidden}; groups have a line between
// them. The timer adds its own (modules.js). Uses: the files and modules the commands belong to, when one is run.

const inUI = (s) => () => T(s); // a text in the display language at the moment the menu opens
const MORE = PC.menu('#morebtn', {
  id: 'moremenu',
  label: inUI('More'),
  title: inUI(
    "Opens Print, Corrections, Word Cards, the Scratchpad, Saving and Backup, Ask AI, the timer, Keyboard Shortcuts, How This Page Works and Clear This File's Browser Data"
  ),
  before: () => AI && AI.capture(), // the marked text, before the click may take it away
  items: [
    {
      id: 'print',
      group: 0,
      label: inUI('Print…'),
      title: inUI("Chooses what to print, then opens the browser's print window; Save as PDF is there"),
      shortcut: PC.combo('mod', 'P'),
      run: () => PRN.open(),
    },
    // the app on this Mac takes this file as its source (bilingual-reader://; the browser asks once); only for a file opened from disk
    {
      id: 'app',
      group: 0,
      label: inUI('Open in Bilingual Reader'),
      title: inUI(
        'Opens this reading file in Bilingual Reader to change its languages, engines or audio; needs the app on this Mac'
      ),
      hidden: location.protocol !== 'file:',
      run: () => {
        location.href = 'bilingual-reader://open?file=' + encodeURIComponent(PC.safeDecode(location.pathname));
      },
    },
    {
      id: 'no-audio',
      group: 0,
      label: inUI('Save Copy Without Audio…'),
      title: inUI(
        'Saves a copy of this file without the recorded audio (much smaller). The copy reads aloud with the voices of the device. On iPad: choose “Save to Files”.'
      ),
      hidden: !PRISTINE,
      run: saveWithoutAudio,
    },
    {
      id: 'corrections',
      group: 1,
      label: () => T('Corrections') + ' (' + TC.count() + ')',
      title: inUI(
        'Lists what you corrected or flagged in the text and its translations, and sends it to Bilingual Reader or an AI (F flags a paragraph)'
      ),
      run: () => CP.show('corrections'),
    },
    {
      id: 'cards',
      group: 1,
      label: () => (WC ? WC.label() : ''),
      title: inUI('Looks up words on the page and collects them for your word cards'),
      hidden: () => !WC,
      run: () => WC.open(),
    },
    {
      id: 'scratch',
      group: 1,
      label: inUI('Scratchpad'),
      title: inUI('Opens the Scratchpad: notes in tabs; marked text goes in with its place'),
      key: 'scratchpad',
      run: () => SCR.open(),
    },
    {
      id: 'files',
      group: 1,
      order: 1,
      label: () => saving().label(),
      title: () => saving().title(),
      run: () => saving().open(),
    },
    // items whose text was not collected (quizzes, discussions); only in a file that has some
    {
      id: 'empty',
      group: 1,
      order: 2,
      label: () => T(document.body.classList.contains('hide-empty') ? 'Show Empty Items' : 'Hide Empty Items'),
      title: inUI('Hides or shows items whose text was not collected, e.g. quizzes, exercises, discussions'),
      hidden: !document.querySelector('article.empty'),
      run: () => {
        const h = document.body.classList.toggle('hide-empty');
        document.querySelectorAll('article.empty').forEach((a) => a.classList.toggle('hidden', h));
      },
    },
    {
      id: 'ask',
      group: 2,
      label: inUI('Ask AI…'),
      title: () =>
        T(
          'Saves the marked text (or the paragraph being read) with your question for the AI: ai-question.md in the chosen folder and the clipboard ({k})',
          { k: PC.keys.shown('ai.ask') }
        ),
      key: 'ai.ask',
      run: () => AI.ask('save'),
    },
    {
      id: 'send',
      group: 2,
      label: () => T('Ask {name}…', { name: svcName() }),
      title: () =>
        T('Puts your question, the place and the marked text into the input field of {name}; you send it', {
          name: svcName(),
        }),
      run: () => AI.ask('send'),
    },
    {
      id: 'copy-ai',
      group: 2,
      label: inUI('Copy for the AI'),
      title: inUI('Copies the marked text (or the paragraph being read) with its place, for pasting into any chat'),
      run: () => AI.ask('copy'),
    },
    {
      id: 'answers',
      group: 2,
      label: () => T('AI Answers') + (AI && AI.answers && AI.answers().length ? ' (' + AI.answers().length + ')' : ''),
      title: inUI('Lists the questions the AI answered for this page; needs a folder chosen in Settings > AI'),
      run: () => CP.show('answers'),
    },
    {
      id: 'keys',
      group: 3,
      label: inUI('Keyboard Shortcuts'),
      title: inUI('Lists every key of this page and what it does (?)'),
      key: 'shortcutList',
      run: () => SET.showShortcuts(),
    },
    { id: 'how', group: 3, label: inUI('How This Page Works'), run: () => CP.show('how') },
    {
      id: 'clear',
      group: 4,
      label: inUI("Clear This File's Browser Data…"),
      title: inUI(
        'Removes everything this browser keeps for this reading file: settings for this file, palette choice, read marks, reading position, corrections and flags, word cards, list changes, sticky notes and the Scratchpad. The file itself does not change'
      ),
      run: () => SET.confirmClearPage(),
    },
  ],
});
