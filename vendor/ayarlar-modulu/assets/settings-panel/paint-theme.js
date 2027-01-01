// paint-theme.js - a theme on the page: its attribute, light or dark, the reader's edit of it; also before the first paint

// the theme of a page: its attribute, light or dark, and the reader's edit of it as inline variables (those of the theme before go)
var EDITS = [];
function storedEdit(editKey, id) {
  var TE = window.ThemeEditor;
  return (TE && TE.stored && TE.stored(editKey, id)) || null;
}
function setTheme(id, dark, attr, editKey) {
  var root = document.documentElement,
    t = storedEdit(editKey, id);
  root.setAttribute(attr || 'data-theme-name', id);
  root.setAttribute('data-appearance', dark ? 'dark' : 'light');
  EDITS.forEach(function (p) {
    root.style.removeProperty(p);
  });
  EDITS = [];
  if (t)
    Object.keys(t).forEach(function (k) {
      if (/^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(t[k])) {
        root.style.setProperty('--' + k, t[k]);
        EDITS.push('--' + k);
      }
    });
}
// for a page that calls create() at its end: in <head>, after this script and the theme module, the stored theme before the first paint.
// o: {key, attr, editKey, light, dark, mode} as cfg.key and cfg.themes
function paintTheme(o) {
  var v = null;
  try {
    v = JSON.parse(localStorage.getItem(o.key + '.theme'));
  } catch (e) {}
  v = Object.assign({ mode: o.mode || 'system', light: o.light || 'ivory', dark: o.dark || 'night' }, v || {});
  var dk =
    v.mode === 'dark' ||
    (v.mode === 'system' && !!window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches);
  setTheme(dk ? v.dark : v.light, dk, o.attr, o.editKey || o.key + '.themes');
}
