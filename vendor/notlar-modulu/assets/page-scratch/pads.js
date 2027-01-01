// pads.js - the pad of this page and the one of its folder

// the two pads, this page's and the folder's: each its notes (st), what the storage last had (base, for two open copies) and its
// file's document (doc(): the folder's is made when that pad is first shown)
var pads = { page: pad(PK, file.doc, true), folder: pad(P + '@' + FOLDER + '.scratch', file.folderDoc, false) },
  at = pads[scope()],
  st = at.st;
function pad(key, d, own) {
  var p = { doc: d, st: null, base: {}, held: false, gone: null };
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
      merge(p, o, live && p === at && writing());
      return !p.held;
    }, // a text held back is merged again at the next save: both kept
    clear: function () {
      empty1(p, true);
    },
    changed: function (why) {
      if (p === at) {
        render(why === 'merged' && writing());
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
  setBase(p);
  return p;
}
function writing() {
  return !!(ed && document.activeElement === ed);
}
function setBase(p) {
  p.base = {};
  p.st.notes.forEach(function (n) {
    p.base[n.id] = { md: n.md, name: n.name };
  });
}
// the pad starts empty (its key was removed); changed: a note changed since the storage was last read stays
function empty1(p, changed) {
  var stay = changed
    ? p.st.notes.filter(function (n) {
        var b = p.base[n.id];
        return b ? b.md !== n.md : trimmed(n);
      })
    : [];
  p.st = stay.length ? { notes: stay, cur: stay[0].id, box: p.st.box } : fresh();
  p.base = {};
  p.held = false;
  if (p === at) st = p.st;
}
