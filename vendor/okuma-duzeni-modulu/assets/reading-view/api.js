// api.js - RV

var RV = {
  start: begin,
  show: show,
  next: () => go(1),
  prev: () => go(-1),
  step: step,
  near: (d) => near(d),
  current: () => (cur ? cur.id : ''),
  section: () => cur,
  sections: shown,
  title: (id) => (byId(id) ? titleOf(byId(id)) : ''),
  view: () => view,
  setView: function (v) {
    if (SP) SP.set('view', v);
    else {
      cfg.view = v;
      setView(v);
    }
  },
  isRead: isRead,
  markRead: markRead,
  part: part,
  reveal: function (sel, open) {
    REV.push([sel, open]);
  },
  revealable: () => ['.rv-off'].concat(REV.map((r) => r[0])).join(', '),
  holdBar: function (ms) {
    unpin(); // the tool takes over the scrolling
    holdBar(ms);
  },
  bar: () => !hiddenBar(),
  progress: () => state,
  refresh: refresh,
  on: function (name, f) {
    (hooks[name] = hooks[name] || []).push(f);
    return function () {
      hooks[name] = hooks[name].filter((x) => x !== f);
    };
  },
};
