// one-panel.js - one panel at a time

var PANELS = [];
var panels = {
  // el: the panel's element, or a function giving it: what opens from inside it (a menu) leaves it open
  add: function (close, el) {
    if (PANELS.indexOf(close) < 0) PANELS.push(close);
    if (el) close.panel = el;
    return panels;
  },
  remove: function (close) {
    var i = PANELS.indexOf(close);
    if (i >= 0) PANELS.splice(i, 1);
    return panels;
  },
  closeOthers: function (keep, from) {
    PANELS.slice().forEach(function (f) {
      var p = typeof f.panel === 'function' ? f.panel() : f.panel;
      if (f !== keep && !(from && p && p.contains(from)))
        try {
          f();
        } catch (e) {
          console.error(e);
        }
    });
    return panels;
  },
};
