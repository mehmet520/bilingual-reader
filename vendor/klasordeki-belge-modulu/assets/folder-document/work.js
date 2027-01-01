// work.js - the work itself: one step under way, one waiting; a second file of the page; files made from the parts

// a file of the same page beside the document's own (two copies that had taken a name each): laid into the page once, then kept under a dated name. What
// came of it goes into second {plans, came, entries}, and is said with the step (after-step.js)
async function takeIn(dir, names, now, second) {
  // an editor or another computer may write the file while its copy is made: then it is read once more, and deleted only when a copy has what stands in it
  for (const n of names) for (let k = 0; k < 3 && (await takeOne(dir, n, now, second)); k++);
}
// -> true when the file is another one by now
async function takeOne(dir, n, now, second) {
  const text = ((await FC.read(dir, n)) || {}).text;
  const D = parse(text);
  if (!D || D.other || D.newer) return false;
  const was = { base: st.base, known: st.known, old: st.old };
  Object.assign(st, { base: {}, known: {}, old: undefined });
  const plan = lay(D, now);
  Object.assign(st, was);
  const c = await copy(dir, n, text);
  const came = take(plan, 'file');
  Object.keys(came).forEach((id) => (second.came[id] = (second.came[id] || []).concat(came[id])));
  second.plans.push(plan);
  parts.forEach((p) =>
    plan[p.id].clash.forEach((x) =>
      second.entries.push({ p: p.id, u: x.unit, x: x.theirs, at: now, copy: c, quiet: x.quiet })
    )
  );
  st.clash = st.clash.concat(second.entries.filter((e) => !st.clash.includes(e)));
  keep();
  if (!dir.removeEntry || !(await holds(dir, c, text))) return false;
  if (!(await holds(dir, n, text))) return true;
  await dir.removeEntry(n);
  return false;
}

let carried = null; // {plans, came, entries, …} of a step that could not write because somebody else goes on changing the file: said when a later one has written
let busy = 0; // so many steps in a row
const LATER = 3000;
async function work() {
  const g = gen;
  clearTimeout(timer);
  timer = first = 0;
  const where = place.state();
  if (where !== 'live' && where !== 'missing') {
    if (where === 'paused' && Object.keys(missing()).length) G.paused();
    emit('state');
    return false;
  }
  await numbered;
  read();
  if (g !== gen) return false;
  if (st.ask) {
    emit('state');
    await G.question();
    if (g !== gen || st.ask) return false;
  }
  let job = {};
  let second = null;
  const now = Date.now();
  try {
    let dir = await home();
    second = carried || { plans: [], came: {}, entries: [] };
    carried = null;
    await FC.inTurn('folder-document:' + cfg.sub + '/' + usual(), async () => {
      read();
      if (g !== gen) return;
      for (let n = 0; ; n++) {
        const own = await ownFile(dir);
        const others = own.others;
        dir = own.dir;
        if (g !== gen) return;
        if (others.length) await takeIn(dir, others, now, second);
        job = { second: second };
        try {
          const r = await FC.update(dir, st.file, (old) => change(dir, old, now, g, job));
          if (g === gen) settle(r, job, now);
          job.written = r.written;
          return;
        } catch (e) {
          if (!e || !e.taken || n >= 3) throw e; // another page's file came there since the name was looked for: its own name beside it
        }
      }
    });
    if (g !== gen) return false;
    busy = 0;
    G.unsay('failed', 'missing');
    set('live');
    if (job.written) look();
    for (const o of outputs) await write(o);
    return true;
  } catch (e) {
    if (g !== gen) return false;
    if (second) carried = second;
    if (e && e.changed) {
      // nothing was written over: what the page has waits, and is tried again. A file that is never left in peace is said after a while
      seenFile(job, now);
      settling = true;
      keep();
      settling = false;
      timer = setTimeout(sync, LATER);
      if (++busy >= 5) G.failed(api);
      set('live');
      return false;
    }
    place.trouble(e);
    keep();
    const s = place.state();
    if (s === 'paused') G.paused();
    else if (s === 'missing') G.missing();
    else if (e && e.newer)
      G.say(
        'newer',
        T('The file {file} was written by a newer version of this page. It is not changed; open the newer page.', {
          file: st.file || usual(),
        }),
        { stay: true }
      );
    else G.failed(api);
    if (!(e instanceof DOMException) && !(e && e.newer)) console.error(e);
    set(s === 'live' ? 'failed' : s, String((e && e.message) || e));
    return false;
  }
}
// one step under way, at most one waiting: it takes the page as it is when its turn comes
function sync() {
  if (running) {
    if (!queued)
      queued = running.then(() => {
        queued = null;
        return sync();
      });
    return queued;
  }
  running = work().finally(() => (running = null));
  return running;
}

// a file made from the parts for somebody else (an agent's list): written after every step, never read back
async function write(o) {
  const name = st.file.endsWith(cfg.suffix) ? st.file.slice(0, -cfg.suffix.length) + o.suffix : stem() + o.suffix;
  const text = o.text({ name: name, document: st.file });
  const d = await place.sub(o.sub, true);
  await FC.update(d, name, (old) =>
    text == null || (old === null && (!text || (o.empty && o.empty()))) ? null : text
  );
}
