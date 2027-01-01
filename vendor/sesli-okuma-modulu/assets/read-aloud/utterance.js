// utterance.js - the browser's voice says one item

// Saying one item. Each sentence is an utterance of its own: Chrome and Edge cut a long one at about 15 s.
// Pause is cancel and remember (pause() ends the utterance on Android and hangs elsewhere); after a cancel a new one waits about 80 ms (Safari dropped its events)
const cancel = () => {
  if (hasTTS) {
    speechSynthesis.cancel();
    S.cx = Date.now();
  }
};
// the sentence is said: on to the next one
function said() {
  clearTimeout(S.vt);
  S.u = null;
  S.ir = 0;
  savePlace(true);
  adv();
}
// the browser ended it before its end: the sentence again, twice at most
function brokeOff(error) {
  if (S.st !== 'play') return;
  if (++S.ir <= 2) {
    S.cx = Date.now();
    S.timer = setTimeout(() => {
      if (S.st === 'play') sayCur(S.boff);
    }, 150);
    return;
  }
  S.ir = 0;
  trouble(mt('The browser interrupted the reading. Press ▶ again.'), error);
}
// The watch over the sentence being said, one timer (S.vt): a voice may never start, and one that started may never tell its end. A hidden page is not judged
// (its timers and some voices stand still); when it is shown again the watch begins anew (screen.js)
function watch() {
  clearTimeout(S.vt);
  const w = S.w;
  if (!w || S.u !== w.u) return;
  if (hidden()) {
    w.away = true;
    return;
  }
  // an online voice needs longer to start
  const start = w.v && w.v.localService === false ? (S.kick ? 6000 : 4000) : S.kick ? 3000 : 1500;
  S.vt = setTimeout(judge, w.on ? 1000 : start);
}
function judge() {
  const w = S.w;
  if (!w || w.g !== S.gen || S.u !== w.u || S.st !== 'play') return;
  if (hidden()) {
    w.away = true;
    return;
  }
  const alive = speechSynthesis.speaking,
    now = Date.now(),
    drop = () => {
      S.u = null;
      S.gen++;
      cancel();
    };
  // it did not start: once again after a cancel, then another voice
  if (!w.on) {
    drop();
    if (!S.kick) {
      S.kick = true;
      S.timer = setTimeout(() => {
        if (S.st === 'play') sayCur();
      }, 120);
      return;
    }
    S.kick = false;
    if (w.v && !alive) voiceFailed(w.v, 'did not start');
    else trouble(mt('The browser’s speech did not start. Press ▶ again.'), 'did not start');
    return;
  }
  // it was heard and is silent at two looks: over, when there was time to say it all (no voice says 33 letters a second); else, or if the page was away, it broke off
  if (alive) {
    w.seen = true;
    w.quiet = 0;
  } else if (w.seen && !w.quiet) w.quiet = now;
  else if (w.seen) {
    if (!w.away && w.quiet - w.on >= w.n * 30) {
      S.gen++; // its end, should it still come, counts no more
      said();
    } else {
      drop();
      brokeOff('no end');
    }
    return;
  }
  // no sign of life (its start, a word) for longer than the slowest voice needs for the whole sentence: some voices tell no words
  if (now - w.life > 8000 + w.n * 400) {
    drop();
    brokeOff('no end');
    return;
  }
  watch();
}
function sayCur(from = 0) {
  clearTimeout(S.timer);
  const x = cur();
  if (!x) {
    stop();
    return;
  }
  S.lang = x.lang;
  mark(x);
  savePlace(false);
  emit('unit', { unit: x });
  if (!from && audSay(x)) return;
  if (!hasTTS) {
    pause();
    noVoice(x.lang);
    return;
  }
  const u = new SpeechSynthesisUtterance(from ? x.text.slice(from) : x.text),
    v = voiceFor(x.lang),
    g = ++S.gen;
  u.lang = v ? v.lang : (LOC[x.lang] || [x.lang])[0];
  if (v) u.voice = v;
  u.rate = rateOf(x.lang);
  S.boff = from;
  S.bi = 0;
  u.onboundary = (e) => {
    if (g !== S.gen || e.name === 'sentence') return;
    S.bi = e.charIndex;
    w.life = Date.now();
    word(cur() || x, from + e.charIndex, e.charLength); // the item as it stands now: refresh() may have made it anew
  };
  u.onstart = () => {
    if (g === S.gen) {
      S.kick = false;
      w.on = w.life = Date.now();
      w.seen = speechSynthesis.speaking;
      watch();
    }
    if (v) delete FAILS[v.voiceURI];
  };
  u.onend = () => {
    if (g === S.gen) said();
  };
  // our own cancels raise S.gen first. 'interrupted' here comes from the browser itself (Edge on the Mac cut the first utterance 2 ms after its start): twice again
  u.onerror = (e) => {
    if (g !== S.gen) return;
    clearTimeout(S.vt);
    S.u = null;
    if (e.error === 'interrupted' || e.error === 'canceled') {
      brokeOff(e.error);
      return;
    }
    if (v && (e.error === 'synthesis-failed' || e.error === 'voice-unavailable')) {
      voiceFailed(v, e.error);
      return;
    }
    trouble(
      e.error === 'not-allowed'
        ? mt('The browser starts reading only after a click. Press ▶ again.')
        : mt('Reading stopped ({e}).', { e: e.error }),
      e.error
    );
  };
  const w = (S.w = { u, v, g, n: u.text.length / u.rate, on: 0, life: 0, seen: false, quiet: 0, away: false });
  S.u = u;
  watch();
  if (speechSynthesis.paused) speechSynthesis.resume(); // an engine left paused (seen in Chrome without a pause() call)
  speechSynthesis.speak(u);
  ui();
}
