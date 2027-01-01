// read-marks.js - Mark as Read

var read = [];
function without(a, b) {
  return a.filter((x) => b.indexOf(x) < 0);
}
PC.pageKeys.add(() => [].concat((cfg.former && cfg.former.view) || []));
var MARKS = PC.kept(cfg.key + '@' + page + '.read', {
  page: true,
  store: store,
  what: () => mt('read marks'),
  valid: Array.isArray,
  mend: PC.mendList((x) => typeof x === 'string'),
  value: () => (read.length ? read : null),
  merge: function (theirs, was) {
    read = PC.laid.set(read, was, theirs);
  },
  clear: function (was) {
    read = PC.laid.set(read, was, []);
  },
  changed: drawMarks,
});
// the records of the tool before it used this module: each state taken over once (PageCore.former). They stay: a page of the former version in the same browser lives from them, and what its
// reader marks there later comes over too. former: {read: [key or {key, when(ids)}], view: [key], toView(text), place: [key],
// toPlace({key: text})}; a text is what the storage holds
function isRead(id) {
  return read.indexOf(id) >= 0;
}
function markRead(id, on) {
  if (on === isRead(id)) return;
  read = on ? read.concat(id) : without(read, [id]);
  MARKS.save();
  drawMarks();
  // said both ways: the sign beside the button goes away with the mark, and a screen reader heard nothing then
  PC.say(mt(on ? 'Marked as read' : 'Marked as unread'));
  fire('read', { id: id, on: on });
}
function drawMarks() {
  secs.forEach(function (s) {
    var row = s.row;
    var on = isRead(s.id);
    if (!row) return;
    row.classList.toggle('rv-on', on);
    row.firstChild.textContent = on ? mt('✓ Read') : '';
    row.lastChild.textContent = mt(on ? 'Mark as Unread' : 'Mark as Read');
    row.lastChild.title = mt(
      on ? 'Takes the mark off this section' : 'Marks this section as read: ✓ here and in the contents'
    );
  });
  progress();
  fire('marks', read.slice());
}
