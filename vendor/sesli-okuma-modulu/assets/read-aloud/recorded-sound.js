// recorded-sound.js - the recording's sound: one file a language

// Recorded audio: one file a language with a table {text: [start, end]}. It plays with the screen locked too,
// play / pause / next / previous on the lock screen (Media Session). Only saying one item differs; what is not in the recording is read by the browser's voice.
// Taken over from Bilingual Reader's reading page, where each line answers something measured on an iPhone: change nothing here without trying it there
const AU = {
    el: null,
    lang: '',
    url: {},
    last: null,
    timer: 0,
    mt: 0,
    kt: 0,
    wt: 0,
    tap: null,
    self: new WeakSet(),
  },
  recorded = Object.keys(AUD).length > 0;
const clip = (x) => (x && AUD[x.lang] && chosen(x.lang) === 'recorded' && AUD[x.lang].t[x.text]) || null;
const padTail = (l) => {
    const p = AUD[l] && AUD[l].pad;
    return p ? +p[1] || 0 : 0;
  },
  padSum = (l) => {
    const p = AUD[l] && AUD[l].pad;
    return p ? (+p[0] || 0) + (+p[1] || 0) : 0;
  };
function audUrl(l) {
  if (AU.url[l]) return AU.url[l];
  const a = AUD[l],
    b64 = typeof a.b64 === 'function' ? a.b64() : a.b64;
  if (!b64) return (AU.url[l] = a.src);
  const s = atob(b64.trim()),
    b = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i);
  return (AU.url[l] = URL.createObjectURL(new Blob([b], { type: a.mime || 'audio/mp4' })));
}
const ours = () => !!S.u && !!(S.u.aud || S.u.gap);
function audWire(a) {
  a.preload = 'auto';
  const me = () => a === AU.el;
  a.addEventListener('timeupdate', () => {
    if (me()) {
      audTick();
      audWord();
    }
  });
  a.addEventListener('ended', () => {
    if (me()) audTick();
  });
  // paused from outside (phone, headphones, lock screen): reading pauses too. Our own pause is flagged, its event comes later
  a.addEventListener('pause', () => {
    if (AU.self.has(a)) {
      AU.self.delete(a);
      return;
    }
    if (me() && a.paused && S.st === 'play' && ours()) pause();
  });
  a.addEventListener('play', () => {
    if (me() && !a.paused && S.st === 'pause' && ours()) {
      clearTimeout(AU.mt);
      a.muted = false;
      audGo();
    }
  });
  return a;
}
function audEl(l) {
  let a = AU.el;
  if (!a) a = AU.el = audWire(new Audio());
  // a new source drops a pending pause event: a flag left standing would swallow the next real one (a call, the headphones)
  if (AU.lang !== l) {
    AU.lang = l;
    AU.last = null;
    AU.self.delete(a);
    a.src = audUrl(l);
  }
  return a;
}
function audPause(a, mute) {
  if (!a || a.paused) return;
  AU.self.add(a);
  if (mute) a.muted = true;
  a.pause();
}
function audGo() {
  tapOff();
  setState('play');
  wake(true);
  if (S.u && S.u.x) audMeta(S.u.x);
  audArm();
  ui();
}
const ASess = navigator.audioSession,
  playback = () => {
    try {
      if (ASess && ASess.type !== 'playback') ASess.type = 'playback';
    } catch (e) {}
  };
if (recorded) {
  playback();
  ['pointerdown', 'keydown'].forEach((t) => addEventListener(t, playback, { capture: true, once: true }));
}
// in a home screen app the audio ran on unheard after ⏸ ▶ on the lock screen: the session is set anew and the element made anew at the same place
function audRenew() {
  const o = AU.el,
    t = o.currentTime,
    r = o.playbackRate,
    src = o.src,
    a = audWire(new Audio());
  try {
    if (ASess) {
      ASess.type = 'transient';
      ASess.type = 'playback';
    }
  } catch (e) {}
  a.src = src;
  a.currentTime = t;
  try {
    a.playbackRate = r;
  } catch (e) {}
  a.preservesPitch = true;
  AU.el = a;
  a.addEventListener(
    'loadedmetadata',
    () => {
      if (Math.abs(a.currentTime - t) > 0.2) a.currentTime = t;
    },
    { once: true }
  );
  try {
    o.pause();
    o.removeAttribute('src');
    o.load();
  } catch (e) {}
  return a;
}
