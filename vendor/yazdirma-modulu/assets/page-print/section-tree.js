// section-tree.js - the sections with their sub-sections

// the list with a checkbox each: what is chosen are its leaves (sections without sub-sections); a section with all of them chosen stands for them,
// so that its own text prints too and a sub-section added later belongs to it
function treeOf(l) {
  var by = {},
    top = [];
  l.forEach(function (x) {
    by[x.id] = {
      id: x.id,
      label: x.label,
      lang: typeof x.label === 'string' ? PC.nameLang(secEls(x)[0]) : '',
      kids: [],
      up: null,
    };
  });
  l.forEach(function (x) {
    var n = by[x.id],
      p = x.parent != null && x.parent !== x.id && by[x.parent];
    if (p) {
      n.up = p;
      p.kids.push(n);
    } else top.push(n);
  });
  return {
    by: by,
    top: top,
    leaves: l
      .map(function (x) {
        return by[x.id];
      })
      .filter(function (n) {
        return !n.kids.length;
      }),
  };
}
function leavesOf(n) {
  return n.kids.length ? [].concat.apply([], n.kids.map(leavesOf)) : [n];
}
function chosen(tree, sel) {
  // the ids kept
  var out = [];
  (function walk(list) {
    list.forEach(function (n) {
      if (
        leavesOf(n).every(function (x) {
          return sel[x.id];
        })
      )
        out.push(n.id);
      else walk(n.kids);
    });
  })(tree.top);
  return out;
}
