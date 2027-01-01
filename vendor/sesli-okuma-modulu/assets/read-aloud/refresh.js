// refresh.js - the page's text, language or data changed

PC.onClear(() => {
  PLACE = null;
  RECCHOICE = {};
  voicesDraw();
});
if (SP && SP.pageData)
  SP.pageData({ keys: () => recP.keys(), label: () => mt('The place where reading aloud stopped') });
function redraw() {
  if (FR) FR.again();
  if (button) {
    button.setAttribute('aria-label', mt('Read Aloud'));
    button.title = tip(ABOUT);
  }
  infos();
  voicesDraw();
  sleepDraw();
  if (!speed.hidden) speedDraw();
  ui();
}
PC.onLang(() => redraw());
if (BOTH.length) {
  setTimeout(() => shareChoices(), 0); // the player and the rows are there
  PC.onStored((e) => {
    if (!e || !e.key || /read-aloud\.voices$/.test(e.key) || BOTH.some((m) => e.key.endsWith(m.from)))
      shareChoices(false);
  });
}
// the page's text or layout changed (another language, an edit): the items are made anew and reading goes on at the same sentence, in the other language when its
// own is gone; what is being heard (the counterpart too) is not begun again as long as its whole text is the same. to(block, range): where it goes on instead (its
// column shows another language now), as pair gives it
function refresh(to) {
  const s = S.src,
    heard = cur(),
    k0 = s && !s.L ? Math.min(s.k, U(s).length - 1) : -1,
    x = k0 < 0 ? null : U(s)[k0],
    was = x && { text: x.text, n: x.n, b: x.b, r: x.range, k: k0, count: U(s).length },
    alt = was && s.alt ? { pi: s.pi } : null;
  UNITS = new WeakMap();
  PROG = null;
  if (!was) {
    ui();
    return;
  }
  const at = (b) => {
      const A = itemsOf(b);
      if (b === was.b && A.length === was.count) return was.k; // as many as before: a correction inside them
      for (const f of [(q) => q.text === was.text, (q) => head(q) === head(was), (q) => q.n === was.n]) {
        const i = nearest(A, was.k, f);
        if (i >= 0) return i;
      }
      return A.length - 1;
    },
    there = (q) => {
      const P = q ? pairItems(q.nodeType ? { el: q } : q) : [];
      return P.length && P[0].b && readable(P[0].b) ? P[0] : null;
    };
  let b = was.b.isConnected && readable(was.b) ? was.b : null,
    k = -1,
    q = null;
  s.alt = 0;
  s.P = null;
  s.U = null;
  if (to && was.b.isConnected) q = there(to(was.b, (itemsOf(was.b)[at(was.b)] || {}).range));
  if (!q && !b) q = there(cfg.refind ? cfg.refind(was.b, was.r) : pairOf(x));
  if (q) {
    b = q.b;
    k = itemsOf(b).indexOf(q);
  } else if (b) k = at(b);
  if (!b || k < 0) {
    stop();
    return;
  }
  if (q || !s.st.b || !s.st.b.isConnected || !readable(s.st.b)) {
    const o = q && to && s.st.b && s.st.b !== was.b && s.st.b.isConnected ? there(to(s.st.b, null)) : null;
    s.st = o ? { b: o.b, k: itemsOf(o.b).indexOf(o) } : { b, k };
  }
  s.b = b;
  s.k = k;
  if (alt) {
    const P = pairItems(pairOf(U(s)[k]) || {}),
      i = nearest(P, alt.pi, (y) => y.text === heard.text && y.lang === heard.lang);
    if (i >= 0 || (!q && P.length)) {
      s.alt = 1;
      s.P = P;
      s.pi = i >= 0 ? i : Math.min(alt.pi, P.length - 1);
    }
  }
  const now = cur();
  if (S.u && now && now.text === heard.text && now.lang === heard.lang) {
    if (S.u.x) S.u.x = now; // the recording's words are marked in it
    mark(now);
    ui();
  } else moved();
}
