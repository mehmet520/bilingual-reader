// write.js - the file written

function write(D, c) {
  const L = [c.heading.trimEnd(), mark('page'), ''];
  L.push('<!-- ' + c.guide.replace('{mark}', '"<!-- ' + o.word + '"') + ' -->', '');
  const loose = (after) => (D.loose || []).filter((x) => x.after === after).forEach((x) => L.push(x.text, ''));
  const units = {};
  const kept = {}; // the units of parts that have no marked text, with everything in them
  const all = [...new Set([...c.parts.map((p) => p.id), ...Object.keys(D.parts)])];
  loose('');
  for (const id of all) {
    const p = c.parts.find((x) => x.id === id);
    const U = obj(D.parts[id]);
    const others = obj(D.others)[id] || [];
    if (!p || !p.file) {
      if (Object.keys(U).length) raw(id, U, L, units, kept);
      continue;
    }
    const names = p.file.sort ? p.file.sort(Object.keys(U)) : Object.keys(U);
    const more = (D.loose || []).some((x) => x.after === id + '/');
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
function raw(id, U, L, units, kept) {
  const first = Object.values(U)[0];
  if (!first || !first['~raw']) {
    kept[id] = U; // data of another kind, or from a file of an earlier form
    return;
  }
  L.push('## ' + (first['~part'] || id), mark('part', id), '');
  Object.keys(U).forEach((u) => {
    const r = U[u]['~raw'];
    L.push('### ' + r.title, mark(o.word, id, u, r.h), '', r.body, '');
    put(units, id, u, r.rest);
  });
}
