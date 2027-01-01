// two-copies.js - two open copies of a pad become one

// two open copies (or two pages of a folder pad): the stored pad merged into this one note by note. A note only the other copy
// changed takes its text; one both changed keeps this text and the other's becomes a note of its own "(another tab)"; a note deleted
// in one goes unless its text or its name was changed in the other: then it stays, and the reader is told. was: the pad both had before.
// skipCur: the note being written here keeps its text until the focus leaves it (Claude H3)
function merge(p, o, was, skipCur) {
  if (!o || !Array.isArray(o.notes)) return;
  var st = p.st,
    // while a text is held back the pad is not read as a whole: what was taken over already is known by p.taken
    base = Object.assign(baseOf(was), p.taken),
    mine = {},
    both = [],
    stays = [],
    filler = st.notes.length === 1 && !trimmed(st.notes[0]) && !base[st.notes[0].id] ? st.notes[0] : null,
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
      // not here: deleted here (both had it), else new there or brought back there with Undo
      if (b && (!differs(s, b) || !trimmed(s))) return;
      if (p.dropped[s.id] && differs(s, p.dropped[s.id])) stays.push(s.name);
      delete p.dropped[s.id];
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
  var kept = [];
  st.notes = st.notes.filter(function (n) {
    if (ids[n.id] || !base[n.id]) return true;
    if (!trimmed(n) || !differs(n, base[n.id])) return false; // deleted there, unchanged here
    kept.push(n.name);
    return true;
  });
  if (kept.length)
    NotesFile.stayed('Deleted in another tab but changed here, so the note stays: {names}', kept, lang());
  if (stays.length)
    NotesFile.stayed('Deleted here but changed in another tab, so the note stays: {names}', stays, lang());
  // the empty note a pad starts with after its last one was deleted
  if (filler && stays.length)
    st.notes = st.notes.filter(function (n) {
      return n !== filler;
    });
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
  // a note that is here is not a deleted one
  st.notes.forEach(function (n) {
    if (st.deleted) delete st.deleted[n.id];
  });
  p.taken = {};
  if (!p.held) return;
  Object.keys(base).forEach(function (id) {
    if (!ids[id]) p.taken[id] = null;
  });
  o.notes.forEach(function (s) {
    p.taken[s.id] = s.id === st.cur ? base[s.id] : { md: s.md, name: s.name };
  });
}
function differs(n, b) {
  return n.md !== b.md || n.name !== b.name;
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
  if (p.rec.save()) p.taken = {};
}
function save(p) {
  p = p || at;
  keep(p);
  p.doc().changed();
  if (CP && CP.refresh) CP.refresh();
}
