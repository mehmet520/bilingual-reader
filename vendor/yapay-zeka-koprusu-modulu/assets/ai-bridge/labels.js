// labels.js - small pieces of the interface

var escH = PageCore.esc; // the page core's (no copies; Gemini 34)
// 🗑 of a button that deletes data: boxed, never an unboxed ✕; its name in the tooltip and the aria-label (ui-template §10.2)
var TRASH =
  '<svg class="aib-ic" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 4.5h11M6.3 4.5V2.8h3.4v1.7M4 4.5l.7 8.7h6.6l.7-8.7M6.7 6.8v4.4M9.3 6.8v4.4"/></svg>';
// a style's tip: what the AI is told, without the name the chip already shows (Gemini 40)
function styleTip(p) {
  var n = styleName(p);
  return p.indexOf(n) === 0 ? p.slice(n.length).replace(/^\s*:\s*/, '') || p : p;
}
// the chip's tooltip says what it does, the AI's instruction quoted (not an order to the reader; Claude L15)
function styleName(p) {
  var i = p.indexOf(':');
  return (i > 0 && i <= 30 ? p.slice(0, i) : p.split(/\s+/).slice(0, 3).join(' ')).trim();
}
function plain(t) {
  return String(t || '')
    .replace(/\$([^$]*)\$/g, '$1')
    .replace(/\\([A-Za-z]+)/g, '$1')
    .replace(/[{}]/g, '');
}
function langName(code, ui) {
  try {
    var n = new Intl.DisplayNames([ui], { type: 'language' }).of(code);
    if (n) return n.charAt(0).toLocaleUpperCase(ui) + n.slice(1);
  } catch (e) {}
  return code;
}
function typing(e) {
  return PageCore.editable(e.target);
} // a text field (a checkbox or a range is not one: the page core's rule)
