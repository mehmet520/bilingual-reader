// queue.js - which item comes next: steps, repeating, pauses

const U = (s) => s.U || (s.U = itemsOf(s.b));
function cur() {
  const s = S.src;
  if (!s) return null;
  if (s.alt) {
    const q = s.P[s.pi];
    if (q && (!q.b || q.b.isConnected)) return q;
    s.alt = 0;
    s.P = null;
  }
  if (s.L) return s.L[s.i] || null;
  return s.b.isConnected ? U(s)[Math.min(s.k, U(s).length - 1)] || null : null;
}
const list = (s) => (s.L ? [s.L, s.i] : [U(s), s.k]);
const same = (x, y) => !!x && !!y && x.n === y.n && x.b === y.b;
const lastPart = (s) => {
  const [A, i] = list(s);
  return !same(A[i], A[i + 1]);
};
const sentenceStart = (A, i) => {
  while (i > 0 && same(A[i - 1], A[i])) i--;
  return i;
};
// one item on; auto: reading goes on by itself (the limits hold), else the reader moves, a whole sentence
function step(d, auto, s = S.src) {
  if (!s) return false;
  const [A, i0] = list(s);
  let i = i0 + d;
  if (!auto) {
    while (same(A[i], A[i0])) i += d;
    if (d < 0 && A[i]) i = sentenceStart(A, i);
  } else if (s.lim === 's' && lastPart(s)) return false;
  if (A[i]) {
    if (s.L) s.i = i;
    else s.k = i;
    return true;
  }
  if (s.L || (auto && s.lim === 'b')) return false;
  const b = blockStep(s.b, d);
  if (!b) return false;
  if (auto && cfg.stopAtSection && cfg.stopAtSection() && !get('toDocumentEnd') && secId(b) !== secId(s.b)) {
    s.end = 'section';
    return false;
  }
  s.b = b;
  s.U = null;
  s.k = d > 0 ? 0 : sentenceStart(itemsOf(b), itemsOf(b).length - 1);
  return true;
}
function stepBlock(d) {
  const s = S.src;
  if (s.L) return step(d);
  const b = blockStep(s.b, d);
  if (b) {
    s.b = b;
    s.U = null;
    s.k = 0;
  }
  return !!b;
}
const repN = () => (get('repeat') ? 1 + Math.max(1, Math.round(get('repeatTimes'))) : 1);
const gapS = () => (get('pause') ? Math.max(0.3, +get('pauseLength') || 1) : 0);
// what is repeated: a list (a marked text) as a whole; a click that reads only one sentence or block: that one
const unit = (s) => {
  const w = get('repeatWhat');
  return s.L
    ? 'whole'
    : w === 'whole' && s.lim
      ? s.lim === 'b'
        ? 'block'
        : 'each'
      : w === 'block' || w === 'whole'
        ? w
        : 'each';
};
function unitEnd(s) {
  const u = unit(s),
    [A, i] = list(s);
  if (!lastPart(s)) return false;
  if (u === 'each') return true;
  return u === 'block' ? !A[i + 1] : !step(1, true, Object.assign({}, s));
}
function unitStart(s) {
  const u = unit(s);
  if (u === 'whole') {
    if (s.L) s.i = s.st.i;
    else {
      s.b = s.st.b;
      s.U = null;
      s.k = s.st.k;
    }
    return;
  }
  s.k = u === 'block' ? 0 : sentenceStart(U(s), s.k);
}
function advance(s) {
  if (s.alt) {
    if (s.pi < s.P.length - 1) {
      s.pi++;
      return true;
    }
    s.alt = 0;
    s.P = null;
  } else if (both(s) && lastPart(s)) {
    const p = pairOf(U(s)[s.k]),
      y = U(s)[s.k + 1];
    if (p && y && !s.lim && samePair(p, pairOf(y))) {
      s.k++;
      return true;
    }
    const P = p ? pairItems(p) : [];
    if (P.length) {
      s.alt = 1;
      s.P = P;
      s.pi = 0;
      return true;
    }
  }
  const end = unitEnd(s);
  if (end && s.rep < repN() - 1) {
    s.rep++;
    unitStart(s);
    if (both(s) && unit(s) === 'each') while (s.k > 0 && samePair(pairOf(U(s)[s.k]), pairOf(U(s)[s.k - 1]))) s.k--;
    return true;
  }
  if (!step(1, true)) return false;
  if (end && unit(s) !== 'whole') s.rep = 0;
  return true;
}
function adv() {
  if (S.st !== 'play') return;
  const s = S.src,
    x0 = cur();
  if (!s) {
    stop();
    return;
  }
  if (!advance(s)) {
    finish();
    return;
  }
  const x = cur();
  if (sleepDue(x0, x)) {
    halt();
    setState('pause');
    SLEEP.mode = 'off';
    SLEEP.until = 0;
    sleepDraw();
    mark(x);
    ui();
    note(mt('Sleep timer: reading paused.'), { stay: true });
    return;
  }
  if (x0 && x.b && x0.b && secId(x0.b) !== secId(x.b)) emit('section', { section: secOf(x.b) });
  // a part of the same sentence follows without a pause. The recording has a silence of its own around each sentence (pad): the pause gets shorter by it, so only
  // the setting decides what is heard. After a recording in another language its trailing silence is waited for: the decision fell at the end of the speech
  const c = clip(x),
    g = x0 && x0.range && x0.range === x.range ? 0 : gapS(),
    w = g - (c ? padSum(x.lang) : 0),
    sw = c && AU.last && AU.el && AU.lang && AU.lang !== x.lang ? padTail(AU.lang) : 0;
  if (w < 0.02 && sw < 0.02) {
    sayCur();
    return;
  }
  mark(x);
  ui();
  if (w < 0.02) {
    if (!(hidden() && audGap(sw))) later(sw);
    return;
  }
  if (c && AU.el && AU.lang === x.lang && hidden() && audGap(w)) return;
  later(c ? Math.max(0, g - (padSum(x.lang) - padTail(x.lang))) : g);
}
function later(sec) {
  clearTimeout(S.timer);
  S.timer = setTimeout(() => {
    if (S.st === 'play') sayCur();
  }, sec * 1000);
}
