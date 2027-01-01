// move.js - an entry moved, removed, put in another order

// the ranked ids of a kind (removed ones left out) and how many of them are shown
var ranked = function (kind) {
  return pool(kind).map(function (x) {
    return x.id;
  });
};
var commit = function (kind, ids, n) {
  wm.ed.order = wm.ed.order || {};
  wm.ed.count = wm.ed.count || {};
  if (kind !== 'abbr') {
    wm.ed.order[kind] = ids;
    wm.ed.count[kind] = Math.max(0, n);
  }
  saveEd();
  wm.draw(kind);
  undoUi(kind);
};
// ↓ in Words / Terms: the entry leaves the list (and its mark the text) and heads the off-list; ↑ in the off-list: it joins the
// list (its mark appears); the number per 1000 words follows. × removes an entry from either list (Undo puts it back)
wm.move = function (kind, id, down) {
  var L = ranked(kind),
    n = shown(kind).length,
    i = L.indexOf(id);
  if (i < 0 || (down ? i >= n : i < n)) return;
  push(kind, 'mv', id);
  L.splice(i, 1);
  L.splice(down ? n - 1 : n, 0, id);
  commit(kind, L, n + (down ? -1 : 1));
  note(T(down ? 'Moved to the off-list: {w}' : 'Moved to the list: {w}', { w: nameOf(id) }));
};
wm.remove = function (kind, id) {
  var L = ranked(kind),
    n = shown(kind).length,
    i = L.indexOf(id),
    off = i >= n;
  push(kind, 'rm', id);
  wm.ed.removed = (wm.ed.removed || []).concat(id);
  if (kind === 'abbr' || i < 0) {
    saveEd();
    undoUi(kind);
  } else
    commit(
      kind,
      L.filter(function (v) {
        return v !== id;
      }),
      off ? n : n - 1
    );
  note(T('Removed from the list: {w}', { w: nameOf(id) }));
};
var moveBtn = function (x, down) {
  var b = document.createElement('button');
  b.type = 'button';
  b.className = 'wmv';
  b.dataset.dir = down ? 'down' : 'up';
  b.textContent = down ? '↓' : '↑';
  b.setAttribute(
    'aria-label',
    T(down ? 'Move “{w}” to the off-list' : 'Move “{w}” to the list', { w: x.e.l || x.e.w })
  );
  b.title = T(
    down
      ? 'Takes this entry out of the list and its mark out of the text at once; Undo puts it back.'
      : 'Puts this entry into the list and marks it in the text at once; Undo takes it back.'
  );
  return b;
};
var delBtn = function (x) {
  // a boxed 🗑, never an unboxed ×; its name in the tooltip and the aria-label (ui-template §10.2: a button that deletes data)
  var b = document.createElement('button');
  b.type = 'button';
  b.className = 'wdel';
  b.innerHTML = TRASH;
  b.title = T('Remove') + ' (' + (MAC ? '⌫' : 'Del') + ')';
  b.setAttribute('aria-label', T('Remove “{w}” from the list', { w: x.e.l || x.e.w }));
  return b;
};
// the order without dragging (a touch screen has no ⌥↑ ⌥↓ and HTML drag and drop does not work there; WCAG 2.5.7, Gemini 19):
// ▲ ▼ on a touch screen
var ordBtn = function (x, d) {
  var b = document.createElement('button');
  b.type = 'button';
  b.className = 'word-ord';
  b.dataset.d = d;
  b.textContent = d < 0 ? '▲' : '▼';
  b.setAttribute('aria-label', T(d < 0 ? 'Move Up' : 'Move Down') + ': ' + (x.e.l || x.e.w));
  b.title = T('Changes the order of the off-list: the entries higher up come into the list first (⌥↑ ⌥↓)');
  return b;
};
var reorder = function (li, d) {
  var kind = li.parentElement.dataset.kind,
    ids = idsOf(kind),
    i = ids.indexOf(li.dataset.id),
    j = i + d;
  if (j < 0 || j >= ids.length) return false;
  push(kind, 'mv', li.dataset.id);
  ids.splice(j, 0, ids.splice(i, 1)[0]);
  setOrder(kind, ids);
  note(T('Moved “{w}” to place {n}', { w: nameOf(li.dataset.id), n: j + 1 }));
  return byId('wall-' + kind + '-l').children[j];
};
wm.draw = function (kind) {
  var ol = byId('wall-' + kind + '-l');
  if (!ol) return;
  var L = wm.all(kind);
  ol.textContent = '';
  var n = byId('wall-' + kind + '-n');
  if (n) n.textContent = '(' + L.length + ')';
  L.forEach(function (x) {
    var li = document.createElement('li');
    li.dataset.id = x.id;
    li.tabIndex = 0;
    li.draggable = true;
    var g = document.createElement('span');
    g.className = 'wgrip';
    g.setAttribute('aria-hidden', 'true');
    g.textContent = '≡';
    var s = document.createElement('span');
    s.className = 'wlb';
    s.append(ordBtn(x, -1), ordBtn(x, 1), moveBtn(x, false), delBtn(x));
    li.append(g, wm.row(x.e, false, x.p ? langAt(x.p) : ''), s);
    ol.appendChild(li);
  });
};
// a new place inside the off-list (≡ dragged, ⌥↑ ⌥↓): the shown ones keep theirs
var setOrder = function (kind, offIds) {
  var L = ranked(kind),
    n = shown(kind).length;
  commit(kind, L.slice(0, n).concat(offIds), n);
};
var idsOf = function (kind) {
  return [].map.call(byId('wall-' + kind + '-l').children, function (l) {
    return l.dataset.id;
  });
};
