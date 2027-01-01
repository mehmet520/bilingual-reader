// on-the-page.js - what has stood on this page since it was opened, and what was written again with the same value

// {part: {unit: {h: {hash: digest}, gone: when the unit left the page}}}, also what came from another tab of this browser; what comes after gone begins anew
let shown = {};
// units that left the page, or became another value, while this copy knows a value of them from the file: {part: {unit: its mark}}. The same value standing
// there again was written again, though no hash tells it: st.anew {part: {unit: {h, s, n}}}, kept until the file has it
let away = {};
let turn = 0;
let noting = 0;
let fromOther = false;
function note() {
  clearTimeout(noting);
  noting = 0;
  const now = collect();
  absent(now, fromOther);
  fromOther = false;
  Object.keys(now).forEach((p) => {
    const of = (shown[p] = shown[p] || {});
    Object.keys(now[p]).forEach((u) => {
      if (!of[u] || of[u].gone) of[u] = { h: {}, gone: 0 };
      const list = of[u].h;
      const m = DM.mark(now[p][u]);
      delete list[m.h]; // the latest last
      list[m.h] = m.s;
      const names = Object.keys(list);
      if (names.length > 50) delete list[names[0]];
    });
  });
}
// other: what stands there may have come from another tab. What the reader himself is changing here is no gap, only what he emptied
function absent(now, other) {
  Object.keys(now).forEach((p) => {
    Object.entries(obj(shown[p])).forEach(([u, e]) => {
      if (!e.gone && now[p][u] === undefined) e.gone = Date.now();
    });
    const part = P(p);
    Object.entries(obj(own && own.base[p])).forEach(([u, b]) => {
      const M = now[p][u];
      if (M === undefined || (other && !(part && part.kind) && !DM.is(b, M)))
        (away[p] = away[p] || {})[u] = { h: b.h, s: b.s };
    });
  });
}
// -> true when a unit that had left the page stands there again as it was
function returned(now) {
  let some = false;
  Object.keys(away).forEach((p) =>
    Object.keys(away[p]).forEach((u) => {
      const M = obj(now[p])[u];
      if (M === undefined || !DM.is(away[p][u], M)) return;
      st.anew = Object.assign({}, st.anew);
      st.anew[p] = Object.assign({}, st.anew[p], { [u]: { ...away[p][u], n: Date.now() + '.' + ++turn } });
      delete away[p][u];
      some = true;
    })
  );
  return some;
}
// the units of a part that count as written here though they are what the file had: brought back on purpose (fresh), or written again
function writtenAgain(p, now) {
  const out = Object.assign({}, fresh[p]);
  Object.entries(obj(obj(st.anew)[p])).forEach(([u, e]) => {
    if (now[u] !== undefined && DM.is(e, now[u])) out[u] = true;
  });
  return out;
}
// the file has them now: those that were known when the page and the file were laid together (job.again)
function writtenOnce(job) {
  const rest = (all, was) =>
    Object.fromEntries(
      Object.entries(obj(all))
        .map(([p, units]) => [
          p,
          Object.fromEntries(
            Object.entries(obj(units)).filter(([u, x]) => {
              const w = obj(obj(was)[p])[u];
              return w === undefined || obj(w).n !== obj(x).n;
            })
          ),
        ])
        .filter(([, units]) => Object.keys(units).length)
    );
  const left = rest(st.anew, job.again.anew);
  st.anew = Object.keys(left).length ? left : undefined;
  const back = rest(fresh, job.again.fresh);
  Object.keys(fresh).forEach((p) => delete fresh[p]);
  Object.assign(fresh, back);
  // a gap counts only for the value the file still has
  Object.keys(away).forEach((p) =>
    Object.keys(away[p]).forEach((u) => DM.alike(obj(st.base[p])[u], away[p][u]) || delete away[p][u])
  );
}
function noteSoon(ms, other) {
  fromOther = fromOther || !!other;
  if (noting && ms) return;
  clearTimeout(noting);
  noting = setTimeout(note, ms);
}
// another tab wrote this value of a unit that is gone here into the file: had the reader seen it here when he took it away? Not when it is the value the file
// had before, or when it was written later than a tab waits before it writes: then it was written again
const sawIt = (p) => (u, s) => {
  const e = obj(obj(shown[p])[u]);
  const o = obj(own && own.base[p])[u];
  if (!DM.alike({ h: s.h, s: obj(e.h)[s.h] || '-' }, s) || DM.alike(o, s)) return false;
  const mine = Object.entries(obj(s.v)).filter(([k]) => k === st.me || k.startsWith(st.me + '.'));
  return !e.gone || Math.max(0, ...mine.map(([, t]) => t)) <= e.gone + DELAY + 300;
};
