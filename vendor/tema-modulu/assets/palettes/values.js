// values.js - a palette with every value, File Colors and the shipped ones

function full(p, base) {
  const r = {};
  ['light', 'dark'].forEach((k) => {
    const from = Array.isArray(p[k]) ? p[k] : [];
    r[k] = base[k].map((c, i) =>
      typeof from[i] === 'string' && HEXA.test(from[i]) ? from[i].slice(0, 7).toLowerCase() : c
    );
  });
  r.off = offOf(p.off === undefined ? base.off : p.off);
  F.forEach((f) => {
    const v = fieldValue(f, p[f.key]);
    r[f.key] = v === undefined ? base[f.key] : v;
  });
  return r;
}
const offOf = (a) =>
  (Array.isArray(a) ? a : [])
    .filter((i, j, all) => Number.isInteger(i) && i >= 0 && i < N && all.indexOf(i) === j)
    .sort((x, y) => x - y);
const blank = { light: factoryIn.light, dark: factoryIn.dark || factoryIn.light, off: [] };
F.forEach((f) => (blank[f.key] = fieldDefault(f)));
const FACTORY = full(factoryIn, blank);
const fileIn = o.file || json('colorDefaults');
const FILE = fileIn ? full(fileIn, FACTORY) : FACTORY;
const alike = (a, b) => KEYS.every((k) => same(a[k], b[k]));
const OWN = !alike(FILE, FACTORY); // the file was made with colours of its own
const SHIPPED = (o.shipped || json('palettes') || [])
  .filter((x) => isRec(x) && Array.isArray(x.light) && Array.isArray(x.dark) && x.light.length === N)
  .map((x) => Object.assign({ id: String(x.id || ''), name: String(x.name || '') }, full(x, FACTORY)))
  .filter((x) => x.id && x.name && x.id !== 'file' && x.id !== 'original');
