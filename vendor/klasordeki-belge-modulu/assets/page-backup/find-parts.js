// find-parts.js - where each part of the page finds its units in a backup, what is new and what differs

function inDocuments(all, loose) {
  const named = (x) => (x.doc ? obj(all[docName(x.doc)]) : loose)[x.part.id];
  const taken = new Set(parts().map(named));
  return (x) => {
    const own = named(x);
    if (own !== undefined) return { units: own };
    // the part stood in another document when the backup was made
    const moved = [loose, ...Object.values(all)].map((d) => obj(d)[x.part.id]).filter((u) => u && !taken.has(u));
    return { units: moved.length === 1 ? moved[0] : undefined };
  };
}
// the first form of the file: of two documents with a part of one name it had only one. It goes where the page has the most of its entries, else to the
// first, and nothing is removed for it
function sideBySide(all) {
  return (x) => {
    const units = all[x.part.id];
    const same = parts().filter((y) => y.part.id === x.part.id);
    if (same.length < 2 || obj(units) !== units) return { units: units };
    const known = (y) => Object.keys(obj(y.part.units())).filter((u) => units[u] !== undefined).length;
    const best = same.reduce((a, b) => (known(b) > known(a) ? b : a));
    return { units: best.part === x.part ? units : undefined, unsure: true };
  };
}
// the same note, when only its version differs (it was written here again)
const alike = (p, a, b) => {
  const bare = (x) => (p.kind && obj(x) === x ? Object.assign({}, x, { v: 0, h: 0, was: 0, updated: 0 }) : x);
  return PC.laid.alike(bare(a), bare(b));
};
function found(from, page, set) {
  const list = parts()
    .map((x) => Object.assign({}, x, { from: from(x) }))
    .filter((x) => obj(x.from.units) === x.from.units)
    .map((x) => {
      const p = x.part;
      const now = obj(p.units());
      const units = {};
      let away = 0; // units this version of the page has no place for, and unsound ones
      Object.entries(x.from.units).forEach(([u, v]) => {
        const s =
          u === '__proto__' || (now[u] === undefined && p.has && !p.has(u)) ? undefined : p.sound ? p.sound(u, v) : v;
        if (s === undefined) away++;
        else units[u] = s;
      });
      const names = Object.keys(units);
      return {
        part: p,
        doc: x.doc,
        from: x.from.units,
        units: units,
        unsure: !!x.from.unsure,
        away: away,
        n: names.length,
        add: names.filter((u) => now[u] === undefined).length,
        differ: names.filter((u) => now[u] !== undefined && !alike(p, now[u], units[u])).length,
        gone: x.from.unsure ? 0 : Object.keys(now).filter((u) => units[u] === undefined).length,
      };
    });
  const some = set && (Object.keys(obj(set.rows)).length || Object.keys(obj(set.shared)).length);
  const left = list.filter((x) => x.away).map((x) => ({ what: nameOf(x.part), n: x.away }));
  // parts of the page the backup says nothing of (one of an earlier version leaves out what was empty): not taken for empty
  const said = new Set(list.map((x) => x.part));
  const missing = parts()
    .filter((x) => !said.has(x.part))
    .map((x) => ({ what: nameOf(x.part), n: Object.keys(obj(x.part.units())).length }))
    .filter((x) => x.n);
  return { page: page, parts: list, left: left, others: [], missing: missing, settings: some ? set : null };
}
