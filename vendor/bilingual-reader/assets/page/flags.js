// Flags on a wrong translation: one paragraph or sentence (toggleFlag, flipFlag), the list in Translation Issues with Copy Flagged, the copy with its flags and
// the ways into the app, and Check Translations (REVIEW: a click flags). The click in both modes, flagging and editing, is taken here.
// Uses: storage.js, two-languages.js (blockOf), copies.js. Used by: edit-text.js (flagKey), modules.js (Ask AI), about.js (flagEls).

// Wrong translation flag (⚑): F or the button in the menu flags the paragraph of the selected text or on the reading line;
// "Copy flagged" copies every flagged paragraph with all its languages, to paste into an AI and fix. The first line names the skill,
// "(source)" names the original language: whichever agent the list is pasted into understands what to do.
const flags = new Set(),
  FLAGREC = kept(FK('flags'), {
    what: () => T('flags'),
    copy: ['Save Copy with Flags…', 'flagsave'],
    valid: Array.isArray,
    mend: mendList(isStr),
    value: () => [...flags],
    merge: (t, w) => laidSet(flags, w, t),
    clear: (w) => laidSet(flags, w, []),
    changed: drawFlags,
  });
laidSet(flags, [], FLAGREC.load());
// A copy saved with its flags (Save Copy with Flags…) carries them in buildinfo: they come back when this browser has none for the file. flagWords: the
// sentences' first words
const COPIED = {};
try {
  const bi = JSON.parse(document.getElementById('buildinfo')?.textContent || '{}');
  if (Array.isArray(bi.flags) && !store.get(FK('flags'))) {
    bi.flags.forEach((k) => flags.add(k));
    Object.entries(bi.flagWords || {}).forEach(([k, w]) => isStr(w) && (COPIED[k] = w));
  }
} catch (e) {}
function flagKey(el) {
  const x = blockOf(el);
  return x ? x.a.id + ':' + x.p : null;
}
// A flag clears itself when fixed: when it is set a short hash of the paragraph's text in all languages
// (FNV-1a) is stored (FK('flagh')); when the page opens and the text has changed (the AI fixed it, the file was rebuilt) the flag silently clears.
// Old flags without a hash get one on the first opening. Term glosses (.gl) are not part of the hash: a glossary change does not clear a flag.
// A flag on a sentence keeps its first 60 letters too ("hash|words"): its number follows the rule that cuts the text, and a changed rule gives another one
function flagHash(k) {
  const [id, pp] = k.split(':'),
    p = (pp || '').split('.')[0],
    a = ORIG.querySelector('[id="' + id + '"]');
  if (!a) return '';
  let h = 0x811c9dc5; // the file's text, not the one shown: a flag on a paragraph edited here stays
  const t = [...a.querySelectorAll(':scope>.v')]
    .map((v) => {
      const e = v.querySelector('[data-p="' + p + '"]');
      if (!e) return '';
      const c = e.cloneNode(true);
      c.querySelectorAll('.gl,.ilc').forEach((g) => g.remove());
      return v.dataset.v + ':' + c.textContent.replace(/\s+/g, ' ').trim();
    })
    .join('\n');
  for (let i = 0; i < t.length; i++) {
    h ^= t.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}
const flagH = {},
  HASHREC = kept(FK('flagh'), {
    what: () => T('flags'),
    copy: ['Save Copy with Flags…', 'flagsave'],
    valid: isRec,
    mend: mendRec(isStr),
    value: () => (Object.keys(flagH).length ? flagH : null),
    merge: (t, w) => {
      refill(flagH, laid(flagH, w || {}, t));
    },
    clear: (w) => refill(flagH, laid(flagH, w || {}, {})),
  });
refill(flagH, HASHREC.load() || {});
const wordsOf = (k) => (flagH[k] || '').split('|').slice(1).join('|') || COPIED[k] || '';
// el: the sentence; without it the one the page shows for the key
function flagMark(k, el) {
  const h = flagHash(k);
  if (!/\.\d+$/.test(k)) return h;
  const e = el || flagEls(k)[0],
    w = e && e.classList.contains('s') ? cleanText(e).slice(0, 60) : '';
  return w ? h + '|' + w : h;
}
// the flag on a sentence stands at the sentence with its words; one without words (an earlier version's) becomes its paragraph's: which sentence it meant is not
// known any more. A sentence that is not in the file is one written with Edit Text: its flag stays as it is
function flagPlace(k) {
  const m = k.match(/^(.+):(.+)\.(\d+)$/);
  if (!m) return k;
  const a = ORIG.querySelector('[id="' + m[1] + '"]'),
    w = wordsOf(k);
  if (!w) return m[1] + ':' + m[2];
  const n = [...(a ? a.querySelectorAll(':scope>.v') : [])].map((v) => {
    const e = v.querySelector('[data-p="' + m[2] + '"]');
    return e ? sentenceAt(sentencesOf(e, v.lang), w, +m[3]) : -1;
  });
  const i = n.includes(+m[3]) ? +m[3] : n.find((x) => x >= 0);
  return i == null ? k : m[1] + ':' + m[2] + '.' + i;
}
function saveFlags(quiet) {
  for (const k in flagH) if (!flags.has(k)) delete flagH[k];
  FLAGREC.save(quiet);
  HASHREC.save(quiet);
}
function drawFlags() {
  document.querySelectorAll('main .flagged').forEach((e) => e.classList.remove('flagged'));
  flags.forEach((k) => flagEls(k).forEach((e) => e.classList.add('flagged')));
  showFlags();
}
{
  let ch = 0;
  [...flags].forEach((k) => {
    const h = flagHash(k),
      w = wordsOf(k);
    if (k in flagH && flagH[k].split('|')[0] !== h) {
      flags.delete(k);
      ch = 1;
      return;
    }
    const to = flagPlace(k);
    if (to !== k) {
      flags.delete(k);
      flags.add(to);
    }
    if (to !== k || !(k in flagH)) {
      flagH[to] = w && to.includes('.') ? h + '|' + w : h;
      ch = 1;
    }
  });
  if (ch) saveFlags(true);
}
// A sentence flag (Check Translations: "<article>:<block>.<sentence>") marks that sentence once the page has split it, else its paragraph
function flagEls(k) {
  const [id, pp] = k.split(':'),
    [p, s] = (pp || '').split('.'),
    a = document.getElementById(id);
  if (!a) return [];
  if (s != null) {
    const x = [...a.querySelectorAll('.v [data-p="' + p + '"]>.s[data-s="' + s + '"]')];
    if (x.length) return x;
  }
  return [...a.querySelectorAll('.v [data-p="' + p + '"],.ilc[data-ilp="' + p + '"]')];
}
function toggleFlag() {
  const s = getSelection(),
    n = s.rangeCount && !s.isCollapsed ? s.anchorNode : null;
  let el = n && (n.nodeType === 1 ? n : n.parentElement).closest('main .ilc,main .v [data-p]');
  if (!el) {
    const an = topAnchor();
    el = an && an.el;
  }
  const k = flagKey(el);
  if (!k) {
    note(T('Select a paragraph first.'));
    return;
  }
  const on = !flags.has(k);
  if (on) {
    flags.add(k);
    flagH[k] = flagMark(k);
  } else flags.delete(k);
  flagEls(k).forEach((e) => e.classList.toggle('flagged', on));
  saveFlags();
  showFlags();
  note(T(on ? '⚑ Flagged. ⋯ More > Translation Issues > Copy Flagged' : 'Flag removed'));
}
function showFlags() {
  document.getElementById('flagcopy').textContent = T('Copy Flagged ({n})', { n: flags.size });
  document.getElementById('flagn').textContent = flags.size;
  document.getElementById('flagcopy').disabled =
    document.getElementById('flagclear').disabled =
    document.getElementById('flagsave').disabled =
      !flags.size;
  document.getElementById('flagapp').disabled = !flags.size || location.protocol !== 'file:';
  // the list (ÖNERİ-288): each flagged paragraph with its text title and first words; a click goes there
  const L = byId('flaglist');
  L.textContent = '';
  [...flags].forEach((k) => {
    const [id, p] = k.split(':'),
      a = document.getElementById(id),
      e = flagEls(k)[0];
    if (!a || !e) return;
    const li = document.createElement('li'),
      b = document.createElement('a');
    b.href = '#' + id;
    const t = cleanText(e);
    b.textContent = titleOf(a) + ' · ' + (t.length > 90 ? t.slice(0, 90) + '…' : t);
    b.addEventListener('click', (ev) => {
      ev.preventDefault();
      if (SP.on && SP.cur !== a) showText(a, true);
      e.scrollIntoView({ block: 'center' });
      e.classList.add('flash');
    });
    li.appendChild(b);
    L.appendChild(li);
  });
  if (!flags.size) {
    const li = document.createElement('li');
    li.className = 'muted';
    li.textContent = T('No translation issues flagged. F flags the paragraph at the reading line.');
    L.appendChild(li);
  }
}
function flagText() {
  const out = [
    'Flagged translations — ' + document.title + ' (fix with the bilingual-reader skill)',
    'File: ' + PC.safeDecode(location.pathname + (new URLSearchParams(location.search).get('f') || '')),
    '',
  ];
  [...flags].forEach((k) => {
    const [id, pp] = k.split(':'),
      [p, s] = pp.split('.'),
      a = document.getElementById(id);
    if (!a) return;
    out.push('## ' + titleOf(a) + ' · block ' + (+p + 1) + (s != null ? ' · sentence ' + (+s + 1) : ''));
    a.querySelectorAll(':scope>.v').forEach((v) => {
      const e = v.querySelector('[data-p="' + p + '"]');
      if (e) out.push(v.dataset.v.toUpperCase() + (v.dataset.v === LANGS[0] ? ' (source)' : '') + ': ' + cleanText(e));
    });
    out.push('');
  });
  return out.join('\n');
}
document.getElementById('flag').addEventListener('click', toggleFlag);
document.getElementById('flagcopy').addEventListener('click', () => {
  PC.copy(flagText()).then((ok) =>
    note(
      !ok
        ? T('Not copied: the browser did not allow the clipboard.')
        : flags.size === 1
          ? T('Copied: 1 flagged paragraph')
          : T('Copied: {n} flagged paragraphs', { n: flags.size })
    )
  );
});
// Retranslate in Bilingual Reader: the app on this Mac opens with these paragraphs (bilingual-reader://; the browser asks once)
document.getElementById('flagapp').addEventListener('click', () => {
  if (!flags.size) return;
  const ed = typeof editList === 'function' ? editList() : [];
  location.href =
    'bilingual-reader://retranslate?file=' +
    encodeURIComponent(PC.safeDecode(location.pathname)) +
    '&paras=' +
    encodeURIComponent([...flags].join(',')) +
    (ed.length ? '&edits=' + encodeURIComponent(JSON.stringify(ed)) : '');
});
// Save Copy with Flags…: the file with its flags written inside; opened in Bilingual Reader on any Mac, it offers to retranslate them
document.getElementById('flagsave').addEventListener('click', () => {
  if (!flags.size) return;
  const c = ORIG.cloneNode(true);
  let bi = c.querySelector('script#buildinfo');
  if (!bi) {
    bi = document.createElement('script');
    bi.type = 'application/json';
    bi.id = 'buildinfo';
    bi.textContent = '{}';
    c.querySelector('body').appendChild(bi);
  }
  let d = {};
  try {
    d = JSON.parse(bi.textContent) || {};
  } catch (e) {}
  d.flags = [...flags];
  const words = d.flags.map((k) => [k, wordsOf(k)]).filter((x) => x[1]);
  d.flagWords = words.length ? Object.fromEntries(words) : undefined; // only sentence flags have words
  bi.textContent = JSON.stringify(d).replace(/<\//g, '<\\/');
  const f =
      new URLSearchParams(location.search).get('f') ||
      PC.safeDecode(location.pathname.split('/').pop()) ||
      'reader.html',
    n = f.replace(/\.html?$/i, '') + '-flags.html';
  const dt = document.doctype;
  saveCopy(n, (dt ? '<!doctype ' + dt.name + '>\n' : '') + c.outerHTML);
});
document.getElementById('flagclear').addEventListener('click', () => {
  if (!flags.size) return;
  const one = flags.size === 1;
  ask(
    one ? T('Remove the flag?') : T('Remove all {n} flags?', { n: flags.size }),
    one ? T('Remove Flag') : T('Remove Flags'),
    () => {
      flags.forEach((k) => flagEls(k).forEach((e) => e.classList.remove('flagged')));
      flags.clear();
      saveFlags();
      showFlags();
    }
  );
});
// Check Translations (the panel's switch, review mode): a click or tap on a sentence flags it instead of reading it aloud; ⚑ in
// the player flags the sentence being read; Flag This Text / Flag All flag every paragraph of the text on screen / the document.
// The app retranslates or checks a flagged sentence's whole paragraph (retranslate.py keys_of).
let REVIEW = false;
function sKey(el) {
  const k = flagKey(el),
    s = el && el.closest && el.closest('.s[data-s]');
  return k && s && !s.classList.contains('ilc') ? k + '.' + s.dataset.s : k;
}
function setFlag(k, on, el) {
  if (!k) return;
  if (on) {
    flags.add(k);
    flagH[k] = flagMark(k, el);
  } else flags.delete(k);
  flagEls(k).forEach((e) => e.classList.toggle('flagged', on));
}
function flipFlag(k, el) {
  if (!k) return;
  const on = !flags.has(k);
  setFlag(k, on, el && el.closest('.s[data-s]'));
  saveFlags();
  showFlags();
  note(T(on ? '⚑ Flagged' : 'Flag removed'));
}
function paraKeys(arts) {
  const out = [];
  arts.forEach(
    (a) =>
      a &&
      a.querySelectorAll(':scope>.v[data-v="' + LANGS[0] + '"] [data-p]').forEach((e) => {
        const k = flagKey(e);
        if (k) out.push(k);
      })
  );
  return out;
}
function flagMany(ks) {
  let n = 0;
  ks.forEach((k) => {
    if (!flags.has(k)) {
      setFlag(k, true);
      n++;
    }
  });
  saveFlags();
  showFlags();
  note(n === 1 ? T('Flagged: 1 paragraph') : T('Flagged: {n} paragraphs', { n }));
}
function setReview(on) {
  REVIEW = on;
  if (on && EDITING) setEditing(false);
  if (on) {
    needS();
    flags.forEach((k) => flagEls(k).forEach((e) => e.classList.add('flagged')));
  }
  document.body.classList.toggle('review', on);
  swSet('review', on);
  note(T(on ? 'Check translations is on: a click or tap flags a sentence.' : 'Check translations is off.'));
}
byId('review').addEventListener('click', () => setReview(!REVIEW));
byId('flagtext').addEventListener('click', () => {
  const a = (SP.on && SP.cur) || topAnchor()?.el?.closest('article');
  if (a) flagMany(paraKeys([a]));
});
byId('flagall').addEventListener('click', () => flagMany(paraKeys(TEXTS)));
byId('pFlag').addEventListener('click', () => {
  if (!speakingEl) {
    note(T('Nothing is being read.'));
    return;
  }
  flipFlag(sKey(speakingEl), speakingEl);
});
// before the read-aloud click (capture): in these modes a click flags or edits
document.addEventListener(
  'click',
  (e) => {
    if (!REVIEW && !EDITING) return;
    if (e.target.closest('a,button,input,textarea,header,nav,.tabs,.readrow,#player,#edbox')) return;
    const el = e.target.closest('main .s,main .ilc,main .v [data-p]');
    if (!el || String(getSelection()).trim()) return;
    e.preventDefault();
    e.stopPropagation();
    if (EDITING) {
      if (e.metaKey || e.ctrlKey || e.shiftKey || COARSE) selPick(el, e.shiftKey);
      else openEdit(el);
    } else flipFlag(sKey(el), el);
  },
  true
);
// Check in Bilingual Reader: a second engine checks the flagged paragraphs (none flagged: the whole file) in the app
byId('checkapp').disabled = location.protocol !== 'file:';
byId('checkapp').addEventListener('click', () => {
  location.href =
    'bilingual-reader://check?file=' +
    encodeURIComponent(PC.safeDecode(location.pathname)) +
    '&keys=' +
    encodeURIComponent([...flags].join(','));
});
setKey('f', () => toggleFlag(), 'flag', 'Flag Translation');
// Clear This File's Browser Data… names them with their number (SET.pageData) and takes them back in place (RESET)
SET.pageData({
  keys: () => (flags.size ? [FK('flags'), FK('flagh')] : []),
  label: () => T(flags.size === 1 ? '1 flagged paragraph' : '{n} flagged paragraphs', { n: flags.size }),
});
RESET.push((file) => {
  if (!file) return;
  flags.clear();
  refill(flagH, {});
  drawFlags();
});
