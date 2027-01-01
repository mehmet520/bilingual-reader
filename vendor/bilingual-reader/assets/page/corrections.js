// Corrections: a wrong sentence or translation corrected in place or flagged (TC, the corrections module metin-duzeltme-modulu): what this page tells it about
// its texts. Where the corrections go: corrections-sent.js; the records of earlier versions: corrections-former.js. Uses: two-languages.js (TL), copies.js
// (ORIG). startCorrections() is called by modules.js.

// A paragraph by its name "<text>:<number>", as Ask AI, the app and the checks write it
function flagKey(el) {
  const x = el && TL.textOf(el);
  return x ? x.section + ':' + x.key : null;
}
// the paragraph as the file has it, without what the page did to it; lang: default the source
const ownPara = (k, lang) => {
  const i = k.lastIndexOf(':');
  return ORIG.querySelector(
    `[id="${CSS.escape(k.slice(0, i))}"]>.v[data-v="${lang || LANGS[0]}"] [data-p="${CSS.escape(k.slice(i + 1))}"]`
  );
};
// What a flag hangs on: the paragraph in all languages (FNV-1a): translated again it is another one, and the flag is done. Without the term glosses.
// Bilingual Reader works out the same number from the file (its reading_stamps.py)
// langs: only these languages (the page may have got one more since the flag was set)
function flagHash(k, langs) {
  const i = k.lastIndexOf(':'),
    a = ORIG.querySelector(`[id="${CSS.escape(k.slice(0, i))}"]`);
  if (!a) return '';
  let h = 0x811c9dc5;
  const t = [...a.querySelectorAll(':scope>.v')]
    .filter((v) => !langs || langs.includes(v.dataset.v))
    .map((v) => {
      const e = v.querySelector(`[data-p="${CSS.escape(k.slice(i + 1))}"]`);
      if (!e) return '';
      const c = e.cloneNode(true);
      c.querySelectorAll('.gl').forEach((g) => g.remove());
      return v.dataset.v + ':' + c.textContent.replace(/\s+/g, ' ').trim();
    })
    .join('\n');
  for (let n = 0; n < t.length; n++) {
    h ^= t.charCodeAt(n);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}
const BUILT = (() => {
  try {
    return JSON.parse(byId('buildinfo').textContent) || {};
  } catch (e) {
    return {};
  }
})();
// The paragraph's stamp, or the one a flag has (was) while it says the same: of today, or with the languages of a file this one was made from: another language beside them
// does not answer the flag
function flagStamp(k, was) {
  const now = flagHash(k);
  const before = Array.isArray(BUILT.previous) ? BUILT.previous : [];
  return was && was !== now && before.some((x) => x && Array.isArray(x.langs) && flagHash(k, x.langs) === was)
    ? was
    : now;
}
// the name of a place: its text's title, with the language when it is a translation
const placeName = (el) => {
  const x = TL.textOf(el);
  return x ? titleOf(x.text) + (x.lang === LANGS[0] ? '' : ' · ' + langName(x.lang)) : '';
};

// the buttons under the word lists are on with any change; a change of the word lists turns on those of Corrections
function drawWordLists() {
  const on = canApply();
  document.querySelectorAll('.wallapp').forEach((b) => (b.disabled = !on));
}
function drawApply() {
  drawWordLists();
  if (TC) TC.draw();
}
function startCorrections() {
  const inFile = isRecord(BUILT.corrections) || Array.isArray(BUILT.flags) || !!BUILT.edits;
  TC = PageCorrections.create({
    key: 'reading-page',
    page: WEBF ? PAGE : undefined,
    scope: '#main',
    units: 'article>.v [data-p]',
    unitAt: (e) => {
      const x = TL.textOf(e);
      return x && LANGS.includes(x.lang) ? x.unit : null; // a video's own subtitles are not translated
    },
    keyOf: (e) => {
      const x = TL.textOf(e);
      return x && LANGS.includes(x.lang) ? x.section + ':' + x.key : null;
    },
    langOf: (e) => TL.textOf(e)?.lang || '',
    nameOf: placeName,
    original: (e) => {
      const x = TL.textOf(e);
      return x && ownPara(x.section + ':' + x.key, x.lang);
    },
    stamp: (e, was) => flagStamp(flagKey(e), was),
    // sentences: the two-languages module's, wherever they stand (under each sentence those of the translation stand in the source's paragraph)
    parts: true,
    sentenceClass: 's',
    sentences: (e, make) => {
      const L = TL.cuts(e, make);
      // a line under a sentence is no text for CorrectionText
      return (L.length ? L : TL.parts(e)).map((s) => ({ el: s, text: PC.plainText(s, { skip: '.gl, .tc-mark' }) }));
    },
    standsIn: (e) => TL.parts(e),
    rewrite: (e, fn) => TL.refresh(e, fn),
    onChange: () => {
      markWords();
      RA.refresh();
    },
    onUpdate: drawWordLists,
    reasons: WHY.map(([id, label]) => ({ id, label: () => T(label) })),
    modes: true,
    onMode: (m) => {
      if (m) TL.sentences(true);
    },
    current: () => {
      const at = PC.places.atLine()?.el;
      return (at && TL.textOf(at)?.unit) || null; // F flags the paragraph at the reading line
    },
    hint: () =>
      T(
        'Correct a sentence or its translation, or flag it as wrong. Everything waits here until Bilingual Reader makes the file again: changed sentences are translated and voiced again, flagged paragraphs translated anew.'
      ),
    send: [
      {
        id: 'apply',
        label: () => T('Apply in Bilingual Reader'),
        title: () =>
          T(
            'Opens Bilingual Reader on this Mac with the corrections and flags; it makes a new reading file. Needs the app on this Mac'
          ),
        when: canApply,
        run: applyInApp,
      },
      {
        id: 'save',
        label: () => T('Save Copy with Corrections…'),
        title: () =>
          T(
            'Saves a copy of this file with the corrections and flags inside; open it in Bilingual Reader on any Mac to apply them'
          ),
        when: () => sent().any > 0,
        run: saveCorrected,
      },
      'copy',
    ],
    text: correctionsText,
    listExtra: correctionsExtra,
    built: BUILT.made,
    came: inFile,
    copy: {
      get label() {
        return T('Save Copy with Corrections…'); // in the display language of the moment
      },
      run: saveCorrected,
    },
    settings: SET,
    contents: CP,
    doc: DATA, // saving.js
    contentsRow: false, // ⋯ More opens the view
    print: PRN,
    reveal: openText,
  });
  // taken over once: what earlier versions kept in this browser, else what a copy carries inside
  const old = oldCorrections();
  if (!TC.stored() && !old && inFile)
    TC.take(
      isRecord(BUILT.corrections) ? BUILT.corrections : fromLists(BUILT.flags, BUILT.flagWords, null, BUILT.edits)
    );
  else if (old && TC.take(fromLists(old.flags, null, old.hashes, old.edits))) old.took();
  drawWordLists();
}
// below the list: what flags many at once, the second engine, and what it corrected when the file was made
function correctionsExtra(el) {
  const row = document.createElement('div');
  row.className = 'lv';
  const B = (id, label, tip, run, off) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.id = id;
    b.textContent = T(label);
    b.title = T(tip);
    b.disabled = !!off;
    b.addEventListener('click', run);
    row.append(b);
  };
  const sources = (arts) => arts.flatMap((a) => (a ? TL.units(a, LANGS[0]) : []));
  B('flagtext', 'Flag This Text', 'Flags every paragraph of the text on screen', () =>
    TC.flagAll(sources([textNow()]))
  );
  B('flagall', 'Flag All', 'Flags every paragraph of the document', () => TC.flagAll(sources([...TEXTS])));
  B(
    'checkapp',
    'Check in Bilingual Reader',
    'Opens Bilingual Reader on this Mac: a second engine checks the flagged paragraphs (nothing flagged: the whole file) and what it reports is translated again',
    checkInApp,
    !ONDISK
  );
  const box = document.createElement('div');
  box.className = 'sv';
  box.append(row);
  if (CK) box.append(CKBOX);
  el.append(box);
}
