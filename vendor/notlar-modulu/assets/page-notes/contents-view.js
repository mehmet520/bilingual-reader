// contents-view.js - Clear This File's Browser Data…, and the view in the Contents panel

// Clear This File's Browser Data… (the page core's 'clear' event); the page leaves the folder, the notes file in it stays as it is
if (PC.onClear)
  PC.onClear(function (info) {
    if (info.keys && info.keys.indexOf(KEY) < 0) return;
    emptied();
    drawMarks();
    drawLists();
    if (CP && CP.refresh) CP.refresh();
  });
function contentsView() {
  if (!CP || !CP.addView) return;
  CP.addView({
    id: 'notes',
    title: function () {
      return mt('Sticky Notes');
    },
    render: function (el) {
      list(el);
    },
  });
  CP.add({
    id: 'pnt-notes',
    title: function () {
      return mt('Sticky Notes');
    },
    count: function () {
      return notes.length;
    },
    countLabel: function () {
      return notes.length === 1 ? mt('1 note') : mt('{n} notes', { n: notes.length });
    },
    order: 50,
    onSelect: function () {
      CP.show('notes');
    },
  });
}
contentsView();
