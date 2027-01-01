// store.js - the reader's edits in the browser

var LAYERS = ['page', 'card', 'box', 'text'];
var LOCK =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>';
var UNLOCK =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 7.5-2"/></svg>';
function esc(s) {
  return String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
}
function b64(s) {
  return btoa(unescape(encodeURIComponent(s)));
}
function readStore(key) {
  try {
    var o = JSON.parse(localStorage.getItem(key) || 'null');
    return o && typeof o === 'object' ? o : {};
  } catch (e) {
    return {};
  }
}
function writeStore(key, o) {
  try {
    if (Object.keys(o).length) localStorage.setItem(key, JSON.stringify(o));
    else localStorage.removeItem(key);
    if (root.PageCore) root.PageCore.stored();
    return true;
  } catch (e) {
    return false;
  }
}
// the reader's edit of theme `id`: {token: colour} or null. Only colours: the storage is shared by every page of the site (every local file), and the
// values go into style attributes
function stored(key, id) {
  var e = readStore(key || 'theme-editor.edits')[id],
    t = e && typeof e.t === 'object' && e.t,
    o = {};
  if (t)
    Object.keys(t).forEach(function (k) {
      if (/^[\w-]+$/.test(k) && /^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(t[k])) o[k] = t[k];
    });
  return Object.keys(o).length ? o : null;
}
// before the first paint (an inline script in <head>, after this one): the stored edit of theme `id` as inline variables on el
function applyStored(el, key, id) {
  var t = stored(key, id);
  if (t)
    Object.keys(t).forEach(function (k) {
      if (/^#[0-9a-f]{6}$/i.test(t[k])) el.style.setProperty('--' + k, t[k]);
    });
  return t;
}
