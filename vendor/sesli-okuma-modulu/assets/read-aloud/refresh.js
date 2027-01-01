// refresh.js - the page's text, language or data changed

PC.onClear(() => {
  PLACE = null;
  RECCHOICE = {};
  voicesDraw();
});
if (SP && SP.pageData)
  SP.pageData({ keys: () => recP.keys(), label: () => mt('The place where reading aloud stopped') });
if (SP && SP.resetKeys) SP.resetKeys(['read-aloud.voices', 'read-aloud.broken']);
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
// the page's text or layout changed (another language, an edit): the items are made anew and reading goes on at the same sentence, in the other language when its
// own is gone. to(block, range): where it goes on instead (its column shows another language now), as pair gives it
function refresh(to) {
  const s = S.src,
    x = s && !s.L ? U(s)[s.k] : null,
    was = x && { text: head(x), n: x.n, b: x.b, r: x.range };
  UNITS = new WeakMap();
  PROG = null;
  if (!was) {
    ui();
    return;
  }
  const at = (b) => {
      const A = itemsOf(b),
        i = A.findIndex((q) => head(q) === was.text);
      return i >= 0 ? i : Math.min(was.n, A.length - 1);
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
  if (b === was.b && head(itemsOf(b)[k]) === was.text && S.u) {
    mark(cur());
    ui();
  } else moved();
}
