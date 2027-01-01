// after-step.js - after a step: what is remembered, and what the reader has to know

// after the step: what this copy remembers, what the reader has to know
function settle(r, job, now) {
  const plan = job.plan;
  if (!plan) return;
  wrote = r.text;
  parts.forEach((p) => {
    st.base[p.id] = plan[p.id].base;
    st.known[p.id] = plan[p.id].deleted;
  });
  ['base', 'known'].forEach((k) => (st[k] = nonEmpty(st[k])));
  writtenOnce(job);
  const emptied = st.empty;
  if (job.saved) st.saved = job.saved; // when the file this page knows was written
  Object.assign(st, { at: now, empty: undefined, old: undefined, settled: undefined });
  tidyClash();
  if (FORMAT.marked) st.clash.forEach((c) => c.quiet || c.backup || (c.filed = 1));
  seenNow();
  settling = true;
  keep();
  settling = false;
  seen = JSON.stringify(collect());
  heldBack = parts.some((p) => plan[p.id].held.length > 0);

  // from the document's file, and from a second file of this page
  const second = job.second;
  if (!job.copied.file && !job.copied.page && second.copied) Object.assign(job.copied, second.copied);
  Object.keys(second.came).forEach((id) => (job.came[id] = [...new Set((job.came[id] || []).concat(second.came[id]))]));
  const loud = job.entries.concat(second.entries.filter((c) => st.clash.includes(c))).filter((c) => !c.quiet);
  const copyName = job.copied.file;
  const where = [...new Set(loud.map((c) => c.copy || st.file))].join(', ');
  if (loud.length)
    PC.notify(
      loud.length === 1
        ? T('Changed here and elsewhere: {what}. This page keeps its own text; the other one is in {copy}.', {
            what: labelOf(loud[0]),
            copy: where,
          })
        : T('{n} places were changed here and elsewhere. This page keeps its own texts; the others are in {copy}.', {
            n: loud.length,
            copy: where,
          }),
      {
        stay: true,
        lang: lang(),
        action: window.SavedFiles && { label: T('Compare…'), run: () => window.SavedFiles.compare(api) },
      }
    );
  else if (job.copied.hand)
    PC.notify(
      T(
        'The file {file} was changed by hand. This page writes what is on the page; the file as you left it is kept as {copy}.',
        { file: st.file, copy: copyName }
      ),
      { stay: true, lang: lang() }
    );
  else if (copyName && emptied)
    PC.notify(T('This page starts empty. The file as it was is kept as {copy}.', { copy: copyName }), {
      lang: lang(),
    });
  else if (copyName)
    PC.notify(
      T('The file {file} had something this page could not take. It is kept as {copy}.', {
        file: st.file,
        copy: copyName,
      }),
      { stay: true, lang: lang() }
    );
  if (job.copied.page)
    PC.notify(
      T('The folder has later texts than this page. What was here is kept as {copy}.', { copy: job.copied.page }),
      { stay: true, lang: lang() }
    );
  parts.forEach((p) => {
    const plans = [plan].concat(second.plans);
    const s = [...new Set(plans.flatMap((x) => x[p.id].stays))];
    const both = plans.reduce((n, x) => n + (x[p.id].beside || 0), 0);
    if (s.length)
      PC.notify(
        T('Deleted elsewhere but changed here, so it stays: {what}', {
          what: s.map((u) => labelOf({ p: p.id, u: u })).join(', '),
        }),
        { stay: true, lang: lang() }
      );
    if (both)
      PC.notify(
        T('Changed here and elsewhere: {what}. Both texts are on the page.', {
          what: named(p, both),
        }),
        { stay: true, lang: lang() }
      );
    const bad = plan[p.id].broken.join();
    if (bad && told[p.id] !== bad && (told[p.id] = bad))
      PC.notify(
        T('{n} entries in {file} could not be read. They stay in the file as they are.', {
          n: plan[p.id].broken.length,
          file: st.file,
        }),
        { stay: true, lang: lang() }
      );
  });
  const hand = bothHands(second.hand, job.hand || { changed: {}, gone: {}, names: '' });
  tellByHand(hand);
  const news = Object.keys(job.came);
  if (news.length) {
    // (what was changed by hand has its own notice)
    const told1 = (id, u) => u in obj(hand.changed[id]) || u in obj(hand.gone[id]);
    const rest = news.map((id) => [P(id), job.came[id].filter((u) => !told1(id, u)).length]).filter((x) => x[1]);
    if (!cfg.quiet && rest.length) G.came(rest.map((x) => named(...x)));
    news.forEach((id) => emit('news', { part: id, units: job.came[id], why: 'file' }));
  }
  if (loud.length) emit('conflict', { entries: loud });
}
function listed(plan, copyName, now) {
  const entries = parts.flatMap((p) =>
    plan[p.id].clash.map((c) => ({
      p: p.id,
      u: c.unit,
      x: c.theirs,
      at: now,
      quiet: c.quiet,
      copy: copyName || undefined,
    }))
  );
  // a text stays in the list until the reader has decided. Only the same one is not listed twice, and of the texts a page of an earlier version writes while
  // its reader is typing, one that stands whole in another of them
  const within = (a, b) =>
    a.quiet && b.quiet && typeof a.x === 'string' && typeof b.x === 'string' && b.x.includes(a.x);
  entries.forEach((c) => {
    const there = st.clash.filter((x) => x.p === c.p && x.u === c.u);
    if (c.quiet && there.some((x) => PC.laid.alike(x.x, c.x) || within(c, x))) return;
    st.clash = st.clash.filter((x) => !(there.includes(x) && (PC.laid.alike(x.x, c.x) || within(x, c)))).concat(c);
  });
  if (entries.length) keep();
  return entries;
}
// what the file has and this version of the page has no place for; a backup takes it too
function elsewhere(data) {
  const out = {};
  Object.keys(data.parts).forEach((id) => {
    const p = P(id);
    const all = Object.entries(data.parts[id]).filter(([u]) => !p || (p.has && !p.has(u)));
    if (all.length) out[id] = Object.fromEntries(all);
  });
  return out;
}
const labelOf = (c) => {
  const p = P(c.p);
  return (p && p.label && p.label(c.u, lang())) || (p ? call(p.title, lang()) : c.u);
};
// an entry of Compare… whose other text stands on the page by now is settled
function tidyClash() {
  const now = collect();
  st.clash = st.clash.filter((c) => !P(c.p) || !PC.laid.alike(obj(now[c.p])[c.u], c.x));
}
