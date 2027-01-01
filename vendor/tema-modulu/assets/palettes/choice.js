// choice.js - which palette is chosen

// the choice: this file's (choiceKey), else File Colors when it has them, else the palette chosen last, else `first`, else
// Original. It is held here: what another file chooses does not change a page that is open
const choiceKey = o.choiceKey || o.lastKey || 'lastPalette';
const lastKey = o.choiceKey ? o.lastKey || '' : '';
let cur = 'original';
let choiceWas = null;
function choose() {
  choiceWas = store.get(choiceKey);
  if (choiceWas && byId(choiceWas)) return (cur = choiceWas);
  if (OWN) return (cur = 'file');
  const last = lastKey && store.get(lastKey);
  if (last && last !== 'file' && byId(last)) return (cur = last);
  return (cur = o.first && byId(o.first) ? o.first : 'original');
}
function keepChoice(id) {
  cur = id;
  store.set(choiceKey, id);
  if (lastKey && id !== 'file') store.set(lastKey, id);
  choiceWas = store.get(choiceKey);
  PC.stored();
}
function settle() {
  // the palettes changed elsewhere: a selected palette that is gone gives its place to the next choice
  if (!byId(cur)) choose();
  apply();
}
