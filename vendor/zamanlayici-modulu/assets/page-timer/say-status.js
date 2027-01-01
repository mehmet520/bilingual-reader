// say-status.js - the chip's name, the lines of the panel

var chipWas = null;
function chipLabel(s, sec) {
  if (s === 'idle') return mt('Timer');
  var t = dur(sec);
  return s === 'ended'
    ? mt('Timer: time is up, {t} over', { t: t })
    : s === 'paused'
      ? counts()
        ? mt('Timer: paused, {t} left', { t: t })
        : mt('Stopwatch: paused at {t}', { t: t })
      : counts()
        ? mt('Timer: {t} left, running', { t: t })
        : mt('Stopwatch: {t}, running', { t: t });
}
function dur(sec) {
  var h = Math.floor(sec / 3600),
    m = Math.floor((sec % 3600) / 60);
  return h ? mt('{h} h {m} min', { h: h, m: m }) : m ? mt('{m} min', { m: m }) : mt('{n} s', { n: sec });
}
function stText(s) {
  if (s === 'idle') return '';
  if (s === 'paused') return mt('Paused');
  if (s === 'ended') return mt('Time was up at {t}', { t: clock(endWall()) });
  return counts()
    ? mt('Ends at {t}', { t: clock(endWall()) })
    : mt('Started at {t}', { t: clock(st.startedAt || now()) });
}
function subText() {
  if (st.mode === 'pomo')
    return mt(PHASE_NAME[st.phase]) + ' · ' + mt('Round {r} of {n}', { r: st.round, n: +opt('rounds') || 4 });
  return name(st.label);
}
function taskText(s) {
  if (!st.plan || s === 'idle' || !(st.mode === 'exam' || st.mode === 'up')) return '';
  var i = task();
  if (i >= st.plan.length) return mt('All tasks done');
  var t = mt('Task {i} of {n}: {name}', { i: i + 1, n: st.plan.length, name: taskName(i) });
  if (st.mode === 'exam' && st.startedAt) {
    var left = cum(i) - elapsed();
    t +=
      ' · ' +
      (left >= 0
        ? mt('planned until {t} ({m} min left)', { t: clock(now() + left), m: Math.ceil(left / 60000) })
        : mt('{m} min over its planned time', { m: Math.floor(-left / 60000) }));
  }
  return t;
}
function lapsList() {
  var ol = $('.ptm-laps'),
    L = st.laps;
  ol.hidden = !L.length;
  if (!L.length) {
    ol.innerHTML = '';
    return;
  }
  ol.setAttribute('aria-label', st.plan ? mt('Done tasks') : mt('Laps'));
  ol.innerHTML = L.map(function (x, i) {
    var prev = i ? L[i - 1].t : 0,
      split = Math.floor(x.t / 1000) - Math.floor(prev / 1000),
      done = name(x.label)
        ? mt('{task} done', { task: name(x.label) })
        : st.plan || st.mode === 'exam'
          ? mt('Task {n} done', { n: i + 1 })
          : mt('Lap {n}', { n: i + 1 });
    var plan = st.plan && st.plan[i] ? st.plan[i].min * 60 : null,
      diff = plan != null ? split - plan : null;
    return (
      '<li><span class="ptm-ln">' +
      esc(done) +
      '</span><span class="ptm-lt">' +
      esc(ms2(split)) +
      '</span>' +
      (plan != null
        ? '<span class="ptm-lp">' +
          esc(mt('plan {t}', { t: ms2(plan) })) +
          ' · ' +
          esc(diff <= 0 ? mt('{t} under', { t: ms2(-diff) }) : mt('{t} over', { t: ms2(diff) })) +
          '</span>'
        : '<span class="ptm-lp">' + esc(mt('total {t}', { t: hms(x.t / 1000) })) + '</span>') +
      '</li>'
    );
  })
    .reverse()
    .join('');
}
