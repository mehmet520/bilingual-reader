// stored.js - the notes in the browser

// in the browser: {v: 2, notes} (an array of version 1 is read too; version 2.16 kept the deleted notes here
// as well, deleted {id: time} and gone {id: {at, v, h, w}}: the notes file's document takes them over), kept by the page core's record: another open
// copy's change is merged before a write, a full storage is said once with the notes to download (Codex 1), stored text that cannot be
// read is kept aside, not overwritten
// a stored value without its broken notes (null, no quoted text): the sound ones stay
function mend(o, lost) {
  var a = (Array.isArray(o) ? o : o.notes).filter(function (n) {
    if (n && (typeof n.quote === 'string' || typeof n.quote === 'number') && sane(n)) return true;
    lost();
    return false;
  });
  if (Array.isArray(o)) return a;
  o.notes = a;
  if (o.deleted != null && (typeof o.deleted !== 'object' || Array.isArray(o.deleted))) delete o.deleted;
  if (o.gone != null && (typeof o.gone !== 'object' || Array.isArray(o.gone))) delete o.gone;
  return o;
}
// a note from outside (the storage, a file) in the form the page works with: its id goes into the page's HTML and selectors (Gemini 46)
function sane(n) {
  if (!n || typeof n !== 'object') return null;
  ['quote', 'find', 'text', 'place', 'before', 'after', 'anchor'].forEach(function (k) {
    if (n[k] != null && typeof n[k] !== 'string') n[k] = String(n[k]);
  });
  ['offset', 'created', 'updated'].forEach(function (k) {
    if (n[k] != null && typeof n[k] !== 'number') n[k] = +n[k] || 0;
  });
  if (!/^[\w-]{1,64}$/.test(n.id)) n.id = 'n-' + hash(n.id || n.quote + n.text); // the same note gets the same id each time
  if (n.color && !Object.prototype.hasOwnProperty.call(COLORS, n.color)) delete n.color;
  if (n.icon && typeof n.icon !== 'object') delete n.icon;
  delete n.lost;
  ['was', 'h'].forEach(function (k) {
    if (n[k] != null && typeof n[k] !== 'string') delete n[k];
  });
  if (n.v != null) {
    if (typeof n.v === 'object' && !Array.isArray(n.v)) n.v = V.join(n.v);
    else delete n.v;
  }
  if (n.v && n.h !== textHash(textOf(n))) {
    n.v['~'] = Math.max(n.updated || 0, (n.v['~'] || 0) + 1);
    n.h = textHash(textOf(n));
  }
  return n;
}
var rec = PC.record(KEY, {
  store: store,
  page: true,
  valid: function (o) {
    return typeof o === 'object' && (Array.isArray(o) || Array.isArray(o.notes));
  },
  mend: mend,
  unreadable: function () {
    setTimeout(function () {
      PC.notify(mt('Some sticky notes stored in this browser could not be read; they were kept aside.'), {
        stay: true,
        lang: lang(),
      });
    }, 0);
  },
  value: function () {
    return notes.length || former.gone
      ? Object.assign(
          {
            v: 2,
            notes: notes.map(function (n) {
              return bare(n, true);
            }),
          },
          former
        )
      : null;
  },
  merge: function (o, was) {
    mergeTabs(listOf(o), listOf(was));
  },
  clear: function (was) {
    var w = {},
      texts = {};
    listOf(was).forEach(function (n) {
      w[n.id] = n.updated || 0;
      texts[n.id] = textOf(n);
    });
    var here = notes.filter(function (n) {
      return n.id in texts && texts[n.id] !== textOf(n);
    });
    if (here.length)
      NotesFile.stayed(
        'Deleted in another tab but changed here, so the note stays: {names}',
        here.map(function (n) {
          return n.place || mt('Note');
        }),
        lang()
      );
    emptied(function (n) {
      return w[n.id] !== (n.updated || 0);
    });
  },
  changed: function () {
    resolveAll();
    drawLists();
    if (CP && CP.refresh) CP.refresh();
  },
  failed: function () {
    PC.notify(
      mt(
        'These notes could not be kept in this browser (its storage is full or blocked). Download them, or choose a folder.'
      ),
      { stay: true, lang: lang(), action: { label: mt('Download'), run: download } }
    );
  },
});
(function () {
  var o = rec.load();
  if (!o) return;
  if (o.gone) former = { deleted: o.deleted, gone: o.gone };
  file.adopt(doc, 'notes', V.names(o.deleted, o.gone));
  notes = listOf(o).filter(function (n) {
    // a note left as an empty draft (the page closed while its window was open) is not kept
    if (n.draft && String(n.text || '').trim()) delete n.draft;
    return !n.draft;
  });
})();
function listOf(o) {
  return !o ? [] : Array.isArray(o) ? o : o.notes;
}
function saveLocal() {
  return clearing || rec.save();
}
// the notes leave memory and the page (Clear This File's Browser Data…, here or in another open copy), the open window closes without saving:
// else the next save wrote them back (the user's report 28.12.2026); keep(n): notes written here since stay
function emptied(keep) {
  clearing = true;
  var out = notes.filter(function (n) {
    return !keep || !keep(n);
  });
  try {
    if (
      cur &&
      out.some(function (n) {
        return n.id === cur.id;
      })
    ) {
      cur.finish('clear', true);
      if (dlg && dlg.open) dlg.close('clear');
    }
  } catch (e) {
    console.error(e);
  }
  notes = notes.filter(function (n) {
    return out.indexOf(n) < 0;
  });
  out.forEach(function (n) {
    delete ranges[n.id];
  });
  clearing = false;
  if (PV) PV.close('gone');
}
function save() {
  if (clearing) return;
  saveLocal();
  doc.changed();
  shown();
}
function shown() {
  drawLists();
  if (CP && CP.refresh) CP.refresh();
  if (cfg.onChange)
    try {
      cfg.onChange(notes);
    } catch (e) {
      console.error(e);
    }
}
