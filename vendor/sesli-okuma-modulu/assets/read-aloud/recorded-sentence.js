// recorded-sentence.js - the recording says one item
// Each line here answers something measured on an iPhone (recorded-sound.js): change nothing without trying it there

// a seek while playing came late on iOS (the next sentence's first syllable was heard): muted until it is done, 0.8 s at most
function audSeek(a, t) {
  if (!a.paused && Math.abs(a.currentTime - t) > 0.05) {
    a.muted = true;
    const un = () => {
      a.removeEventListener('seeked', un);
      clearTimeout(AU.mt);
      a.muted = false;
    };
    a.addEventListener('seeked', un);
    clearTimeout(AU.mt);
    AU.mt = setTimeout(un, 800);
  }
  a.currentTime = t;
}
// play() refused (no user gesture: a home screen shortcut, the lock screen): reading waits at its place and goes on with the next touch or key
function tapOff() {
  if (AU.tap) {
    removeEventListener('pointerdown', AU.tap, true);
    removeEventListener('keydown', AU.tap, true);
    AU.tap = null;
  }
}
function audPlay(a, g) {
  const p = a.play();
  if (p && p.catch)
    p.catch((e) => {
      if (g !== S.gen || !S.u || e.name === 'AbortError') return;
      if (e.name === 'NotAllowedError' && ours()) {
        clearTimeout(AU.timer);
        setState('pause');
        ui();
        note(mt('Tap anywhere to go on reading.'));
        tapOff();
        AU.tap = (ev) => {
          tapOff();
          if ((ev.target && ev.target.closest && ev.target.closest('.ra-bar')) || ev.key === ' ') return;
          if (S.st === 'pause' && audSoft()) audResume();
        };
        addEventListener('pointerdown', AU.tap, true);
        addEventListener('keydown', AU.tap, true);
        return;
      }
      S.u = null;
      trouble(mt('Reading stopped ({e}).', { e: e.name }), e.name);
    });
}
function audSay(x) {
  const c = clip(x);
  if (!c) return false;
  const a = audEl(x.lang),
    g = ++S.gen,
    r = rateOf(x.lang);
  // only when it changes: iOS stops the sound for a moment at every assignment
  if (a.playbackRate !== r) {
    try {
      a.playbackRate = r;
    } catch (e) {
      a.playbackRate = Math.min(Math.max(r, 0.0625), 16);
    }
  }
  if (a.preservesPitch !== true) a.preservesPitch = true;
  if ('webkitPreservesPitch' in a && a.webkitPreservesPitch !== true) a.webkitPreservesPitch = true;
  // it follows right after the last one in the file: the sound flows on without a stop
  const flow = !a.paused && AU.last && AU.last[1] === c[0] && a.currentTime >= c[0] - 0.3;
  if (flow || a.paused) {
    clearTimeout(AU.mt);
    a.muted = false;
  }
  if (!flow) audSeek(a, c[0]);
  S.u = { aud: c, g, x };
  audMeta(x);
  audPlay(a, g);
  audArm();
  ui();
  clearTimeout(AU.kt);
  AU.kt = setTimeout(() => {
    if (g === S.gen && S.st === 'play' && S.u && S.u.aud && a.currentTime <= c[0] + 0.01) audPlay(a, g);
  }, 1200);
  return true;
}
// the sentence ends where its speech ends, before the recording's trailing silence: iOS plays about 0.2 s from its buffer after a stop
const audEnd = (u) => (u.aud ? u.aud[1] - padTail(u.x.lang) : Math.min(u.end, u.sil[1] - 0.05));
function audArm() {
  clearTimeout(AU.timer);
  const u = S.u,
    a = AU.el;
  if (ours() && a)
    AU.timer = setTimeout(audTick, Math.max(20, ((audEnd(u) - a.currentTime) / (a.playbackRate || 1)) * 1000));
}
function audTick() {
  const u = S.u,
    a = AU.el;
  if (!ours() || u.g !== S.gen || S.st !== 'play') return;
  if (a.currentTime < audEnd(u) - 0.02 && !a.ended) {
    audArm();
    return;
  }
  clearTimeout(AU.timer);
  if (u.gap) {
    // a wait longer than the silence goes back to its start
    if (u.end > u.sil[1] - 0.05) {
      u.end -= Math.max(0.05, a.currentTime - u.sil[0]);
      audSeek(a, u.sil[0]);
      if (a.paused || a.ended) audPlay(a, u.g);
      audArm();
      return;
    }
    S.u = null;
    sayCur();
    return;
  }
  S.u = null;
  AU.last = u.aud;
  savePlace(true);
  adv();
  if (!ours()) {
    audPause(a, true);
    AU.last = null;
  }
}
// a pause with the screen locked: the sound runs on in the silence at the file's end (sil); iOS freezes a page whose sound has stopped
function audGap(w) {
  const a = AU.el,
    Z = AUD[AU.lang] && AUD[AU.lang].sil;
  if (!a || !Z) return false;
  const g = ++S.gen;
  S.u = { gap: true, g, sil: Z, end: Z[0] + w * (a.playbackRate || 1) };
  AU.last = null;
  audSeek(a, Z[0]);
  if (a.paused) audPlay(a, g);
  audArm();
  return true;
}
function audStop() {
  clearTimeout(AU.timer);
  AU.last = null;
  audPause(AU.el, true);
}
const audSoft = () =>
  S.st === 'pause' &&
  !!AU.el &&
  !!S.u &&
  (S.u.gap ? !!clip(cur()) : !!S.u.aud && S.u.x.text === (cur() || {}).text && clip(S.u.x) === S.u.aud);
const homeApp = () => {
  try {
    return matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  } catch (e) {
    return false;
  }
};
function audResume() {
  const u = S.u;
  clearTimeout(AU.mt);
  playback();
  const a = homeApp() ? audRenew() : AU.el,
    r = rateOf(u.x ? u.x.lang : AU.lang);
  a.muted = false;
  audPlay(a, u.g);
  if (a.playbackRate !== r)
    try {
      a.playbackRate = r;
    } catch (e) {}
  audGo();
}
// the word being heard: the recording's own table {text: [[seconds from the sentence's start, place in the text], …]}
function audWord() {
  const u = S.u,
    W = u && u.aud && AUD[u.x.lang].w && AUD[u.x.lang].w[u.x.text];
  if (!W) return;
  const t = AU.el.currentTime - u.aud[0];
  let k = -1;
  W.forEach((w, i) => {
    if (w[0] <= t + 0.03) k = i;
  });
  // the next word comes by a timer: 'timeupdate' is there about four times a second, a word is often shorter
  clearTimeout(AU.wt);
  if (W[k + 1] && !AU.el.paused)
    AU.wt = setTimeout(audWord, Math.max(20, ((W[k + 1][0] - t) / (AU.el.playbackRate || 1)) * 1000));
  if (k >= 0 && u.w !== k) {
    u.w = k;
    word(u.x, W[k][1], 0);
  }
}
