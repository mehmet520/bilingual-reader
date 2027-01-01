// Read aloud, the recorded audio of the file (#audmap, #aud-<lang>): a sentence played from the recording (audSay), the silence between sentences on a locked
// screen (audGap), pause and resume, the lock screen's buttons, title and picture (Media Session). Uses: read-aloud.js (TS, adv, pauseSpeak), read-voices.js (rateOf is read-aloud.js's).

// Recorded audio: build_reader.py --audio embeds the audio of the whole document for each language (AAC, macOS say) and the sentence
// timing table {sentence: [start, end] s} in the page. If that language has a recording a sentence is read with <audio> instead of Web Speech: it
// plays with the screen locked too, play/pause/next/previous on the lock screen (Media Session). Queue, repeat, pause and resume logic are shared;
// only the "read the sentence" back end differs (audSay). Sentence end: a timer (exact while visible) and timeupdate (in the background). If the next
// sentence follows right after it in the file the audio flows without stopping; if JavaScript lags the audio goes on in order, the highlight catches up. Text not
// in the recording (selection, a language without recording) and a device voice chosen in the voice list use Web Speech.
const AUD = (() => {
  try {
    return JSON.parse(byId('audmap')?.textContent || '{}');
  } catch (e) {
    return {};
  }
})();
const AU = { el: null, lang: '', url: {}, last: null, timer: 0 };
const vSel = (l) => store.get(FK('voice:' + l)) || 'rec';
const audClip = (x) => (x && AUD[x.lang] && vSel(x.lang) === 'rec' && AUD[x.lang].t[x.text]) || null;
// Sentence silence: reader_audio.py trims each sentence's own leading/trailing silence and puts a fixed pad instead (pad [start, end] s);
// the Pause wait gets shorter by the sum of these pads, so only the setting decides the silence between sentences. Older files have no pad: 0.
const padSum = (l) => {
  const p = AUD[l] && AUD[l].pad;
  return p ? (+p[0] || 0) + (+p[1] || 0) : 0;
};
function audUrl(l) {
  if (!AU.url[l]) {
    const s = atob(byId('aud-' + l).textContent.trim()),
      b = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i);
    AU.url[l] = URL.createObjectURL(new Blob([b], { type: AUD[l].mime || 'audio/mp4' }));
  }
  return AU.url[l];
}
// Events are handled only from the current audio element (AU.el); in a home screen app the element is renewed on resume (audRenew)
function audWire(a) {
  a.preload = 'auto';
  const me = () => a === AU.el;
  a.addEventListener('timeupdate', () => {
    if (me()) audTick();
  });
  a.addEventListener('ended', () => {
    if (me()) audTick();
  });
  // Pausing from outside (phone, headphones, lock screen) pauses reading too. Our own pause (audPause) is flagged: the pause event
  // arrives asynchronously, telling them apart by guessing the state was unreliable (after a language change while reading, reading sometimes stayed paused)
  a.addEventListener('pause', () => {
    if (a.selfPause) {
      a.selfPause = false;
      return;
    }
    if (me() && a.paused && TS.st === 'play' && TS.u && (TS.u.aud || TS.u.gap)) pauseSpeak();
  });
  // Resume from outside (when the lock screen browser itself calls play()): reading resumes too
  a.addEventListener('play', () => {
    if (me() && TS.st === 'pause' && TS.u && (TS.u.aud || TS.u.gap)) {
      clearTimeout(AU.mt);
      a.muted = false;
      audGo();
    }
  });
  return a;
}
// When the source changes the browser drops a pending pause event (load algorithm); if our own pause flag stayed, the next real external
// pause (headphones, a call) was ignored and the button stayed ⏸ while the audio stopped
function audEl(l) {
  let a = AU.el;
  if (!a) a = AU.el = audWire(new Audio());
  if (AU.lang !== l) {
    AU.lang = l;
    AU.last = null;
    a.selfPause = false;
    a.src = audUrl(l);
  }
  return a;
}
// Our own pause; mute: so nothing is heard even if the stop is applied late (iOS ~0.2 s)
function audPause(a, mute) {
  if (!a || a.paused) return;
  a.selfPause = true;
  if (mute) a.muted = true;
  a.pause();
}
// Switch to playing (resume or the browser's own resume): state, screen wake lock, lock screen info, sentence end timer
function audGo() {
  tapOff();
  const u = TS.u;
  TS.st = 'play';
  wake(true);
  if (u && u.x) audMeta(u.x);
  audArm();
  ui();
}
// Audio session (WebKit Audio Session API, iOS 17+; with feature detection, not in Chromium): type 'playback' (plays with the silent switch on,
// continues on the lock screen). Set at start and on the first touch.
const ASess = navigator.audioSession;
function asPlayback() {
  try {
    if (ASess && ASess.type !== 'playback') ASess.type = 'playback';
  } catch (e) {}
}
asPlayback();
['pointerdown', 'keydown'].forEach((t) =>
  addEventListener(
    t,
    function f() {
      removeEventListener(t, f, true);
      asPlayback();
    },
    true
  )
);
// Resume in a home screen app (standalone): after ⏸ ▶ on the lock screen the audio advanced but could not be heard; it came back after touching
// the audio output picker once (the audio session stays ineffective after a pause). The session type is changed for a moment and set back to 'playback'
// and a new Audio element is set up (same source, position, speed, pitch); the old one is released. Cannot be measured on the Mac.
function audRenew() {
  const o = AU.el,
    t = o.currentTime,
    r = o.playbackRate,
    src = o.src;
  try {
    if (ASess) {
      ASess.type = 'transient';
      ASess.type = 'playback';
    }
  } catch (e) {}
  const a = audWire(new Audio());
  a.src = src;
  a.currentTime = t;
  try {
    a.playbackRate = r;
  } catch (e) {}
  a.preservesPitch = true;
  AU.el = a;
  a.addEventListener('loadedmetadata', function f() {
    a.removeEventListener('loadedmetadata', f);
    if (Math.abs(a.currentTime - t) > 0.2) a.currentTime = t;
  });
  try {
    o.pause();
    o.removeAttribute('src');
    o.load();
  } catch (e) {}
  return a;
}
// play(): if rejected (iOS: no user gesture) reading stops, the error stays in the player
// Seeking while playing (repeat, pause region): iOS applied the seek late and played audio from the old position (after a sentence ended the first
// syllable of the next sentence was heard). The audio is muted until the seek ends (seeked; at most 0.8 s).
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
// If play() is rejected (iOS home screen shortcut, lock screen: not counted as a user gesture) reading pauses softly, the position stays; on the first
// touch or key it resumes by itself. Any other error: reading stops.
// The "resume on touch" listener is single and temporary: it is removed when playing starts another way or the user
// pauses (otherwise a later touch started a paused reading). If the touch is inside the player or is the space key
// it is left to them (otherwise ▶ first resumed and then paused on the same press: two presses were needed).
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
      if (g !== TS.gen || !TS.u || e.name === 'AbortError') return;
      lastErr(e.name);
      if (e.name === 'NotAllowedError' && (TS.u.aud || TS.u.gap)) {
        clearTimeout(AU.timer);
        TS.st = 'pause';
        ui();
        note(T('Tap anywhere to go on reading.'));
        tapOff();
        const go = (ev) => {
          tapOff();
          if (ev.target?.closest?.('#player') || ev.key === ' ') return;
          if (TS.st === 'pause' && audSoft()) audResume();
        };
        AU.tap = go;
        addEventListener('pointerdown', go, true);
        addEventListener('keydown', go, true);
        return;
      }
      TS.u = null;
      note(T('Read aloud stopped ({e}).', { e: e.name }));
      pauseSpeak();
    });
}
function audSay(x) {
  const c = audClip(x);
  if (!c) return false;
  const a = audEl(x.lang),
    g = ++TS.gen,
    r = rateOf(x.lang);
  // Speed and pitch are set only when they change: iOS stops the audio for a moment on every assignment (a stutter at the sentence start in the flow)
  if (a.playbackRate !== r) {
    try {
      a.playbackRate = r;
    } catch (e) {
      a.playbackRate = Math.min(Math.max(r, 0.0625), 16);
      note(T('This browser cannot play at ×{r}; playing at ×{a}.', { r, a: a.playbackRate }));
    }
  }
  if (a.preservesPitch !== true) a.preservesPitch = true;
  if ('webkitPreservesPitch' in a && a.webkitPreservesPitch !== true) a.webkitPreservesPitch = true;
  const flow = !a.paused && AU.last && AU.last[1] === c[0] && a.currentTime >= c[0] - 0.3;
  if (flow || a.paused) {
    clearTimeout(AU.mt);
    a.muted = false;
  }
  if (!flow) audSeek(a, c[0]);
  TS.u = { aud: c, g, x };
  audMeta(x);
  audPlay(a, g);
  audArm();
  ui();
  // If playing did not start (play() silently stuck) once more
  clearTimeout(AU.kt);
  const t0 = c[0];
  AU.kt = setTimeout(() => {
    if (g === TS.gen && TS.st === 'play' && TS.u && TS.u.aud && a.currentTime <= t0 + 0.01) audPlay(a, g);
  }, 1200);
  return true;
}
// End of sentence or wait: a timer while the screen is on (exact), timeupdate in the background
// The sentence ends where the speech ends: at the start of the recording's trailing pad (pad[1]). iOS plays audio ~0.2 s ahead from its buffer;
// with the decision at the end of the pad stop/seek applied late and a syllable of the next sentence was heard. In the flow (no wait) there is no difference.
const padTail = (l) => {
  const p = AUD[l] && AUD[l].pad;
  return p ? +p[1] || 0 : 0;
};
const audEnd = (u) => (u.aud ? u.aud[1] - padTail(u.x.lang) : Math.min(u.end, u.sil[1] - 0.05));
function audArm() {
  clearTimeout(AU.timer);
  const u = TS.u,
    a = AU.el;
  if (!u || !(u.aud || u.gap) || !a) return;
  AU.timer = setTimeout(audTick, Math.max(20, ((audEnd(u) - a.currentTime) / (a.playbackRate || 1)) * 1000));
}
function audTick() {
  const u = TS.u,
    a = AU.el;
  if (!u || !(u.aud || u.gap) || u.g !== TS.gen || TS.st !== 'play') return;
  if (a.currentTime < audEnd(u) - 0.02 && !a.ended) {
    audArm();
    return;
  }
  clearTimeout(AU.timer);
  // If the wait is longer than the silence region it goes back to the start of the region
  if (u.gap) {
    if (u.end > u.sil[1] - 0.05) {
      u.end -= Math.max(0.05, a.currentTime - u.sil[0]);
      audSeek(a, u.sil[0]);
      if (a.paused || a.ended) audPlay(a, u.g);
      audArm();
      return;
    }
    TS.u = null;
    sayCur();
    return;
  }
  // If it will not flow (wait, end) the audio is muted first, then stopped: nothing is heard even if the stop is applied late
  TS.u = null;
  AU.last = u.aud;
  savePos(u.x, true);
  adv();
  if (!TS.u || !(TS.u.aud || TS.u.gap)) {
    audPause(a, true);
    AU.last = null;
  }
}
// Waiting with the screen locked too: <audio> does not stop, it plays in the silence region at the end of the file (sil) for the length of the wait;
// the end is measured from currentTime. iOS froze the page of stopped audio, the timer did not run. Without a region (older file) or when the next
// sentence is in another language's recording a timer.
function audGap(w) {
  const a = AU.el,
    S = AUD[AU.lang] && AUD[AU.lang].sil;
  if (!a || !S) return false;
  const g = ++TS.gen;
  TS.u = { gap: true, g, sil: S, end: S[0] + w * (a.playbackRate || 1) };
  AU.last = null;
  audSeek(a, S[0]);
  if (a.paused) audPlay(a, g);
  audArm();
  return true;
}
// On stop the audio is muted first too (iOS applies the stop ~0.2 s late; end of reading, a single sentence with Continuous off, language change).
// Every later play unmutes (audSay, audResume, play from outside).
function audStop() {
  clearTimeout(AU.timer);
  AU.last = null;
  audPause(AU.el, true);
}
// the lock screen shows the app icon with the recorded audio (artwork)
const ART = byId('artwork')?.textContent.trim();
function audMeta(x) {
  const ms = navigator.mediaSession;
  if (!ms || !window.MediaMetadata) return;
  const a = x.el?.closest('article'),
    t = (a && titleOf(a)) || document.title;
  if (!ms.metadata || ms.metadata.title !== t)
    ms.metadata = new MediaMetadata({ title: t, artist: document.title, album: langName(x.lang) });
  try {
    if (ART && ms.metadata && !(ms.metadata.artwork || []).length)
      ms.metadata.artwork = [{ src: ART, sizes: '256x256', type: 'image/png' }];
  } catch (e) {}
}
// Pause with recorded audio is soft: only <audio> stops, the sentence and position (TS.u) stay; resume from the same place, without seeking back.
// The lock screen's ▶ button calls play() first (iOS allows playing only inside the gesture), the state comes after.
const audSoft = () =>
  TS.st === 'pause' &&
  !!AU.el &&
  !!TS.u &&
  (TS.u.gap ? !!audClip(ttsCur()) : !!TS.u.aud && TS.u.x.text === ttsCur()?.text && audClip(TS.u.x) === TS.u.aud);
