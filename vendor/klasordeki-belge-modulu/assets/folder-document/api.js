// api.js - what the tool and the windows call

const api = {
  key: KEY,
  page: PAGE,
  id: ID,
  name: cfg.name,
  shared: !!cfg.shared,
  // for values with a version of their own. The name is kept from the first time on, also without a folder: else every visit would add one to the versions
  me: () => {
    if (!st.used) {
      st.used = 1;
      keep();
    }
    return me();
  },
  folder: place,
  lang: lang,
  part: (p) => {
    // a text the file holds as it stands there: what the file cannot hold (spaces at a line's end) is no difference between page and file
    if (FORMAT.marked && p.file) {
      const units = p.units;
      p = Object.assign({}, p, {
        units: () => Object.fromEntries(Object.entries(obj(units())).map(([u, x]) => [u, MK.canonical(p, x)])),
      });
    }
    const i = parts.findIndex((x) => x.id === p.id);
    if (i >= 0) parts.splice(i, 1);
    parts.push(p);
    parts.sort((a, b) => (a.order || 0) - (b.order || 0));
    if (wrote !== null) sync(); // the file had it, and the part is here only now
    return api;
  },
  parts: () => parts.slice(),
  output: (o) => {
    outputs.push(o);
    return api;
  },
  changed: changed,
  write: sync,
  sync: sync,
  flush: () => (timer ? sync() : Promise.resolve(true)),
  idle: () => !timer && !running && !queued,
  state: () => {
    const s = place.state();
    return s === 'live' && state === 'failed' ? 'failed' : s;
  },
  error: () => error,
  saved: () => (state === 'live' ? st.saved || 0 : 0), // when the file was written, by whichever copy of the page; not when it was last read
  waiting: () => Object.values(missing()).reduce((n, l) => n + l.length, 0),
  fileName: fileName,
  fileRef: () => '../' + api.path(),
  path: () => (st.dir || [cfg.sub]).concat(fileName()).join('/'),
  // the file's text as it would be written now, for Downloads and a copy
  text: () => {
    read();
    const now = Date.now();
    return compose(whole(lay(null, now), null), now);
  },
  // a file the reader picked: its data, when it is one of this document's kind; other: another page's
  read: parse,
  // what the last file saved in Downloads does not have
  download: () => {
    const f = fileName();
    const text = api.text();
    const u = {};
    Object.entries(collect()).forEach(([p, units]) =>
      Object.keys(units).forEach((n) => (u[p + '/' + n] = DM.mark(units[n])))
    );
    // up to date only once the browser has been given the file: another download may go first
    return Promise.resolve(
      PC.download(
        f,
        new Blob([text], { type: (FORMAT.plain ? 'application/json' : 'text/markdown') + ';charset=utf-8' })
      )
    ).then(() => {
      read();
      st.down = { f: f, u: u };
      keep();
      emit('state');
    });
  },
  downloaded: () => {
    if (!st.down) return null;
    const now = {};
    Object.entries(collect()).forEach(([p, units]) => Object.keys(units).forEach((n) => (now[p + '/' + n] = units[n])));
    const was = obj(st.down.u);
    const same = (k) => now[k] !== undefined && DM.is(typeof was[k] === 'string' ? { h: was[k] } : was[k], now[k]);
    return { file: st.down.f, waiting: DM.unitNames(now, was).filter((k) => !same(k)).length };
  },
  // the list of Compare…: [{part, unit, label, mine, theirs, at, copy}]; settle(entry, 'mine' | 'theirs')
  conflicts: () => {
    const now = collect();
    const open = missing();
    return st.clash
      .filter((c) => P(c.p))
      .map((c) => ({
        entry: c,
        part: P(c.p),
        unit: c.u,
        label: labelOf(c),
        mine: obj(now[c.p])[c.u],
        theirs: c.x,
        at: c.at,
        copy: c.copy,
        backup: c.backup,
        filed: !!c.filed, // it stands in the file, under this page's text
        written: !(open[c.p] || []).includes(c.u), // this page's text is in the file
      }));
  },
  settle: (entry, which) => {
    const was = obj(P(entry.p).units())[entry.u];
    if (which === 'theirs') {
      P(entry.p).apply({ [entry.u]: entry.x }, 'compare');
      changed();
    }
    read();
    st.clash = st.clash.filter((c) => !(c.p === entry.p && c.u === entry.u && PC.laid.alike(c.x, entry.x)));
    if (FORMAT.marked && entry.filed) {
      st.settled = (st.settled || []).concat(entry); // it leaves the file with the next write
      changed();
    }
    keep();
    emit('state');
    // takes the decision back: the text that stood there, and the entry in the list
    return () => {
      read();
      st.clash = st.clash.concat(Object.assign({}, entry, { filed: undefined }));
      st.settled = undefined;
      keep();
      if (which === 'theirs') {
        const now = obj(P(entry.p).units())[entry.u];
        if (PC.laid.alike(now, entry.x)) P(entry.p).apply({ [entry.u]: was === undefined ? null : was }, 'undo');
        else if (was !== undefined && !PC.laid.alike(now, was)) api.differs(entry.p, entry.u, was); // written on since: both stay
      }
      changed();
    };
  },
  foreign: () => foreign,
  // another text for a place of the page, from the backup saved at that time: into the list of Compare…
  differs: (p, u, x, backup) => {
    read();
    st.clash = st.clash
      .filter((c) => !(c.p === p && c.u === u && PC.laid.alike(c.x, x)))
      .concat({ p: p, u: u, x: x, at: Date.now(), backup: backup || undefined });
    keep();
    emit('state');
  },
  // units brought back on purpose: a deletion made elsewhere does not take them away again
  renew: (p, units) => {
    fresh[p] = Object.assign(fresh[p] || {}, Object.fromEntries(units.map((u) => [u, { n: ++turn, at: Date.now() }])));
    // a value with a version of its own gets a later one than that of the file, which knew this text and what came after it
    const part = P(p);
    if (part && part.kind && part.stamp) {
      const now = obj(part.units());
      const later = {};
      units.forEach((u) => {
        if (now[u] === undefined) return;
        const n = { v: V.join(part.kind(u, now[u]).v, obj(obj(st.base[p])[u]).v) };
        V.touch(n, me());
        later[u] = part.stamp(u, now[u], n.v);
      });
      if (Object.keys(later).length) part.apply(later, 'undo');
    }
    changed();
  },
  // what an earlier version of the tool remembered of its file, taken over once: {file, folder, at, base: {part: {unit: {h}}}, known: {part: {deleted
  // unit: {at, v, h, w}}}}. Without folder: the first folder the page works with. base may hold the earlier tool's own hashes, {part: {unit: {old}}}, with
  // hash(value), which makes them: they are kept until the file is read, so a tool that still has a page of that time gives hash at every visit
  adopt: (o) => {
    read();
    if (o.hash) former = o.hash;
    const base = {};
    const old = {};
    Object.keys(obj(o.base)).forEach((p) =>
      Object.keys(obj(o.base[p])).forEach((u) => {
        const e = obj(o.base[p][u]);
        if (typeof e.h === 'string') (base[p] = base[p] || {})[u] = e;
        else if (e.old !== undefined) (old[p] = old[p] || {})[u] = e.old;
      })
    );
    const first = (p) => !Object.keys(obj(st.base[p])).length && !Object.keys(obj(st.known[p])).length;
    const known = Object.keys(obj(o.known)).filter(first); // each part may bring its own
    known.forEach((p) => (st.known[p] = o.known[p]));
    if (!st.adopted && !st.file && !Object.keys(st.base).length) {
      Object.assign(st, {
        adopted: 1, // once: what the tool still keeps of it is for a page of the earlier version
        file: o.file,
        folder: o.folder || place.name() || undefined,
        at: o.at,
        base: base,
        old: Object.keys(old).length ? old : st.old,
      });
    }
    seenNow();
    keep();
    return !unkept;
  },
  on: (what, f) => {
    (hooks[what] = hooks[what] || []).push(f);
    return api;
  },
  // ---- for together(): the folder's events and the question
  _folder: (why, info) => {
    if (why === 'left' || why === 'downloads') {
      gen++;
      clearTimeout(timer);
      timer = 0;
      wrote = null;
      return set(place.state());
    }
    if (why === 'chosen' && !info.same) {
      read();
      Object.assign(st, {
        file: undefined,
        dir: undefined,
        folder: undefined,
        base: {},
        known: {},
        old: undefined,
        ask: true,
      });
      seenNow();
      keep();
      wrote = null;
    }
    if (place.state() === 'live') sync();
    else {
      if (why === 'paused') G.paused();
      if (why === 'missing') G.missing();
      emit('state');
    }
  },
  _asks: () => !!st.ask,
  _empty: () => !!cfg.shared || isEmpty(collect()),
  _peek: async () => {
    // only a look: a file found outside the sub-folder may be moved while the reader reads the question, so the step that follows looks again
    const was = { file: st.file, dir: st.dir, folder: st.folder };
    try {
      const { dir } = await ownFile(await home());
      const f = await FC.read(dir, st.file);
      const D = f && parse(f.text);
      if (!D || D.other || D.newer || isEmpty(D.parts)) return null;
      // what the page can take of it: what has no place here or is unsound stays in the file
      const takes = (p, [u, x]) => (!p.has || p.has(u)) && (!p.sound || p.sound(u, x) !== undefined);
      const list = Object.keys(D.parts)
        .map((id) => [P(id), P(id) ? Object.entries(obj(D.parts[id])).filter((e) => takes(P(id), e)).length : 0])
        .filter((x) => x[1])
        .map((x) => named(...x));
      return list.length ? { list: list, saved: D.saved } : null;
    } catch (e) {
      return null; // the step that follows says what is wrong
    } finally {
      if (st.dir) Object.assign(st, was);
    }
  },
  _answered: (empty) => {
    st.ask = undefined;
    st.empty = empty || undefined;
    keep();
  },
};
// a document that belongs with this one and is made only when something needs it (the Scratchpad all pages of a folder share): a backup that has
// something for it puts it there. companion(name, make) says how it is made, companion(name) makes it
const companions = {};
api.companion = (n, make) => {
  if (!make) return companions[n] ? companions[n]() : null;
  companions[n] = make;
  return api;
};
