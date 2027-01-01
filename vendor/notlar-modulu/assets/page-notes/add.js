// add.js - a note added at marked text or at a paragraph

function selRange() {
  var s = getSelection();
  if (!s || s.isCollapsed || !s.rangeCount) return null;
  var r = PC.wholeFormulas(s.getRangeAt(0)),
    a = r.startContainer.nodeType === 1 ? r.startContainer : r.startContainer.parentElement;
  if (!a || !scopeEl().contains(a) || a.closest(SKIP)) return null;
  return readText(r).length >= 2 ? r : null;
}
var COLK = P + '.noteColor'; // the colour last chosen in a note window: new notes start in it (ÖNERİ-526 d)
function add(range, text, quote, near) {
  range = range || selRange();
  if (!range) return null;
  range = PC.wholeFormulas(range);
  var f = quote || findText(range).slice(0, 400),
    pl = placeOf(range, f),
    q = readText(range).slice(0, 400) || f;
  var now = Date.now(),
    n = {
      id: 'n' + now.toString(36) + Math.random().toString(36).slice(2, 5),
      quote: q,
      find: f === q ? undefined : f,
      text: text || '',
      before: pl.before,
      after: pl.after,
      anchor: pl.anchor,
      offset: pl.offset,
      place: pl.place,
      created: now,
      updated: now,
      lost: false,
      v: {},
    };
  n.v[doc.me()] = now;
  n.h = textHash(n.text);
  var lc = store.get(COLK);
  if (lc && lc !== 'yellow' && COLORS[lc]) n.color = lc;
  n.draft = true;
  notes.push(n);
  ranges[n.id] = pl.range; // a draft until it is closed with text: an empty one is never kept
  try {
    getSelection().removeAllRanges();
  } catch (e) {}
  hideFly();
  save();
  drawMarks();
  edit(n.id, near);
  return n;
}
// a paragraph as a place (N.addAt, the reading paragraph): its first line
function addAtBlock(b, near) {
  var ln = lineAt(b, b.getBoundingClientRect().top);
  if (ln) return add(ln.range, '', ln.quote, near);
  var x = blockRange(b);
  if (!x) return null;
  return add(x.range, '', x.quote, near);
}
