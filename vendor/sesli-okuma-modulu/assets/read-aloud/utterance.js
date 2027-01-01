// utterance.js - the browser's voice says one item

// Saying one item. Each sentence is an utterance of its own: Chrome and Edge cut a long one at about 15 s.
// Pause is cancel and remember (pause() ends the utterance on Android and hangs elsewhere); after a cancel a new one waits about 80 ms (Safari dropped its events)
const cancel = () => {
  if (hasTTS) {
    speechSynthesis.cancel();
    S.cx = Date.now();
  }
};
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
    word(x, from + e.charIndex, e.charLength);
  };
  u.onstart = () => {
    if (g === S.gen) {
      clearTimeout(S.vt);
      S.kick = false;
    }
    if (v) delete FAILS[v.voiceURI];
  };
  u.onend = () => {
    if (g !== S.gen) return;
    clearTimeout(S.vt);
    S.u = null;
    S.ir = 0;
    savePlace(true);
    adv();
  };
  // our own cancels raise S.gen first. 'interrupted' here comes from the browser itself (Edge on the Mac cut the first utterance 2 ms after its start): twice again
  u.onerror = (e) => {
    if (g !== S.gen) return;
    clearTimeout(S.vt);
    S.u = null;
    if (e.error === 'interrupted' || e.error === 'canceled') {
      if (S.st !== 'play') return;
      if (++S.ir <= 2) {
        S.cx = Date.now();
        S.timer = setTimeout(() => {
          if (S.st === 'play') sayCur(S.boff);
        }, 150);
        return;
      }
      S.ir = 0;
      trouble(mt('The browser interrupted the reading. Press ▶ again.'), e.error);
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
  // a voice that does not start (an online one needs longer): once again after a cancel, then another voice; not judged while the page is hidden
  clearTimeout(S.vt);
  S.vt = setTimeout(
    () => {
      if (g !== S.gen || S.u !== u || S.st !== 'play' || hidden()) return;
      const dead = !speechSynthesis.speaking;
      S.u = null;
      S.gen++;
      cancel();
      if (!S.kick) {
        S.kick = true;
        S.timer = setTimeout(() => {
          if (S.st === 'play') sayCur();
        }, 120);
        return;
      }
      S.kick = false;
      if (v && dead) voiceFailed(v, 'did not start');
      else trouble(mt('The browser’s speech did not start. Press ▶ again.'), 'did not start');
    },
    v && v.localService === false ? (S.kick ? 6000 : 4000) : S.kick ? 3000 : 1500
  );
  S.u = u;
  if (speechSynthesis.paused) speechSynthesis.resume(); // an engine left paused (seen in Chrome without a pause() call)
  speechSynthesis.speak(u);
  ui();
}
