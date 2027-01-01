// module.js - what the module shares: the texts, the icons, the page core's helpers, how marks are drawn

var TEXT = []; // [[en, tr, de]] (page-find-text.json, pushed by head() or the host)
var ICONS = {
  search: '<circle cx="7" cy="7" r="4.5"/><path d="M10.5 10.5l3.5 3.5"/>',
  up: '<path d="M4 10l4-4 4 4"/>',
  down: '<path d="M4 6l4 4 4-4"/>',
  close: '<path d="M4 4l8 8M12 4l-8 8"/>',
};
function icon(n) {
  return (
    '<svg class="fnd-ic" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false" fill="none" stroke="currentColor"' +
    ' stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">' +
    (ICONS[n] || '') +
    '</svg>'
  );
}
var PC = window.PageCore,
  esc = PC.esc; // the page core's (no copies; Gemini 34)
var HL = !!(window.CSS && CSS.highlights && window.Highlight);
