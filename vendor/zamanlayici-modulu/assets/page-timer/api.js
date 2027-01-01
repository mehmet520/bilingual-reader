// api.js - T

function stateOf() {
  var s = status(),
    e = elapsed();
  return {
    mode: st.mode,
    status: s,
    elapsed: Math.floor(e / 1000),
    remaining: counts() ? Math.ceil(remain() / 1000) : null,
    dur: st.dur,
    startedAt: st.startedAt,
    endsAt: s === 'running' && counts() ? endWall() : null,
    label: name(st.label),
    plan: st.plan
      ? st.plan.map(function (x) {
          return { label: name(x.label), min: x.min };
        })
      : null,
    task: st.plan ? task() : null,
    laps: st.laps.map(function (x, i) {
      return {
        t: Math.floor(x.t / 1000),
        split: Math.floor((x.t - (i ? st.laps[i - 1].t : 0)) / 1000),
        label: name(x.label),
      };
    }),
    phase: st.mode === 'pomo' ? st.phase : null,
    round: st.mode === 'pomo' ? st.round : null,
    ringer: ringer(),
    startedBy: st.startedBy || null,
    id: st.startId || null,
    key: K,
  };
}
api = {
  start: function (o) {
    return start(o, 'host');
  },
  pause: pause,
  resume: resume,
  reset: function (o) {
    return reset(o, 'host');
  },
  add: add,
  lap: lap,
  setStart: setStart,
  restore: restore,
  startPause: function () {
    return startPause('host');
  },
  next: goNext,
  mode: setMode,
  duration: function (min) {
    return setDur(min * 60);
  },
  state: stateOf,
  on: function (n, f) {
    (hooks[n] = hooks[n] || []).push(f);
    return function () {
      var a = hooks[n],
        i = a ? a.indexOf(f) : -1;
      if (i >= 0) a.splice(i, 1);
    };
  },
  open: open,
  close: close,
  toggle: toggle,
  isOpen: isOpen,
  chip: function () {
    build();
    return chip;
  },
  element: function () {
    build();
    return panel;
  },
  check: check,
  storageKey: K,
  text: mt,
  version: VERSION,
  _debug: function () {
    return {
      tick: !!tickT,
      event: !!evT,
      next: next(),
      chime: nodes.filter(function (n) {
        return !!n.frequency;
      }).length,
      ctx: ctx ? ctx.state : null,
      wake: !!wl,
      tab: TAB,
    };
  },
};
