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
    if (!whole(o)) return {};
    Object.keys(o).forEach(function (id) {
      if (!whole(o[id])) delete o[id]; // broken: put aside when it is written (recordOf)
    });
    return o;
  } catch (e) {
    return {};
  }
}
// {themeId: edit} under a key that every page of the tool has: written as a record of the page core, so that an edit another open page made in the same moment stays
// too. One theme edited in both: the open window lays its own changes on the other page's edit (join: {themeId: f(mine, was, theirs)}, window.js); else this page's
// stays. heard: who is told that the stored edits are others now. Without the page core (a page with the editor alone) the text is written as it is
var RECORDS = {};
function whole(x) {
  return !!x && typeof x === 'object' && !Array.isArray(x);
}
function recordOf(key) {
  var PC = root.PageCore;
  if (RECORDS[key] || !PC || !PC.record || !PC.laid) return RECORDS[key];
  var r = { edits: {}, join: {}, heard: [] };
  r.rec = PC.record(key, {
    valid: whole,
    mend: function (v, lost) {
      Object.keys(v).forEach(function (id) {
        if (whole(v[id])) return;
        delete v[id];
        lost();
      });
      return v;
    },
    value: function () {
      return Object.keys(r.edits).length ? r.edits : null;
    },
    merge: function (theirs, was) {
      r.edits = PC.laid(r.edits, was || {}, theirs, function (id, m, w, t) {
        return r.join[id] ? r.join[id](m, w, t) : m;
      });
    },
    changed: function () {
      r.heard.slice().forEach(function (f) {
        f();
      });
    },
    clear: function (was) {
      r.edits = PC.laid(r.edits, was || {}, {});
    },
  });
  r.edits = r.rec.load() || {};
  return (RECORDS[key] = r);
}
// the edits as they are stored now. The record takes in first what another page wrote and this one has not heard of yet: an edit removed here before that would count as one the
// other page had just made, and come back
function storedNow(key) {
  var r = recordOf(key);
  if (r) r.rec.save();
  return readStore(key);
}
// one theme's edit (undefined: none any more) -> whether it is kept. The change is made on the edits storedNow() gave
function writeStore(key, id, e) {
  var r = recordOf(key);
  var o = r ? r.edits : readStore(key);
  if (e) o[id] = e;
  else delete o[id];
  if (r) return r.rec.save();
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
