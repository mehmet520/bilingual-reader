// list-delete.js - a row deleted, the list restored

function deleteRow(k, box, id) {
  var o = load(k),
    ids = items(k).map(function (r) {
      return r.id;
    }),
    j = ids.indexOf(id),
    at = o.own
      .map(function (r) {
        return r.id;
      })
      .indexOf(id),
    was = o.own[at];
  delete openRow[k][id];
  if (at < 0) {
    draft[k] = null;
    redraw(k, box, 'li:' + k + ':add');
    return;
  } // a new row without a text
  var hid = o.hide.indexOf(id) >= 0,
    next = ids[j + 1] || ids[j - 1];
  o.own.splice(at, 1);
  o.hide = o.hide.filter(function (h) {
    return h !== id;
  });
  o.order = o.order.filter(function (h) {
    return h !== id;
  });
  keep(k, o);
  redraw(k, box, 'li:' + k + ':' + next + ':name');
  toast(T(SAY[k].gone, { q: was.name || styleName(was.text) }), [
    {
      label: T('Undo'),
      title: T('Brings the row back'),
      undo: true,
      run: function () {
        var o2 = load(k);
        o2.own.splice(Math.min(at, o2.own.length), 0, was);
        if (hid) o2.hide.push(id);
        keep(k, o2);
        o2 = load(k);
        var now = items(k)
          .map(function (r) {
            return r.id;
          })
          .filter(function (r) {
            return r !== id;
          });
        now.splice(Math.min(j, now.length), 0, id);
        setOrder(o2, now);
        keep(k, o2);
        redraw(k, box);
      },
    },
  ]);
}
function restoreList(k, box) {
  var was = load(k),
    o = load(k),
    base = baseItems(k, null, lang()).map(function (b) {
      return b.id;
    }),
    here = hereIds(k, o),
    other = function (ids) {
      return function (id) {
        return ids.indexOf(id) < 0;
      };
    };
  base.forEach(function (id) {
    delete o.edit[id];
  });
  o.hide = o.hide.filter(other(base));
  o.order = o.order.filter(other(here));
  keep(k, o);
  redraw(k, box, 'li:' + k + ':add');
  toast(T(SAY[k].reset), [
    {
      label: T('Undo'),
      title: T('Brings your changes back'),
      undo: true,
      run: function () {
        var o2 = load(k);
        base.forEach(function (id) {
          if (was.edit[id]) o2.edit[id] = was.edit[id];
          if (was.hide.indexOf(id) >= 0 && o2.hide.indexOf(id) < 0) o2.hide.push(id);
        });
        o2.order = was.order;
        keep(k, o2);
        redraw(k, box);
      },
    },
  ]);
}
