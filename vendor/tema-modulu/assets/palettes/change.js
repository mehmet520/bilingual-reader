// change.js - select, edit, duplicate, rename, remove, reset

function select(id) {
  if (!byId(id)) return false;
  keepChoice(id);
  apply();
  return true;
}
// a change goes into the selected palette (every page that uses it); File Colors and Original stay: it goes into a copy
function edit(fn) {
  let p = byId(cur);
  if (!p) return null;
  if (p.locked) {
    const x = copy(p);
    ALL.push(x);
    keepChoice(x.id);
    PC.notify(mt('{a} stays as it is: the change went into “{b}”.', { a: p.name, b: x.name }), { lang: PC.lang() });
    p = x;
  }
  fn(p);
  mend([p], () => {});
  save();
  apply();
  return p.id;
}
function duplicate() {
  const p = byId(cur);
  const x = copy(p);
  const i = ALL.findIndex((y) => y.id === p.id);
  ALL.splice(i < 0 ? 0 : i + 1, 0, x); // right after it; of a locked one: first of the reader's
  save();
  select(x.id);
  return x.id;
}
function rename(id, name) {
  const p = mine().find((x) => x.id === id);
  name = String(name).trim().slice(0, 60);
  if (!p || !name) return false;
  if (all().some((x) => x.id !== id && x.name === name)) return false;
  p.name = name;
  save();
  apply();
  return true;
}
function remove(id) {
  const i = all().findIndex((x) => x.id === id);
  const p = byId(id);
  if (!p || p.locked) return false;
  ALL = ALL.filter((x) => x.id !== id);
  save();
  const rest = all();
  if (id === cur) keepChoice(rest[Math.min(i, rest.length - 1)].id);
  apply();
  return true;
}
function reset() {
  store.remove(choiceKey);
  if (lastKey) store.remove(lastKey);
  choose();
  apply();
}
