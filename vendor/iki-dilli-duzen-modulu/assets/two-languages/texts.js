// texts.js - the texts of the page, their versions and paragraphs

// a group: one text in its languages {el: the element its versions stand in, parts: {de: element}, sib: the versions follow each other in the running text}
function readGroups() {
  var sel = cfg.scope || 'main',
    scopes = typeof sel === 'string' ? slice(document.querySelectorAll(sel)) : [].concat(sel),
    list = [];
  if (typeof cfg.versions === 'function')
    scopes.forEach(function (s) {
      (cfg.versions(s) || []).forEach(function (x) {
        var l = Object.keys(x.parts);
        if (l.length) list.push({ el: x.el || x.parts[l[0]].parentElement, parts: x.parts, sib: !x.el });
      });
    });
  else list = markedGroups(scopes);
  list.forEach(function (g) {
    g.langs = Object.keys(g.parts);
    g.langs.forEach(function (l) {
      if (languages.indexOf(l) < 0) languages.push(l);
    });
    clearGroup(g);
  });
  return list;
}
function markedGroups(scopes) {
  var langOf = cfg.version || markedLang,
    known = new Set(),
    list = [],
    run = null;
  scopes.forEach(function (s) {
    s.querySelectorAll(cfg.versionAt || '[data-lang], [data-v], [class*="l-"]').forEach(function (e) {
      var l = langOf(e);
      if (known.has(e) || !l || (cfg.languages && cfg.languages.indexOf(l) < 0)) return;
      for (var p = e.parentElement; p; p = p.parentElement) if (known.has(p)) return; // a version inside a version is part of it
      known.add(e);
      p = e.parentElement;
      if (!run || run.el !== p || run.parts[l] || (siblings && !follows(run.last, e)))
        list.push((run = { el: p, parts: {}, sib: siblings }));
      run.parts[l] = run.last = e;
    });
  });
  // several texts in one element: that element cannot be the grid of one of them
  list.forEach(function (g, i) {
    if (list[i + 1] && list[i + 1].el === g.el) g.sib = list[i + 1].sib = true;
  });
  return list;
}
function follows(a, b) {
  for (var n = a.nextSibling; n && n !== b; n = n.nextSibling)
    if (n.nodeType === 1 || (n.nodeType === 3 && /\S/.test(n.nodeValue))) return false;
  return n === b;
}
function clearGroup(g) {
  g.units = {};
  g.pairs = {};
  g.moved = [];
  g.marked = [];
  g.given = [];
  g.langs.forEach(function (l) {
    var v = g.parts[l],
      give = function (k, x) {
        if (v.getAttribute(k)) return;
        v.setAttribute(k, x);
        g.given.push([v, k]);
      };
    give('lang', l);
    if (RTL.test(v.lang)) give('dir', 'rtl');
    v.classList.add('tl-v');
  });
}
function versionsOf(g) {
  return g.langs
    .map(function (l) {
      return g.parts[l];
    })
    .sort(inOrder);
}

// the units of a version, in order: those the page numbers (unit: '[data-p]'; the same number is the same paragraph), else its blocks
var unitAttr = cfg.unit && (/\[([\w-]+)/.exec(cfg.unit) || [])[1];
function unitsOf(g, l) {
  if (g.units[l]) return g.units[l];
  var v = g.parts[l],
    els = v && cfg.unit ? slice(v.querySelectorAll(cfg.unit)) : [],
    keyed = els.length > 0;
  if (v && !keyed) blocks(v, els);
  return (g.units[l] = els.map(function (el, i) {
    var key = !keyed ? '' : cfg.keyOf ? cfg.keyOf(el) : unitAttr ? el.getAttribute(unitAttr) : i,
      u = { el: el, key: String(key), lang: el.getAttribute('lang') || l, v: l, g: g, i: i };
    if (el.tagName === 'TABLE') u.rows = slice(el.rows);
    UNIT.set(el, u);
    return u;
  }));
}
function blocks(box, out) {
  var kids = slice(box.children).filter(function (k) {
      return UNIT_TAGS.test(k.tagName) || BOX_TAGS.test(k.tagName);
    }),
    own = slice(box.childNodes).some(function (n) {
      return n.nodeType === 3 ? /\S/.test(n.nodeValue) : n.nodeType === 1 && kids.indexOf(n) < 0 && n.tagName !== 'BR';
    });
  // text beside its blocks, or a box the page lays out its own way (cards, columns): the box as a whole
  if (!kids.length || own || /flex|grid|inline|table/.test(getComputedStyle(box).display)) return void out.push(box);
  kids.forEach(function (k) {
    if (UNIT_TAGS.test(k.tagName)) out.push(k);
    else blocks(k, out);
  });
}
