// record.js - the records in the browser

const rec = PC.kept(KEY, {
  page: true,
  store: cfg.store,
  what: () => mt('corrections'),
  copy: cfg.copy,
  valid: (v) =>
    !!v &&
    typeof v === 'object' &&
    !Array.isArray(v) &&
    !!v.items &&
    typeof v.items === 'object' &&
    !Array.isArray(v.items),
  mend: (v, lost) => {
    for (const k of Object.keys(v.items)) {
      const x = sound(k, v.items[k]);
      if (x) v.items[k] = x;
      else {
        delete v.items[k];
        lost();
      }
    }
    return v;
  },
  // with records that came with the page (cfg.came) an empty list is kept too: what the reader removed does not come back
  value: () => (Object.keys(items).length || cfg.came ? { v: 1, items: items } : null),
  merge: (theirs, was, live) => {
    if (live && open()) {
      held = true;
      return false;
    }
    held = false;
    const other = {};
    items = PC.laid(items, was ? was.items : {}, theirs.items, (id, m, w, t) => {
      if (m && t && m.done !== t.done && sameWish(m, t)) return m.done ? m : t;
      other[id] = t || null;
    });
    if (Object.keys(other).length) setTimeout(() => sayClash(other), 0);
  },
  clear: (was) => {
    held = false;
    items = PC.laid(items, was ? was.items : {}, {});
  },
  changed: () => refresh(),
});
const wish = (x) => [x.kind, x.new, x.reason, x.note, x.parts];
const sameWish = (a, b) => PC.laid.alike(wish(a), wish(b));

function save() {
  const ok = rec.save();
  if (cfg.doc) cfg.doc.changed();
  return ok;
}
// records taken out or put in at once; null: gone. Returns what was there, for Undo
function put(changes) {
  const was = {};
  for (const id of Object.keys(changes)) {
    was[id] = items[id] || null;
    if (changes[id]) items[id] = changes[id];
    else delete items[id];
  }
  save();
  refresh();
  return was;
}
