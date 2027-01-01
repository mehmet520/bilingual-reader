// playing.js - play, pause, stop, go

function setState(st) {
  const was = S.st;
  S.st = st;
  if (was !== st && st === 'play') others.say({ from: ID }); // every way into reading: ▶, the lock screen, the headphones
  if (was !== st) emit(st === 'play' ? 'start' : st === 'pause' ? 'pause' : 'stop', {});
}
const clearAll = () => {
  clearTimeout(S.timer);
  clearTimeout(S.vt);
  clearTimeout(AU.timer);
  clearTimeout(AU.kt);
  clearTimeout(AU.wt);
};
// another open page that starts to read makes this one pause: two voices at once help nobody
const ID = Math.random().toString(36).slice(2),
  others = PC.tabs('read-aloud', (d) => {
    if (d && S.st === 'play') pause();
  });
function play() {
  const x = cur(),
    c = clip(x);
  if (!x) return;
  if (!c && hasTTS && !S.u && (speechSynthesis.speaking || speechSynthesis.pending)) cancel(); // an engine that is stuck
  if (!c && noVoice(x.lang)) {
    if (S.st === 'play') pause();
    return;
  }
  open();
  setState('play');
  tapOff();
  wake(true);
  clearTimeout(S.timer);
  // a recording starts at once: iOS takes the first play() only inside the touch, and the first speak() too
  const wait = c ? 0 : S.u ? 80 : Math.max(0, 80 - (Date.now() - S.cx));
  if (S.u) {
    S.gen++;
    S.u = null;
    audStop();
    cancel();
  }
  if (wait) {
    mark(x);
    ui();
    later(wait / 1000);
  } else sayCur();
}
function halt() {
  tapOff();
  audStop();
  S.kick = false;
  S.gen++;
  if (hasTTS && S.u && !ours()) cancel();
  S.u = null;
  clearAll();
  wake(false);
}
function pause() {
  tapOff();
  if (S.st !== 'play') return;
  if (ours() && AU.el) {
    clearAll();
    setState('pause');
    audPause(AU.el);
    wake(false);
  } else {
    halt();
    setState('pause');
  }
  ui();
}
function resume() {
  if (S.st !== 'pause' || !cur()) {
    start();
    return;
  }
  S.follow = true;
  S.was = true;
  if (cur().range) follow(cur());
  if (audSoft()) audResume();
  else play();
}
function stop() {
  halt();
  S.skip.clear();
  setState('idle');
  S.src = null;
  mark(null);
  ui();
}
// the end of the text: the bar stays with Read Again
function finish() {
  const s = S.src;
  halt();
  S.skip.clear();
  setState('idle');
  S.ended = s;
  S.src = null;
  mark(null);
  ui();
  emit('end', {});
  PC.say(mt(s.end ? 'End of the section' : 'End of the text'));
}
function toggle() {
  if (S.st === 'play') pause();
  else if (S.st === 'pause') resume();
  else start();
}
// the button and the key: a text marked since reading began is read, else start, pause, go on
function press() {
  const r = live();
  if (r && !(S.src && S.src.from === String(r))) readRange(r);
  else toggle();
}
function moved() {
  mark(cur());
  savePlace(false);
  if (S.st === 'play') {
    play();
    return;
  }
  if (S.u) {
    S.gen++;
    S.u = null;
    audStop();
  }
  emit('unit', { unit: cur() });
  ui();
}
function nav(d, what) {
  const s = S.src;
  if (!s) return;
  s.alt = 0;
  s.P = null;
  s.lim = null;
  let ok;
  if (what === 'section' && !s.L) {
    const id = secId(s.b);
    let b = s.b;
    do b = blockStep(b, d);
    while (b && secId(b) === id);
    ok = !!b;
    if (b) {
      s.b = b;
      s.U = null;
      s.k = 0;
    }
  } else ok = what === 'block' ? stepBlock(d) : step(d);
  if (!ok) return;
  if (unit(s) !== 'whole') s.rep = 0;
  S.follow = true;
  moved();
}
function begin(s) {
  halt();
  s.rep = 0;
  s.st = { b: s.b, k: s.k, i: s.i };
  S.src = s;
  S.ended = null;
  S.follow = true;
  play();
}
