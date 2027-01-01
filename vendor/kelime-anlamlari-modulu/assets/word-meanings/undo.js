// undo.js - undo for the lists; the changes read again, cleared

var UNDO = { word: [], term: [], abbr: [] },
  MACZ = MAC ? '⌘Z' : 'Ctrl+Z';
wm.reloadEdits = function () {
  var was = JSON.stringify(wm.ed);
  wm.ed = edRec.load() || fileEd();
  ver++;
  fresh = false;
  if (JSON.stringify(wm.ed) !== was)
    Object.keys(UNDO).forEach(function (k) {
      UNDO[k] = [];
      undoUi(k);
    });
  wm.counts();
};
// Clear This File's Browser Data… (the page core's 'clear' event): the list edits of this page go from memory too (the marks and
// the lists as the page made them; the Undo stacks empty), so no later edit writes them back
PageCore.onClear(function (info) {
  var gone = function (k) {
    return !info.keys || info.keys.indexOf(pkey(k)) >= 0 || info.keys.indexOf(k) >= 0;
  };
  if (gone(FILEK) || (!cfg.edits && gone(EDK))) {
    clearTimeout(saveT);
    saveT = 0;
    wrote = false;
    savedTo = '';
    baseMem = null;
  } // no write of what was just cleared; the file itself stays, its requests are taken over at the next write
  if (cfg.edits) return;
  noTakeOver('wordEdits', EDK);
  noTakeOver('wordReqSaved', REQK);
  if (!gone(EDK) && !gone(FILEK) && !gone(REQK)) return;
  wm.reloadEdits();
  wm.remark();
  if (listsEl) wm.buildLists();
});
// Undo per kind (a list and its off-list together): a stack of the changes (a removal, a move between the lists, a new place),
// undone one by one with the Undo button, which names the change it undoes, or ⌘Z / Ctrl+Z while the focus is in the list
// a change's snapshot holds only its own kind's order and count: undoing it never touches another list (Codex 8)
var snap = function (kind) {
  var o = wm.ed.order || {},
    c = wm.ed.count || {};
  return { order: kind in o ? o[kind].slice() : null, count: kind in c ? c[kind] : null };
};
var nameOf = function (id) {
  return id.split('|').slice(1).join('|');
};
var UNDO_T = { rm: 'Undo Removal of “{w}”', mv: 'Undo Move of “{w}”' };
function undoUi(kind) {
  ['wl-', 'wall-'].forEach(function (pre) {
    var b = byId(pre + kind + '-u');
    if (!b) return;
    var s = UNDO[kind] || [],
      u = s[s.length - 1];
    b.hidden = !u;
    if (!u) return;
    b.textContent = T(UNDO_T[u.t] || UNDO_T.mv, { w: u.w });
    b.title = T('Undoes the last change to this list; press again to undo the change before it ({k} in the list).', {
      k: MACZ,
    });
  });
}
var push = function (kind, t, id) {
  var s = (UNDO[kind] = UNDO[kind] || []);
  s.push({ t: t, id: id, w: nameOf(id), ed: snap(kind) });
  if (s.length > 100) s.shift();
};
// a word the reader removed, back into its list with its meaning (Add Meaning on it)
wm.restore = function (id) {
  var i = (wm.ed.removed || []).indexOf(id),
    k = id.split('|')[0],
    e =
      i < 0
        ? null
        : ((D.items || {})[k] || []).concat((D.more || {})[k] || []).filter(function (x) {
            return x && k + '|' + x.w === id;
          })[0];
  if (!e) return false;
  var kind = kindOf(e),
    n = shown(kind).length;
  push(kind, 'un', id);
  wm.ed.removed = wm.ed.removed.filter(function (v) {
    return v !== id;
  });
  ver++;
  if (kind === 'abbr') {
    saveEd();
    undoUi(kind);
  } else {
    var L = ranked(kind).filter(function (v) {
      return v !== id;
    });
    L.splice(n, 0, id);
    commit(kind, L, n + 1);
  }
  note(T('Moved to the list: {w}', { w: nameOf(id) }));
  return true;
};
wm.undo = function (kind) {
  var s = UNDO[kind] || [],
    u = s.pop();
  if (!u) return;
  wm.ed.order = wm.ed.order || {};
  wm.ed.count = wm.ed.count || {};
  if (u.ed.order) wm.ed.order[kind] = u.ed.order;
  else delete wm.ed.order[kind];
  if (u.ed.count != null) wm.ed.count[kind] = u.ed.count;
  else delete wm.ed.count[kind];
  if (u.t === 'un') wm.ed.removed = (wm.ed.removed || []).concat(u.id);
  if (u.t === 'rm')
    wm.ed.removed = (wm.ed.removed || []).filter(function (v) {
      return v !== u.id;
    });
  saveEd();
  wm.draw(kind);
  undoUi(kind);
  var off = wm.all(kind).some(function (x) {
      return x.id === u.id;
    }),
    l = off ? byId('wall-' + kind + '-l') : document.querySelector('.wrows[data-list="' + kind + '"]');
  var li = l && l.querySelector('[data-id="' + CSS.escape(u.id) + '"]');
  if (li) (off ? li : li.querySelector('button') || li).focus();
};
