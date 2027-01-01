// progress.js - the place in the section

// where reading is in its section (a page without sections: in the page): {i: the sentence, n: how many, left: seconds, only when all of it is recorded}
function progress() {
  const s = S.src;
  if (!s) return null;
  let A = s.L,
    i = s.i;
  if (!A) {
    const id = secId(s.b);
    if (!PROG || PROG.id !== id || PROG.units !== UNITS || !PROG.set.has(s.b)) {
      const L = allBlocks().filter((b) => secId(b) === id && readable(b) && (!cfg.column || cfg.column(b, s.b)));
      PROG = { id, units: UNITS, set: new Set(L), A: L.flatMap(itemsOf) };
    }
    A = PROG.A;
    i = A.indexOf(U(s)[s.k]);
  }
  if (i < 0) return null;
  const first = [];
  let at = 0,
    left = null;
  A.forEach((x, j) => {
    if (!same(x, A[j - 1])) first.push(j);
    if (j === i) at = first.length - 1;
  });
  if (clip(A[i])) {
    left = 0;
    for (let j = i; j < A.length && left != null; j++) {
      const c = clip(A[j]);
      left = c ? left + (c[1] - c[0]) / rateOf(A[j].lang) : null;
    }
  }
  return { i: at, n: first.length, left, A, first };
}
function goTo(k) {
  const q = progress(),
    s = S.src;
  if (!q) return;
  const j = q.first[Math.max(0, Math.min(q.n - 1, k))],
    x = q.A[j];
  s.alt = 0;
  s.P = null;
  s.lim = null;
  if (s.L) s.i = j;
  else {
    s.b = x.b;
    s.U = null;
    s.k = Math.max(0, itemsOf(x.b).indexOf(x));
  }
  if (unit(s) !== 'whole') s.rep = 0;
  S.follow = true;
  moved();
}
line.addEventListener('click', (e) => {
  const q = progress(),
    r = line.getBoundingClientRect();
  if (q && e.detail) goTo(Math.floor(((e.clientX - r.left) / r.width) * q.n));
});
line.addEventListener('keydown', (e) => {
  const q = progress(),
    d = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[e.key];
  if (!q || (d == null && e.key !== 'Home' && e.key !== 'End')) return;
  e.preventDefault();
  e.stopPropagation();
  goTo(e.key === 'Home' ? 0 : e.key === 'End' ? q.n - 1 : q.i + d);
});
