// screen.js - the screen stays on, the page goes and comes back

async function wake(on) {
  try {
    if (!on) {
      const w = S.wl;
      S.wl = null;
      if (w) await w.release();
      return;
    }
    if (S.wl || !navigator.wakeLock || hidden()) return;
    const w = await navigator.wakeLock.request('screen');
    if (S.st !== 'play' || S.wl) {
      w.release();
      return;
    }
    S.wl = w;
    w.addEventListener('release', () => {
      if (S.wl === w) S.wl = null;
    });
  } catch (e) {}
}
document.addEventListener('visibilitychange', () => {
  if (hidden()) return;
  const a = AU.el; // the lock screen may have stopped or started the sound itself
  if (a && ours()) {
    if (!a.paused && S.st === 'pause') {
      setState('play');
      audArm();
    } else if (a.paused && S.st === 'play') {
      clearTimeout(AU.timer);
      setState('pause');
    }
    ui();
  }
  if (S.st === 'play') {
    wake(true);
    if (S.w) S.w.life = Date.now();
    watch();
  }
});
// the page is left: reading pauses at its place, so nothing that still waits speaks up, and a page the browser brings back (bfcache) says the truth and goes on with ▶
addEventListener('pagehide', () => {
  audStop();
  pause();
});
