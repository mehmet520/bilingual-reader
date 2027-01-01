// commands.js - start, pause, reset, laps, phases

function baseDur() {
  if (st.mode === 'pomo') return phaseMin(st.phase) * 60;
  return st.setDur || (st.mode === 'exam' && st.plan ? total(st.plan) * 60 : st.dur);
}
function gesture() {
  audio();
  st.ringer = TAB;
}
function begin() {
  st.start = now();
  st.acc = 0;
  st.paused = false;
  st.startedAt = st.start;
  st.rang = false;
  st.warned = false;
  st.taskNoted = -1;
  st.laps = [];
  st.ringer = TAB;
  endShown = null;
  if (st.mode === 'exam' && st.plan && !st.fixedDur) st.dur = total(st.plan) * 60;
  if (st.mode !== 'pomo') st.setDur = st.dur;
}
// start(): the reader's Start, or the host's start({mode, min, sec, label, plan, source}) (the mock exam's button); it returns
// {startedAt} and emits 'start' with it, so the host writes its start field
function start(o, by) {
  o = o || {};
  by = by || 'host';
  var before = started() && status() !== 'ended' ? JSON.parse(JSON.stringify(st)) : null,
    ran = before ? elapsed() : 0;
  if (o.mode || o.min || o.sec || o.plan || o.label != null) {
    var m = o.mode && MODES.indexOf(o.mode) >= 0 ? o.mode : st.mode;
    closeEnd();
    title(false);
    var plan = o.plan !== undefined ? normPlan(o.plan) : m === 'exam' ? normPlan(cfg.plan) : null;
    st = Object.assign(fresh(m), { mode: m, plan: plan, rev: st.rev });
    if (o.min || o.sec) {
      st.dur = Math.max(1, Math.round((+o.min || 0) * 60 + (+o.sec || 0)));
      st.fixedDur = m === 'exam';
      if (m === 'exam') examMem = st.examDur = st.dur;
    } else if (m === 'exam') {
      st.dur = examDefault(plan);
      st.fixedDur = !!(examMem || examMin);
    } else if (m === 'pomo') st.dur = phaseMin('focus') * 60;
    else st.dur = Math.max(1, st.dur);
    st.label = names(o.label);
  } else if (started()) return { startedAt: st.startedAt, before: null };
  st.startedBy = by;
  st.startId = o.id != null ? String(o.id) : null;
  audio();
  begin();
  save();
  schedule();
  draw(true);
  var d = {
    startedAt: st.startedAt,
    mode: st.mode,
    dur: st.dur,
    label: name(st.label),
    source: o.source || 'user',
    startedBy: by,
    id: st.startId,
  };
  if (backNote) backNote.close('replaced');
  emit('start', d);
  if (before && o.undo !== false)
    backNote = PC.notify(
      mt('The timer was started anew (the one before had run {t}).', { t: dur(Math.floor(ran / 1000)) }),
      {
        lang: lang(),
        undo: function () {
          restore(before);
        },
        onClose: function () {
          backNote = null;
        },
      }
    );
  return { startedAt: st.startedAt, before: before };
}
// restore(before): the timer a start() took the place of, as if it had never been stopped: a running one has counted on, a paused one stands where it stood.
// The hosts hear 'reset' for the timer that goes and 'start' for the one that is back (both with by: 'restore')
var backNote = null;
function restore(before) {
  var o = parse(JSON.stringify(before || null));
  if (!o || (!o.start && !o.paused)) return api;
  if (backNote) backNote.close('replaced');
  if (started())
    emit('reset', {
      startedAt: st.startedAt,
      label: name(st.label),
      mode: st.mode,
      source: 'user',
      startedBy: st.startedBy || null,
      id: st.startId || null,
      by: 'restore',
    });
  closeEnd();
  title(false);
  unchime();
  o.rev = st.rev;
  st = o;
  if (st.examDur > 0) examMem = st.examDur;
  endShown = null;
  gesture();
  st.warned = st.warned || warnAt() <= elapsed(); // what came due meanwhile is not told late
  for (var i = Math.max(0, st.taskNoted); st.plan && i < st.plan.length - 1; i++)
    if (cum(i) <= elapsed()) st.taskNoted = i;
  save();
  emit('start', {
    startedAt: st.startedAt,
    mode: st.mode,
    dur: st.dur,
    label: name(st.label),
    source: 'user',
    startedBy: st.startedBy || null,
    id: st.startId || null,
    by: 'restore',
  });
  check();
  return api;
}
function pause() {
  if (!st.start || status() === 'ended') return api;
  st.acc = elapsed();
  st.start = null;
  st.paused = true;
  save();
  schedule();
  draw(true);
  emit('pause');
  return api;
}
function resume() {
  if (!st.paused || st.start) return api;
  gesture();
  st.start = now();
  st.paused = false;
  save();
  schedule();
  draw(true);
  emit('resume');
  return api;
}
// by: who resets ('host', 'panel', 'notice', 'key'); the event also says who had started it (startedBy, id, label): a host clears its own
// start field only for a timer it started
function reset(o, by) {
  o = o || {};
  var was = {
    startedAt: st.startedAt,
    label: name(st.label),
    mode: st.mode,
    source: o.source || 'user',
    startedBy: st.startedBy || null,
    id: st.startId || null,
    by: by || 'host',
  };
  closeEnd();
  title(false);
  unchime();
  var keep = { mode: st.mode, plan: st.plan, dur: st.mode !== 'pomo' ? st.setDur : null, fixed: st.fixedDur };
  st = Object.assign(fresh(keep.mode), { plan: keep.plan, rev: st.rev, fixedDur: keep.fixed });
  if (st.mode === 'exam' && st.plan && !keep.fixed) st.dur = total(st.plan) * 60;
  if (keep.dur) {
    st.dur = keep.dur;
    st.setDur = keep.dur;
  }
  endShown = null;
  save();
  schedule();
  draw(true);
  emit('reset', was);
  return api;
}
// +1 min, +5 min: while it runs or is paused the end moves; in overtime the countdown starts again with that much time from now
function add(sec) {
  sec = +sec || 60;
  if (!counts()) return api;
  if (!started()) {
    st.dur = Math.min(24 * 3600 - 60, st.dur + sec);
    st.setDur = st.dur;
    save();
    draw(true);
    return api;
  }
  var s = status();
  if (s === 'ended') {
    st.dur = Math.ceil(elapsed() / 1000) + sec;
    st.rang = false;
    st.warned = true;
    endShown = null;
    closeEnd();
    title(false);
  } else st.dur += sec;
  if (st.mode === 'exam') st.fixedDur = true;
  gesture();
  save();
  schedule();
  draw(true);
  emit('add', { sec: sec });
  return api;
}
function lap() {
  if (!(st.mode === 'up' || st.mode === 'exam') || !started()) return api;
  if (st.plan && st.laps.length >= st.plan.length) return api;
  var i = st.laps.length,
    t = elapsed();
  st.laps.push({ t: t, label: st.plan ? st.plan[i].label : '' });
  if (st.mode === 'exam' && st.taskNoted < i) st.taskNoted = i; // its planned end is not told any more
  save();
  schedule();
  draw(true);
  emit('lap', { lap: i, t: t });
  return api;
}
function nextPhase() {
  var n = Math.max(1, +opt('rounds') || 4);
  if (st.phase === 'focus')
    return st.round >= n ? { phase: 'long', round: st.round } : { phase: 'short', round: st.round };
  return { phase: 'focus', round: st.phase === 'long' ? 1 : st.round + 1 };
}
function goNext() {
  if (st.mode !== 'pomo') return api;
  var nx = nextPhase();
  closeEnd();
  title(false);
  st.phase = nx.phase;
  st.round = nx.round;
  st.dur = phaseMin(nx.phase) * 60;
  var keepAt = st.startedAt;
  begin();
  st.startedAt = keepAt || st.start;
  save();
  schedule();
  draw(true);
  emit('phase', { phase: st.phase, round: st.round });
  return api;
}
// the host moves a running countdown: the reader changed its start time (the mock exam's start field)
function setStart(ts) {
  ts = +ts;
  if (!ts || !started()) return api;
  var e = Math.max(0, now() - ts);
  if (st.start) {
    st.start = now() - e;
    st.acc = 0;
  } else st.acc = e;
  st.startedAt = ts;
  endShown = null;
  if (counts() && remain() > 0) {
    st.rang = false;
    closeEnd();
    title(false);
  }
  st.warned = warnAt() <= elapsed(); // a point already passed is not told any more; one still ahead is told then
  st.taskNoted = -1;
  for (var i = 0; st.plan && i < st.plan.length - 1; i++)
    if (cum(i) <= elapsed() || i < st.laps.length) st.taskNoted = i;
  save();
  emit('move', { startedAt: ts });
  check(); // an end it moved into the past is handled at once ("Time was up at …")
  return api;
}
// Start / Pause / Resume in one (the panel's first button and ⇧ Z)
function startPause(by) {
  var s = status(),
    quiet = by !== 'key' || isOpen();
  if (s === 'idle') {
    start(null, by);
    if (!quiet)
      PC.notify(counts() ? mt('Timer started; ends at {t}', { t: clock(endWall()) }) : mt('Stopwatch started'), {
        lang: lang(),
      });
  } else if (s === 'running') {
    pause();
    if (!quiet) PC.notify(mt('Timer paused'), { lang: lang() });
  } else if (s === 'paused') {
    resume();
    if (!quiet)
      PC.notify(counts() ? mt('Timer resumed; ends at {t}', { t: clock(endWall()) }) : mt('Stopwatch resumed'), {
        lang: lang(),
      });
  } else if (st.mode === 'pomo') {
    gesture();
    goNext();
  } else open();
  return api;
}
function setMode(m) {
  if (started() || modes.indexOf(m) < 0 || m === st.mode) return api;
  var d = st.mode === 'down' ? st.setDur || st.dur : null;
  st = Object.assign(fresh(m), { rev: st.rev });
  if (m === 'down' && d) {
    st.dur = d;
    st.setDur = d;
  }
  save();
  draw(true);
  emit('mode', { mode: m });
  return api;
}
function setDur(sec) {
  if (started() || !counts()) return api;
  st.dur = Math.max(60, Math.min(24 * 3600 - 60, Math.round(sec)));
  st.setDur = st.dur;
  if (st.mode === 'exam') {
    examMem = st.examDur = st.dur;
    st.fixedDur = true;
  }
  save();
  draw(true);
  return api;
}
