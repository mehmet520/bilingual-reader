// Corrections: a wrong sentence or translation corrected in place or flagged (TC, the corrections module metin-duzeltme-modulu): what this page tells it about
// its texts, where the corrections go (the app, a copy, the clipboard), and the records of earlier versions taken over once. Uses: two-languages.js (TL),
// sentences.js, copies.js (ORIG), words.js (the word lists' changes go along). startCorrections() is called by modules.js.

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
// What a flag hangs on: the paragraph in all languages (FNV-1a): translated again it is another one, and the flag is done. Without the term glosses
function flagHash(k) {
  const i = k.lastIndexOf(':'),
    a = ORIG.querySelector(`[id="${CSS.escape(k.slice(0, i))}"]`);
  if (!a) return '';
  let h = 0x811c9dc5;
  const t = [...a.querySelectorAll(':scope>.v')]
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
// the name of a place: its text's title, with the language when it is a translation
const placeName = (el) => {
  const x = TL.textOf(el);
  return x ? titleOf(x.text) + (x.lang === LANGS[0] ? '' : ' · ' + langName(x.lang)) : '';
};

// ---- what is sent: the same lists as ever (flags: keys, edits: the source's changed paragraphs), beside them what they cannot say
function sent() {
  // what the reader only wants to come back to is not wrong: it goes nowhere
  const all = TC ? TC.items().filter((x) => x.state === 'waiting' && !PageCorrections.isLater(x)) : [],
    // a translation the reader emptied is made again: the source's sentence has none else
    edits = all.filter((x) => x.kind === 'edit' && (x.new || x.lang === LANGS[0])),
    flags = all.filter((x) => !edits.includes(x)),
    at = (x) => flagKey(TC.placeOf(x.id)) || x.key,
    name = (x) => at(x) + (x.sentence == null ? '' : '.' + x.sentence),
    lists = wedPayload();
  const out = {
    flags: [...new Set(flags.map(name))],
    words: Object.fromEntries(
      flags.filter((x) => x.sentence != null).map((x) => [name(x), (x.quote || '').slice(0, 60)])
    ),
    edits: edits
      .filter((x) => x.lang === LANGS[0])
      .map((x) =>
        x.parts
          ? { k: at(x), old: x.parts.old, new: x.parts.new }
          : { k: at(x), old: [x.old], new: x.new ? [{ t: x.new, from: [0], changed: true }] : [] }
      ),
    translations: edits
      .filter((x) => x.lang !== LANGS[0])
      .map((x) => Object.assign({ k: at(x), lang: x.lang, old: x.old, new: x.new }, x.parts && { parts: x.parts })),
    notes: Object.fromEntries(
      flags.flatMap((x) => {
        const why = [whyText(x.reason), x.note, x.quote && x.sentence == null && '“' + x.quote + '”'].filter(Boolean);
        return why.length ? [[name(x), why.join('. ')]] : [];
      })
    ),
  };
  const more = {};
  if (out.translations.length) more.translations = out.translations;
  if (Object.keys(out.notes).length) more.notes = out.notes;
  if (lists) more.words = lists;
  out.any = all.length + wedCount();
  // the list alone as before; with something beside it an object that holds both (page_edits.load)
  out.payload = Object.keys(more).length ? Object.assign({ edits: out.edits }, more) : out.edits;
  out.changes = out.edits.length + out.translations.length + wedCount();
  return out;
}
// what is wrong with it: a translation's mistakes; in English for the engine that translates again
const WHY = [
  ['meaning', 'Wrong meaning'],
  ['unnatural', 'Sounds unnatural'],
  ['tone', 'Too formal or too casual'],
  ['typo', 'Typo'],
  ['other', 'Something else'],
];
const whyText = (id) => (WHY.find((w) => w[0] === id && id !== 'other') || [])[1] || '';
const ONDISK = location.protocol === 'file:';
function inApp(what, o) {
  location.href =
    'bilingual-reader://' +
    what +
    '?file=' +
    encodeURIComponent(PC.safeDecode(location.pathname)) +
    Object.entries(o)
      .map(([k, v]) => '&' + k + '=' + encodeURIComponent(v))
      .join('');
}
// Apply in Bilingual Reader (here and under the word lists): the changes and the flagged paragraphs in one job
function applyInApp() {
  const s = sent(),
    o = {};
  if (!s.any) return;
  if (s.changes || Object.keys(s.notes).length) o.edits = JSON.stringify(s.payload);
  if (s.flags.length) o.paras = s.flags.join(',');
  inApp(s.changes ? 'edit' : 'retranslate', o);
}
// the word lists ask while the page is still being made
function canApply() {
  return !!TC && ONDISK && sent().any > 0;
}
// a copy of this file with everything inside: for the app on another Mac, and for a page opened in another browser (records: with reason and note)
function correctedHtml() {
  const s = sent(),
    c = ORIG.cloneNode(true);
  let bi = c.querySelector('script#buildinfo');
  if (!bi) {
    bi = document.createElement('script');
    bi.type = 'application/json';
    bi.id = 'buildinfo';
    c.querySelector('body').appendChild(bi);
  }
  const d = Object.assign({}, BUILT);
  for (const k of ['flags', 'flagWords', 'edits', 'corrections']) delete d[k];
  if (s.flags.length) d.flags = s.flags;
  if (Object.keys(s.words).length) d.flagWords = s.words;
  if (s.changes || Object.keys(s.notes).length) d.edits = s.payload;
  if (TC.items().length) d.corrections = TC.records(); // with the places for later: the page opened from the copy has them, the app and version 1.2 read the lists above
  bi.textContent = JSON.stringify(d).replace(/<\//g, '<\\/');
  const dt = document.doctype;
  return (dt ? '<!doctype ' + dt.name + '>\n' : '') + c.outerHTML;
}
function saveCorrected() {
  const f =
    new URLSearchParams(location.search).get('f') || PC.safeDecode(location.pathname.split('/').pop()) || 'reader.html';
  saveCopy(f.replace(/\.html?$/i, '') + '-corrections.html', correctedHtml());
}
// Copy for the AI: each place in all its languages; the first line names the skill, "(source)" the original language: whichever agent the list is pasted
// into understands what to do
function correctionsText() {
  const out = [
    'Flagged translations and corrections — ' + document.title + ' (fix with the bilingual-reader skill)',
    'File: ' + PC.safeDecode(location.pathname + (new URLSearchParams(location.search).get('f') || '')),
    '',
  ];
  TC.items()
    .filter((x) => !PageCorrections.isLater(x))
    .forEach((x) => {
      const el = TC.placeOf(x.id),
        w = el && TL.textOf(el);
      if (!w) return;
      out.push(
        '## ' +
          titleOf(w.text) +
          ' · block ' +
          (+w.key + 1) +
          (x.sentence == null ? '' : ' · sentence ' + (x.sentence + 1))
      );
      LANGS.forEach((l) => {
        const e = ownPara(w.section + ':' + w.key, l);
        if (e) out.push(l.toUpperCase() + (l === LANGS[0] ? ' (source)' : '') + ': ' + cleanText(e));
      });
      if (x.kind === 'edit') out.push(x.lang.toUpperCase() + ' should be: ' + (x.new || '(deleted)'));
      else if (x.quote) out.push('Flagged (' + x.lang.toUpperCase() + '): ' + x.quote);
      const why = [WHY.find((y) => y[0] === x.reason)?.[1], x.note].filter(Boolean);
      if (why.length) out.push('Reader: ' + why.join('. ').replace(/\s*\n\s*/g, ' '));
      if (x.state !== 'waiting') out.push('(the text has changed since)');
      out.push('');
    });
  return out.join('\n');
}

// ---- the module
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
    stamp: (e) => flagHash(flagKey(e)),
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
    () => inApp('check', { keys: sent().flags.join(',') }),
    !ONDISK
  );
  const box = document.createElement('div');
  box.className = 'sv';
  box.append(row);
  if (CK) box.append(CKBOX);
  el.append(box);
}

