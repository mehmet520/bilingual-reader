// register.js - tabs, groups and rows as the host and the modules give them

function find(list, id) {
  for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
  return null;
}
var dirty = function () {
  if (built) render();
};
function tab(t) {
  var x = find(tabs, t.id);
  if (!x) {
    x = { id: t.id, order: t.id in STD ? STD[t.id] : 2, seq: tabs.length };
    tabs.push(x);
  }
  ['label', 'title', 'render', 'info', 'resetKeys', 'onReset', 'order'].forEach(function (k) {
    if (t[k] !== undefined) x[k] = t[k];
  });
  dirty();
  return api;
}
function group(g) {
  var id = g.id || (g.tab || 'general') + ':' + groups.length,
    x = find(groups, id);
  if (!x) {
    x = { id: id, tab: g.tab || 'general', rows: [], pos: 0, seq: groups.length };
    groups.push(x);
    if (!find(tabs, x.tab)) tab({ id: x.tab });
  }
  ['title', 'note', 'pos'].forEach(function (k) {
    if (g[k] !== undefined) x[k] = g[k];
  });
  dirty();
  return api;
}
function row(r) {
  r = Object.assign({}, r);
  r.type = r.type || 'switch';
  if (r.type === 'color') r.type = 'colour';
  if (!r.key) r.key = '_' + r.type + rows.length;
  var gid = r.group || (r.tab || 'general') + ':main',
    g = find(groups, gid);
  if (!g) {
    group({ id: gid, tab: r.tab || 'general' });
    g = find(groups, gid);
  }
  r.group = gid;
  if (r.default === undefined)
    r.default = {
      switch: false,
      number: r.min || 0,
      range: r.min || 0,
      colour: '#000000',
      text: '',
      theme: { mode: 'system', light: 'ivory', dark: 'night' },
    }[r.type];
  if ((r.type === 'select' || r.type === 'segmented') && r.default === undefined && opts(r).length)
    r.default = opts(r)[0][0];
  var old = byKey[r.key];
  if (old) {
    rows.splice(rows.indexOf(old), 1);
    var og = find(groups, old.group);
    og.rows.splice(og.rows.indexOf(old), 1);
  }
  rows.push(r);
  g.rows.push(r);
  if (stores(r)) known[r.key] = store.get(skey(r));
  byKey[r.key] = r;
  if (r.type === 'theme') {
    applyTheme();
    if (mq && mq.addEventListener && !r._mq) {
      r._mq = 1;
      followDevice(r);
    }
  }
  dirty();
  return api;
}
