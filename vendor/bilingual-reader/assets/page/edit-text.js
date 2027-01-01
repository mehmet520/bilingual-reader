// Edit Text: a sentence of the original changed, deleted, merged or split (EDITS, the record EDITREC), several at once (SEL), the change shown in the page
// (drawEdit, paintEdits) and handed to the app or a copy (editPayload). Uses: storage.js, sentences.js, two-languages.js (blockOf), flags.js, copies.js, words.js (the word lists' changes).

let EDITING = false;
function setEditing(on) {
  EDITING = on;
  if (on && REVIEW) setReview(false);
  if (on) needS();
  document.body.classList.toggle('editing', on);
  swSet('edit', on);
  note(T(on ? 'Edit text is on: click a sentence of the original text.' : 'Edit text is off.'));
}
byId('edit').addEventListener('click', () => setEditing(!EDITING));

// Edit Text (the panel's switch): a click on a sentence of the original language opens a small editor: change it, delete it, merge
// it with the next one or split it at the cursor. The changes stay per file in this browser and go to the app (Apply in Bilingual
// Reader, or Save Copy with Changes… opened there): only changed sentences are translated and voiced again (page_edits.py).
// "old" is the paragraph's sentences as this page split them; "from" ties each new sentence to them.
// Two tabs: the other one's changes come in at once (while the editor is open: when it closes). The same paragraph changed in both: the version saved last stays,
// and a notice offers the other one
const EDITS = {},
  DRAWN = {};
let HELD = false; // DRAWN: the sentences each edited paragraph shows; HELD: another tab's change waits for the editor
const editOk = (d) =>
  isRec(d) &&
  Array.isArray(d.old) &&
  d.old.every(isStr) &&
  Array.isArray(d.new) &&
  d.new.every((n) => isRec(n) && isStr(n.t) && Array.isArray(n.from));
