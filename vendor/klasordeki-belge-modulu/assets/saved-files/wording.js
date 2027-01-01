// wording.js - texts, buttons and dates as the windows write them

const text = (s, v, l) => PC.T(window.FolderDocument.TEXT, s, v, l);
const call = (x, ...a) => (typeof x === 'function' ? x(...a) : x);
const button = (id, label, cls) =>
  '<button type="button" data-do="' + id + '" class="pc-hit' + (cls ? ' ' + cls : '') + '">' + esc(label) + '</button>';
const date = (t, l) => new Date(t).toLocaleString(l, { dateStyle: 'medium', timeStyle: 'short' });
const named = (p, n, l) => (p.named ? p.named(n, l) : call(p.title, l) + ' (' + n + ')');
const shown = (p, x) =>
  x === undefined ? '' : p.show ? p.show(x) : typeof x === 'string' ? x : JSON.stringify(x, null, 1);
