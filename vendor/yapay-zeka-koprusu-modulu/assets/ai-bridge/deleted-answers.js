// deleted-answers.js - deletions the folder does not have yet

// A deletion the folder does not have yet (its Undo still offered, the page closed meanwhile, the access ended, a write that failed) is
// kept in the browser: the answer stays out of the list and the folder's file (hide-answers.js) gets it at the next reading (Gemini 37). pend: its Undo is offered here
function owed() {
  try {
    var o = JSON.parse(store.get(OWED) || '{}');
    return o && typeof o === 'object' ? o : {};
  } catch (e) {
    return {};
  }
}
function owe(ids, on) {
  var o = owed();
  ids.forEach(function (id) {
    if (on) o[id] = Date.now();
    else delete o[id];
  });
  store.set(OWED, Object.keys(o).length ? JSON.stringify(o) : null);
}
function left(id) {
  return !!pend[id] || !!owed()[id];
}
function settle() {
  // after a reading: what is owed goes into the file; what it already has, or no longer holds after 30 days, is done
  var o = owed(),
    done = [],
    todo = Object.keys(o).filter(function (id) {
      if (pend[id]) return false;
      if (answered[id] === 'hidden' || (!answered[id] && Date.now() - o[id] > 30 * 864e5)) {
        done.push(id);
        return false;
      }
      return answered[id] === 'shown';
    });
  if (done.length) owe(done, false);
  if (todo.length)
    hide(todo, true).then(function (ok) {
      if (ok) {
        owe(todo, false);
        B.reload();
      }
    });
}
