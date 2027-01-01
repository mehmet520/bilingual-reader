// file-part.js - a pad and its part of the notes file

// a pad and its file: a unit is a note with a text, its name the uid ("~" and the number for a note of an earlier version). The number is this
// browser's own (its tab), so the file has it only where there is no uid. A note emptied here leaves the file like a deleted one
function bare(n) {
  var c = { name: String(n.name || ''), md: String(n.md) };
  if (n.uid) c.uid = String(n.uid);
  else c.id = n.id;
  if (n.v && typeof n.v === 'object') c.v = join(n.v);
  if (typeof n.was === 'string') c.was = n.was;
  return c;
}
function byUid(p, u) {
  return p.st.notes.filter(function (n) {
    return uidOf(n) === u;
  })[0];
}
function newId(p) {
  return (
    Math.max.apply(
      null,
      p.st.notes
        .map(function (n) {
          return n.id;
        })
        .concat(Object.keys(p.st.deleted || {}).map(Number))
        .concat([0])
    ) + 1
  );
}
// a note from outside into the pad: into the one of its name, into the empty one a pad starts with, or as a further one
function put(p, u, x) {
  var st = p.st,
    f = bare(x),
    only = st.notes.length === 1 && !trimmed(st.notes[0]) && !st.notes[0].v ? st.notes[0] : null,
    n = byUid(p, u) || (only && (f.uid || f.id === only.id) ? only : null);
  if (!n) st.notes.push((n = { id: newId(p) }));
  delete n.v;
  delete n.was;
  delete n.uid;
  if (!f.uid && u !== '~' + n.id) f.uid = u; // its number is taken here: the name it has in the file becomes its own
  Object.assign(n, f, { id: n.id, name: f.name || mt('Note {n}', { n: n.id }) });
  return n;
}
function came(p, was) {
  var st = p.st;
  if (!st.notes.length) {
    var id = newId(p);
    st.notes.push({ id: id, uid: newUid(), name: mt('Note {n}', { n: id }), md: '' });
  }
  tidyPad(st);
  keep(p);
  if (p !== at) return;
  render(writing() && was === st.cur + ':' + cur().md); // the text being written stays, with its caret
  if (CP && CP.refresh) CP.refresh();
}
function state1(p) {
  var n = p.st.notes.filter(function (x) {
    return x.id === p.st.cur;
  })[0];
  return n ? n.id + ':' + n.md : '';
}
function cur() {
  return (
    st.notes.filter(function (n) {
      return n.id === st.cur;
    })[0] || st.notes[0]
  );
}
function mdOf(p) {
  return p.st.notes
    .filter(trimmed)
    .map(function (n) {
      return '### ' + n.name + '\n\n' + n.md.trim();
    })
    .join('\n\n');
}
function allMd() {
  return mdOf(at);
}
// each pad writes its own notes into its own file, whichever of the two is shown (the other one was written empty, Gemini 27)
function section(p) {
  var d = p.doc();
  if (p.gone) file.adopt(d, 'scratch', p.gone);
  if (p.joined) return;
  p.joined = true;
  d.on('state', function () {
    if (p === at) place();
  });
  d.part({
    id: 'scratch',
    order: 2,
    title: function (l) {
      return PC.T(TEXT, 'Scratchpad', null, l);
    },
    named: function (n, l) {
      if (p === pads.folder)
        return n === 1
          ? PC.T(TEXT, '1 Scratchpad note for all pages in this folder', null, l)
          : PC.T(TEXT, '{n} Scratchpad notes for all pages in this folder', { n: n }, l);
      return n === 1 ? PC.T(TEXT, '1 Scratchpad note', null, l) : PC.T(TEXT, '{n} Scratchpad notes', { n: n }, l);
    },
    label: function (u, l) {
      var n = byUid(p, u);
      return PC.T(TEXT, 'Scratchpad', null, l) + (n ? ': ' + n.name : '');
    },
    show: function (x) {
      return x.md;
    },
    md: function () {
      return mdOf(p);
    },
    // the notes in the file (DocumentMarks): the name is the heading, the text stands there as it is kept, and a person may change both or add a note
    file: {
      text: 'md',
      title: 'name',
      markdown: true,
      heading: function (u, x, l) {
        return x.name || PC.T(TEXT, 'Note', null, l);
      },
      fromHand: NotesFile.markdown,
      fresh: function (s) {
        return s.text ? { uid: s.unit, name: s.title, md: s.text } : null;
      },
    },
    units: function () {
      var o = {};
      p.st.notes.filter(trimmed).forEach(function (n) {
        o[uidOf(n)] = bare(n);
      });
      return o;
    },
    sound: function (u, x) {
      return x && typeof x === 'object' && typeof x.md === 'string' ? bare(x) : undefined;
    },
    kind: function (u, x) {
      return { v: (x.v && typeof x.v === 'object' && x.v) || null, was: x.was, h: hash(String(x.md)) };
    },
    stamp: function (u, x, v) {
      return Object.assign({}, x, { v: v });
    },
    // the note being written here waits until the reader leaves it (as from another tab, Claude H3)
    busy: function (u) {
      return p === at && writing() && document.hasFocus() && uidOf(cur()) === u;
    },
    second: function (u, x) {
      var was = state1(p),
        c = copyOf(x, newId(p), 'from the notes file');
      p.st.notes.push(c);
      came(p, was);
      return c.uid;
    },
    apply: function (changes) {
      var was = state1(p);
      Object.keys(changes).forEach(function (u) {
        if (changes[u] !== null) {
          put(p, u, changes[u]);
          return;
        }
        var n = byUid(p, u);
        if (!n) return;
        p.st.notes.splice(p.st.notes.indexOf(n), 1);
        (p.st.deleted = p.st.deleted || {})[n.id] = Date.now();
      });
      came(p, was);
    },
    // a notes file the reader chose: everything in it that is not here comes in, a deleted note too
    load: function (units) {
      var r = { added: [], skipped: 0 },
        was = state1(p);
      Object.keys(units).forEach(function (u) {
        var x = units[u],
          n = byUid(p, u);
        if (!x || typeof x.md !== 'string' || !x.md.trim()) return;
        if (
          p.st.notes.some(function (o) {
            return trimmed(o) === x.md.trim();
          })
        ) {
          r.skipped++;
          return;
        }
        if (n && trimmed(n)) {
          n = Object.assign(put(p, newUid(), { md: x.md, name: x.name }));
        } else n = put(p, u, x);
        touch(n);
        r.added.push(uidOf(n));
      });
      if (r.added.length) came(p, was);
      return r;
    },
  });
  if (p === pads.page) file.parts.scratch = api;
}
