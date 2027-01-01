// tree.js - the tree (the host's list, else the page's headings) and the part being read

var levelsOf = function () {
  return cfg.levels || ['h2', 'h3'];
};
function scopeEl() {
  return (
    (typeof cfg.scope === 'string' ? document.querySelector(cfg.scope) : cfg.scope) ||
    document.querySelector('main') ||
    document.body
  );
}
function headText(h) {
  var t = PC.plainText(h, { flat: true, skip: '[data-contents-skip], button' });
  return t.length > 90 ? t.slice(0, 88) + '…' : t;
}
function readHeadings() {
  var lv = levelsOf(),
    out = [],
    stack = [];
  scopeEl()
    .querySelectorAll(lv.join(','))
    .forEach(function (h) {
      if (h.closest('[data-contents-skip], .cpm-panel') || h.hidden) return;
      if (!h.id) {
        var nid;
        do {
          nid = 'cpm-h-' + ++autoN;
        } while (document.getElementById(nid));
        h.id = nid;
      } // never an id in use (Codex 32)
      var d = lv.indexOf(h.tagName.toLowerCase()),
        it = { id: h.id, title: headText(h), children: [], depth: d };
      while (stack.length && stack[stack.length - 1].depth >= d) stack.pop();
      (stack.length ? stack[stack.length - 1].children : out).push(it);
      stack.push(it);
    });
  return out;
}
function build_tree() {
  var t = typeof cfg.items === 'function' ? cfg.items() : cfg.items;
  tree = (t || readHeadings()).concat(
    extra.slice().sort(function (a, b) {
      return (a.order || 0) - (b.order || 0);
    })
  );
}
function flat(list, out) {
  (list || tree).forEach(function (x) {
    out.push(x);
    if (x.children) flat(x.children, out);
  });
  return out;
}

// ---- the part being read: the host says it, else the last heading above the reading line (a third below the bar)
function barBottom() {
  var b = typeof cfg.bar === 'string' ? document.querySelector(cfg.bar) : cfg.bar || document.querySelector('header');
  return b ? Math.max(0, b.getBoundingClientRect().bottom) : 0;
}
function currentId() {
  if (cfg.current) return cfg.current();
  var top = barBottom(),
    line = top + (innerHeight - top) / 3,
    best = null;
  flat(null, []).forEach(function (x) {
    var h = x.id && document.getElementById(x.id);
    if (!h || x.module) return;
    var r = h.getBoundingClientRect();
    if (r.height || r.width) {
      if (r.top <= line) best = x.id;
    }
  });
  if (!best) {
    var f = flat(null, []).filter(function (x) {
      return !x.module;
    })[0];
    best = f ? f.id : null;
  }
  return best;
}
// the chain of rows from the top-level part down to the current one: each is marked, a folded part shows its mark on its own row
function chain(id) {
  var path = [];
  (function walk(list, acc) {
    list.forEach(function (x) {
      if (path.length) return;
      var a = acc.concat([x.id]);
      if (x.id === id) path = a;
      else if (x.children) walk(x.children, a);
    });
  })(tree, []);
  return path;
}
