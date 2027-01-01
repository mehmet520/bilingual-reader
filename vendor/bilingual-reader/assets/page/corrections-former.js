// The flags and text changes that versions before 1.3 kept, and those inside their copies, made into records for TC.take. Uses: corrections.js (ownPara, flagHash, flagStamp,
// placeName), sentences.js (sentencesOf, sentenceAt).

// The records of versions before 1.3 and of their copies: flags (["a0-0:2.1"]), their hashes ("hash|the sentence's first words") and the changed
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
    if (!hash || (was && was !== flagStamp(k, was))) return; // translated again since: the flag is done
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
