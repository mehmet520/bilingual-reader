// record.js - the timer as it is kept in the browser

// the state: timestamps, so it runs on while the page is hidden, after a reload and in another tab
// {v: 2, mode, dur (s, the countdown's length), start (ms: when the running part began; null when paused or idle), acc (ms before it),
//  paused, startedAt (ms of the first Start), label, plan [{label, min}], laps [{t (ms elapsed), label}], phase, round,
//  warned, taskNoted (the last task whose planned time was told), rang (the end was handled), ringer (the tab that plays the chime),
//  setDur (the length set before Start: Reset goes back to it), fixedDur (the host gave the length), rev}
function fresh(mode) {
  var m = modes.indexOf(mode) >= 0 ? mode : modes[0],
    plan = m === 'exam' ? normPlan(cfg.plan) : null; // the host's plan is the exam's; a stopwatch gets one only from start({plan})
  var s = {
    v: 2,
    mode: m,
    dur: defMin * 60,
    start: null,
    acc: 0,
    paused: false,
    startedAt: null,
    label: '',
    plan: plan,
    laps: [],
    phase: 'focus',
    round: 1,
    warned: false,
    taskNoted: -1,
    rang: false,
    ringer: null,
    setDur: null,
    fixedDur: false,
    examDur: examMem,
    startedBy: null,
    startId: null,
    rev: 0,
  };
  if (m === 'pomo') s.dur = phaseMin('focus') * 60;
  if (m === 'exam') {
    s.dur = examDefault(plan);
    s.fixedDur = !!(examMem || examMin);
  }
  return s;
}
function total(plan) {
  return (plan || []).reduce(function (a, x) {
    return a + x.min;
  }, 0);
}
function phaseMin(ph) {
  return Math.max(1, +opt(ph === 'short' ? 'short' : ph === 'long' ? 'long' : 'focus') || 25);
}
// the older form of the study page ({mode, dur, acc, start, paused, beeped}; timer.js): carried over once, the old key removed
function fromV1(o) {
  var s = fresh(o.mode === 'up' ? 'up' : 'down');
  s.mode = o.mode === 'up' ? 'up' : 'down';
  s.dur = +o.dur > 0 ? +o.dur : s.dur;
  s.acc = +o.acc || 0;
  s.start = o.start ? +o.start : null;
  s.paused = !!o.paused;
  s.startedAt = s.start ? s.start - s.acc : s.paused ? now() - s.acc : null;
  s.rang = !!o.beeped;
  s.setDur = s.dur;
  s.warned = s.mode === 'down' && s.dur * 1000 - s.acc - (s.start ? now() - s.start : 0) <= (+opt('warn') || 0) * 60000;
  return s;
}
// a kept timer of a kind this page does not offer (cfg.modes; the page offered it before): the first kind on offer that counts down too, with the
// length and what runs kept; idle without a counterpart: a new one. A running one without a counterpart goes on until Reset, and the
// host's own start() may use any kind
function offered(s) {
  var on = !!s.start || !!s.paused;
  if (modes.indexOf(s.mode) >= 0 || (on && s.startedBy === 'host')) return s;
  var m =
    s.mode === 'up'
      ? null
      : ['down', 'exam', 'pomo'].filter(function (x) {
          return modes.indexOf(x) >= 0;
        })[0];
  if (!m) return on ? s : fresh();
  var n = fresh(m),
    len = s.mode === 'pomo' ? null : s.setDur || s.dur;
  if (on)
    ['start', 'acc', 'paused', 'startedAt', 'label', 'warned', 'rang', 'ringer', 'startedBy', 'startId', 'dur'].forEach(
      function (k) {
        n[k] = s[k];
      }
    );
  else if (len && m !== 'pomo') n.dur = len;
  if (len && m !== 'pomo') n.setDur = len;
  if (m === 'exam') n.fixedDur = true;
  n.rev = s.rev;
  return n;
}
function parse(raw) {
  if (!raw) return null;
  var o;
  try {
    o = JSON.parse(raw);
  } catch (e) {
    return null;
  }
  if (!o || typeof o !== 'object' || !o.mode) return null;
  if (o.v !== 2) return offered(fromV1(o));
  var s = fresh(o.mode);
  Object.keys(s).forEach(function (k) {
    if (o[k] !== undefined) s[k] = o[k];
  });
  if (MODES.indexOf(s.mode) < 0) s.mode = modes[0];
  s.laps = Array.isArray(s.laps) ? s.laps : [];
  s.plan = normPlan(s.plan);
  return offered(s);
}
function load() {
  var raw = null;
  try {
    raw = localStorage.getItem(K);
  } catch (e) {}
  var s = parse(raw);
  lastRaw = raw;
  if (s && raw && JSON.parse(raw).v !== 2) {
    st = s;
    save();
  } // the older form under the same key: written in the new one
  if (!s) {
    [].concat(cfg.migrateFrom || []).some(function (old) {
      if (old === K) return false;
      // each state once; the older key stays: a page of that version in this browser goes on with it
      var f = PageCore.former(old, { by: K, page: true });
      var o = f && parse(f.text);
      if (!o) return false;
      st = o;
      if (save()) f.took(); // no room for the new form: read again at the next opening
      s = o;
      return true;
    });
  }
  return s || fresh(cfg.mode);
}
var st = fresh(cfg.mode),
  lastRaw = null;
// lastRaw: the record as this copy of the page last wrote or read it. A write that fails (storage full or blocked) leaves it: the older record still
// stored is not another tab's newer one, so the timer runs on in memory; said once
var keptNote = false;
function save() {
  st.rev = (st.rev || 0) + 1;
  var raw = JSON.stringify(st);
  try {
    localStorage.setItem(K, raw);
    lastRaw = raw;
    keptNote = false;
    PC.stored();
    return true;
  } catch (e) {}
  if (started() && !keptNote) {
    keptNote = true;
    PC.notify(
      mt(
        'The timer could not be kept in this browser (its storage is full or blocked). It runs on while this page stays open.'
      ),
      { stay: true, lang: lang() }
    );
  }
  return false;
}
// a write the page makes by itself (the end handled): another tab's newer state wins, nothing of the reader's is overwritten
function saveQuiet() {
  var cur = null;
  try {
    cur = localStorage.getItem(K);
  } catch (e) {}
  if (cur && cur !== lastRaw) {
    var o = parse(cur);
    if (o && o.rev !== st.rev) {
      adopt(o, cur);
      return false;
    }
  }
  save();
  return true;
}
st = load();
if (st.examDur > 0) examMem = st.examDur;
