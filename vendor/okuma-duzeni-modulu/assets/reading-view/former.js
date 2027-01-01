// former.js - the records of earlier versions

function former() {
  var L = cfg.former || {};
  var S = store || {
    get: (k) => localStorage.getItem(k),
    set: (k, v) => localStorage.setItem(k, v),
  };
  var by = cfg.key + '@' + page;
  function text(k) {
    try {
      return S.get(k);
    } catch (e) {
      return null;
    }
  }
  function ids(t) {
    var v = null;
    try {
      v = JSON.parse(t);
    } catch (e) {}
    return Array.isArray(v) ? v.filter((id) => typeof id === 'string') : null;
  }
  [].concat(L.read || []).forEach(function (x) {
    var k = x.key || x;
    var ours = function (t) {
      var v = ids(t);
      return !!v && (!x.when || !!x.when(v));
    };
    var f = PC.former(k, { by: by, whole: true, page: ours, store: store });
    if (!f || !ours(f.text)) return;
    // only what is new since the last time: a mark the reader took off here does not come back
    read = read.concat(without(without(ids(f.text), ids(f.was) || []), read));
    if (MARKS.save(true)) f.took();
  });
  // the view was kept for each page: the first page with a choice gives the one of the tool, and only once
  var once = cfg.key + '.viewTaken';
  var old = [].concat(L.view || []).filter((k) => text(k) !== null)[0];
  var v = SP && old && text(once) === null && L.toView(text(old));
  if (v) {
    SP.set('view', v);
    if (SP.get('view') === v)
      try {
        S.set(once, '1');
      } catch (e) {}
  }
  var fs = [].concat(L.place || []).map((k) => PC.former(k, { by: by, page: true, store: store }));
  if (fs.some(Boolean)) {
    var at = {};
    [].concat(L.place).forEach((k) => text(k) !== null && (at[k] = text(k)));
    try {
      if (!place && L.toPlace) place = L.toPlace(at) || null;
    } catch (e) {}
    if (!place || REC.save()) fs.forEach((f) => f && f.took());
  }
}
