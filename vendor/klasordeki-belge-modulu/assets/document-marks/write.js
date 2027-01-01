// write.js - the file written

function write(D, c) {
  const L = [c.heading.trimEnd(), mark('page'), ''];
  L.push('<!-- ' + c.guide.replace('{mark}', '"<!-- ' + o.word + '"') + ' -->', '');
  const free = placed(D, c);
  const loose = (after) => free.filter((x) => x.after === after).forEach((x) => L.push(x.text, ''));
  const units = {};
  const kept = {}; // the units of parts that have no marked text, with everything in them
  const all = [...new Set([...c.parts.map((p) => p.id), ...Object.keys(D.parts)])];
  loose('');
  for (const id of all) {
    const p = c.parts.find((x) => x.id === id);
    const U = obj(D.parts[id]);
    const others = obj(D.others)[id] || [];
    if (!p || !p.file) {
      if (Object.keys(U).length) raw(id, U, L, units, kept, loose);
      continue;
    }
    const names = p.file.sort ? p.file.sort(Object.keys(U)) : Object.keys(U);
    const more = free.some((x) => x.after === id + '/');
    if (!names.length && !more) continue;
    if (!p.file.plain) L.push('## ' + call(p.title, c.lang), mark('part', id), '');
    loose(id + '/');
    let group = '';
    for (const u of names) {
      const x = U[u];
      const g = p.file.group ? exact(p.file.group(u, x, c.lang)) : '';
      if (g && g !== group) {
        L.push('## ' + g, mark('page'), '');
        loose('group/' + g);
      }
      group = g || group;
      const text = exact(textOf(p, x));
      const md = !!p.file.markdown;
      const title = exact(call(p.file.heading, u, x, c.lang)).replace(/\n+/g, ' ');
      L.push('### ' + title, mark(o.word, id, u, print(text)), '');
      const lead = p.file.lead && p.file.lead(u, x, c.lang);
      if (lead)
        L.push(
          exact(lead)
            .split('\n')
            .map((l) => ('> ' + l).trimEnd())
            .join('\n'),
          ''
        );
      if (text) L.push(encode(text, md), '');
      others
        .filter((e) => e.unit === u)
        .forEach((e) => {
          const t = exact(textOf(p, e.x));
          L.push('#### ' + c.other(e.at), mark('other', id, u, print(t), e.at), '', encode(t, md), '');
        });
      loose(id + '/' + u);
      const v = obj(obj(D.versions)[id])[u];
      put(
        units,
        id,
        u,
        p.kind ? restOf(p, x) : Object.assign({}, p.file.text ? { x: restOf(p, x) } : {}, v && v.v ? { v: v.v } : {})
      );
    }
  }
  const head = o.head(D);
  head.units = units;
  if (Object.keys(kept).length) head.kept = kept;
  return L.join('\n').trimEnd() + '\n\n' + o.line(o.name + ' v' + o.v, o.names(head, D.deleted)) + '\n';
}
// a part this page does not have: as it stood in the file
function raw(id, U, L, units, kept, loose) {
  const first = Object.values(U)[0];
  if (!first || !first['~raw']) {
    kept[id] = U; // data of another kind, or from a file of an earlier form
    return;
  }
  L.push('## ' + (first['~part'] || id), mark('part', id), '');
  loose(id + '/');
  Object.keys(U).forEach((u) => {
    const r = U[u]['~raw'];
    L.push('### ' + r.title, mark(o.word, id, u, r.h), '', r.body, '');
    loose(id + '/' + u);
    put(units, id, u, r.rest);
  });
}
// the texts that are no unit, each at a place this file will have: the one it was found at, or, when that note, answer or section is gone, behind the last unit of its
// part, else at the beginning of the part or of the file. A text without a heading stands only where no unit is above it: it would become part of its text, and so
// would one behind a text that leaves a ``` open
function placed(D, c) {
  const openCode = (L) => code(L, true).filter(Boolean).length > code(L).filter(Boolean).length;
  const ends = {}; // part -> its units that a text can stand behind
  const groups = new Set();
  const begins = new Set();
  Object.keys(D.parts).forEach((id) => {
    const p = c.parts.find((x) => x.id === id);
    const U = obj(D.parts[id]);
    const names = p && p.file && p.file.sort ? p.file.sort(Object.keys(U)) : Object.keys(U);
    const raws = names.filter((u) => obj(U[u])['~raw']);
    if (p && p.file ? !names.length : !raws.length) return;
    ends[id] = (p && p.file ? names : raws).filter((u) => {
      const above =
        p && p.file
          ? [textOf(p, U[u]), ...(obj(D.others)[id] || []).filter((e) => e.unit === u).map((e) => textOf(p, e.x))]
          : [U[u]['~raw'].body];
      return !above.some((x) => openCode(exact(x).split('\n')));
    });
    if (!p || !p.file || !p.file.plain) begins.add(id + '/');
    if (p && p.file && p.file.group) names.forEach((u) => groups.add('group/' + exact(p.file.group(u, U[u], c.lang))));
  });
  return (D.loose || []).map((x) => {
    const [id, ...rest] = String(x.after).split('/');
    const unit = rest.join('/');
    const part = c.parts.find((p) => p.id === id);
    const titled = level(x.text.split('\n')[0]) > 0 && level(x.text.split('\n')[0]) < 4;
    const E = ends[id] || [];
    let after = '';
    if (id === 'group' && groups.has(x.after)) after = x.after;
    else if (titled && unit && E.includes(unit)) after = x.after;
    else if (titled && unit && E.length) after = id + '/' + E[E.length - 1];
    else if (begins.has(id + '/') || (part && part.file && !part.file.plain)) after = id + '/';
    return after === x.after ? x : Object.assign({}, x, { after: after });
  });
}
