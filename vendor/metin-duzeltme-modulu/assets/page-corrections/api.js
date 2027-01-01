// api.js - TC, and the records read

const api = {
  flag: flag,
  flagAll: flagAll,
  edit: edit,
  details: details,
  remove: remove,
  go: go,
  mode: mode,
  modeNow: () => MODE,
  list: list,
  refresh: refresh,
  redraw: redraw,
  draw: () => lists.forEach(render),
  find: find,
  placeOf: (id) => (state[id] && state[id].el) || null,
  records: () => JSON.parse(JSON.stringify(Object.fromEntries(listed().map((x) => [x.id, x])))),
  stored: () => hadOne,
  items: () => listed().map((x) => Object.assign({}, x, { state: state[x.id].state })),
  count: () => listed().filter((x) => !declined(x) && !isLater(x)).length,
  later: () => listed().filter(isLater).length,
  payload: payload,
  markdown: markdown,
  part: part,
  output: output,
  barExtra: barExtra,
  // older records of a host, taken in once: {id: record without id}; those with a record here already are left out. True when they are kept
  take: (old) => {
    const all = units();
    let W = null;
    for (const id of Object.keys(old)) {
      const y = Object.assign({}, old[id]);
      const el = all.find((u) => String(keyOf(u)) === y.key && (!y.lang || langOf(u) === y.lang));
      // only the sentences were kept: the text they stand in is the page's, where it is still the same
      if (y.parts && !isText(y.old)) {
        const here_ = !!el && bare(textOf(el)) === bare(y.parts.old.join(''));
        y.old = here_ ? textOf(el) : y.parts.old.join(' ');
        y.new = here_ ? joined(el, y.parts) : y.parts.new.map((n) => n.t).join(' ');
        if (here_) y.type = el.localName;
      }
      if (el && !isText(y.before) && !isText(y.after) && isText(y.old) && clean(textOf(el)) === clean(y.old))
        Object.assign(y, around(el, (W = W || wholeText())));
      const x = sound(id, y);
      if (x && !(items[id] && items[id].updated)) items[id] = x; // what the reader did here stays
    }
    const ok = rec.save(true);
    refresh();
    return ok;
  },
  storageKey: KEY,
};
const kept = rec.load();
const hadOne = !!kept;
if (kept) items = kept.items;
refresh();
