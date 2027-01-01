// two-copies.js - notes from another open copy, from the file or a backup come onto the page

// the notes of another open copy of the page, as it stored them (theirs), and as both had them before (was): a note changed in one of them only comes
// in, a deletion holds unless the text was changed in the other, then the note stays and that is said; its text changed in both: this copy's stays, the other becomes a note of its own beside it, said once; the colour and the icon's
// place are the later ones (Codex 3)
function mergeTabs(theirs, was) {
  var both = [],
    here = [],
    there = [],
    mine = notes.map(function (n) {
      return bare(n, true);
    });
  var out = PC.laid.list(mine, was, theirs, {
    both: function (id, m, w, t) {
      if (!t) {
        // deleted there, changed here: it stays
        if (m && w && textOf(m) !== textOf(w)) here.push(m.place || mt('Note'));
        return undefined;
      }
      if (!m) return w && textOf(t) !== textOf(w) ? t : undefined; // deleted here
      var n = (t.updated || 0) > (m.updated || 0) ? Object.assign({}, t) : Object.assign({}, m),
        from = m;
      if (textOf(m) !== textOf(t)) {
        if (w && textOf(m) === textOf(w)) from = t;
        else if (!w || textOf(t) !== textOf(w)) {
          if (!textOf(m).trim()) from = t;
          else if (textOf(t).trim()) both.push(secondOf(t, 'another tab'));
        }
      }
      ['text', 'h', 'was'].forEach(function (k) {
        if (from[k] === undefined) delete n[k];
        else n[k] = from[k];
      });
      if (m.v || t.v) n.v = V.join(m.v, t.v);
      return n;
    },
  });
  out.forEach(function (x) {
    var d = dropped[x.id];
    if (!d || byId(x.id)) return;
    delete dropped[x.id];
    if (textOf(x) !== d.text) there.push(x.place || mt('Note'));
  });
  if (here.length)
    NotesFile.stayed('Deleted in another tab but changed here, so the note stays: {names}', here, lang());
  if (there.length)
    NotesFile.stayed('Deleted here but changed in another tab, so the note stays: {names}', there, lang());
  both = both.filter(function (c) {
    return !out.some(function (x) {
      return x.id === c.id;
    });
  });
  take(out.concat(both), true);
  if (both.length)
    NotesFile.bothKept(
      both.map(function (c) {
        return c.place;
      }),
      lang()
    );
}
// notes from outside onto the page, each into the note that is there (its open window knows it): list, and with all: no others
function take(list, all) {
  var now = list.map(function (m) {
    var n = byId(m.id);
    if (!n) return m;
    Object.keys(n).forEach(function (k) {
      if (!(k in m) && k !== 'lost' && k !== 'draft') delete n[k];
    });
    return Object.assign(n, m);
  });
  if (all) {
    notes.forEach(function (n) {
      if (now.indexOf(n) < 0) delete ranges[n.id];
    });
    notes = now;
  } else
    now.forEach(function (n) {
      if (notes.indexOf(n) < 0) notes.push(n);
    });
  winFollows();
}
// after a change from the notes file or a backup: kept in the browser, drawn
function came() {
  saveLocal();
  resolveAll();
  shown();
}
// a note from outside, in the form the page works with, or null
function outside(x) {
  var n = x && typeof x === 'object' && x.quote ? sane(bare(x)) : null;
  return n && n.quote ? n : null;
}
// a notes file the reader chose: what is not here comes in, a note deleted here too (Gemini 39), a later text takes the earlier one's place
function load(units) {
  var r = { added: [], skipped: 0 };
  Object.keys(units).forEach(function (u) {
    var m = outside(units[u]),
      n = m && byId(m.id);
    if (!m) return;
    var w = n ? (textOf(n) === textOf(m) ? 'mine' : V.later(kind(n), kind(m))) : beside(m) ? 'mine' : 'theirs';
    if (w === 'mine') {
      r.skipped++;
      return;
    }
    if (w === 'both') notes.push((m = secondOf(m, 'from the notes file')));
    else {
      V.touch(m, doc.me());
      m.h = textHash(textOf(m));
      m.updated = stamp(m);
      take([m]);
    }
    r.added.push(m.id);
  });
  if (r.added.length) came();
  return r;
}
function beside(m) {
  return notes.some(function (x) {
    return x.quote === m.quote && x.anchor === m.anchor && textOf(x) === textOf(m);
  });
} // the same text at the same place
function secondOf(m, from) {
  // the other text as a note of its own; its id is the same in every browser that makes it
  var c = Object.assign({}, m, {
    id: 'n-' + hash(m.id + '|' + textOf(m)),
    place: (m.place || mt('Note')) + ' (' + mt(from) + ')',
    updated: Date.now(),
    h: textHash(textOf(m)),
    v: {},
  });
  ['icon', 'was', 'draft'].forEach(function (k) {
    delete c[k];
  });
  V.touch(c, doc.me());
  return c;
}
// the open window's note changed from outside: the window shows the new text (closing it wrote the old one back), a deleted note's window closes
function winFollows() {
  if (!cur || cur.done || !dlg || !dlg.open) return;
  var n = byId(cur.id),
    ta = dlg.querySelector('textarea');
  if (!n) {
    clearing = true;
    try {
      cur.finish('clear', true);
      dlg.close('clear');
    } finally {
      clearing = false;
    }
    return;
  }
  if (ta.value !== textOf(n)) {
    var at = [ta.selectionStart, ta.selectionEnd];
    ta.value = textOf(n);
    ta.setSelectionRange(at[0], at[1]);
  }
}
function kept() {
  return sorted().filter(function (n) {
    return !empty(n);
  });
} // without an empty draft
