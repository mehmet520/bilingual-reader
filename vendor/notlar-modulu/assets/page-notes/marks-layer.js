// marks-layer.js - the layer the icons lie in, a note's number

// the marks: sticky notes over the page (the text is not changed). One rule places them (ÖNERİ-531): an icon sits at the height of
// the line it belongs to (a selection's first line; S's and the +'s line) in the space right of the text; icons of one line go left
// to right, a full row goes on at the next line down; an icon never covers the text nor another icon. An icon the reader moved stays
// where it was put (and is avoided). Their real size is measured (44 px on touch), kept inside the page (Codex 26)
// the icons' layer comes right after the text it belongs to (the review's M4: Tab reached an icon only after the whole Sticky Notes
// list; WCAG 2.4.3); the page's text itself is not changed. Its position on the page is measured (a positioned parent moves it)
function ensureLayer() {
  if (!layer) {
    layer = document.createElement('div');
    layer.className = 'pnt-layer';
    layer.setAttribute('data-notes-skip', '');
  }
  var se = scopeEl(),
    want = se && se !== document.body && se.parentNode ? se : null;
  if (
    want ? layer.previousSibling !== want || layer.parentNode !== want.parentNode : layer.parentNode !== document.body
  ) {
    if (want) want.parentNode.insertBefore(layer, want.nextSibling);
    else document.body.appendChild(layer);
  }
  return layer;
}
function markSize() {
  return coarse() ? 44 : 22;
}
// the note's number: its order on the page (the notes whose place was not found after them); the same on the icon, the card and
// the window's title, so several notes are easy to follow
function numOf(id) {
  var s = sorted();
  for (var i = 0; i < s.length; i++) if (s[i].id === id) return i + 1;
  return 0;
}
var ALT = PC.MAC ? '⌥' : 'Alt';
