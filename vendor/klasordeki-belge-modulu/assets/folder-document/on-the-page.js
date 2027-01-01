// on-the-page.js - what has stood on this page since it was opened, and what was written again with the same value

// {part: {unit: {h: {hash: digest}, gone: when the unit left the page, back: it had been gone before, from: since when it stands here again}}}, also what came
// from another tab of this browser; what comes after gone begins anew
let shown = {};
// units that left the page, or became another value, while this copy knows a value of them from the file: {part: {unit: its mark}}. The same value standing
// there again was written again, though no hash tells it: st.anew {part: {unit: {h, s, n, at}}}, kept until the file has it
let away = {};
let pending = {}; // st.anew of this copy itself: another tab that is writing meanwhile puts its own memory over the shared one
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
      if (!of[u] || of[u].gone) of[u] = { h: {}, gone: 0, back: !!of[u], from: of[u] && (of[u].from || Date.now()) };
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
      else if (e.gone && !e.from && now[p][u] !== undefined) e.from = Date.now();
      else if (e.gone && now[p][u] === undefined) e.from = undefined;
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
      pending[p] = Object.assign({}, pending[p], {
        [u]: { ...away[p][u], n: Date.now() + '.' + ++turn, at: obj(obj(shown[p])[u]).from || Date.now() },
      });
      delete away[p][u];
      some = true;
    })
  );
  if (some) st.anew = withPending(st.anew);
  return some;
}
function withPending(anew) {
  const out = Object.assign({}, anew);
  Object.keys(pending).forEach((p) => (out[p] = Object.assign({}, out[p], pending[p])));
  return Object.keys(out).length ? out : undefined;
}
// {unit: when}: since when a unit that had been gone stands on the page again
const standsSince = (p) =>
  Object.fromEntries(
    Object.entries(obj(shown[p]))
      .filter(([, e]) => e.from)
      .map(([u, e]) => [u, e.from])
  );
// {unit: when}: the units of a part that count as written here though they are what the file had: brought back on purpose (fresh), or written again
function writtenAgain(p, now) {
  const out = Object.fromEntries(Object.entries(obj(fresh[p])).map(([u, e]) => [u, e.at]));
  Object.entries(obj(obj(withPending(st.anew))[p])).forEach(([u, e]) => {
    if (now[u] !== undefined && DM.is(e, now[u])) out[u] = e.at || true;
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
  pending = rest(pending, job.again.anew);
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
// another tab may have written the file while what it remembers of it has not reached this one yet (each has a process of its own). So what the reader saw here
// and took away is looked for in the file itself too. -> base with these units in it
function withSeen(p, base, mine, file, versions) {
  const out = Object.assign({}, base);
  const saw = sawIt(p.id);
  Object.keys(file).forEach((u) => {
    if (mine[u] !== undefined || !obj(shown[p.id])[u]) return;
    const m = DM.mark(file[u]);
    const k = p.kind ? p.kind(u, file[u]) : obj(obj(versions)[u]);
    if (!k.v || (!p.kind && k.h !== m.h)) return;
    const e = Object.assign(m, { v: k.v }, p.kind ? { t: k.h } : k.a ? { a: k.a } : {});
    const s = obj(obj(common.base[p.id])[u]);
    if (k.a && s.got && DM.same(s.a, k.a)) e.got = s.got;
    if (saw(u, e)) out[u] = Object.assign({}, out[u], e);
  });
  return out;
}
// another tab of this browser wrote this value of a unit that is gone here into the file: had the reader seen it here when he took it away? When it was written
// again after it had been gone, the file says so (a): he had seen that one when it was before the value left this page. A time of another browser is not
// compared with one of this browser: there it counts when a tab here took it from the file (got). A value that was never written again was seen when it is
// none the file had before and was not written later than a tab waits before it writes
const sawIt = (p) => (u, s) => {
  const e = obj(obj(shown[p])[u]);
  const o = obj(own && own.base[p])[u];
  if (!DM.alike({ h: s.h, s: obj(e.h)[s.h] || '-' }, s)) return false;
  const here = (k) => k === st.me || k.startsWith(st.me + '.');
  const same = DM.alike(o, s);
  const since = Object.entries(obj(s.a)).filter(([k, t]) => !(same && obj(o.v)[k] >= t));
  const gone = e.gone || Infinity;
  const before = (t) => t < gone || (e.back && t === gone && t < Infinity);
  if (since.length) return since.every(([k, t]) => before(here(k) ? t : s.got || Infinity));
  if (same) return false;
  const mine = Object.entries(obj(s.v)).filter(([k]) => here(k));
  return mine.length > 0 && Math.max(...mine.map(([, t]) => t)) <= gone + DELAY + 300;
};
