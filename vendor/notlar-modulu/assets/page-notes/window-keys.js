// window-keys.js - the window's single keys

// the window's single keys (ÖNERİ-525): through the core's registry, only while the focus is in the window and not in its text field
var inWin = function () {
  return dlg && dlg.open ? dlg : null;
};
// every key has a name (noteWindow.…): the host's keys map may change or turn it off (PageCore.keys.configure); P puts the window
// right of the paragraph or under it (S is the page's sticky-note key; the user's decision 28.12.2026)
function winKey(id, k, run, label, shown) {
  PC.keys.add(
    k,
    function () {
      if (cur && dlg && dlg.open) run(cur.id);
    },
    { id: 'noteWindow.' + id, owner: 'notlar-modulu', scope: inWin, label: label, shown: shown }
  );
}
winKey(
  'delete',
  'Backspace',
  delNote,
  function () {
    return mt('Delete the note (in the note window)');
  },
  '⌫'
);
winKey(
  'deleteForward',
  'Delete',
  delNote,
  function () {
    return mt('Delete the note (in the note window)');
  },
  PC.MAC ? '⌦' : 'Del'
);
winKey(
  'goTo',
  'g',
  function (id) {
    if (dlg.querySelector('.pnt-goto')) dlg.querySelector('.pnt-goto').click();
  },
  function () {
    return mt("Go to the note's place (in the note window)");
  }
);
winKey(
  'place',
  'p',
  function (id) {
    dlg.querySelector('.pnt-side').click();
  },
  function () {
    return mt('Put the note window on the other side (in the note window)');
  }
);
COLOR_IDS.forEach(function (c, i) {
  winKey(
    'color' + (i + 1),
    String(i + 1),
    function () {
      var b = dlg.querySelector('.pnt-col[data-c="' + c + '"]');
      if (b && cur && cur.pick) {
        cur.pick(b);
        b.focus();
      }
    },
    i
      ? null
      : function () {
          return mt('Colour of the note (in the note window)');
        },
    i ? null : '1–6'
  );
});
