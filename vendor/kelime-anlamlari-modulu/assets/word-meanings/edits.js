// edits.js - those changes as others need them: a number, a payload; kept and shown

// requested / dropped: the words the reader asked a meaning for and the file's open requests taken off the list (Add Meaning, below)
wm.editCount = function () {
  return (
    (listsOf(wm.ed) === listsOf(fileEd())
      ? 0
      : Math.max(
          1,
          (wm.ed.removed || []).length + Object.keys(wm.ed.order || {}).length + Object.keys(wm.ed.count || {}).length
        )) +
    (wm.ed.requested || []).length +
    (wm.ed.dropped || []).length
  );
};
// how many words the reader changed in the lists, as the reader counts: removed ones, ones moved over the border of a list, a list only put in another order as one
function listChanges() {
  var ed = wm.ed,
    was = {},
    now = {},
    K = ['abbr', 'word', 'term'],
    look = function (o) {
      wm.invalidate();
      K.forEach(function (k) {
        o[k] = [ranked(k), shown(k).length];
      });
    };
  look(now);
  wm.ed = Object.assign(fileEd(), { requested: [], dropped: [] });
  look(was);
  wm.ed = ed;
  wm.invalidate();
  var old = new Set(fileEd().removed),
    cur = ed.removed || [],
    n =
      (ed.dropped || []).length +
      cur.filter(function (id) {
        return !old.has(id);
      }).length +
      fileEd().removed.filter(function (id) {
        return cur.indexOf(id) < 0;
      }).length;
  K.forEach(function (k) {
    var gone = new Set(cur.concat(fileEd().removed)),
      A = was[k][0].filter(function (id) {
        return !gone.has(id);
      }),
      B = now[k][0].filter(function (id) {
        return !gone.has(id);
      });
    var a = new Set(was[k][0].slice(0, was[k][1])),
      b = new Set(now[k][0].slice(0, now[k][1])),
      m = B.filter(function (id) {
        return a.has(id) !== b.has(id);
      }).length;
    n += m || (A.join() !== B.join() ? 1 : 0);
  });
  return n;
}
wm.editPayload = function () {
  if (!wm.editCount()) return null;
  var o = { order: wm.ed.order || {}, removed: wm.ed.removed || [], count: wm.ed.count || {} };
  if ((wm.ed.requested || []).length)
    o.requested = wm.ed.requested.map(function (r) {
      return { k: r.k, w: r.w, lang: r.lang || '', s: r.s || '' };
    });
  if ((wm.ed.dropped || []).length) o.dropped = wm.ed.dropped.slice();
  return o;
};
var listSig = function () {
  return wm
    .lists()
    .map(function (x) {
      return x.id;
    })
    .join();
};
var saveEd = function () {
  var was = listSig();
  keepEd();
  ver++;
  fresh = false;
  wm.remark();
  if (listSig() !== was) {
    if (listsEl) wm.buildLists();
    if (cfg.onChange) cfg.onChange('lists');
  } // a list came or went
  wm.printOptions();
  if (setEl) wm.settings();
  if (written() || wm.editCount()) saveSoon();
  if (cfg.onEdit) cfg.onEdit({ own: true });
};
// The marks and the marked lists again (after an edit of the ranked list or a new number), the open candidate lists stay
wm.remark = function () {
  fresh = false;
  if (wm.isOpen()) wm.close();
  wm.unmark();
  wm.mark();
  document.querySelectorAll('.wrows[data-list]:not([data-lazy])').forEach(function (u) {
    wm.renderList(u, u.dataset.list);
  });
  wm.counts();
};
