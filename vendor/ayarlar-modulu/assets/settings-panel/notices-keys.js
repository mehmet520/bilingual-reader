// notices-keys.js - notices and single keys, handed to the page core

function notify(text, o) {
  o = o || {};
  var c = {};
  for (var k in o) c[k] = o[k];
  if (o.undoLabel) c.undoLabel = ht(o.undoLabel);
  if (o.action) c.action = { label: ht(o.action.label), run: o.action.run };
  c.lang = lang();
  return PC.notify(text, c);
}
// ---- single-key shortcuts (§10.13): the page core's registry; the Single-key shortcuts row is its switch
// a host's own single key; o.id names it (the host's keys map can then change or turn it off, keys.configure)
function key(k, fn, o) {
  var lb = o && o.label;
  PC.keys.add(k, fn, {
    id: o && o.id,
    label: lb
      ? function () {
          return ht(lb);
        }
      : '',
    tip: o && o.tip,
    owner: o && o.owner,
    scope: o && o.scope,
  });
  return api;
}
// [[key, name]]: the single keys that run now, then the ⌘ / ⌃ shortcuts the modules handle themselves
function shortcuts() {
  return PC.keys
    .list()
    .map(function (x) {
      return [x[0], x[1]];
    })
    .concat(
      (PC.keys.infos ? PC.keys.infos() : []).map(function (x) {
        return [x.key, ht(x.label)];
      })
    );
}
PC.keys.pause(function () {
  return isOpen || !!(cfg.busy && cfg.busy());
});
if (cfg.undoKey === false) PC.undoKey(false);
PC.setLang(lang());
