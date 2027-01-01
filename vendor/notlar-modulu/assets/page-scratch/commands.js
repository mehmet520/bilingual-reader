// commands.js - Delete Note, bold and italic, Copy All, Download

function nextId() {
  var ids = st.notes
    .map(function (n) {
      return n.id;
    })
    .concat(Object.keys(st.deleted || {}).map(Number))
    .concat([0]);
  return Math.max.apply(null, ids) + 1;
}
// 🗑 Delete Note (ÖNERİ-530): the open note goes at once, Undo brings it back (ui-template §10.11); the last note leaves an empty one
function delNote() {
  var n = cur(),
    at = st.notes.indexOf(n),
    added = null;
  if (!n) return;
  if (ed && host() && host().contains(ed)) change(n, toMd(ed));
  st.deleted = st.deleted || {};
  st.deleted[n.id] = Date.now();
  st.notes.splice(at, 1);
  if (!st.notes.length) {
    added = { id: nextId(), uid: newUid(), name: '', md: '' };
    added.name = mt('Note {n}', { n: added.id });
    st.notes.push(added);
  }
  st.cur = st.notes[Math.min(at, st.notes.length - 1)].id;
  save();
  render();
  var f = host();
  f = f && f.querySelector('.psc-tabs [aria-selected="true"]');
  if (f) f.focus();
  PC.notify(mt('Note deleted'), {
    lang: lang(),
    undo: function () {
      delete (st.deleted || {})[n.id];
      if (!n.v && n.md) n.was = hash(n.md);
      touch(n);
      if (added && !added.md.trim()) {
        st.notes = st.notes.filter(function (x) {
          return x !== added;
        });
        (st.deleted = st.deleted || {})[added.id] = Date.now();
      }
      st.notes.splice(Math.min(at, st.notes.length), 0, n);
      st.cur = n.id;
      save();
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
