// api.js - PR

var api = {
  part: part,
  remove: function (id) {
    var p = find(id);
    if (p) parts.splice(parts.indexOf(p), 1);
    return api;
  },
  parts: function () {
    return parts.map(function (p) {
      return { id: p.id, on: live && p.id in live ? live[p.id] : isOn(p.id), offered: offered(p) };
    });
  }, // while printing: what really prints
  range: range,
  setRange: setRange,
  rangeValue: rangeNow,
  rangeKey: RKEY,
  isOn: isOn,
  set: setOn,
  slot: function (f) {
    slots.push(f);
    return api;
  },
  open: openDialog,
  close: function () {
    if (dlg && dlg.open) dlg.close('cancel');
    return api;
  },
  isOpen: function () {
    return !!(dlg && dlg.open);
  },
  print: print,
  prepare: prepare,
  restore: restore,
  prepared: function () {
    return !!prepared;
  },
  on: function (when, f) {
    if (hooks[when]) hooks[when].push(f);
    return api;
  },
  label: function () {
    return mt('Print…');
  },
  text: mt,
  lang: lang,
  storageKey: KEY,
};
