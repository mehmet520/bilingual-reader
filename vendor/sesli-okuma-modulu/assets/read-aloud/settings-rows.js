// settings-rows.js - the tab Audio

const tab = cfg.settingsTab || 'audio',
  L = (s) => () => mt(s);
const settingsOpen = () => {
  if (!SP) return;
  if (SP.isOpen()) SP.close();
  else SP.open(tab);
};
if (SP && SP.row) {
  const sw = (key, group, label, t, o) =>
    SP.row(
      Object.assign({ key, group: 'audio:' + group, type: 'switch', default: DEF[key], label: L(label), tip: L(t) }, o)
    );
  SP.tab({
    id: tab,
    label: L('Audio'),
    // Reset All Settings…: the keys go, and what this page holds of them too (the page is not loaded again)
    resetKeys: ['read-aloud.voices', 'read-aloud.broken', (cfg.key || 'read-aloud') + '@' + page + '.recordedVoice'],
    onReset: () => {
      CHOICE = {};
      BROKEN = {};
      RECCHOICE = {};
      FAILS = {};
      S.skip.clear();
      voicesDraw();
      ui();
    },
    info: () => [
      [
        mt('Voice and speed'),
        mt(
          'Kept for each language, for every page opened in this browser. An online voice sends the text it reads to its service.'
        ),
      ],
    ],
  });
  ['on', 'voice', 'order', 'gap', 'repeat', 'sleep'].forEach((g) => SP.group({ id: 'audio:' + g, tab, note: false }));
  if (cfg.click !== 'none')
    sw(
      'readAloud',
      'on',
      'Read on a click',
      cfg.click === 'always'
        ? 'A click on a sentence reads it aloud; off: reading starts only with the button or the key'
        : 'While the player is open, a click on a sentence goes on from there; off: a click does nothing'
    );
  sw(
    'wordMark',
    'on',
    'Mark the word',
    'Marks the word being read inside its sentence, where the voice tells its place'
  );
  SP.row({
    key: 'raVoice',
    group: 'audio:voice',
    type: 'custom',
    render: (e) => {
      voiceBox = e;
      voicesDraw();
    },
  });
  sw(
    'continuous',
    'order',
    'Continuous reading',
    'Reads on to the end of the text; off: a click reads only that sentence or paragraph'
  );
  if (cfg.pair)
    sw(
      'bothLanguages',
      'order',
      'Both languages',
      'Reads each sentence in the language where reading started, then in the other one',
      { showIf: () => !cfg.paired || !!cfg.paired() }
    );
  if (cfg.stopAtSection)
    sw(
      'toDocumentEnd',
      'order',
      'Read to the end of the document',
      'Reads on into the next sections; off: stops at the end of the section shown',
      { showIf: () => !!cfg.stopAtSection() }
    );
  sw('pause', 'gap', 'Pause between sentences', 'Adds silence after each sentence, also between repeats');
  SP.row({
    key: 'pauseLength',
    group: 'audio:gap',
    type: 'number',
    min: 0.3,
    max: 60,
    step: 0.1,
    default: DEF.pauseLength,
    unit: 's',
    label: L('Pause length'),
    showIf: (g) => g('pause'),
    tip: L('Leaves time to repeat or think after each sentence'),
  });
  sw('repeat', 'repeat', 'Repeat', 'Reads the same again before it goes on');
  SP.row({
    key: 'repeatTimes',
    group: 'audio:repeat',
    type: 'number',
    min: 1,
    max: 99,
    step: 1,
    default: DEF.repeatTimes,
    unit: '×',
    label: L('Extra times'),
    showIf: (g) => g('repeat'),
    tip: L('Sets how often it is read again (1: read twice)'),
  });
  SP.row({
    key: 'repeatWhat',
    group: 'audio:repeat',
    type: 'segmented',
    wrap: true,
    default: DEF.repeatWhat,
    label: L('What is repeated'),
    showIf: (g) => g('repeat'),
    tip: L('Decides what is read again before reading goes on'),
    options: () => [
      ['each', mt('Sentence'), mt('Reads each sentence again')],
      ['block', mt('Paragraph'), mt('Reads each paragraph again')],
      ['whole', mt('Start to End'), mt('Reads everything again from where you started')],
    ],
  });
  SP.row({
    key: 'raSleep',
    group: 'audio:sleep',
    type: 'custom',
    render: (e) => {
      sleepBox = e;
      sleepDraw();
    },
  });
  SP.on('bothLanguages', (v) => {
    const s = S.src;
    if (!v && s && s.alt) {
      s.alt = 0;
      s.P = null;
    }
  });
  SP.on('continuous', (v) => {
    if (v && S.src) S.src.lim = null;
  });
  SP.on('wordMark', (v) => {
    if (!v && HL) HL['ra-word'].clear();
  });
  ['repeat', 'repeatTimes'].forEach((k) => SP.on(k, () => ui()));
}
