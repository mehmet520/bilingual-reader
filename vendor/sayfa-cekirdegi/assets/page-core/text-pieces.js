// text-pieces.js - symbols, escaping, {name} filled in

var TEXT = []; // the core's own strings [[en, tr, de]] (page-core-text.json, pushed by head())
var MAC = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
var ICONS = { close: '<path d="M4 4l8 8M12 4l-8 8"/>' };
function icon(n, cls) {
  return (
    '<svg class="' +
    (cls || 'pc-ic') +
    '" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false" fill="none" stroke="currentColor"' +
    ' stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">' +
    (ICONS[n] || '') +
    '</svg>'
  );
}
function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
// {name} from vars; {key:id} is the key registered under that id as it is shown ("S", "⇧ S", ","): a text never holds a key's letter,
// so a host that changes or turns off a key changes every tooltip and help text with it; a key turned off takes its " (…)" with it
function fill(x, v) {
  var s = String(x);
  if (s.indexOf('{key:') >= 0)
    s = s.replace(/( ?\()?\{key:([\w.]+)\}(\))?/g, function (m, a, id, b) {
      var k = keyShownId(id);
      return k ? (a || '') + k + (b || '') : a && b ? '' : (a || '') + (b || '');
    });
  return s.replace(/\{(\w+)\}/g, function (m, k) {
    return v && k in v ? v[k] : m;
  });
}
function norm(l) {
  l = String(l || 'en')
    .slice(0, 2)
    .toLowerCase();
  return l === 'tr' || l === 'de' ? l : 'en';
}
function words(t) {
  return (String(t).trim().match(/\S+/g) || []).length;
}
