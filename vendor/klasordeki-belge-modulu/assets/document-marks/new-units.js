// new-units.js - a text without a mark: a new unit, or kept where it stands

function fresh(s, D, c, at) {
  const body = exact(s.lines.join('\n'));
  const title = exact(s.title);
  if (!body && !title) return;
  const able = c.parts.filter((p) => p.file && p.file.fresh);
  for (const p of able.sort((a, b) => (b.id === s.part) - (a.id === s.part))) {
    const q = p.file.lead ? lead(p, s.lines) : { quote: null, body: body };
    let u = 'f' + DM.hash(title + '\n' + body).replace(/\W/g, ''); // everyone who reads the file gives it the same name
    while (obj(D.parts[p.id])[u] !== undefined) u += 'b';
    const plain = decode(q.body, !!p.file.markdown);
    const written = p.file.fromHand ? exact(p.file.fromHand(plain)) : plain;
    const x = p.file.fresh({ title: title, text: written, quote: q.quote, part: s.part, unit: u, at: at });
    if (x === null || x === undefined) continue;
    const v = { [FILE]: at };
    const value = canonical(p, x);
    put(D.parts, p.id, u, p.stamp ? p.stamp(u, value, v) : value);
    if (!p.kind) put(D.versions, p.id, u, { v: v, h: DM.print(value) });
    put(D.hand, p.id, u, true);
    D.stale = true;
    return;
  }
  D.loose.push({ after: s.after, text: exact((title ? '### ' + title + '\n\n' : '') + body) });
}
// the quotation at the start of a unit's text (the last line of it is a date in italics) and the text after it
function lead(p, lines) {
  const L = lines.slice();
  while (L.length && blank(L[0])) L.shift();
  if (!p.file.lead || !L.length || L[0][0] !== '>') return { quote: null, body: exact(L.join('\n')) };
  const q = [];
  while (L.length && L[0][0] === '>') q.push(L.shift().replace(/^>\s?/, ''));
  while (q.length && blank(q[q.length - 1])) q.pop();
  if (q.length > 1 && /^([*_])[^*_].*\1$/.test(q[q.length - 1].trim()) && blank(q[q.length - 2])) q.pop();
  return { quote: exact(q.join('\n')), body: exact(L.join('\n')) };
}
