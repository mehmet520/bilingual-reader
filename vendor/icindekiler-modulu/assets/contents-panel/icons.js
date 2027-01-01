// icons.js - the drawings of the buttons

var ICONS = {
  list: '<path d="M5.5 4h8M5.5 8h8M5.5 12h8"/><path d="M2.5 4h.1M2.5 8h.1M2.5 12h.1" stroke-width="2"/>',
  down: '<path d="M4 6l4 4 4-4"/>',
  close: '<path d="M4 4l8 8M12 4l-8 8"/>',
  collapse: '<path d="M4 2.5l4 4 4-4M4 13.5l4-4 4 4"/>',
  expand: '<path d="M4 6l4-4 4 4M4 10l4 4 4-4"/>',
  pin: '<path class="cpm-pinhead" d="M5.5 2.5h5l-.8 4 2.3 2.2H4l2.3-2.2z"/><path d="M8 8.7v4.8"/>',
};
function icon(n) {
  return (
    '<svg class="cpm-ic" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false" fill="none" stroke="currentColor"' +
    ' stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">' +
    (ICONS[n] || '') +
    '</svg>'
  );
}
