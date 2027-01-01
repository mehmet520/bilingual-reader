// record-part.js - a part made from a value the page core keeps; a second unit beside the first

// another text for a unit, put beside it as a unit of its own; not when it stands there already -> the new unit's name or null
function beside(p, u, x) {
  const text = (v) => (p.kind ? p.kind(u, v).h : DM.print(v));
  return Object.values(p.units()).some((v) => text(v) === text(x)) ? null : p.second(u, x);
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
