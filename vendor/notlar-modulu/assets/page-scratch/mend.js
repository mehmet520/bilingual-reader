// mend.js - a stored pad without its broken notes

// a stored pad without its broken notes (null, no text): what is sound stays, a note without a number or a name of its own gets one
function mendPad(o, lost) {
  var ids = {},
    max = 0,
    obj = function (x) {
      return !!x && typeof x === 'object' && !Array.isArray(x);
    },
    num = function (x) {
      return typeof x === 'number' && isFinite(x);
    };
  o.notes = o.notes.filter(function (n) {
    if (obj(n) && typeof n.md === 'string') return true;
    lost();
    return false;
  });
  o.notes.forEach(function (n) {
    if (!(num(n.id) && n.id > 0 && n.id % 1 === 0) || ids[n.id]) n.id = 0;
    else {
      ids[n.id] = 1;
      max = Math.max(max, n.id);
    }
  });
  o.notes.forEach(function (n) {
    if (!n.id) n.id = ++max;
    if (typeof n.name !== 'string' || !n.name) {
      if (obj(n.name)) lost();
      n.name = mt('Note {n}', { n: n.id });
    }
    if (n.uid != null && typeof n.uid !== 'string') delete n.uid;
    if (n.was != null && typeof n.was !== 'string') delete n.was;
    if (n.v != null) {
      if (obj(n.v)) n.v = join(n.v);
      else delete n.v;
    }
  });
  ['deleted', 'gone'].forEach(function (k) {
    if (o[k] != null && !obj(o[k])) delete o[k];
  });
  Object.keys(o.gone || {}).forEach(function (k) {
    if (!obj(o.gone[k])) {
      delete o.gone[k];
      return;
    }
    if (!num(o.gone[k].at)) o.gone[k].at = Date.now();
  });
  ['deleted', 'gone'].forEach(function (k) {
    Object.keys(o[k] || {}).forEach(function (id) {
      var t = k === 'gone' ? o.gone[id].at : o.deleted[id];
      if (!(t > Date.now() - 365 * 864e5)) delete o[k][id];
    });
  }); // a year, as in the file
  if (
    o.box != null &&
    !(
      obj(o.box) &&
      ['x', 'y', 'w', 'h'].every(function (k) {
        return num(o.box[k]);
      })
    )
  )
    delete o.box;
  if (
    o.notes.length &&
    !o.notes.some(function (n) {
      return n.id === o.cur;
    })
  )
    o.cur = o.notes[0].id;
  return o;
}
