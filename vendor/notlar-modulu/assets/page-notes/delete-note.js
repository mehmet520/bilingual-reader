// delete-note.js - the window as a panel of the page; a note deleted, with Undo

// the note window as one of the page's panels (the page core's register): another panel opening closes it, its text is kept
var DH = 'pnt-dh-' + Math.random().toString(36).slice(2, 7);
function closeWin() {
  if (dlg && dlg.open) dlg.close('panel');
}
PC.panels.add(closeWin);
function byId(id) {
  for (var i = 0; i < notes.length; i++) if (notes[i].id === id) return notes[i];
  return null;
}
function drop(id) {
  var n = byId(id);
  if (!n) return;
  notes.splice(notes.indexOf(n), 1);
  delete ranges[id];
  save();
  drawMarks();
}
// the notes deleted here, {id: {text}}: one that comes back with another text was changed in another copy
var dropped = {};
function remove(id) {
  var n = byId(id);
  if (!n) return;
  var at = notes.indexOf(n);
  notes.splice(at, 1);
  dropped[id] = { text: textOf(n) };
  var r = ranges[id];
  delete ranges[id];
  save();
  drawMarks();
  PC.notify(mt('Note deleted'), {
    lang: lang(),
    undo: function () {
      delete dropped[id];
      // another copy had changed it: it is here again, with the newer text
      if (!byId(id)) {
        V.touch(n, doc.me());
        n.h = textHash(textOf(n));
        n.updated = stamp(n);
        notes.splice(Math.min(at, notes.length), 0, n);
        ranges[id] = r || resolve(n);
        n.lost = !ranges[id];
        save();
        drawMarks();
      }
      var mk = markOf(id);
      if (mk) mk.focus({ preventScroll: true });
    },
  }); // the focus on the note brought back (the review's L9)
}
