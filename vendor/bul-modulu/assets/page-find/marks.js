// marks.js - the marks on the matches

function rangeOf(h) {
  if (h.range) return h.range;
  var I = index,
    a = I.U[h[0]],
    z = I.U[h[1]],
    r = document.createRange();
  r.setStart(I.nodes[a.n], a.o);
  r.setEnd(I.nodes[z.n], Math.min(I.nodes[z.n].nodeValue.length, z.e != null ? z.e : z.o + 1));
  h.range = r;
  return r;
}
function paint() {
  if (!HL) return;
  CSS.highlights.delete('fnd-hit');
  CSS.highlights.delete('fnd-cur');
  if (!hits.length) return;
  var all = hits.map(rangeOf);
  CSS.highlights.set('fnd-hit', new Highlight(...all));
  if (hi >= 0) CSS.highlights.set('fnd-cur', new Highlight(all[hi]));
}
