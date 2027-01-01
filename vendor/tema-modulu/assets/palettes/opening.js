// opening.js - at the opening: the palettes the file brings, the colours of earlier versions

const old = o.legacy || {};
const seenKey = o.seenKey || (o.storageKey || 'palettes') + 'Seen';
(function open() {
  const first = rec.load();
  ALL = first || [];
  let changed = false;
  // a palette this browser has not seen is added once; one the reader removed does not come back
  let seen = null;
  const seenRec = PC.record(seenKey, {
    store,
    valid: Array.isArray,
    mend: PC.mendList((x) => typeof x === 'string'),
    value: () => seen,
    merge: (theirs) => {
      seen = [...new Set(theirs.concat(seen || []))];
    },
  });
  seen = seenRec.load();
  if (!seen) {
    // before there was such a list: a browser with palettes, or with the older mark, had been offered `legacy.seen`
    seen = (first && first.length) || (old.flag && store.get(old.flag)) ? [].concat(old.seen || []) : [];
  }
  if (first === null) seen = [];
  const have = new Set(ALL.map((p) => p.id));
  SHIPPED.forEach((x) => {
    if (have.has(x.id) || seen.includes(x.id)) return;
    have.add(x.id);
    ALL.push(Object.assign({}, x, { name: freeName(x.name) }));
    changed = true;
  });
  const add = (v, name) => {
    let x = mine().find((y) => alike(full(y, FACTORY), v));
    if (!x) ALL.push((x = Object.assign({ id: newId(), name: freeName(name) }, v)));
    changed = true;
    return x.id;
  };
  // each state once; the older keys stay: a page of that version in this browser goes on with them
  const by = o.storageKey || 'palettes';
  const allF = old.all && PC.former(old.all, { by, store: o.store });
  const fileF = old.file && PC.former(old.file, { by, page: true, store: o.store });
  const before = (f) => {
    let v = null;
    try {
      v = f && JSON.parse(f.text);
    } catch (e) {}
    return isRec(v) && Object.keys(v).length ? v : null;
  };
  const all1 = before(allF);
  const file1 = before(fileF);
  let chosen = null;
  let last = null;
  if (all1) last = add(full(all1, FACTORY), mt('My Default Colors'));
  if (file1)
    chosen = add(
      full(file1, FILE),
      mt('Colors of “{t}”', {
        t: String(ht(o.title) || document.title)
          .trim()
          .slice(0, 40),
      })
    );
  if (changed && !save(true)) return; // without room the older keys are read again at the next opening
  if (SHIPPED.length) {
    const list = [...new Set(seen.concat(SHIPPED.map((x) => x.id)))];
    seen = list;
    if (!same(list, stored(seenKey))) seenRec.save();
  }
  if (last && lastKey && !store.get(lastKey)) store.set(lastKey, last);
  if (chosen && !store.get(choiceKey)) store.set(choiceKey, chosen);
  if (allF) allF.took();
  if (fileF) fileF.took();
})();
choose();
