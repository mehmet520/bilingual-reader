// status.js - how far it is

function elapsed() {
  return st.acc + (st.start ? Math.max(0, now() - st.start) : 0);
}
function counts() {
  return st.mode !== 'up';
}
function started() {
  return !!st.start || !!st.paused;
}
function remain() {
  return st.dur * 1000 - elapsed();
}
function status() {
  if (!started()) return 'idle';
  if (counts() && remain() <= 0) return 'ended';
  return st.start ? 'running' : 'paused';
}
function endWall() {
  return now() + remain();
}
function ringer() {
  return st.ringer === TAB;
}
function warnLead() {
  return (st.mode === 'down' || st.mode === 'exam') && st.dur >= warnFrom * 60 ? (+opt('warn') || 0) * 60 : 0;
}
function warnAt() {
  var w = warnLead();
  return w && st.dur > w ? (st.dur - w) * 1000 : Infinity;
}
function cum(i) {
  var s = 0;
  for (var k = 0; k <= i && st.plan && k < st.plan.length; k++) s += st.plan[k].min * 60;
  return s * 1000;
}
function task() {
  return st.plan ? Math.min(st.laps.length, st.plan.length) : st.laps.length;
}
