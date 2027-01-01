// places.js - where each record stands now, and what of it is in the page already

// waiting: its old text is there; quiet: it is in the page already (or this is an older copy of the page, which still has the old text
// and goes on showing the correction); changed: another text stands there; missing: its text is not on the page
function locate() {
  const same = (a, b) => clean(a) === clean(b);
  const all = units();
  const byKey = new Map();
  for (const u of all) {
    const k = String(keyOf(u));
    if (!byKey.has(k)) byKey.set(k, u);
    byKey.set(k + '@' + langOf(u), u); // the same key in several languages
  }
  const now = new Date().toISOString();
  let W = null;
  const sameBeside = (u, x) => {
    const r = around(u, (W = W || wholeText()));
    return ['before', 'after'].some((k) => isText(x[k]) && bare(x[k]).length >= 12 && bare(x[k]) === bare(r[k] || ''));
  };
  let wrote = false;
  state = {};
  for (const x of Object.values(items)) {
    const home = (x.lang && byKey.get(x.key + '@' + x.lang)) || byKey.get(x.key) || null;
    let el = home;
    let how = '';
    // a flag may hang on more than its own text (cfg.stamp: the translations beside it)
    const later = isLater(x);
    const fits = (u) =>
      !later && x.kind === 'flag' && x.stamp && cfg.stamp && cfg.stamp(u, x.stamp) !== x.stamp
        ? ''
        : same(textOf(u), x.old)
          ? 'old'
          : x.kind === 'edit' && same(textOf(u), x.new)
            ? 'new'
            : '';
    if (el) how = fits(el);
    if (!how) {
      // the text moved: only to the one place that has exactly this text (in the same language)
      const others = all.filter((u) => u !== home && (!x.lang || langOf(u) === x.lang) && fits(u));
      const olds = others.filter((u) => fits(u) === 'old');
      // its new text somewhere else may have stood there all along: it is this one's only where the text beside it is the same, or the maker says so
      const there = olds.length ? olds : others.filter((u) => applied(x) || sameBeside(u, x));
      if (there.length === 1) {
        el = there[0];
        how = fits(el);
      }
    }
    // a place to come back to: where its words stand now, the text around them may have changed; else its paragraph
    if (!how && later) {
      const words = clean(x.quote || x.old).slice(0, 60);
      const has = (u) => clean(textOf(u)).includes(words);
      const there = home && has(home) ? [home] : all.filter((u) => (!x.lang || langOf(u) === x.lang) && has(u));
      el = there.length === 1 ? there[0] : home;
      if (el) how = 'place';
    }
    if (how === 'old' && x.done && built > (Date.parse(x.done.built) || Infinity)) {
      delete x.done; // made again after it was in the page, and the old text is back: it waits again
      wrote = true;
    }
    // a text the reader deleted stands nowhere on a page made since then
    const gone = !how && x.kind === 'edit' && !x.new && built > (Date.parse(x.updated || '') || 0);
    if (how === 'new' || gone || (!how && home && x.kind === 'flag')) {
      if (!x.done) {
        x.done = { at: now, built: built ? new Date(built).toISOString() : '' };
        wrote = true;
        arrived.push(x);
      } else if (Date.now() - Date.parse(x.done.at) > KEEP_DONE) {
        delete items[x.id];
        wrote = true;
        continue;
      }
    }
    state[x.id] = {
      el: how ? el : home,
      state: x.done ? 'quiet' : how ? 'waiting' : home ? 'changed' : 'missing',
      old: how === 'old',
    };
  }
  return wrote;
}
const bare = (s) => s.replace(/\s+/g, '');
const applied = (x) => !!(cfg.result && cfg.result[x.id] && cfg.result[x.id].state === 'applied');
let arrived = [];
function sayArrived() {
  const e = arrived.filter((x) => x.kind === 'edit').length;
  const f = arrived.length - e;
  arrived = [];
  const lines = [];
  if (e)
    lines.push(mt(e === 1 ? '1 correction is in the page now.' : '{n} corrections are in the page now.', { n: e }));
  if (f)
    lines.push(
      mt(
        f === 1
          ? '1 flagged text was changed; its flag is gone.'
          : '{n} flagged texts were changed; their flags are gone.',
        { n: f }
      )
    );
  PC.notify(lines.join(' '), { lang: mt.lang() });
}
// what the maker of the page answered (cfg.result: {id: {state: 'declined', why, at}}): not newer than the reader's own change
function declined(x) {
  const r = cfg.result && cfg.result[x.id];
  return r && r.state === 'declined' && !(Date.parse(x.updated) > Date.parse(r.at)) ? r : null;
}
const listed = () => order(Object.values(items).filter((x) => state[x.id] && state[x.id].state !== 'quiet'));
function order(list) {
  const at = (x) => state[x.id] && state[x.id].el;
  return list.sort((a, b) => {
    const p = at(a);
    const q = at(b);
    if (!p || !q) return p ? -1 : q ? 1 : 0;
    if (p === q) return (a.sentence || 0) - (b.sentence || 0);
    return p.compareDocumentPosition(q) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1;
  });
}
// the record of a text, or of one of its sentences
// wrong: not one the reader only wants to come back to
function find(el, sentence, wrong) {
  for (const x of Object.values(items)) {
    const s = state[x.id];
    if (
      s &&
      !(wrong && isLater(x)) &&
      s.el === el &&
      s.state !== 'quiet' &&
      (x.sentence === sentence || (sentence != null && x.kind === 'edit'))
    )
      return x;
  }
  return null;
}
