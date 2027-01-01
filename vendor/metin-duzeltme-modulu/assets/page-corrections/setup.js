// setup.js - options, texts, helpers

const KEY = (cfg.key || 'page') + '@' + (cfg.page || PC.pagePath()) + '.corrections';
const SP = cfg.settings;
const CP = cfg.contents;
const mt = PC.texts(TEXT, cfg);
// a label of the host's ({en, tr, de}, a function, its own text), or one of this module's
const word = (x) => (isText(x) && TEXT.some((row) => row[0] === x) ? mt(x) : mt.host(x));
const say = (s, v, o) => PC.notify(mt(s, v), Object.assign({ lang: mt.lang() }, o));
const canEdit = cfg.edit !== false;
const canFlag = cfg.flag !== false;
const reasons = () =>
  (cfg.reasons || REASONS).filter((r) => !r.when || r.when()).concat(cfg.later === false ? [] : LATER);
const UNITS = cfg.units || '[data-wm-key]';
const keyOf = cfg.keyOf || ((el) => el.dataset.wmKey);
const scope = () =>
  (typeof cfg.scope === 'string' ? document.querySelector(cfg.scope) : cfg.scope) ||
  document.querySelector('main') ||
  document.body;
const built = Date.parse(cfg.built || '') || 0;
