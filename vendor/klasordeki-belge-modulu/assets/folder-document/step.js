// step.js - one step: the file read, laid together, taken onto the page, given back to be written

// the page takes what came: changed, new and deleted units, then second units beside its own. -> {what came: [names], clash entries}
function take(plan, why) {
  const came = {};
  parts.forEach((p) => {
    const r = plan[p.id];
    if (!r) return;
    const names = Object.keys(r.take);
    if (names.length) {
      p.apply(Object.assign({}, r.take), why);
      came[p.id] = names;
    }
    Object.keys(r.second).forEach((u) => {
      const x = r.second[u];
      const name = beside(p, u, x);
      if (!name) return;
      const value = obj(p.units())[name];
      if (value === undefined) return;
      const add = DM.merge({ mine: { [name]: value }, me: me(), now: Date.now(), part: p });
      ['units', 'versions', 'base'].forEach((k) => Object.assign(r[k], add[k]));
      (came[p.id] = came[p.id] || []).push(name);
      r.beside = (r.beside || 0) + 1;
    });
  });
  if (Object.keys(came).length) note(); // what left the page with the file, and what came back
  return came;
}

// the page has taken what the file said, and before the write ended somebody else changed the file again (an editor, a cloud folder): what this copy knows of the file is the one it
// read. Without that the next laying together would take what came from it for a change of the reader's. What is to be said of it waits with the rest (second, after-step.js)
function seenFile(job, now) {
  const { D, plan, second } = job;
  if (!plan) return;
  Object.keys(job.came).forEach((id) => (second.came[id] = (second.came[id] || []).concat(job.came[id])));
  second.plans.push(plan);
  second.entries.push(...job.entries);
  if (job.copied.file || job.copied.page) second.copied = Object.assign({}, second.copied, full(job.copied));
  if (job.hand) second.hand = bothHands(second.hand, job.hand);
  job.plan = null;
  if (!D || st.empty) return;
  parts.forEach((p) => {
    const f = obj(D.parts[p.id]);
    const r = DM.merge({
      mine: f,
      file: f,
      versions: D.versions[p.id],
      deleted: D.deleted[p.id],
      base: st.base[p.id],
      known: st.known[p.id],
      since: st.at,
      saved: D.saved,
      me: me(),
      now: now,
      part: Object.assign({}, p, { busy: null }),
    });
    // what the page did not take (the reader is writing in it, it is broken) it has not seen
    const not = plan[p.id].held.concat(plan[p.id].broken);
    const base = Object.assign({}, r.base);
    not.forEach((u) => {
      if (obj(st.base[p.id])[u]) base[u] = st.base[p.id][u];
      else delete base[u];
    });
    st.base[p.id] = base;
    st.known[p.id] = r.deleted;
  });
  seenNow();
}
const full = (o) => Object.fromEntries(Object.entries(o).filter((x) => x[1]));

// one step: the file read, laid together with the page, written. Nothing else of this page and no other open copy gets in between; asked again when another program has
// changed the file before the write ended
async function change(dir, old, now, g, job) {
  seenFile(job, now);
  const D = parse(old, true);
  if (D && D.newer) throw Object.assign(new Error('newer'), { newer: true });
  if (D && D.other) throw Object.assign(new Error('another file'), { taken: true });
  shareOthers(D);
  returned(collect());
  st.anew = withPending(st.anew); // (the shared memory may have been another tab's since)
  job.again = { anew: st.anew, fresh: JSON.parse(JSON.stringify(fresh)) };
  let plan = lay(D, now);
  // a unit that is gone from the page was deleted, or the browser's data were cleared in another open copy: then this copy's memory of the file goes in
  // the same moment, and nothing was deleted
  if (
    parts.some((p) => Object.keys(plan[p.id].deleted).some((u) => !obj(D && D.deleted[p.id])[u])) &&
    Object.keys(st.base).length &&
    !unkept
  ) {
    await wait(50);
    if (!rec.load()) {
      cleared(false);
      return null;
    }
    plan = lay(D, now);
  }
  if (g !== gen) return null;
  const copied = { file: '', page: '', hand: false };
  const hand = !!(D && D.md && D.md !== DF.readableHash(D.readable));
  for (;;) {
    const writes = !sameData(whole(plan, D), D);
    // in a file a person may edit the other text stands under the page's own: a copy is made only of what cannot be read, and before Start Empty
    const copies = FORMAT.marked
      ? Object.values(plan).some((r) => r.copyFile && (st.empty || r.broken.length))
      : any(plan, 'copyFile');
    if ((copies || (hand && writes)) && !copied.file) {
      copied.file = await copy(dir, st.file, old);
      copied.hand = hand && !any(plan, 'copyFile');
      if (!(await holds(dir, copied.file, old))) throw new Error('the copy of ' + st.file + ' is not whole');
    } else if (any(plan, 'copyPage') && !copied.page && !FORMAT.marked)
      copied.page = await copy(dir, st.file, compose({ parts: collect(), versions: {}, deleted: {} }, now));
    else break;
    if (g !== gen) return null;
    plan = lay(D, now); // the reader may have written on meanwhile
  }
  // what the page is going to lose is in the list before the page loses it: the write that follows may fail
  const entries = listed(plan, copied.file, now);
  const before = D && D.marked ? collect() : null;
  const goneNames = before
    ? Object.keys(D.gone)
        .filter((id) => P(id))
        .flatMap((id) =>
          Object.keys(D.gone[id])
            .filter((u) => before[id][u] !== undefined)
            .map((u) => labelOf({ p: id, u: u }))
        )
    : [];
  const came = take(plan, 'file');
  const data = whole(plan, D);
  if (before)
    job.hand = Object.assign(byHand(D, plan, before), {
      names: goneNames
        .slice(0, 5)
        .concat(goneNames.length > 5 ? ['…'] : [])
        .join(', '),
    });
  const nothing = !D && !Object.keys(data.parts).length && !Object.keys(data.deleted).length;
  Object.assign(job, { D: D, plan: plan, came: came, copied: copied, entries: entries });
  foreign = elsewhere(data);
  const as = nothing || sameData(data, D);
  job.saved = as ? D && D.saved : now;
  return as ? null : compose(data, now, D && D.id);
}
