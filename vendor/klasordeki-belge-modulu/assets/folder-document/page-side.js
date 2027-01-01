// page-side.js - the units that stand on the page, and those not in the file yet

const P = (id) => parts.find((p) => p.id === id);
const named = (p, n) =>
  p.named ? p.named(n, lang()) : n === 1 ? call(p.title, lang()) : call(p.title, lang()) + ' (' + n + ')';
function collect() {
  const out = {};
  parts.forEach((p) => {
    out[p.id] = obj(p.units());
  });
  return out;
}
const isEmpty = (units) => Object.values(units).every((u) => !Object.keys(u).length);
// What an earlier engine remembered of a unit in the file is a hash of its own kind, st.old: {part: {unit: hash}}. The text it stands for is the file's, or
// the page's, or none that is left: then both were changed since. -> base with these units in it, as far as they are known
function withFormer(p, mine, file) {
  const base = obj(st.base[p.id]);
  const old = obj(obj(st.old)[p.id]);
  const names = former ? Object.keys(old).filter((u) => !base[u]) : [];
  if (!names.length) return base;
  const out = Object.assign({}, base);
  names.forEach((u) => {
    const text = [obj(file)[u], mine[u]].find((x) => x !== undefined && former(x) === old[u]);
    const value = text !== undefined && p.sound ? p.sound(u, text) : text;
    if (value !== undefined) out[u] = { h: DM.print(value) };
  });
  return out;
}
// ({part: the names of the units that are not in the file yet})
function missing() {
  const now = collect();
  const out = {};
  parts.forEach((p) => {
    const base = withFormer(p, now[p.id]);
    const l = DM.waiting(now[p.id], base, p);
    // deleted here since the earlier engine last knew the file
    Object.keys(obj(obj(st.old)[p.id])).forEach((u) => {
      if (!base[u] && now[p.id][u] === undefined && (!p.has || p.has(u))) l.push(u);
    });
    if (l.length) out[p.id] = l;
  });
  return out;
}
