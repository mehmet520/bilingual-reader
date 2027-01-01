// by-hand.js - what a person changed in the file, said with Undo

// what was changed in the file by hand and is now on the page: {part: {unit: what stood on the page before, null: nothing}}, apart from what was deleted
const handLater = {}; // {part: {unit: true}}: changed by hand, and the reader is writing in it here: it comes when he leaves it, and is said then
function byHand(D, plan, before) {
  const out = { changed: {}, gone: {} };
  const now = collect();
  parts.forEach((p) => {
    const was = obj(before[p.id]);
    const add = (list, to) =>
      Object.keys(obj(list)).forEach((u) => {
        const wait = (handLater[p.id] = handLater[p.id] || {});
        if (DM.same(was[u], obj(now[p.id])[u])) {
          if (p.busy && p.busy(u) && !DM.same(obj(D.parts[p.id])[u], was[u])) wait[u] = true;
          return; // the page had it already, or keeps its own
        }
        delete wait[u];
        (to[p.id] = to[p.id] || {})[u] = was[u] === undefined ? null : was[u];
      });
    add(Object.assign({}, handLater[p.id], D.hand[p.id]), out.changed);
    add(D.gone[p.id], out.gone);
  });
  return out;
}
// two rounds of one step: what stood on the page before the first of them counts
function bothHands(a, b) {
  if (!a) return b;
  const both = (k) =>
    Object.fromEntries(
      [...new Set([...Object.keys(a[k]), ...Object.keys(b[k])])].map((id) => [
        id,
        Object.assign({}, b[k][id], a[k][id]),
      ])
    );
  return { changed: both('changed'), gone: both('gone'), names: [a.names, b.names].filter(Boolean).join(', ') };
}
function tellByHand(hand) {
  const back = (part) => () => {
    Object.keys(part).forEach((id) => {
      P(id).apply(Object.assign({}, part[id]), 'undo');
      api.renew(
        id,
        Object.keys(part[id]).filter((u) => part[id][u] !== null)
      );
    });
    changed();
  };
  const list = (part) =>
    Object.keys(part)
      .flatMap((id) => Object.keys(part[id]).map((u) => [id, u]))
      .slice(0, 5)
      .map(([id, u]) => labelOf({ p: id, u: u }))
      .concat(Object.values(part).reduce((n, x) => n + Object.keys(x).length, 0) > 5 ? ['…'] : [])
      .join(', ');
  if (Object.keys(hand.changed).length)
    PC.notify(
      T('Changed in the file {file} and now on this page: {what}', { file: st.file, what: list(hand.changed) }),
      {
        lang: lang(),
        undo: back(hand.changed),
      }
    );
  if (Object.keys(hand.gone).length)
    PC.notify(T('Deleted in the file {file} and now here too: {what}', { file: st.file, what: hand.names }), {
      stay: true,
      lang: lang(),
      undo: back(hand.gone),
    });
}
