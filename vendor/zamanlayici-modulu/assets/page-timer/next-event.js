// next-event.js - the next thing that is due

// the events: one setTimeout to the next one (the notice before the end, a task's planned end, the end), never a chain
// Chrome throttles a hidden tab's timers to once a minute only when they are chained (a timer set inside a timer's callback, five
// deep; Chrome 88): the callback hands over to a new task (MessageChannel), so every event timer starts a chain of its own
var evT = 0,
  tickT = 0,
  endShown = null,
  endNote = null,
  mc = null;
try {
  mc = new MessageChannel();
  mc.port1.onmessage = function () {
    check();
  };
} catch (e) {
  mc = null;
}
function next() {
  if (!st.start && status() !== 'ended') return Infinity;
  var e = elapsed(),
    c = [];
  if (st.start && !st.warned && warnAt() < Infinity) c.push(warnAt());
  if (st.start && st.mode === 'exam' && st.plan && task() < st.plan.length - 1 && st.taskNoted < task())
    c.push(cum(task()));
  if (counts() && endShown !== chimeKey()) c.push(st.dur * 1000);
  return c.length ? Math.max(0, Math.min.apply(null, c) - e) : Infinity;
}
function schedule() {
  if (evT) {
    clearTimeout(evT);
    evT = 0;
  }
  var d = next();
  if (d < Infinity)
    evT = setTimeout(
      function () {
        evT = 0;
        if (mc) mc.port2.postMessage(0);
        else check();
      },
      Math.min(d + 25, 2147483000)
    );
  planChime();
  wake();
  tick();
}
function check() {
  var s = status(),
    e = elapsed();
  if (st.start && !st.warned && warnAt() <= e) {
    st.warned = true;
    if (s !== 'ended') {
      PC.notify(mt('{n} minutes left', { n: Math.round(warnLead() / 60) }), { lang: lang() });
      emit('warn', { left: Math.ceil(remain() / 1000) });
    }
    saveQuiet();
  }
  if (
    st.start &&
    st.mode === 'exam' &&
    st.plan &&
    st.taskNoted < task() &&
    task() < st.plan.length - 1 &&
    cum(task()) <= e
  ) {
    var i = task();
    st.taskNoted = i;
    if (s !== 'ended') {
      PC.notify(mt('{task}: the planned time is up. Next: {next}', { task: taskName(i), next: taskName(i + 1) }), {
        lang: lang(),
      });
      emit('task', { task: i });
    }
    saveQuiet();
  }
  if (s === 'ended') ended();
  schedule();
  draw(true);
}
function taskName(i) {
  return (st.plan && st.plan[i] && name(st.plan[i].label)) || mt('Task {n}', { n: i + 1 });
}
