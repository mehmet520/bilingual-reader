// setup.js - what the host gives, the events it hears

cfg = cfg || {};
var SP = cfg.settings || null;
var mt = PC.texts(TEXT, cfg),
  lang = mt.lang;
var now =
  typeof cfg.now === 'function'
    ? cfg.now
    : function () {
        return Date.now();
      };
var modes = (cfg.modes || MODES).filter(function (m) {
  return MODES.indexOf(m) >= 0;
});
if (!modes.length) modes = ['down'];
var presets = (cfg.presets || [60, 45, 30, 20, 10, 5]).map(Number).filter(function (n) {
  return n > 0;
});
var defMin = cfg.defaultMin > 0 ? +cfg.defaultMin : presets[0] || 30;
var warnFrom = cfg.warnFrom != null ? +cfg.warnFrom : 60; // minutes: the notice before the end only for countdowns this long
// the exam's own length: the last one the host started (start({mode: 'exam', min})) or set while idle, else the host's examMinutes,
// else its plan's sum, else the countdown's default; the panel's Start uses it too
var examMin = cfg.examMinutes > 0 ? +cfg.examMinutes : 0,
  examMem = null;
function examDefault(plan) {
  return examMem || (examMin ? examMin * 60 : plan ? total(plan) * 60 : defMin * 60);
}
var PAGE = cfg.page || PC.pagePath(),
  TAB = Math.random().toString(36).slice(2, 10),
  uid = 'ptm-' + TAB.slice(0, 5);
var DEF = Object.assign(
  { warn: 5, sound: true, volume: 60, focus: 25, short: 5, long: 15, rounds: 4, wake: false },
  cfg.defaults || {}
);
var ROW = {
  warn: 'timerWarn',
  sound: 'timerSound',
  volume: 'timerVolume',
  focus: 'timerFocus',
  short: 'timerShort',
  long: 'timerLong',
  rounds: 'timerRounds',
  wake: 'timerWake',
};
var hooks = {},
  api;
function name(x) {
  return typeof x === 'string' ? x : x ? x[lang()] || x.en || '' : '';
}
// every event says who started the timer (startedBy: 'host' | 'panel' | 'key') and the id and label given to start()
function emit(n, d) {
  d = d || {};
  if (d.startedBy === undefined) d.startedBy = st.startedBy || null;
  if (d.id === undefined) d.id = st.startId || null;
  if (d.label === undefined) d.label = name(st.label);
  (hooks[n] || []).slice().forEach(function (f) {
    try {
      f(d || {}, api);
    } catch (e) {
      console.error(e);
    }
  });
  if (n !== 'change') emit('change', { why: n });
}
