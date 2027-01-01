// restore.js - what is missing added, or the page brought back; Undo

function restore(f, how, o) {
  const copy = (x) => JSON.parse(JSON.stringify(obj(x.part.units())));
  const before = parts().map((x) => [x, copy(x)]);
  const rows = f.settings && o && o.settings ? settings() : null;
  const sum = { added: 0, changed: 0, removed: 0, differ: 0, left: f.left };
  const listed = [];
  f.parts.forEach((x) => {
    const p = x.part;
    const now = obj(p.units());
    const changes = {};
    Object.keys(x.units).forEach((u) => {
      const M = now[u];
      const B = x.units[u];
      if (M === undefined) {
        changes[u] = B;
        sum.added++;
      } else if (alike(p, M, B)) return;
      else if (how === 'replace') {
        changes[u] = B;
        sum.changed++;
      } else if (p.join) {
        const J = p.join(u, M, B);
        if (PC.laid.alike(J, M)) return;
        changes[u] = J;
        sum.changed++;
      } else if (p.second) {
        if (window.FolderDocument.beside(p, u, B)) sum.added++;
      } else if (x.doc) {
        x.doc.differs(p.id, u, B, f.page.saved);
        listed.push([x.doc, { p: p.id, u: u, x: B }]);
        sum.differ++;
      }
    });
    if (how === 'replace' && !x.unsure)
      Object.keys(now).forEach((u) => {
        if (x.units[u] !== undefined || (p.has && !p.has(u))) return;
        changes[u] = null;
        sum.removed++;
      });
    put(x, changes, 'restore');
  });
  f.others.forEach((e) => {
    const now = obj(e.part.units())[e.unit];
    if (now === undefined) {
      // nothing stands there: it is the text of the page again
      put(e, { [e.unit]: e.value }, 'restore');
      sum.added++;
    } else if (!alike(e.part, now, e.value)) {
      e.doc.differs(e.part.id, e.unit, e.value, f.page.saved);
      listed.push([e.doc, { p: e.part.id, u: e.unit, x: e.value }]);
      sum.differ++;
    }
  });
  if (rows) setSettings(f.settings);
  // what the restoring changed, and what stood there right after it
  const done = before.map(([x, was]) => {
    const now = copy(x);
    return [x, was, now, DM.unitNames(now, was).filter((u) => !alike(x.part, now[u], was[u]))];
  });
  // only that goes back. What the reader has written there since stays, and the text from before is beside it or in Compare…
  sum.undo = () => {
    done.forEach(([x, was, then, units]) => {
      put(x, window.FolderDocument.takeBack(x.part, x.doc, units, was, then), 'undo');
    });
    listed.forEach(([doc, entry]) => doc.settle(entry, 'mine'));
    if (rows) setSettings(rows);
  };
  return sum;
}
// Everything as it stands at this moment, for an Undo that empties the page: around(clear) calls clear() and puts back what the reader has added or changed after the moment. -> [{what: the
// part's name, n}] of what stays. What came from the folder's file in between is not his: it is taken along
function moment() {
  const copy = (v) => JSON.parse(JSON.stringify(v));
  const seen = new Map(parts().map((x) => [x.part, copy(obj(x.part.units()))]));
  docs.forEach((d) =>
    d.on('news', (e) => {
      const p = d.parts().find((y) => y.id === e.part);
      const was = seen.get(p);
      if (!was || e.why !== 'file') return;
      const now = obj(p.units());
      (e.units || []).forEach((u) => {
        if (now[u] === undefined) delete was[u];
        else was[u] = copy(now[u]);
      });
    })
  );
  return {
    around: (clear) => {
      const made = parts().map((x) => {
        const now = obj(x.part.units());
        const was = seen.get(x.part) || {};
        const names = Object.keys(now).filter((u) => was[u] === undefined || !alike(x.part, now[u], was[u]));
        return [x, Object.fromEntries(names.map((u) => [u, copy(now[u])]))];
      });
      clear();
      made.forEach(([x, units]) => put(x, units, 'undo'));
      return made.map(([x, units]) => ({ what: nameOf(x.part), n: Object.keys(units).length })).filter((x) => x.n);
    },
  };
}
function put(x, changes, why) {
  const names = Object.keys(changes);
  if (!names.length) return;
  x.part.apply(Object.assign({}, changes), why);
  if (x.doc)
    x.doc.renew(
      x.part.id,
      names.filter((u) => changes[u] !== null)
    );
}
function setSettings(s) {
  shared().forEach((k) => {
    if (typeof obj(s.shared)[k] !== 'string') return;
    try {
      localStorage.setItem(k, s.shared[k]);
    } catch (e) {
      // no room: the page keeps its own
    }
  });
  const rows = obj(s.rows);
  if (cfg.settings) {
    const own = cfg.settings.values();
    Object.keys(rows).forEach((k) => {
      if (k in own && !PC.laid.alike(own[k], rows[k])) cfg.settings.set(k, rows[k]);
    });
  }
  PC.stored();
  if (cfg.onShared) cfg.onShared();
}
