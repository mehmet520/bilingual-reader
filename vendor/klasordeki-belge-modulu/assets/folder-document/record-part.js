// record-part.js - a part made from a value the page core keeps; a second unit beside the first

// another text for a unit, put beside it as a unit of its own; not when it stands there already -> the new unit's name or null
function beside(p, u, x) {
  const same = (v) =>
    p.kind
      ? p.kind(u, v).h === p.kind(u, x).h && (!p.file || !MK || MK.textOf(p, v) === MK.textOf(p, x))
      : DM.same(v, x);
  return Object.values(p.units()).some(same) ? null : p.second(u, x);
}

// the same value, whatever its version
const alike = (p, a, b) => {
  const bare = (x) => (p.kind && obj(x) === x ? Object.assign({}, x, { v: 0, h: 0, was: 0, updated: 0 }) : x);
  return PC.laid.alike(bare(a), bare(b));
};
// Undo of something that changed these units of a part: was: what stood there before, then: right after it. -> the changes that take it back. What the reader
// has written there since stays, and the text from before is put beside it, or into Compare… of doc
function takeBack(p, doc, units, was, then) {
  const now = obj(p.units());
  const changes = {};
  units.forEach((u) => {
    if (alike(p, now[u], then[u])) changes[u] = was[u] === undefined ? null : was[u];
    else if (was[u] === undefined || now[u] === undefined || alike(p, now[u], was[u]) || p.join) return;
    else if (p.second) beside(p, u, was[u]);
    else if (doc) doc.differs(p.id, u, was[u]);
  });
  return changes;
}

// a part made from a value a module keeps with PageCore.record: o = {id, title, …, get(): the value, set(value, why): takes it, split(value) -> units,
// build(units) -> the value}; the part's other rules as in part()
function recordPart(o) {
  const units = () => obj(o.split(o.get()));
  return Object.assign({}, o, {
    units: units,
    apply: (changes, why) => {
      const all = units();
      Object.keys(changes).forEach((u) => {
        if (changes[u] === null) delete all[u];
        else all[u] = changes[u];
      });
      o.set(o.build(all), why);
    },
  });
}
