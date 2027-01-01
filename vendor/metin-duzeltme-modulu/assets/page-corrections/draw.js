// draw.js - corrected texts and their marks drawn on the page

const HL = typeof CSS !== 'undefined' && CSS.highlights && typeof Highlight !== 'undefined';
function draw() {
  const want = new Map(); // element -> the records drawn on it
  for (const x of Object.values(items)) {
    const el = state[x.id] && state[x.id].el;
    if (!el) continue;
    const s = state[x.id];
    if (x.kind === 'edit' ? !s.old : s.state !== 'waiting') continue;
    want.set(el, (want.get(el) || []).concat([x]));
  }
  const look = (xs) =>
    JSON.stringify((xs || []).map((x) => [x.id, x.kind, isLater(x), x.new, x.quote, state[x.id].state, mt.lang()]));
  const turn = new Set(
    [...drawn.keys(), ...want.keys()].filter(
      (el) => look(want.get(el)) !== drawn.get(el) && (drawn.has(el) || want.has(el))
    )
  );
  if (!turn.size) return;
  const edited = [];
  drawing = true;
  const run = () => {
    for (const el of turn) {
      const xs = want.get(el) || [];
      const e = xs.find((x) => x.kind === 'edit');
      unmark(el);
      if (el.classList.contains('tc-edited') || e) {
        const o = originalOf(el);
        edited.push(el);
        rewrite(el, () => {
          if (cfg.original || el.classList.contains('tc-edited'))
            el.replaceChildren(...o.nodes.map((n) => n.cloneNode(true)));
          if (e && e.new) {
            CT.write(el, e.new);
            // the reader's sentences, not those a rule would cut: as elements the host knows
            if (e.parts && cfg.sentenceClass)
              CT.cut(
                el,
                e.parts.new.map((n) => n.t),
                cfg.sentenceClass
              );
          } else if (e)
            el.replaceChildren(
              Object.assign(document.createElement('span'), {
                className: 'tc-none',
                textContent: mt('(deleted)'),
              })
            );
          el.classList.toggle('tc-edited', !!e);
        });
        if (!e) original.delete(el);
      }
      if (xs.length) drawn.set(el, look(xs));
      else drawn.delete(el);
    }
  };
  const keep = PC.places.keep || ((f) => f());
  keep(() => {
    run();
    if (edited.length && cfg.onChange)
      cfg.onChange(
        edited.map((el) => String(keyOf(el))),
        edited
      );
    for (const el of turn) markAll(el, want.get(el));
  });
  drawing = false;
  highlight();
}
let drawing = false;
const rewrite = (el, fn) => (cfg.rewrite ? cfg.rewrite(el, fn) : fn());
// the marks again where the texts stand now: the host laid them out anew
function redraw() {
  if (drawing) return;
  const on = new Map([...drawn.keys()].map((el) => [el, []]));
  for (const x of Object.values(items)) {
    const xs = state[x.id] && on.get(state[x.id].el);
    if (xs) xs.push(x);
  }
  for (const [el, xs] of on) {
    unmark(el);
    markAll(el, xs);
  }
  highlight();
}
function refresh() {
  const wrote = locate();
  if (wrote) rec.save(true);
  draw();
  lists.forEach(render);
  if (CP && CP.refresh) CP.refresh();
  if (cfg.onUpdate) cfg.onUpdate(api);
  if (arrived.length) sayArrived();
}