// ---- the records of versions before 1.3 and of their copies: flags (["a0-0:2.1"]), their hashes ("hash|the sentence's first words") and the changed
// paragraphs ({"a0-0:2": {old: [sentences], new: [{t, from, changed}]}})
// They stay where they are: a page of such a version goes on with them in the same browser. What it adds later comes over too, what is removed here does not
// come back (PC.former)
const isRecord = (o) => !!o && typeof o === 'object' && !Array.isArray(o);
function oldCorrections() {
  const KEYS = ['flags', 'flagh', 'edits'],
    now = KEYS.map((k) => PC.former(FK(k), { by: TC.storageKey, whole: true, page: true, store }));
  if (!now.some(Boolean)) return null;
  const isStr = (x) => typeof x === 'string',
    edit = (d) =>
      isRecord(d) &&
      Array.isArray(d.old) &&
      d.old.every(isStr) &&
      Array.isArray(d.new) &&
      d.new.every((n) => isRecord(n) && isStr(n.t) && Array.isArray(n.from)),
    // read by the page core: what is broken is kept aside and said, the rest is used
    read = (k, valid, ok) =>
      PC.kept(FK(k), {
        what: () => T('Corrections'),
        valid,
        mend: (v, lost) => {
          if (Array.isArray(v)) return v.filter((x) => ok(x) || (lost(), false));
          for (const n of Object.keys(v))
            if (!ok(v[n])) {
              delete v[n];
              lost();
            }
          return v;
        },
        value: () => null,
      }).load(),
    // what was there when it was taken last
    was = (i) => {
      try {
        return (now[i] ? JSON.parse(now[i].was) : null) || {};
      } catch (e) {
        return {};
      }
    },
    flags = (now[0] && read('flags', Array.isArray, isStr)) || [],
    hashes = (now[0] || now[1] ? read('flagh', isRecord, isStr) : null) || {},
    edits = (now[2] && read('edits', isRecord, edit)) || {},
    F = was(0),
    E = was(2);
  return {
    flags: flags.filter((k) => !Array.isArray(F) || !F.includes(k)),
    hashes,
    edits: Object.fromEntries(Object.entries(edits).filter(([k, d]) => JSON.stringify(E[k]) !== JSON.stringify(d))),
    took: () => now.forEach((f) => f && f.took()),
  };
}
// -> records for TC.take. words: a copy's first words of the sentences; hashes: with the text a flag was set on; edits: {key: {old, new}} or a copy's list
function fromLists(flags, words, hashes, edits) {
  const out = {},
    src = LANGS[0],
    add = (id, r) => {
      let n = id;
      for (let i = 2; out[n]; i++) n = id + '~' + i;
      out[n] = r;
    };
  const list = Array.isArray(edits)
    ? edits
    : isRecord(edits) && Array.isArray(edits.edits)
      ? edits.edits
      : Object.entries(edits || {}).map(([k, d]) => Object.assign({ k }, d));
  list.forEach((d) => {
    const el = ownPara(d.k),
      text = el && CorrectionText.text(el);
    const old = (text && slices(text, d.old)) || d.old;
    const now = d.new.map((n) => {
      const same = !n.changed && n.from.length === 1 && n.t === d.old[n.from[0]];
      return { t: same ? old[n.from[0]] : n.t, from: n.from, changed: !!n.changed };
    });
    const r = { kind: 'edit', key: d.k, lang: src, parts: { old, new: now } };
    if (el) r.place = placeName(paraOf(d.k, src) || el);
    add(d.k + '@' + src, r);
  });
  (Array.isArray(flags) ? flags : []).forEach((f) => {
    const [, k, n] = String(f).match(/^(.+?:[^.]+)(?:\.(\d+))?$/) || [];
    if (!k) return;
    const hash = flagHash(k),
      [was, ...w] = String((hashes && hashes[f]) || '').split('|'),
      quote = w.join('|') || (words && words[f]) || '';
    if (!hash || (was && was !== hash)) return; // translated again since: the flag is done
    const r = { kind: 'flag', key: k, lang: src, stamp: hash };
    // the sentence with these words, in the language it stands in; without words (the oldest flags) which one it meant is not known: the paragraph
    if (n != null && quote)
      for (const l of LANGS) {
        const e = ownPara(k, l),
          L = e ? sentencesOf(e, l) : [],
          i = sentenceAt(L, quote, +n);
        if (i >= 0) {
          Object.assign(r, { lang: l, sentence: i, quote: L[i] });
          break;
        }
      }
    const el = ownPara(k, r.lang);
    if (!el) return;
    // a sentence written with Edit Text stands nowhere in the file
    if (n != null && quote && r.sentence == null) Object.assign(r, { sentence: +n, quote });
    r.old = CorrectionText.text(el);
    r.place = placeName(paraOf(k, r.lang) || el);
    add(k + '@' + r.lang + (r.sentence == null ? '' : '.' + r.sentence), r);
  });
  return out;
}
// the sentences as they stand in the text: earlier versions kept them without circled numbers (①)
function slices(text, list) {
  const bare = (t) => t.replace(NUMS, '').replace(/\s+/g, '');
  if (bare(text) !== bare(list.join(''))) return null;
  const out = [];
  let at = 0;
  list.forEach((t, i) => {
    const from = at,
      want = bare(t).length;
    for (let n = 0; at < text.length && (n < want || i === list.length - 1); at++) n += bare(text[at]).length;
    out.push(text.slice(from, at).trim());
  });
  return out;
}
