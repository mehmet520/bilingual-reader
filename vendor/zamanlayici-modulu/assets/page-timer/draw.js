// draw.js - the chip and the panel: what they show now

var MODE_TIP = {
  down: 'Counts down from a time you set',
  up: 'Measures how long something takes; Lap keeps a time without stopping',
  pomo: 'Focus and break rounds; their lengths are in Settings',
  exam: 'Counts down an exam and gives each task its planned time',
};
// the display: the whole panel when something changed (full), else only the time; the chip every time
var lastKey = null;
function draw(full) {
  if (!built) return;
  var s = status(),
    e = elapsed(),
    r = remain(),
    ov = s === 'ended',
    c = counts();
  var sec = c ? (ov ? Math.floor(-r / 1000) : Math.ceil(r / 1000)) : Math.floor(e / 1000);
  // the chip: h:mm while it runs (seconds only in the last minute), "+" overtime, ⏸ paused; fixed width, tabular numbers
  chip.hidden = s === 'idle';
  chip.classList.toggle('over', ov);
  chip.classList.toggle('paused', s === 'paused');
  chip.classList.toggle('run', s === 'running');
  var ct = sec < 60 ? mt('{n} s', { n: sec }) : c && !ov ? hm(Math.ceil(r / 60000) * 60) : hm(sec);
  chip.querySelector('.ptm-ct').textContent = (ov ? '+' : '') + ct;
  var ic = s === 'paused' ? 'pause' : 'watch';
  if (chip.dataset.ic !== ic) {
    chip.querySelector('.ptm-ci').innerHTML = svg(ic);
    chip.dataset.ic = ic;
  }
  var cl = chipLabel(s, sec);
  if (chip.getAttribute('aria-label') !== cl) chip.setAttribute('aria-label', cl);
  var tip =
    PC.fill(mt('Shows the timer ({key:timer})')) +
    (s === 'running' && c ? ' · ' + mt('Ends at {t}', { t: clock(endWall()) }) : '');
  if (chip.title !== tip) chip.title = tip;
  if (chip.hidden !== chipWas) {
    chipWas = chip.hidden;
    emit('chip', { shown: !chip.hidden });
  }
  // the panel
  var big = c ? (ov ? '+' : '') + hms(sec) : hms(sec);
  $('.ptm-big').textContent = big;
  $('.ptm-big').setAttribute('aria-label', c ? (ov ? mt('Overtime') : mt('Remaining time')) : mt('Elapsed time'));
  var ring = $('.ptm-ring');
  ring.classList.toggle('none', !c);
  ring.classList.toggle('over', ov);
  if (c) {
    var C = +panel.dataset.c,
      f = ov ? 1 : Math.min(1, Math.max(0, e / (st.dur * 1000)));
    $('.ptm-rf').setAttribute('stroke-dashoffset', (C * (1 - f)).toFixed(2));
    ring.classList.toggle('zero', f < 0.003);
  }
  $('.ptm-st').textContent = stText(s);
  panel.classList.toggle('over', ov);
  var mk = s + ':' + Math.floor(sec / 60);
  if (!full && lastKey === mk) return;
  lastKey = mk;
  panel.classList.toggle('ptm-marks', !!(SP && SP.get) && SP.get(cfg.marks || 'marks') === true); // Differentiate without color: the host's row
  $('.ptm-sub').textContent = subText();
  $('.ptm-modes')
    .querySelectorAll('[data-mode]')
    .forEach(function (b) {
      var on = b.dataset.mode === st.mode;
      b.setAttribute('aria-checked', on ? 'true' : 'false');
      b.tabIndex = on ? 0 : -1;
      b.disabled = started() && !on;
    });
  var idle = s === 'idle',
    setOk = idle && (st.mode === 'down' || (st.mode === 'exam' && !st.plan));
  $('.ptm-set').hidden = !setOk;
  $('.ptm-pre').hidden = !setOk || !presets.length;
  if (setOk && document.activeElement !== $('.ptm-h') && document.activeElement !== $('.ptm-m')) {
    $('.ptm-h').value = Math.floor(st.dur / 3600);
    $('.ptm-m').value = Math.floor((st.dur % 3600) / 60);
  }
  $('.ptm-pre')
    .querySelectorAll('[data-pre]')
    .forEach(function (b) {
      b.setAttribute('aria-pressed', +b.dataset.pre * 60 === st.dur ? 'true' : 'false');
    });
  var info = '';
  if (idle && st.mode === 'pomo')
    info = mt('{f} min focus · {s} min short break · {l} min long break after {n} rounds', {
      f: phaseMin('focus'),
      s: phaseMin('short'),
      l: phaseMin('long'),
      n: +opt('rounds') || 4,
    });
  else if (idle && st.mode === 'exam' && st.plan)
    info = mt('{n} tasks · {m} min', { n: st.plan.length, m: Math.round(st.dur / 60) });
  else if (idle && st.mode === 'up') info = mt('Counts up from 0:00:00.');
  $('.ptm-info').textContent = info;
  $('.ptm-info').hidden = !info;
  var mb = $('.ptm-main'),
    main =
      s === 'idle'
        ? mt('Start')
        : s === 'running'
          ? mt('Pause')
          : s === 'paused'
            ? mt('Resume')
            : st.mode === 'pomo'
              ? mt('Start {phase}', { phase: mt(PHASE_NAME[nextPhase().phase]) })
              : '';
  mb.hidden = !main;
  mb.textContent = main;
  mb.title = PC.fill(
    s === 'idle'
      ? mt('Starts the timer ({key:timer.startPause})')
      : s === 'running'
        ? mt('Stops the time for now; Resume goes on from here ({key:timer.startPause})')
        : s === 'paused'
          ? mt('Goes on from where it stopped ({key:timer.startPause})')
          : mt('Starts the next part of the Pomodoro round ({key:timer.startPause})')
  );
  var rb = $('[data-act="reset"]');
  rb.textContent = mt('Reset');
  rb.disabled = idle;
  rb.title =
    st.mode === 'up'
      ? mt('Stops the stopwatch and sets it back to 0:00:00')
      : mt('Stops the timer and sets it back to {t}', { t: hms(baseDur()) });
  var more = $('.ptm-more'),
    addOk = c && !idle;
  $('[data-act="add1"]').hidden = !addOk;
  $('[data-act="add5"]').hidden = !addOk;
  var lb = $('[data-act="lap"]'),
    lapOk = (st.mode === 'up' || st.mode === 'exam') && !idle;
  lb.hidden = !lapOk;
  lb.textContent = st.mode === 'exam' || st.plan ? mt('Next Task') : mt('Lap');
  lb.disabled = !!(st.plan && st.laps.length >= st.plan.length);
  lb.title = PC.fill(
    st.mode === 'exam' || st.plan
      ? mt('Marks the task as done and starts the next one; keeps its time against the plan ({key:timer.lap})')
      : mt('Keeps the time of this lap without stopping ({key:timer.lap})')
  );
  more.hidden = !addOk && !lapOk;
  var tk = $('.ptm-task'),
    tt = taskText(s);
  tk.textContent = tt;
  tk.hidden = !tt;
  lapsList();
  if (isOpen()) place();
}
