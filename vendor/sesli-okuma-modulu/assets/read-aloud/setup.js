// setup.js - options, the settings' values

cfg = cfg || {};
const mt = PC.texts(TEXT, Object.assign({}, cfg, { lang: null })), // (cfg.lang: the language of a text, not of the interface)
  SP = cfg.settings || null,
  hooks = {},
  page = cfg.page || PC.pagePath();
const el0 = (x) => (typeof x === 'string' ? document.querySelector(x) : x || null);
const scope = () => el0(cfg.scope) || document.querySelector('main') || document.body;
const selBlocks = cfg.blocks || BLOCKS;
const emit = (n, d) =>
  (hooks[n] || []).slice().forEach((f) => {
    try {
      f(d || {}, api);
    } catch (e) {
      console.error(e);
    }
  });
const note = (t, o) => PC.notify(t, o);
const DEF = Object.assign(
  {
    readAloud: true,
    continuous: true,
    bothLanguages: false,
    toDocumentEnd: false,
    pause: false,
    pauseLength: 1,
    repeat: false,
    repeatTimes: 1,
    repeatWhat: 'each',
    wordMark: true,
  },
  cfg.defaults || {}
);
const has = (k) => !!(SP && SP.storageKey && SP.storageKey(k));
const get = (k) => {
  if (has(k)) {
    const v = SP.get(k);
    if (v != null) return v;
  }
  return DEF[k];
};
