// pads.js - the pad of this page and the one of its folder

// the two pads, this page's and the folder's: each its notes (st) and its file's document (doc(): the folder's is made when that pad is
// first shown); for two open copies: dropped: the notes deleted here, by number, held and taken: a text that waits until the reader leaves it (merge())
var pads = { page: pad(PK, file.doc, true), folder: pad(P + '@' + FOLDER + '.scratch', file.folderDoc, false) },
  at = pads[scope()],
  st = at.st;
function pad(key, d, own) {
  var p = { doc: d, st: null, dropped: {}, taken: {}, held: false, gone: null };
  var told = function (t, dl) {
    setTimeout(function () {
      PC.notify(
        mt(t),
        dl
          ? {
              stay: true,
              lang: lang(),
              action: {
                label: mt('Download'),
                run: function () {
                  d().download();
                },
              },
            }
          : { stay: true, lang: lang() }
      );
    }, 0);
  };
  p.rec = PC.record(key, {
    page: own,
    valid: function (o) {
      return typeof o === 'object' && Array.isArray(o.notes);
    },
    mend: mendPad,
    value: function () {
      return p.st;
    },
    merge: function (o, was, live) {
      p.held = false;
      if (p.shown === undefined) p.shown = p.st.cur;
      merge(p, o, was, live && p === at && writing());
      return !p.held;
    }, // a text held back is merged again at the next save: both kept
    clear: function (was) {
      empty1(p, baseOf(was));
    },
    changed: function (why) {
      // the text being written stays as it is, unless its note is gone: what is typed would go into the next one
      var same = p.shown === p.st.cur;
      p.shown = undefined;
      if (p === at) {
        render(why === 'merged' && same && writing());
        if (CP && CP.refresh) CP.refresh();
      }
    },
    // stored text that cannot be read is kept aside and said once, never overwritten by an empty pad (Gemini 6)
    unreadable: function (o) {
      told(
        o && o.notes.length
          ? 'Some notes of the Scratchpad stored in this browser could not be read; they were kept aside.'
          : 'The Scratchpad stored in this browser could not be read; it was kept aside and a new one started.'
      );
    },
    failed: function () {
      told(
        'The Scratchpad could not be kept in this browser (its storage is full or blocked). Download it, or choose a folder.',
        true
      );
    },
  });
  var o = p.rec.load();
  if (o) {
    p.gone = o.gone; // version 1.7 kept the deleted notes here: the document takes them over (section); they stay, for a page of that version
  }
  p.st = o && o.notes.length ? o : Object.assign(o || {}, fresh());
  return p;
}
function writing() {
  return !!(ed && document.activeElement === ed);
}
// the notes of a stored pad by their number, to compare with
function baseOf(o) {
  var b = {};
  ((o && o.notes) || []).forEach(function (n) {
    b[n.id] = { md: n.md, name: n.name };
  });
  return b;
}
// the pad starts empty (its key was removed); base: what was stored before, a note changed since then stays
function empty1(p, base) {
  var stay = base
    ? p.st.notes.filter(function (n) {
        var b = base[n.id];
        return b ? b.md !== n.md : trimmed(n);
      })
    : [];
  var told = stay.filter(function (n) {
    return base[n.id];
  });
  if (told.length)
    NotesFile.stayed(
      'Deleted in another tab but changed here, so the note stays: {names}',
      told.map(function (n) {
        return n.name;
      }),
      lang()
    );
  p.st = stay.length ? { notes: stay, cur: stay[0].id, box: p.st.box } : fresh();
  p.dropped = {};
  p.taken = {};
  p.held = false;
  if (p === at) st = p.st;
}
