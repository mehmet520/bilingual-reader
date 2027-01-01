// elements.js - helpers for the list and the editor

let views = [];
const LANGS = { en: 'en', tr: 'tr', de: 'de' };
const num = (r, d) =>
  (Math.floor(r * 10 ** d) / 10 ** d).toLocaleString(LANGS[PC.lang()] || 'en', { maximumFractionDigits: d });
const ICON = {
  plus: '<path d="M8 3v10M3 8h10"/>',
  minus: '<path d="M3 8h10"/>',
  lock: '<rect x="3.5" y="7" width="9" height="6.5" rx="1.2"/><path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2"/>',
};
const icon = (n) =>
  '<svg class="tp-ic" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">' +
  ICON[n] +
  '</svg>';
function h(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  Object.keys(attrs || {}).forEach((k) => {
    const v = attrs[k];
    if (v == null || v === false) return;
    if (k === 'html') e.innerHTML = v;
    else if (k.slice(0, 2) === 'on') e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v === true ? '' : v);
  });
  e.append(...kids.filter((x) => x != null));
  return e;
}
const put = (e, k, v) => {
  if (e[k] !== v) e[k] = v;
};
const attr = (e, k, v) => {
  if (v == null) e.removeAttribute(k);
  else if (e.getAttribute(k) !== String(v)) e.setAttribute(k, v);
};
let uid = 0;