// Resume: the audio is always unmuted (it may be muted from a seek); in a home screen app (standalone) the audio element is renewed (audRenew)
const standalone = () => {
  try {
    return matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  } catch (e) {
    return false;
  }
};
function audResume() {
  const u = TS.u;
  clearTimeout(AU.mt);
  asPlayback();
  const a = standalone() ? audRenew() : AU.el;
  a.muted = false;
  audPlay(a, u.g);
  const r = rateOf(u.x ? u.x.lang : AU.lang);
  if (a.playbackRate !== r)
    try {
      a.playbackRate = r;
    } catch (e) {}
  audGo();
}
// The lock screen ▶ takes the same path as the ▶ on screen
function msPlay() {
  if (TS.st !== 'play') playOn();
}
if (navigator.mediaSession && Object.keys(AUD).length) {
  const h = (k, f) => {
    try {
      navigator.mediaSession.setActionHandler(k, f);
    } catch (e) {}
  };
  h('play', msPlay);
  h('pause', () => pauseSpeak());
  h('stop', () => userStop());
  h('nexttrack', () => navSent(1));
  h('previoustrack', () => navSent(-1));
}
// H-13 (part): headphone and lock-screen seek buttons step one sentence
if (navigator.mediaSession) {
  const h = (k, f) => {
    try {
      navigator.mediaSession.setActionHandler(k, f);
    } catch (e) {}
  };
  h('seekbackward', () => ttsStep(-1));
  h('seekforward', () => ttsStep(1));
}
