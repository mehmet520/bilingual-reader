// chime.js - the sound at the end

// sound: a chime synthesised by Web Audio (offline, no file) on a context opened by the reader's click; the end's chime is
// scheduled on its clock at Start (ctx.currentTime + the time left), so it plays without a timer of the page (Safari and iOS play
// only from a context started by a click; a context made by a timer stays silent: WebKit 190410)
var ctx = null,
  nodes = [],
  chimeFor = null;
function audio() {
  var AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  if (!ctx || ctx.state === 'closed')
    try {
      ctx = new AC();
    } catch (e) {
      ctx = null;
      return null;
    }
  if (ctx.state === 'suspended' && ctx.resume)
    try {
      ctx.resume();
    } catch (e) {}
  return ctx;
}
function chime(c, t, keep) {
  var vol = Math.max(0, Math.min(1, (+opt('volume') || 60) / 100)) * 0.3;
  [0, 1.1].forEach(function (rep) {
    [
      [1046.5, 0],
      [1318.5, 0.18],
      [1568, 0.36],
    ].forEach(function (n) {
      try {
        var o = c.createOscillator(),
          gn = c.createGain(),
          at = t + rep + n[1];
        o.type = 'sine';
        o.frequency.value = n[0];
        gn.gain.setValueAtTime(0.0001, at);
        gn.gain.exponentialRampToValueAtTime(vol, at + 0.015);
        gn.gain.exponentialRampToValueAtTime(0.0001, at + 0.9);
        o.connect(gn);
        gn.connect(c.destination);
        o.start(at);
        o.stop(at + 0.95);
        keep.push(o, gn);
      } catch (e) {}
    });
  });
}
function unchime() {
  nodes.forEach(function (n) {
    try {
      if (n.stop) n.stop(0);
    } catch (e) {}
    try {
      n.disconnect();
    } catch (e) {}
  });
  nodes = [];
  chimeFor = null;
}
function chimeKey() {
  return st.startedAt + ':' + st.dur + ':' + st.phase + ':' + st.round;
}
function planChime() {
  var want =
    ctx && ctx.state !== 'closed' && st.start && counts() && ringer() && opt('sound') !== false && remain() > 0;
  if (!want) {
    unchime();
    return;
  }
  var key = chimeKey() + ':' + Math.round(endWall() / 1000) + ':' + opt('volume');
  if (chimeFor === key) return;
  unchime();
  chimeFor = key;
  chime(ctx, ctx.currentTime + remain() / 1000, nodes);
}
// after a reload the context waits for the reader's next click or key on the page (a browser lets sound start only from one)
function arm() {
  var f = function () {
    if (!st.start || !counts()) return;
    audio();
    if (!st.ringer) claim();
    planChime();
    if (ctx) {
      document.removeEventListener('pointerdown', f, true);
      document.removeEventListener('keydown', f, true);
    }
  };
  document.addEventListener('pointerdown', f, true);
  document.addEventListener('keydown', f, true);
}
