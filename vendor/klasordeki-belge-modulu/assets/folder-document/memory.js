// memory.js - what this copy of the page remembers of its file, and what has stood on the page

// what this copy of the page remembers of the file: {file: its name, folder: the folder's, me: this copy's name in the versions, at, base: {part:
// {unit}}, known: {part: {deleted unit}}, clash: [{p, u, x: the other text, at, quiet}], ask: the folder was chosen just now, down: {f, u}: what the
// last file saved in Downloads had}. Read again before every use: another open copy of the page may have written the file
function blank() {
  return { v: 1, me: Math.random().toString(36).slice(2, 8), base: {}, known: {}, clash: [] };
}
const rec = PC.record(KEY, {
  page: !cfg.shared,
  valid: (v) => obj(v) === v,
  mend: (v, lost) => {
    ['base', 'known'].forEach((k) => {
      const was = obj(v[k]);
      v[k] = {};
      Object.keys(was).forEach((p) => {
        const ok = PC.mendRec(
          (e) => obj(e) === e && typeof (k === 'base' ? e.h : e.at) === (k === 'base' ? 'string' : 'number')
        );
        if (obj(was[p]) === was[p]) v[k][p] = ok(was[p], lost);
        else lost();
      });
    });
    v.clash = Array.isArray(v.clash)
      ? PC.mendList((c) => obj(c) === c && !!c.p && !!c.u && c.x !== undefined)(v.clash, lost)
      : [];
    if (typeof v.me !== 'string' || !v.me) v.me = blank().me;
    if (v.dir != null && !(Array.isArray(v.dir) && v.dir.every((x) => typeof x === 'string'))) delete v.dir;
    ['file', 'folder'].forEach((k) => {
      if (v[k] != null && typeof v[k] !== 'string') {
        delete v[k];
        lost();
      }
    });
    return v;
  },
  value: () =>
    Object.keys(common.base).length ||
    Object.keys(common.known).length ||
    st.file ||
    st.ask ||
    st.down ||
    st.used ||
    st.old ||
    st.clash.length
      ? Object.assign({}, st, common)
      : null,
  merge: (theirs, was) => {
    st = Object.assign(blank(), PC.laid(st, was, theirs), own);
    if (!settling) common = memory(theirs);
  },
  clear: () => cleared(false),
  changed: () => emit('state'),
});
let unkept = false; // the browser's storage is full: what stands in memory is newer
// {base, known, at}: what this open copy of the page has seen of the file itself (st has it), and what the storage says: the last writer's, which may be
// another tab that showed units this page never had (a tab the browser has put to sleep gets no storage events)
const memory = (s) => ({ base: obj(s.base), known: obj(s.known), at: s.at });
let own = null;
let common = memory({});
let settling = false;
// what has stood on this page since it was opened, as hashes: {part: {unit: {hash: true}}}, also what came from another tab of this browser
let shown = {};
let noting = 0;
function note() {
  clearTimeout(noting);
  noting = 0;
  const now = collect();
  Object.keys(now).forEach((p) => {
    const of = (shown[p] = shown[p] || {});
    Object.keys(now[p]).forEach((u) => {
      const list = (of[u] = of[u] || {});
      const h = DM.print(now[p][u]);
      delete list[h]; // the latest last
      list[h] = true;
      const names = Object.keys(list);
      if (names.length > 50) delete list[names[0]];
    });
  });
}
const noteSoon = (ms) => (noting = noting || setTimeout(note, ms));
function read() {
  if (unkept) return st;
  const s = rec.load();
  if (!s && own && Object.keys(own.base).length) {
    cleared(false); // the browser's data of this page were cleared in another tab
    return st;
  }
  common = memory(s || {});
  if (own) {
    const now = collect();
    const mix = memory({ at: own.at });
    new Set([own, common].flatMap((m) => [...Object.keys(m.base), ...Object.keys(m.known)])).forEach((p) => {
      const r = DM.seen(
        { base: own.base[p], known: own.known[p] },
        { base: common.base[p], known: common.known[p] },
        now[p],
        shown[p]
      );
      mix.base[p] = r.base;
      mix.known[p] = r.known;
    });
    own = mix;
  } else own = memory(common);
  st = Object.assign(blank(), { me: st.me }, s, own);
  return st;
}
// what stands in st is what this copy has seen, and what the next one that opens may rely on
function seenNow() {
  own = common = memory(st);
}
function keep() {
  unkept = !rec.save();
}
read();

// this open copy's name in the versions: the browser's own (st.me), with a number when the page is open in several tabs at once. Two tabs under one name
// would each look as if they knew the other's changes. The number is a lock held as long as the page is open; the next page takes it again
let number = 0;
const me = () => st.me + (number ? '.' + number : '');
const numbered = (async () => {
  for (let n = 0; navigator.locks && n < 20; n++) {
    const free = await new Promise((done) => {
      const held = (lock) => {
        done(!!lock);
        return lock ? new Promise(() => {}) : undefined;
      };
      try {
        navigator.locks.request(KEY + '#' + n, { ifAvailable: true }, held).catch(() => done(true));
      } catch (e) {
        done(true); // a browser that refuses locks: the page goes without a number
      }
    });
    if (!free) continue;
    number = n;
    return;
  }
})();
