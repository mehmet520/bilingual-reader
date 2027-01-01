// commands.js - Delete Note, bold and italic, Copy All, Download

// 🗑 Delete Note (ÖNERİ-530): the open note goes at once, Undo brings it back (ui-template §10.11), into the pad it was in, whichever is
// shown by then; the last note leaves an empty one
function delNote() {
  var p = at,
    n = cur(),
    i = st.notes.indexOf(n),
    added = null;
  if (!n) return;
  if (ed && host() && host().contains(ed)) change(n, toMd(ed));
  st.deleted = st.deleted || {};
  st.deleted[n.id] = Date.now();
  p.dropped[n.id] = { md: n.md, name: n.name };
  st.notes.splice(i, 1);
  if (!st.notes.length) {
    added = { id: newId(p), uid: newUid(), name: '', md: '' };
    added.name = mt('Note {n}', { n: added.id });
    st.notes.push(added);
  }
  st.cur = st.notes[Math.min(i, st.notes.length - 1)].id;
  save();
  render();
  var f = host();
  f = f && f.querySelector('.psc-tabs [aria-selected="true"]');
  if (f) f.focus();
  PC.notify(mt('Note deleted'), {
    lang: lang(),
    undo: function () {
      var s = p.st,
        back = byUid(p, uidOf(n)); // another copy had changed it: it is here again, with the newer text
      delete p.dropped[n.id];
      if (added && !added.md.trim() && s.notes.indexOf(added) >= 0) {
        s.notes.splice(s.notes.indexOf(added), 1);
        (s.deleted = s.deleted || {})[added.id] = Date.now();
      }
      if (!back) {
        if (
          s.notes.some(function (x) {
            return x.id === n.id;
          })
        )
          n.id = newId(p);
        delete (s.deleted || {})[n.id];
        if (!n.v && n.md) n.was = hash(n.md);
        touch(n, p);
        s.notes.splice(Math.min(i, s.notes.length), 0, n);
      }
      s.cur = (back || n).id;
      save(p);
      if (p !== at) return;
      render();
      var g = host();
      g = g && g.querySelector('.psc-tabs [aria-selected="true"]');
      if (g) g.focus(); // the focus on the tab brought back (the review's L9)
    },
  });
}
function format(f) {
  ed.focus();
  if (f === 'list') listButton('ul');
  else if (f === 'check') listButton('ck');
  else if (f === 'quote') {
    // a quote again: back to a paragraph (Gemini 18)
    var sq = getSelection(),
      qn = sq.anchorNode && (sq.anchorNode.nodeType === 1 ? sq.anchorNode : sq.anchorNode.parentElement),
      bq = qn && qn.closest('blockquote');
    var li = qn && qn.closest('li');
    if (li && ed.contains(li)) {
      var off = caretOffset(li, rangeIn()),
        p = convert(li, 'p');
      tidy();
      placeAt(p, off);
    }
    document.execCommand('formatBlock', false, bq && ed.contains(bq) ? 'p' : 'blockquote');
  } else document.execCommand(f);
  input();
  pressed();
}
function copyAll() {
  PC.copy(allMd()).then(function (good) {
    if (ed && host() && !host().hidden) ed.focus();
    PC.notify(good ? mt('Copied') : mt('Could not copy: select the text and copy it.'), { lang: lang() });
  });
}
function download() {
  doc().download();
}
