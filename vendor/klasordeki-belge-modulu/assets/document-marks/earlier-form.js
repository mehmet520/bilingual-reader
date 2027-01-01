// earlier-form.js - a file of an earlier form, which has every text twice

function byOldText(D, readable, c) {
  if (!D || D.newer || !D.parts) return D;
  const at = Math.max(D.saved || 0, 1) + 1;
  Object.assign(D, { marked: true, hand: {}, gone: {}, alike: {}, others: {}, loose: [], stale: true });
  const md = D.md;
  D.md = null;
  if (md && md === o.readableHash(readable)) return D; // as the page wrote it
  const sections = segments(
    readable.split(/\r\n?|\n/).filter((l) => !/^<sub>.*<\/sub>\s*$/.test(l) && !o.oldTop.test(l)),
    c,
    () => false,
    true
  ).loose;
  const is = (p, u, x) => (s) => {
    if (!p.file.quote) return exact(s.title) === exact(call(p.file.heading, u, x, c.lang));
    const q = lead(p, s.lines);
    return q.quote !== null && simple(q.quote) === simple(x[p.file.quote]);
  };
  // first those whose text is as it was (two notes may stand at one place), then the others
  for (const same of [true, false])
    c.parts
      .filter((p) => p.file && D.parts[p.id])
      .forEach((p) =>
        Object.keys(D.parts[p.id]).forEach((u) => {
          const x = D.parts[p.id][u];
          const mine = is(p, u, x);
          if (!same && D.alike[p.id] && D.alike[p.id][u]) return;
          const i = sections.findIndex(
            (s) => mine(s) && (!same || simple(lead(p, s.lines).body) === simple(textOf(p, x)))
          );
          if (i < 0) return;
          const s = sections.splice(i, 1)[0];
          if (same) return put(D.alike, p.id, u, true);
          const v = V.join(p.kind ? x.v : undefined, { [FILE]: at });
          const t = lead(p, s.lines).body;
          const y = withText(p, x, p.file.fromHand ? exact(p.file.fromHand(t)) : t);
          D.parts[p.id][u] = p.stamp ? p.stamp(u, y, v) : y;
          if (!p.kind) put(D.versions, p.id, u, { v: v, h: DM.print(y) });
          put(D.hand, p.id, u, true);
        })
      );
  D.alike = {};
  sections.forEach((s) => fresh(s, D, c, at));
  return D;
}
