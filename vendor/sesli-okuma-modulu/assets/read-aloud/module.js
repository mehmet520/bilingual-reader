// module.js - the page core, the texts, what is never read, small questions about the page

const PC = window.PageCore,
  TEXT = [],
  VOICES = {},
  ALL = [], // every instance of the page (scripts/audio_texts.mjs asks the first one what there is to record)
  OWNER = 'sesli-okuma-modulu';
const BLOCKS = 'p, li, h1, h2, h3, h4, h5, h6, dt, dd, td, th, figcaption, blockquote, summary';
// never read: code, drawings, what a screen reader does not say either
const SILENT = 'pre, code.block, .katex-mathml, [aria-hidden="true"]:not(.katex-html), rt, rp';
const sayable = (t) => /[\p{L}\p{N}]/u.test(t);
const mmss = (t) => {
  t = Math.round(t);
  return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0');
};
const two = (l) =>
  String(l || '')
    .slice(0, 2)
    .toLowerCase();
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const hasTTS = 'speechSynthesis' in window;
const hidden = () => document.visibilityState !== 'visible';
const elementOf = (n) => (n.nodeType === 1 ? n : n.parentElement);
const rangeOf = (e) => {
  const r = document.createRange();
  r.selectNodeContents(e);
  return r;
};
