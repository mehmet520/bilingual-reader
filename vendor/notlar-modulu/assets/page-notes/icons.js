// icons.js - the sticky note in its six colours, the other icons

// the sticky note of note apps: a square with a folded corner and lines; the same picture in light and dark. The note colours (Apple
// Notes, Acrobat's note colours): [fill, fold, outline]; the outline keeps 3:1 on every light page, the fill on every dark one (the
// 16 themes; measured in tests/test_page_notes.mjs)
var COLORS = {
  yellow: ['#ffd43b', '#f2b705', '#7a5900'],
  green: ['#8ce99a', '#51cf66', '#2b6a33'],
  blue: ['#a5d8ff', '#74c0fc', '#1c5d99'],
  pink: ['#fcc2d7', '#f783ac', '#a61e4d'],
  purple: ['#d0bfff', '#b197fc', '#5f3dc4'],
  orange: ['#ffc078', '#ff922b', '#9c4500'],
};
var COLOR_IDS = ['yellow', 'green', 'blue', 'pink', 'purple', 'orange'],
  COLOR_NAMES = { yellow: 'Yellow', green: 'Green', blue: 'Blue', pink: 'Pink', purple: 'Purple', orange: 'Orange' };
function noteIcon(c) {
  var k = COLORS[c] || COLORS.yellow;
  return (
    '<svg class="pnt-ic" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false">' +
    '<path d="M2.5 2.5h11v7.2l-3.8 3.8H2.5z" fill="' +
    k[0] +
    '" stroke="' +
    k[2] +
    '" stroke-width="1" stroke-linejoin="round"/>' +
    '<path d="M13.5 9.7h-3.8v3.8" fill="' +
    k[1] +
    '" stroke="' +
    k[2] +
    '" stroke-width="1" stroke-linejoin="round"/>' +
    '<path d="M4.8 5.5h6.4M4.8 7.8h4.6" stroke="' +
    k[2] +
    '" stroke-width="1.1" stroke-linecap="round"/></svg>'
  );
}
var ICONS = {
  close: '<path d="M4 4l8 8M12 4l-8 8"/>',
  edit: '<path d="M10.4 2.6l3 3-7.9 7.9H2.5v-3z"/>',
  go: '<path d="M3 8h9M8.5 4.5L12 8l-3.5 3.5"/>',
  down: '<path d="M4 6l4 4 4-4"/>',
  plus: '<path d="M8 3.5v9M3.5 8h9"/>',
  swap: '<path d="M3 5.5h9l-2.5-2.5M13 10.5H4l2.5 2.5"/>',
  trash: NotesFile.TRASH,
  reset: '<path d="M3.6 8.6a4.5 4.5 0 1 0 1.3-3.8"/><path d="M4.6 2.4v2.6h2.6"/>',
};
function icon(n, c) {
  return n === 'note'
    ? noteIcon(c)
    : '<svg class="pnt-ic" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">' +
        (ICONS[n] || '') +
        '</svg>';
}