const EDITREC = kept(FK('edits'), {
  what: () => T('text edits'),
  copy: ['Save Copy with Changes…', 'edsave'],
  valid: isRec,
  mend: mendRec(editOk),
  value: () => (Object.keys(EDITS).length ? EDITS : null),
  merge: (t, w, live) => {
    if (live && byId('edbox').open) {
      HELD = true;
      return false;
    }
    HELD = false;
    const other = {};
    refill(
      EDITS,
      laid(EDITS, w || {}, t, (k, m, w, t) => {
        other[k] = t || null;
      })
    );
    if (Object.keys(other).length) editClash(other);
  },
  clear: (w) => {
    HELD = false;
    refill(EDITS, laid(EDITS, w || {}, {}));
  },
  changed: () => paintEdits(),
});
refill(EDITS, EDITREC.load() || {});
function srcEl(k) {
  const [id, p] = k.split(':'),
    a = document.getElementById(id);
  return a && a.querySelector(':scope>.v[data-v="' + LANGS[0] + '"] [data-p="' + p + '"]');
}
function sentsOf(e) {
  const s = sp(e);
  return (s.length ? s : [e]).map((x) => cleanText(x).trim()).filter(Boolean);
}
function drawEdit(k) {
  const e = srcEl(k),
    d = EDITS[k];
  if (!d) return;
  DRAWN[k] = JSON.stringify(d.new);
  if (!e) return;
  e.textContent = '';
  d.new.forEach((n, i) => {
    const s = document.createElement('span');
    s.className = 's';
    s.dataset.s = i;
    s.textContent = n.t + (i < d.new.length - 1 ? ' ' : '');
    e.appendChild(s);
  });
  if (!d.new.length) {
    const s = document.createElement('span');
    s.className = 'muted';
    s.textContent = T('(paragraph deleted)');
    e.appendChild(s);
  }
  e.classList.add('has-s', 'edited');
  const a = e.closest('article');
  if (a.classList.contains('il')) sideOf(a);
} // the lines of the second language stand between these sentences, or are copies of them
function editList() {
  return Object.entries(EDITS).map(([k, d]) => ({
    k,
    old: d.old,
    new: d.new.map((n) => ({ t: n.t, from: n.from, changed: !!n.changed })),
  }));
}
// the changes sent to the app: the sentence edits, with the word lists' changes an object {edits, words} (page_edits.load)
function editPayload() {
  const l = editList(),
    w = typeof wedPayload === 'function' ? wedPayload() : null;
  return w ? { edits: l, words: w } : l;
}
function editAny() {
  return Object.keys(EDITS).length + (typeof wedCount === 'function' ? wedCount() : 0);
}
function showEdits() {
  const n = Object.keys(EDITS).length,
    a = editAny();
  byId('edcount').textContent = T('Changed paragraphs: {n}', { n }) + (a > n ? ' · ' + T('Word lists changed') : '');
  byId('edsave').disabled = byId('edclear').disabled = !a;
  byId('edapp').disabled = !a || location.protocol !== 'file:';
  document.querySelectorAll('.wallapp').forEach((b) => {
    b.disabled = !a || location.protocol !== 'file:';
  });
}
function saveEdits() {
  EDITREC.save();
  showEdits();
}
// every paragraph whose edit is not the one on screen is drawn again; without an edit it gets the file's own text, its sentences and word marks back
function paintEdits() {
  const ks = [...new Set([...Object.keys(DRAWN), ...Object.keys(EDITS)])].filter(
      (k) => (EDITS[k] ? JSON.stringify(EDITS[k].new) : undefined) !== DRAWN[k]
    ),
    n = SEL.length,
    A = new Set();
  if (ks.length)
    keep(
      topAnchor(),
      () => {
        ks.forEach((k) => {
          if (EDITS[k]) {
            drawEdit(k);
            return;
          }
          delete DRAWN[k];
          const e = srcEl(k),
            [id, p] = k.split(':'),
            o = ORIG.querySelector('[id="' + id + '"]>.v[data-v="' + LANGS[0] + '"] [data-p="' + p + '"]');
          if (!e || !o) return;
          e.innerHTML = o.innerHTML;
          e.classList.remove('has-s', 'edited');
          if (sentDone) splitPar(e);
          A.add(e.closest('article'));
        });
        if (A.size) {
          markWords();
          A.forEach(sideOf);
        }
        PU.v = null;
      },
      true
    );
  showSel();
  if (SEL.length < n && byId('edbox').classList.contains('multi')) byId('edbox').close();
  showEdits();
}
// other: {paragraph: the other tab's edit, null: the file's own text}
let CLASH = null;
function putEdits(m) {
  Object.keys(m).forEach((k) => {
    if (m[k]) EDITS[k] = m[k];
    else delete EDITS[k];
  });
  saveEdits();
  paintEdits();
}
function editClash(other) {
  if (CLASH && CLASH.n.el.isConnected) {
    other = Object.assign({}, CLASH.other, other);
    CLASH.n.close();
  }
  const ks = Object.keys(other),
    k = ks[0],
    d = other[k],
    mine = (EDITS[k] ? EDITS[k].new : []).map((n) => n.t);
  const S = d ? d.new.map((n) => n.t) : (EDITS[k] || { old: [] }).old,
    t = S.find((x) => !mine.includes(x)) || S.join(' ') || T('(paragraph deleted)');
  CLASH = {
    other,
    n: note(
      ks.length > 1
        ? T('{n} paragraphs were also changed in another tab. The versions saved last are shown.', { n: ks.length })
        : T('This paragraph was also changed in another tab: “{t}” The version saved last is shown.', {
            t: t.length > 90 ? t.slice(0, 90) + '…' : t,
          }),
      true,
      {
        action: {
          label: T('Use the Other Version'),
          run: () => {
            const was = {};
            ks.forEach((k) => {
              was[k] = EDITS[k] || null;
            });
            putEdits(other);
            note(T('The other version is shown now.'), false, { undo: () => putEdits(was) });
          },
        },
      }
    ),
  };
}
let edK = null,
  edD = null,
  edI = 0; // edD: the paragraph's edit as the editor changes it, put into EDITS by Save
// Several sentences at once (⌘ or Ctrl click, ⇧ click for a range; on a touch screen a tap): the bar shows how many, Edit Selected…
// opens one dialog to delete them all or merge neighbours of one paragraph
let SEL = [],
  selLast = null;
