// keys.js - its key; the pad cleared

// ⇧ S (named scratchpad; the user's decision 28.12.2026): the marked text with its place into the pad (here, so the key is listed only
// on a page that has the pad; Gemini 26); without marked text it only opens the pad (a shortcut to it), adding nothing
PC.keys.add(
  'S',
  function () {
    var sel = getSelection(),
      r = sel && sel.rangeCount && !sel.isCollapsed && String(sel).trim() ? sel.getRangeAt(0) : null;
    if (!r) {
      if (!api.isOpen()) open();
      else if (ed) ed.focus();
      return;
    }
    if (file.parts.toScratch) {
      file.parts.toScratch(r);
      return;
    }
    var q = PC.readText(r, { flat: true }).slice(0, 600);
    if (q.length < 2) return;
    try {
      sel.removeAllRanges();
    } catch (e) {}
    addQuote(q, '');
  },
  {
    id: 'scratchpad',
    label: function () {
      return mt('Add the marked text to the Scratchpad, or open it');
    },
    owner: 'notlar-modulu',
  }
);
// Clear This File's Browser Data… (the page core's 'clear' event): the pad of this page starts empty in memory too, without saving
if (PC.onClear)
  PC.onClear(function (info) {
    [pads.page, pads.folder].forEach(function (p) {
      if (!info.keys || info.keys.indexOf(p.rec.key) >= 0) empty1(p, false);
    });
    if ((panel && !panel.hidden) || (view && view.isConnected)) render();
    if (CP && CP.refresh) CP.refresh();
  });
