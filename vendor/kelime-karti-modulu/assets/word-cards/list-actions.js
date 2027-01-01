// list-actions.js - the list's buttons: Copy for an AI, Remove with Undo, Clear List…

function copyAll() {
  var k = items.length,
    t = wc.copyText(document.title);
  (PC && PC.copy ? PC.copy(t) : Promise.resolve(false)).then(function (ok) {
    if (ok)
      tell(
        k === 1
          ? T('Copied: 1 word. Paste it into the chat with the AI.')
          : T('Copied: {n} words. Paste them into the chat with the AI.', { n: k })
      );
  });
}
function button(label, title) {
  var b = document.createElement('button');
  b.type = 'button';
  b.className = 'pc-hit';
  b.textContent = label;
  if (title) b.title = title;
  return b;
}
// Remove at once with Undo (ui-template §10.11: what can be undone is not asked); the focus stays in the list
function removeAt(i, el) {
  var it = items[i];
  if (!it) return;
  wc.remove(i);
  var f = el.querySelectorAll('.wcl-x')[Math.min(i, items.length - 1)] || el.querySelector('.wcl-l');
  if (f && f.focus) f.focus(); // the next row's Remove, else the (empty) list
  if (PC && PC.notify)
    PC.notify(T('Removed from Word Cards: {w}', { w: it.w }), {
      undo: function () {
        wc.restore(it, i);
      },
    });
}
// Clear List… asks first: every word at once (§10.11: a whole list, the count and the action's name on its button)
function clearAsk() {
  var n = items.length;
  if (!n) return;
  if (!PC || !PC.dialog) {
    wc.clear();
    return;
  }
  PC.dialog({
    title:
      n === 1
        ? T('Remove “{w}” from the list?', { w: items[0].w })
        : T('Remove all {n} words from the list?', { n: n }),
    lang: PC.lang ? PC.lang() : undefined,
    buttons: [
      ['cancel', T('Cancel')],
      ['clear', T('Clear List'), 'pc-danger'],
    ],
    onClose: function (v) {
      if (v === 'clear') {
        wc.clear();
        tell(T('Word Cards list cleared'));
      }
    },
  });
}
