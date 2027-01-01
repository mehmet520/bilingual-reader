// reader.js - the reader's palettes: one record for the browser, the list, names

let ALL = []; // also those with another number of colours (another tool's): kept as they are, never shown
const usable = (p) => p.light.length === N;
const mine = () => ALL.filter(usable);
// a damaged palette goes, a damaged value in a sound one is replaced by the page's own (record keeps the text aside)
function mend(list, lost) {
  return list.filter((p) => {
    if (
      !isRec(p) ||
      typeof p.id !== 'string' ||
      !p.id ||
      p.id === 'file' ||
      p.id === 'original' ||
      typeof p.name !== 'string' ||
      !Array.isArray(p.light) ||
      !Array.isArray(p.dark) ||
      p.light.length !== p.dark.length
    ) {
      lost();
      return false;
    }
    if (!usable(p)) return true;
    ['light', 'dark'].forEach((k) =>
      p[k].forEach((c, i) => {
        if (typeof c === 'string' && HEXA.test(c)) return;
        p[k][i] = FACTORY[k][i];
        lost();
      })
    );
    F.forEach((f) => {
      if (p[f.key] === undefined || p[f.key] === null || fieldValue(f, p[f.key]) !== undefined) return;
      delete p[f.key];
      lost();
    });
    if (p.off !== undefined && p.off !== null && !Array.isArray(p.off)) {
      delete p.off;
      lost();
    }
    return true;
  });
}
const both = (k, m, w, t) => (m && t ? PC.laid(m, w || {}, t) : undefined); // one palette changed in two tabs: value by value
const take = (theirs, was) => {
  ALL = PC.laid.list(ALL, was || [], theirs, { id: 'id', both });
};
const rec = PC.kept(o.storageKey || 'palettes', {
  what: () => mt('color palettes'),
  store,
  valid: Array.isArray,
  mend,
  value: () => ALL,
  merge: take,
  clear: (was) => take([], was),
  changed: () => settle(),
  unreadable: () => setTimeout(() => save(true), 0), // what is sound goes back at once: the next opening has nothing to report
});
const save = (quiet) => rec.save(quiet);

// ---- the list: File Colors (only when they differ), Original, the reader's
function all() {
  const r = [];
  if (OWN) r.push(Object.assign({ id: 'file', name: mt('File Colors'), locked: true, sub: fileSource() }, FILE));
  r.push(Object.assign({ id: 'original', name: mt('Original'), locked: true }, FACTORY));
  return r.concat(mine());
}
const fileSource = () => (SHIPPED.find((x) => alike(x, FILE)) || {}).name || ''; // the app's palette the file was made with
const byId = (id) => all().find((p) => p.id === id) || null;
const newId = () => 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
function freeName(n, skip) {
  const used = new Set(
    all()
      .filter((p) => p.id !== skip)
      .map((p) => p.name)
  );
  if (!used.has(n)) return n;
  let k = 2;
  while (used.has(n + ' ' + k)) k++;
  return n + ' ' + k;
}
// "Pastel copy", "Pastel copy 2" (Finder); a copy of "Pastel copy" is "Pastel copy 2" too
function copyName(n) {
  const suf = mt('{n} copy', { n: '' });
  const b = n.replace(/ [0-9]+$/, '');
  return freeName(b.endsWith(suf) && b.length > suf.length ? b : n + suf);
}
function copy(p) {
  const keep = {};
  Object.keys(p).forEach((k) => {
    if (k !== 'locked' && k !== 'sub') keep[k] = copyOf(p[k]); // a value of a later version goes along
  });
  return Object.assign(keep, full(p, FACTORY), { id: newId(), name: copyName(p.name) });
}
