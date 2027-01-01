// migrate.js - values kept under an older key

// after a reset). map: {'old-key': 'rowKey'} or {'old-key': function (raw) { return {rowKey: value, …}; }}
function migrate(map) {
  Object.keys(map || {}).forEach(function (old) {
    var flag = P + '.migrated:' + old;
    if (store.get(flag)) return;
    var raw = store.get(old),
      all = true;
    if (raw == null) {
      store.set(flag, '1');
      return;
    }
    var got = {},
      m = map[old];
    if (typeof m === 'function') {
      try {
        got = m(raw) || {};
      } catch (e) {
        got = {};
      }
    } else {
      var v = raw;
      try {
        v = JSON.parse(raw);
      } catch (e) {}
      got[m] = v;
    }
    Object.keys(got).forEach(function (k) {
      var r = byKey[k];
      if (r && stores(r) && store.get(skey(r)) == null) {
        kept = true;
        set(k, got[k], 'migrate');
        all = all && kept;
      }
    });
    if (all) store.set(flag, '1'); // a value without room in the storage is carried over at the next opening
  });
  return api;
}
