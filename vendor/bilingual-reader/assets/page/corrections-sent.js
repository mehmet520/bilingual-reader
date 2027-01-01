// Where the corrections go: to the app (applyInApp), into a copy of this file (correctedHtml) and onto the clipboard (correctionsText); sent() says what of them, and
// WHY what may be wrong. The word lists' changes go along. Uses: corrections.js (TC, flagKey, flagHash, ownPara), words.js (wedPayload), copies.js (ORIG, saveCopy).

// What is sent: the same lists as ever (flags: keys, edits: the source's changed paragraphs), beside them what they cannot say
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
  // what stood there when it was flagged: the app looks for it in the file as it is by then (reading_stamps.py)
  if (out.flags.length) more.flags = Object.fromEntries(flags.map((x) => [at(x), flagHash(at(x))]));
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
  if (s.changes || s.flags.length) o.edits = JSON.stringify(s.payload);
  if (s.flags.length) o.paras = s.flags.join(',');
  inApp(s.changes ? 'edit' : 'retranslate', o);
}
// Check in Bilingual Reader: the flagged paragraphs alone, or the whole file; what else waits here is not applied with it
function checkInApp() {
  const { flags, payload } = sent();
  inApp(
    'check',
    flags.length ? { keys: flags.join(','), edits: JSON.stringify({ edits: [], flags: payload.flags }) } : { keys: '' }
  );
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
  if (s.changes || s.flags.length) d.edits = s.payload;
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
// Copy for the AI: each place in all its languages; the first line says what to do, for any AI chat and for an agent
// with the skill; "(source)": the original language
function correctionsText() {
  const out = [
    'These places of a text and its translation were corrected by the reader or flagged as wrong. For each one check what the reader says and give the corrected sentence in the language named, with one line on what was wrong. (With the bilingual-reader skill: correct them in the file.)',
    'Text: ' + document.title,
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
