// two-copies.js - two open copies of a pad become one

// two open copies (or two pages of a folder pad): the stored pad merged into this one note by note. A note only the other copy
// changed takes its text; one both changed keeps this text and the other's becomes a note of its own "(another tab)"; a note the other
// deleted goes unless it changed here. skipCur: the note being written here keeps its text until the focus leaves it (Claude H3)
function merge(p, o, skipCur) {
  if (!o || !Array.isArray(o.notes)) return;
  var st = p.st,
    base = p.base,
    mine = {},
    both = [],
    maxId = Math.max.apply(
      null,
      st.notes
        .concat(o.notes)
        .map(function (n) {
          return n.id;
        })
        .concat([0])
    );
  Object.keys(o.deleted || {}).forEach(function (id) {
    st.deleted = st.deleted || {};
    if (!(st.deleted[id] > o.deleted[id])) st.deleted[id] = o.deleted[id];
  });
  st.notes.forEach(function (n) {
    mine[n.id] = n;
  });
  o.notes.forEach(function (s) {
    var b = base[s.id],
      m = mine[s.id];
    if (!m) {
      // not here: deleted here (it was in the storage when this page last read it), else new there or brought back there with Undo
      if (b || (o.deleted || {})[s.id]) return;
      if (st.deleted) delete st.deleted[s.id];
      st.notes.push(Object.assign({}, s));
      return;
    }
    var theirs = !b || s.md !== b.md,
      ours = !b || m.md !== b.md;
    if (b && s.name !== b.name && m.name === b.name) m.name = s.name;
    if (!theirs || s.md === m.md) {
      if (s.md === m.md) {
        if (s.v) m.v = join(m.v, s.v);
        if (s.uid) m.uid = s.uid;
      }
      return;
    }
    if (skipCur && m.id === st.cur) {
      p.held = true;
      return;
    }
    if (ours && trimmed(m)) {
      both.push(copyOf(s, ++maxId, 'another tab'));
      m.v = join(m.v, s.v);
      touch(m);
    } else {
      m.md = s.md;
      if (s.uid) m.uid = s.uid;
      if (s.was) m.was = s.was;
      var old = m.v;
      m.v = s.v;
      if (!s.v || (old && V.covers(old, s.v))) touch(m);
    } // a text an earlier version of the page wrote gets a version of its own
  });
  var ids = {};
  o.notes.forEach(function (s) {
    ids[s.id] = 1;
  });
  st.notes = st.notes.filter(function (n) {
    return ids[n.id] || !base[n.id] || n.md !== base[n.id].md;
  }); // deleted there, unchanged here
  if (both.length) {
    st.notes = st.notes.concat(both);
    NotesFile.bothKept(
      both.map(function (n) {
        return n.name;
      }),
      lang()
    );
  }
  tidyPad(st);
  // the base is what is stored now (a note only here has none: it is never taken for one the other copy deleted)
  Object.keys(base).forEach(function (id) {
    if (!ids[id]) delete base[id];
  });
  o.notes.forEach(function (s) {
    if (!(p.held && s.id === st.cur)) base[s.id] = { md: s.md, name: s.name };
  });
}
function copyOf(s, id, from) {
  var c = { id: id, uid: newUid(), name: s.name + ' (' + mt(from) + ')', md: s.md };
  touch(c);
  return c;
}
function tidyPad(st) {
  if (!st.notes.length) st.notes = fresh().notes;
  if (
    !st.notes.some(function (n) {
      return n.id === st.cur;
    })
  )
    st.cur = st.notes[0].id;
}
function keep(p) {
  if (p.rec.save()) setBase(p);
}
function save() {
  keep(at);
  at.doc().changed();
  if (CP && CP.refresh) CP.refresh();
}
