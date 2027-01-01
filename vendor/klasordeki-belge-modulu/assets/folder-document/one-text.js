// one-text.js - page and file laid together, unit by unit; what the file will hold

// page and file become one
// plan: {part: what DocumentMerge.merge gives}, for the parts of this page. D: the file (null: none)
function lay(D, now) {
  const mineNow = collect();
  returned(mineNow);
  const plan = {};
  parts.forEach((p) => {
    const inFile = obj(D && D.parts[p.id]);
    if (st.empty) {
      plan[p.id] = emptied(inFile, obj(D && D.versions[p.id]), p, now);
      return;
    }
    plan[p.id] = DM.merge({
      mine: mineNow[p.id],
      file: inFile,
      versions: D && D.versions[p.id],
      deleted: D && D.deleted[p.id],
      base: withSeen(p, withFormer(p, mineNow[p.id], inFile), mineNow[p.id], inFile, D && D.versions[p.id]),
      known: st.known[p.id],
      fresh: writtenAgain(p.id, mineNow[p.id]),
      when: standsSince(p.id),
      behind: wrote === null && !written,
      since: st.at,
      saved: D && D.saved,
      me: me(),
      now: now,
      part: p.file && MK ? Object.assign({}, p, { text: (x) => MK.textOf(p, x) }) : p,
    });
  });
  return plan;
}
// Start Empty: everything the file has is named as deleted, so that no other browser brings it back; the file as it was is kept as a copy
function emptied(units, versions, p, now) {
  const out = DM.merge({ mine: {}, file: {}, me: me(), now: now, part: p });
  Object.keys(units).forEach((u) => {
    const k = p.kind ? p.kind(u, units[u]) : { v: obj(versions[u]).v, h: DM.print(units[u]) };
    const n = { v: k.v };
    V.touch(n, me(), now);
    out.deleted[u] = { at: now, v: n.v, h: k.h };
    out.copyFile = true;
  });
  return out;
}
const any = (plan, k) => Object.values(plan).some((r) => r[k]);
// what the file will hold: the page's parts as planned, the parts this page does not have as they are
function whole(plan, D) {
  const out = { parts: {}, versions: {}, deleted: {} };
  const D0 = D || out;
  new Set([...Object.keys(D0.parts), ...Object.keys(D0.deleted), ...parts.map((p) => p.id)]).forEach((id) => {
    const r = plan[id];
    const from = r
      ? { parts: r.units, versions: r.versions, deleted: r.deleted }
      : { parts: D0.parts[id], versions: D0.versions[id], deleted: D0.deleted[id] };
    ['parts', 'versions', 'deleted'].forEach((k) => {
      if (from[k] && Object.keys(from[k]).length) out[k][id] = from[k];
    });
  });
  if (FORMAT.marked) Object.assign(out, { loose: obj(D).loose || [], others: othersOut(out) });
  return out;
}
// the other texts of this page's open questions, as they stand in the file under the page's own: {part: [{unit, x, at}]}
function othersOut(data) {
  const out = {};
  st.clash.forEach((c) => {
    if (c.quiet || c.backup || obj(data.parts[c.p])[c.u] === undefined) return;
    (out[c.p] = out[c.p] || []).push({ unit: c.u, x: c.x, at: c.at });
  });
  return out;
}
// the list and the file are one: a text decided in another browser, or taken out of the file by hand, leaves the list; a new one comes into it
function shareOthers(D) {
  if (!D || !D.marked || D.partial || !FORMAT.marked) return;
  const same = (a, p, e) =>
    a.p === p &&
    a.u === e.unit &&
    window.DocumentText.simple(MK.textOf(P(p), a.x)) === window.DocumentText.simple(MK.textOf(P(p), e.x));
  const inFile = Object.keys(D.others)
    .filter((p) => P(p))
    .flatMap((p) => D.others[p].map((e) => [p, e]));
  st.clash = st.clash.filter((c) => !c.filed || !P(c.p) || inFile.some(([p, e]) => same(c, p, e)));
  inFile.forEach(([p, e]) => {
    if (st.clash.some((c) => same(c, p, e)) || (st.settled || []).some((c) => same(c, p, e))) return;
    st.clash.push({ p: p, u: e.unit, x: e.x, at: e.at, filed: 1 });
  });
}
function sameData(a, D) {
  const clean = (x) => JSON.parse(JSON.stringify(x));
  const texts = (o) =>
    Object.keys(obj(o))
      .flatMap((p) =>
        o[p].map(
          (e) =>
            p +
            '/' +
            e.unit +
            ' ' +
            window.DocumentText.simple(typeof e.x === 'string' ? e.x : P(p) ? MK.textOf(P(p), e.x) : '')
        )
      )
      .sort()
      .join();
  if (D && FORMAT.marked && (D.stale || texts(a.others) !== texts(D.others))) return false;
  return (
    !!D &&
    (!ID || D.id === ID) &&
    DM.same(
      clean({ parts: a.parts, versions: a.versions, deleted: a.deleted }),
      clean({ parts: nonEmpty(D.parts), versions: nonEmpty(D.versions), deleted: D.deleted })
    )
  );
}
const nonEmpty = (o) => Object.fromEntries(Object.entries(o).filter(([, x]) => x && Object.keys(x).length));
