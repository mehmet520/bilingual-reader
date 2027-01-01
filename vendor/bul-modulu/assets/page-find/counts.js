// counts.js - how many matches each part of the page has (the Contents panel shows them)

// the parts of the Contents panel (or the page's headings): each match counts for its sub-part and for its top part
function heads() {
  var ids = [],
    CP = contents();
  if (CP && CP.tree) {
    (function walk(list, top) {
      list.forEach(function (x) {
        if (!x.module) ids.push([x.id, top || x.id]);
        if (x.children) walk(x.children, top || x.id);
      });
    })(CP.tree(), null);
  } else
    scopes().forEach(function (s) {
      s.querySelectorAll('h2[id], h3[id]').forEach(function (h) {
        ids.push([h.id, h.id]);
      });
    });
  return ids
    .map(function (x) {
      return { id: x[0], top: x[1], el: document.getElementById(x[0]) };
    })
    .filter(function (x) {
      return x.el;
    });
}
function countAll() {
  counts = {};
  var H = heads();
  if (!H.length || !hits.length) return;
  var j = -1;
  hits.forEach(function (h) {
    var node = index.nodes[index.U[h[0]].n];
    while (j + 1 < H.length && H[j + 1].el.compareDocumentPosition(node) & Node.DOCUMENT_POSITION_FOLLOWING) j++;
    if (j < 0) return;
    counts[H[j].id] = (counts[H[j].id] || 0) + 1;
    if (H[j].top !== H[j].id) counts[H[j].top] = (counts[H[j].top] || 0) + 1;
  });
}
// the counts stand in its rows
function refreshContents() {
  var CP = contents();
  if (CP && CP.refresh) CP.refresh();
}
