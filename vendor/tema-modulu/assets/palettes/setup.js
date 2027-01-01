// setup.js - one page's palettes: the options, the store

const mt = PC.texts(TEXT, {});
const ht = (x) => (x == null ? '' : mt.host(x));
const SP = o.themes && o.themes.themeAttr ? o.themes : null;
const names = Array.isArray(o.slots) ? o.slots : null;
const N = names ? names.length : o.slots || factoryIn.light.length;
const cssVar = o.cssVar || ((i) => '--c' + i);
const minOn = o.minOn == null ? 2 : o.minOn;
const spec = o.fields || {};
const F = Array.isArray(spec) ? spec : spec.fields || [];
const KEYS = ['light', 'dark', 'off'].concat(F.map((f) => f.key));
const store = o.store || {
  get: (k) => {
    try {
      return localStorage.getItem(k);
    } catch (e) {
      return null;
    }
  },
  set: (k, v) => {
    try {
      localStorage.setItem(k, v);
    } catch (e) {}
  },
  remove: (k) => {
    try {
      localStorage.removeItem(k);
    } catch (e) {}
  },
};
const stored = (k) => {
  try {
    return JSON.parse(store.get(k) || 'null');
  } catch (e) {
    return null;
  }
};
