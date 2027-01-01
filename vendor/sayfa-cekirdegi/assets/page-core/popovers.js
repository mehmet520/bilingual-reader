// popovers.js - all popovers of the page: one is open at a time

// popover (ui-template.md §10.8, WCAG 1.4.13): the one component for
// every box that opens over the text from a trigger (a word's meaning, a sticky note's preview). The HTML popover attribute (the top
// layer, above every panel) where the browser has it, else a fixed element; placed by Floating UI (computePosition with offset, flip,
// shift, autoPlacement and size; CSS anchor positioning is not in Safari). It stays when the pointer moves onto it, Esc closes it, it
// never goes away on a timer, the page scrolls under it (the text it covered comes out; it is placed again when the window is resized),
// one popover is open at a time, and the trigger's title tooltip is held back while it is open (and when ⌥ is pressed over the trigger).
// Opened by hover (after 500 ms), hover with ⌥ (at once), double-click, the keyboard (Enter / Space on the trigger, or ⌥ with the
// focus on it) and a double tap; the host gives its default and the reader's choice (o.mode, o.place). A hover box closes 300 ms
// after the pointer left both the trigger and the box; a box opened on purpose closes with Esc, ×, a click outside (that click does
// nothing else) or, opened by the keyboard, when the focus goes elsewhere
var POPS = [],
  PN = 0,
  POPSUP = typeof HTMLElement !== 'undefined' && typeof HTMLElement.prototype.showPopover === 'function';
function popOpen() {
  for (var i = 0; i < POPS.length; i++) if (POPS[i].isOpen()) return POPS[i];
  return null;
}
