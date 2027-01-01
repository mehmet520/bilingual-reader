// sound.js - checks a record that comes from the storage or a file

// a record from the storage or a file: its fields in their kinds; undefined: it is none
function sound(id, x) {
  if (!x || typeof x !== 'object' || Array.isArray(x) || !isText(x.key) || !isText(x.old) || !x.old.trim())
    return undefined;
  const out = {
    id: String(id),
    kind: x.kind === 'edit' && isText(x.new) ? 'edit' : 'flag',
    key: x.key,
    old: x.old,
  };
  for (const k of ['lang', 'type', 'place', 'quote', 'before', 'after', 'anchor', 'stamp', 'reason', 'note', 'updated'])
    if (isText(x[k]) && x[k]) out[k] = x[k];
  if (out.kind === 'edit') out.new = x.new;
  if (Number.isInteger(x.sentence) && x.sentence >= 0) out.sentence = x.sentence;
  if (x.extra && typeof x.extra === 'object' && !Array.isArray(x.extra)) out.extra = x.extra;
  const p = x.parts;
  if (out.kind === 'edit' && p && Array.isArray(p.old) && p.old.every(isText) && Array.isArray(p.new)) {
    const fits = (n) =>
      n &&
      isText(n.t) &&
      Array.isArray(n.from) &&
      n.from.every((i) => Number.isInteger(i) && i >= 0 && i < p.old.length);
    if (p.new.every(fits))
      out.parts = { old: p.old, new: p.new.map((n) => ({ t: n.t, from: n.from, changed: !!n.changed })) };
  }
  if (x.done && typeof x.done === 'object' && isText(x.done.at))
    out.done = { at: x.done.at, built: isText(x.done.built) ? x.done.built : '' };
  return out;
}