// (a sentence of the original clicked in a line copy of the second language is the one in its own column, which is not on screen; null: a translation)
function unitOf(el) {
  const x = blockOf(el);
  if (!x || x.v !== LANGS[0]) return null;
  const s = el.closest('.s');
  if (!x.ic) return s && s.dataset.s != null ? s : x.b;
  const o = srcEl(x.a.id + ':' + x.p);
  if (!o || !s) return o;
  return (
    o.querySelector(
      s.dataset.s != null ? ':scope>.s[data-s="' + s.dataset.s + '"]' : ':scope>.s[data-g="' + s.dataset.g + '"]'
    ) || o
  );
}
// the line copies of a sentence or paragraph of the original on screen
function copiesOf(u) {
  const p = u.closest('[data-p]'),
    a = u.closest('article'),
    q = [...a.querySelectorAll('.ilc[data-ilp="' + p.dataset.p + '"]')].filter((c) => c.dataset.ilv === LANGS[0]);
  if (u === p) return q;
  return q.flatMap((c) =>
    c.classList.contains('s')
      ? c.dataset.g === u.dataset.g
        ? [c]
        : []
      : [...c.querySelectorAll(':scope>.s[data-s="' + u.dataset.s + '"]')]
  );
}
function units() {
  return [...document.querySelectorAll('main article>.v[data-v="' + LANGS[0] + '"] [data-p]')].flatMap((p) => {
    const s = [...p.querySelectorAll(':scope>.s[data-s]')];
    return s.length ? s : [p];
  });
}
function selPick(el, range) {
  const u = unitOf(el);
  if (!u) {
    note(T('Edit the sentence in the original language; its translations follow.'));
    return;
  }
  if (range && selLast) {
    const all = units(),
      a = all.indexOf(selLast),
      b = all.indexOf(u);
    if (a >= 0 && b >= 0)
      all.slice(Math.min(a, b), Math.max(a, b) + 1).forEach((x) => {
        if (!SEL.includes(x)) SEL.push(x);
      });
  } else if (SEL.includes(u)) SEL = SEL.filter((x) => x !== u);
  else SEL.push(u);
  selLast = u;
  showSel();
}
function showSel() {
  document.querySelectorAll('main .esel').forEach((x) => x.classList.remove('esel'));
  SEL = SEL.filter((x) => x.isConnected);
  SEL.forEach((x) => [x, ...copiesOf(x)].forEach((e) => e.classList.add('esel')));
  const b = byId('edsel');
  b.hidden = !SEL.length;
  byId('edseln').textContent = T('Selected: {n}', { n: SEL.length });
}
function edSelInfo() {
  const it = SEL.map((u) => {
    const p = u.closest('[data-p]');
    return { u, k: flagKey(p), p, i: u.classList.contains('s') ? +u.dataset.s : 0 };
  });
  const one = new Set(it.map((x) => x.k)).size === 1,
    ix = it.map((x) => x.i).sort((a, b) => a - b),
    adj = one && ix.every((x, j) => !j || x === ix[j - 1] + 1);
  return { it, merge: it.length > 1 && adj };
}
const unedited = (o) => o.map((t, i) => ({ t, from: [i] }));
function draftOf(k, p) {
  if (EDITS[k]) return JSON.parse(JSON.stringify(EDITS[k]));
  const o = sentsOf(p);
  return { old: o, new: unedited(o) };
}
function takeEdit(k, d) {
  if (alike(d.new, unedited(d.old))) delete EDITS[k];
  else EDITS[k] = d;
}
byId('edselgo').addEventListener('click', () => {
  if (!SEL.length) return;
  if (SEL.length === 1) {
    const u = SEL[0];
    SEL = [];
    showSel();
    openEdit(u);
    return;
  }
  const { it, merge } = edSelInfo(),
    L = byId('edlist');
  L.textContent = '';
  it.forEach((x) => {
    const li = document.createElement('li');
    li.textContent = cleanText(x.u).trim();
    L.appendChild(li);
  });
  byId('edbox').classList.add('multi');
  byId('edmergeall').disabled = !merge;
  byId('edT').textContent = T('Edit {n} Sentences', { n: it.length });
  byId('edbox').showModal();
});
byId('edselx').addEventListener('click', () => {
  SEL = [];
  showSel();
});
byId('edcancel2').addEventListener('click', () => byId('edbox').close());
function multiDone() {
  SEL = [];
  showSel();
  saveEdits();
  paintEdits();
  byId('edbox').close();
}
byId('eddelall').addEventListener('click', () => {
  const { it } = edSelInfo(),
    by = {};
  it.forEach((x) => {
    (by[x.k] = by[x.k] || { d: draftOf(x.k, x.p), ix: [] }).ix.push(x.i);
  });
  Object.entries(by).forEach(([k, { d, ix }]) => {
    ix.sort((a, b) => b - a).forEach((i) => d.new.splice(i, 1));
    takeEdit(k, d);
  });
  multiDone();
});
byId('edmergeall').addEventListener('click', () => {
  const { it, merge } = edSelInfo();
  if (!merge) return;
  const k = it[0].k,
    d = draftOf(k, it[0].p),
    ix = it.map((x) => x.i).sort((a, b) => a - b),
    a = ix[0],
    b = ix[ix.length - 1];
  const part = d.new.slice(a, b + 1);
  d.new.splice(a, b - a + 1, {
    t: part.map((n) => n.t).join(' '),
    from: part.flatMap((n) => n.from),
    changed: part.some((n) => n.changed),
  });
  takeEdit(k, d);
  multiDone();
});
PC.wireDialog(byId('edbox'), { kind: 'typed' });
byId('edbox').addEventListener('close', () => {
  if (byId('edbox').classList.contains('multi')) {
    byId('edbox').classList.remove('multi');
    byId('edT').textContent = T('Edit Sentence');
  }
  if (HELD) saveEdits();
}); // another tab's change that waited comes in now
function openEdit(el) {
  const u = unitOf(el),
    p = u && u.closest('[data-p]');
  if (!p) {
    note(T('Edit the sentence in the original language; its translations follow.'));
    return;
  }
  const k = flagKey(p);
  if (!k) return;
  const s = u.closest('.s[data-s]'),
    d = draftOf(k, p);
  edK = k;
  edD = d;
  edI = s && d.new[+s.dataset.s] ? +s.dataset.s : 0;
  byId('edtext').value = d.new[edI] ? d.new[edI].t : '';
  byId('edmerge').disabled = edI >= d.new.length - 1;
  byId('eddel').disabled = byId('edsplit').disabled = !d.new.length;
  byId('edbox').showModal();
  byId('edtext').focus();
}
function edClose() {
  takeEdit(edK, edD);
  saveEdits();
  paintEdits();
  byId('edbox').close();
}
const edVal = () => byId('edtext').value.split(/\s+/).join(' ').trim();
byId('edok').addEventListener('click', () => {
  const d = edD,
    t = edVal(),
    c = d.new[edI];
  if (!c) {
    if (t) d.new.push({ t, from: [], changed: true });
  } else if (!t) d.new.splice(edI, 1);
  else if (t !== c.t) d.new[edI] = { t, from: c.from, changed: true };
  edClose();
});
byId('eddel').addEventListener('click', () => {
  edD.new.splice(edI, 1);
  edClose();
});
byId('edmerge').addEventListener('click', () => {
  const d = edD,
    a = d.new[edI],
    b = d.new[edI + 1];
  if (!a || !b) return;
  const t = edVal() || a.t;
  d.new.splice(edI, 2, {
    t: t + ' ' + b.t,
    from: [...a.from, ...b.from],
    changed: !!(a.changed || b.changed || t !== a.t),
  });
  edClose();
});
byId('edsplit').addEventListener('click', () => {
  const x = byId('edtext'),
    v = x.value,
    i = x.selectionStart,
    p = [v.slice(0, i).trim(), v.slice(i).trim()],
    d = edD,
    c = d.new[edI];
  if (!c || !p[0] || !p[1]) {
    note(T('Put the cursor where the sentence should be split.'));
    return;
  }
  if (!/[.!?…:;。？！]$/.test(p[0])) p[0] += '.'; // the page splits sentences at their end marks: without one the split would not last
  d.new.splice(edI, 1, { t: p[0], from: c.from, changed: true }, { t: p[1], from: c.from, changed: true });
  edClose();
});
byId('edcancel').addEventListener('click', () => byId('edbox').close());
// Apply and Retranslate carry each other's part: flagged paragraphs and sentence edits go to the app in one job
byId('edapp').addEventListener('click', () => {
  if (!editAny()) return;
  const l = editPayload();
  location.href =
    'bilingual-reader://edit?file=' +
    encodeURIComponent(PC.safeDecode(location.pathname)) +
    '&edits=' +
    encodeURIComponent(JSON.stringify(l)) +
    (flags.size ? '&paras=' + encodeURIComponent([...flags].join(',')) : '');
});
byId('edsave').addEventListener('click', () => {
  if (!editAny()) return;
  const l = editPayload();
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
  d.edits = l;
  bi.textContent = JSON.stringify(d).replace(/<\//g, '<\\/');
  const f =
      new URLSearchParams(location.search).get('f') ||
      PC.safeDecode(location.pathname.split('/').pop()) ||
      'reader.html',
    n = f.replace(/\.html?$/i, '') + '-changes.html';
  const dt = document.doctype;
  saveCopy(n, (dt ? '<!doctype ' + dt.name + '>\n' : '') + c.outerHTML);
});
byId('edclear').addEventListener('click', () => {
  const n = Object.keys(EDITS).length;
  if (!n) return;
  ask(
    n === 1 ? T('Discard the changes in this paragraph?') : T('Discard the changes in {n} paragraphs?', { n }),
    T('Discard Changes'),
    () => {
      refill(EDITS, {});
      saveEdits();
      paintEdits();
    }
  );
});
Object.keys(EDITS).forEach(drawEdit);
showEdits();
// Clear This File's Browser Data… names them with their number (SET.pageData) and takes them back in place (RESET)
SET.pageData({
  keys: () => (Object.keys(EDITS).length ? [FK('edits')] : []),
  label: () =>
    T(Object.keys(EDITS).length === 1 ? '1 edited paragraph' : '{n} edited paragraphs', {
      n: Object.keys(EDITS).length,
    }),
});
RESET.push((file) => {
  if (!file) return;
  refill(EDITS, {});
  paintEdits();
});
