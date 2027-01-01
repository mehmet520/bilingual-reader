// Mark as Read: the button at the end of each text and the record of the texts read (read, READREC). Uses: storage.js. Used by: modules.js (✓ in the Contents), reset.js.

// The read mark is set by hand: a button at the end of each text (an automatic mark counted every text scrolled past as read)
// Old marks without a file name: all ids are moved to the first file on this page that has them, then deleted
function oldMarks() {
  const o = savedList('readMarks');
  return o.length && o.every((id) => document.getElementById(id)) ? o : [];
}
const read = new Set(),
  READREC = kept(FK('readMarks'), {
    what: () => T('read marks'),
    valid: Array.isArray,
    mend: mendList(isStr),
    value: () => [...read],
    merge: (t, w) => laidSet(read, w, t),
    clear: (w) => laidSet(read, w, []),
    changed: drawRead,
  });
if (store.get(FK('readMarks'))) laidSet(read, [], READREC.load());
else {
  oldMarks().forEach((id) => read.add(id));
  if (read.size && READREC.save(true)) store.remove('readMarks');
}
function markRead(id, on) {
  on ? read.add(id) : read.delete(id);
  READREC.save();
  drawMark(id);
  if (CP) CP.refresh();
}
function drawRead() {
  document.querySelectorAll('main article[id]').forEach((a) => drawMark(a.id));
  if (CP) CP.refresh();
}
function drawMark(id) {
  const on = read.has(id);
  // The state (✓ Read) is a separate label, the button always names the action (Mark as read / Mark as unread)
  const b = document.querySelector('#' + id + ' .readbtn');
  if (b) {
    b.textContent = T(on ? 'Mark as Unread' : 'Mark as Read');
    b.parentElement.classList.toggle('on', on);
  }
}
document.querySelectorAll('article:not(.empty)').forEach((a) => {
  const row = document.createElement('div');
  row.className = 'readrow';
  row.innerHTML = '<span class="readst">' + T('✓ Read') + '</span>';
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'readbtn';
  row.appendChild(b);
  const wl = a.querySelector(':scope>#wm-lists');
  if (wl) wl.before(row);
  else a.appendChild(row);
  b.addEventListener('click', () => markRead(a.id, !read.has(a.id)));
  drawMark(a.id);
});
// Clear This File's Browser Data… names them with their number (SET.pageData) and takes them back in place (RESET)
SET.pageData({
  keys: () => (read.size ? [FK('readMarks')] : []),
  label: () => T(read.size === 1 ? '1 text marked as read' : '{n} texts marked as read', { n: read.size }),
});
RESET.push((file) => {
  if (!file) return;
  read.clear();
  drawRead();
});
