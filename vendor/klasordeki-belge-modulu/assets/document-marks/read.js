// read.js - the file read: each unit, its version, what was changed or taken out by hand

function read(text, c) {
  const l = lastLine(text, [o.name]);
  const data = l && l.v >= 3 ? l.data : null;
  if (l && l.v > o.v) return { newer: true };
  if (l && !data) return byOldText(o.old(text), l.readable, c);
  const named = data ? obj(data.units) : obj(c.mine);
  const known = (p, u) => (u === undefined ? !!named[p] || c.parts.some((x) => x.id === p) : u in obj(named[p]));
  const S = segments((l ? l.readable : String(text)).split(/\r\n?|\n/), c, known);
  if (!data && !S.units.length) {
    const old = o.old(text);
    if (old) return old;
    if (!c.ours) return null;
  }
  const D = Object.assign(data ? o.body(data) : { id: null, path: null, title: null, saved: 0 }, {
    marked: true,
    parts: {},
    versions: {},
    deleted: data ? o.named(data) : {},
    hand: {},
    gone: {},
    alike: {},
    others: {},
    loose: [],
    partial: !data,
    stale: !data,
  });
  const at = (D.saved || c.now || 0) + 1; // when the change by hand was made, the same for everyone who reads this file
  const block = data ? obj(data.units) : {};
  const entry = (p, u) => {
    const e = obj(obj(block[p.id])[u]);
    return p.kind ? { rest: e, v: e.v } : { rest: obj(e.x), v: e.v };
  };
  const seen = new Set();
  const orphans = S.loose;

  // one unit of the file: its value, its version
  function take(p, u, title, quote, body, h) {
    const listed = !!obj(block[p.id])[u];
    const M = obj(c.mine[p.id])[u];
    const e = listed ? entry(p, u) : { rest: M === undefined ? {} : restOf(p, M), v: null };
    let t = decode(body, !!p.file.markdown);
    let rest = Object.assign({}, e.rest);
    if (p.file.lead && quote !== null) {
      const was = p.file.quote ? rest[p.file.quote] : undefined;
      if (was === undefined && p.file.quote) rest[p.file.quote] = quote;
      else if (simple(quote) !== simple(was))
        t = exact(
          quote
            .split('\n')
            .map((q) => '> ' + q)
            .join('\n') +
            '\n\n' +
            t
        ); // the quotation is the page's: what was made of it stays as text
    }
    // The hash in the mark is short: another text can have the same one (Aa, B@), and the former hash of version 1.5 is the same for texts that differ in code only.
    // So the texts themselves are compared when the page still has the one the file had; the hash decides only without it
    const fits = (x) => print(x) === h || formerPrint(x) === h;
    const mine = M === undefined ? null : textOf(p, M);
    const alike = mine !== null && simple(mine) === simple(t);
    let changed = h === null || !fits(t) || (mine !== null && !alike && c.same(p.id, u) && fits(mine));
    const key = p.file.title;
    if (
      key &&
      title &&
      title !== bare('### ' + exact(call(p.file.heading, u, rest, c.lang)).replace(/\n+/g, ' ')) &&
      !(!rest[key] && usual(p, rest).includes(title))
    ) {
      rest[key] = title;
      changed = true;
    }
    let x = withText(p, rest, t);
    let version = e.v;
    if (!listed && M !== undefined) {
      // the last line is gone: what the page knows of the unit says whether the text is a later one
      const mv = p.kind ? obj(M).v : undefined;
      version = changed ? (c.same(p.id, u) && mv ? mv : { [FILE]: 0 }) : {};
    }
    if (changed) {
      if (p.file.fromHand) x = withText(p, rest, exact(p.file.fromHand(t)));
      version = V.join(version, { [FILE]: at });
      put(D.hand, p.id, u, true);
      D.stale = true;
    } else if (mine !== null && textOf(p, x) !== exact(mine) && alike) {
      x = withText(p, x, exact(mine)); // only formatted anew
      put(D.alike, p.id, u, true);
    }
    if (p.stamp && version) x = p.stamp(u, x, version);
    put(D.parts, p.id, u, x);
    if (!p.kind && version) put(D.versions, p.id, u, { v: version, h: DM.print(x) });
    seen.add(p.id + '/' + u);
  }

  for (const s of S.units) {
    const p = c.parts.find((x) => x.id === s.part);
    const id = s.part + '/' + s.unit;
    if (!p || !p.file) {
      // a part this page does not have: kept as it is
      put(D.parts, s.part, s.unit, {
        '~part': S.titles[s.part],
        '~raw': { title: s.title, h: s.h, body: exact(s.lines.join('\n')), rest: obj(obj(block[s.part])[s.unit]) },
      });
      seen.add(id);
    } else if (s.word === 'other') {
      const t = decode(s.lines.join('\n'), !!p.file.markdown);
      (D.others[p.id] = D.others[p.id] || []).push({ unit: s.unit, x: withText(p, {}, t), at: s.at || 0 });
    } else if (seen.has(id)) orphans.push({ after: id, part: s.part, title: s.title, lines: s.lines });
    else {
      const q = lead(p, s.lines);
      take(p, s.unit, exact(s.title), q.quote, q.body, s.h);
    }
  }
  // parts of the last line that had no marked text
  const kept = data ? obj(data.kept) : {};
  Object.keys(kept).forEach((id) => {
    const p = c.parts.find((x) => x.id === id);
    Object.keys(obj(kept[id])).forEach((u) => {
      if (!seen.has(id + '/' + u)) put(D.parts, id, u, p ? canonical(p, kept[id][u]) : kept[id][u]);
      seen.add(id + '/' + u);
    });
    if (p && p.file) D.stale = true; // this page can write them readably
  });

  // units without their mark: the heading or the quotation says which one a text is
  // (a file without a single unit is a whole one all the same when its own marks stand, the page's under the title or those of its sections: the last note, or every
  // one of them, was taken out)
  const marked = S.units.length > 0 || S.page || Object.keys(S.titles).length > 0;
  const missing = [];
  c.parts
    .filter((p) => p.file)
    .forEach((p) => {
      const from = data ? obj(block[p.id]) : obj(c.mine[p.id]);
      Object.keys(from).forEach((u) => {
        if (!seen.has(p.id + '/' + u)) missing.push({ p: p, u: u, rest: data ? entry(p, u).rest : restOf(p, from[u]) });
      });
    });
  missing.forEach((m) => {
    const key = m.p.file.title;
    const fits = (s) => {
      const q = lead(m.p, s.lines);
      if (m.p.file.quote) return q.quote !== null && simple(q.quote) === simple(m.rest[m.p.file.quote]);
      return !!key && !!m.rest[key] && exact(s.title) === exact(m.rest[key]);
    };
    const i = orphans.findIndex(fits);
    if (i >= 0) {
      const s = orphans.splice(i, 1)[0];
      const q = lead(m.p, s.lines);
      take(m.p, m.u, exact(s.title), q.quote, q.body, null);
      m.found = true;
    }
  });
  // taken out by hand: only in a file that has its last line and its marks, else it is half a file or one written anew, and nothing is deleted
  if (data && marked)
    missing
      .filter((m) => !m.found && !obj(D.deleted[m.p.id])[m.u])
      .forEach((m) => {
        put(D.deleted, m.p.id, m.u, { at: at, v: V.join(entry(m.p, m.u).v, { [FILE]: at }) });
        put(D.gone, m.p.id, m.u, true);
        D.stale = true;
      });

  // what has no mark: a new unit, or kept where it stands
  orphans.forEach((s) => fresh(s, D, c, at));
  return D;
}
