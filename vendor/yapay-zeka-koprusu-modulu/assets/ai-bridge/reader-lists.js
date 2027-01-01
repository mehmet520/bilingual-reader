// reader-lists.js - the reader's changes to the two lists

function load(k) {
  var o = {};
  try {
    o = JSON.parse(get(LISTS[k], '') || '{}') || {};
  } catch (e) {}
  return { edit: o.edit || {}, hide: o.hide || [], order: o.order || [], own: o.own || [] };
}
// ids in the reader's order; one the order does not know yet (new in the module) stands after the one before it in the tool's list, a new one of the reader's at the end
function inOrder(ids, order) {
  var out = order.filter(function (id) {
    return ids.indexOf(id) >= 0;
  });
  ids.forEach(function (id, i) {
    if (out.indexOf(id) < 0) out.splice(/^own-/.test(id) ? out.length : i ? out.indexOf(ids[i - 1]) + 1 : 0, 0, id);
  });
  return out;
}
// every row, also the hidden ones: {id, name, text, base, own, hidden, changed, suits, chatOnly}
function items(k, x) {
  var o = load(k),
    by = {},
    ids = [];
  baseItems(k, x, lang()).forEach(function (b) {
    var e = o.edit[b.id] || {};
    ids.push(b.id);
    by[b.id] = {
      id: b.id,
      name: e.name || b.name,
      text: e.text || b.text,
      base: b,
      own: false,
      changed: !!(e.name || e.text),
      suits: b.suits,
      chatOnly: b.chatOnly,
    };
  });
  // [] of the tool: no row at all, the reader's own ones neither
  if (ids.length)
    o.own.forEach(function (q) {
      ids.push(q.id);
      by[q.id] = {
        id: q.id,
        name: q.name || styleName(q.text),
        text: q.text,
        base: null,
        own: true,
        changed: false,
      };
    });
  return inOrder(ids, o.order).map(function (id) {
    by[id].hidden = o.hide.indexOf(id) >= 0;
    return by[id];
  });
}
function shown(k, x) {
  if (x) withKind(x);
  return items(k, x).filter(function (q) {
    return !q.hidden && q.text;
  });
}
// the ids this page shows. The store is the tool's, and another page of it may use another set: what is kept for ids unknown here stays as it is
function hereIds(k, o) {
  return baseItems(k, null, lang())
    .map(function (b) {
      return b.id;
    })
    .concat(
      o.own.map(function (q) {
        return q.id;
      })
    );
}
// a new order of the ids shown here; an id only another page shows stays behind the one it stood behind
function setOrder(o, ids) {
  var out = ids.slice();
  o.order.forEach(function (u, i) {
    if (out.indexOf(u) < 0) out.splice(i ? out.indexOf(o.order[i - 1]) + 1 : 0, 0, u);
  });
  o.order = out;
}
function moved(k, o) {
  var ids = hereIds(k, o);
  return inOrder(ids, o.order).join('\n') !== ids.join('\n');
}
function keep(k, o) {
  // without drawing the settings again: the list draws itself, a field being typed in stays
  Object.keys(o.edit).forEach(function (id) {
    if (!o.edit[id].name && !o.edit[id].text) delete o.edit[id];
  });
  var ids = hereIds(k, o);
  if (
    !moved(k, o) &&
    o.order.every(function (id) {
      return ids.indexOf(id) >= 0;
    })
  )
    o.order = [];
  var n = {},
    any = false;
  Object.keys(o).forEach(function (p) {
    if (Object.keys(o[p]).length) {
      n[p] = o[p];
      any = true;
    }
  });
  // '{}': moved over from the older setting and back at the default (the older value stays for pages made with an older module)
  var v = any ? JSON.stringify(n) : k === 'styles' && get('styles', '') ? '{}' : null;
  store.set(LISTS[k], v);
  if (cfg.onSettings) cfg.onSettings(LISTS[k], v);
}
function newOwn() {
  return 'own-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
}
