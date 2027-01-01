// list-editor.js - a list of the reader's to change

// A list of the reader's to change (the ready questions, the answer styles): a row each, its fields under it; every change is kept at once
var SAY = {
  questions: {
    title: 'Ready questions',
    add: 'Add Question',
    note: 'The buttons above the question box of the Ask AI window. The AI is told the text; the marked place and the text around it go with it.',
    what: 'Question to the AI',
    back: 'Puts back the questions this page came with; your own questions stay',
    del: 'Deletes your question',
    gone: 'Deleted question: {q}',
    reset: 'The questions of this page are back as they came.',
  },
  styles: {
    title: 'Answer styles',
    add: 'Add Answer Style',
    note: 'The buttons of the Ask AI window that tell the AI how to answer.',
    what: 'Instruction to the AI',
    back: 'Puts back the answer styles this page came with; your own answer styles stay',
    del: 'Deletes your answer style',
    gone: 'Deleted answer style: {q}',
    reset: 'The answer styles of this page are back as they came.',
  },
};
function listEl(k) {
  var S = SAY[k],
    box = document.createElement('div');
  box.className = 'aib-lbox';
  box.dataset.list = k;
  var g = group(T(S.title), [box], T(S.note));
  g.classList.add('aib-lgroup');
  drawList(k, box);
  return g;
}
function button(cls, key, html, name, tip, run) {
  var b = document.createElement('button');
  b.type = 'button';
  b.className = 'aib-btn pc-hit ' + cls;
  b.dataset.k = key;
  b.innerHTML = html;
  if (name) b.setAttribute('aria-label', name);
  b.title = tip;
  b.addEventListener('click', run);
  return b;
}
function drawList(k, box) {
  var S = SAY[k],
    all = items(k),
    d = draft[k];
  box.innerHTML = '';
  var ul = document.createElement('ul');
  ul.className = 'aib-ul';
  ul.setAttribute('aria-label', T(S.title));
  all.forEach(function (q) {
    ul.appendChild(listRow(k, box, q));
  });
  if (d) ul.appendChild(listRow(k, box, { id: d.id, name: d.name, text: d.text, own: true, draft: true }));
  box.appendChild(ul);
  var foot = document.createElement('div');
  foot.className = 'aib-lfoot pc-hits';
  foot.appendChild(
    button(
      'aib-ladd',
      'li:' + k + ':add',
      '+ ' + escH(T(S.add)),
      '',
      T('Opens an empty row at the end of the list'),
      function () {
        if (!draft[k]) draft[k] = { id: newOwn(), name: '', text: '' };
        openRow[k][draft[k].id] = 1;
        redraw(k, box, 'li:' + k + ':' + draft[k].id + ':name-field');
      }
    )
  );
  var rs = button('aib-lback', 'li:' + k + ':back', '↺ ' + escH(T('Restore Default')), '', T(S.back), function () {
    restoreList(k, box);
  });
  foot.appendChild(rs);
  var say = document.createElement('span');
  say.className = 'aib-sr';
  say.setAttribute('role', 'status');
  foot.appendChild(say);
  box.appendChild(foot);
  syncFoot(k, box);
  syncEnds(box);
}
// the first row does not go up, the last one not down (a new row without a text has no place yet)
function syncEnds(box) {
  var r = [].filter.call(box.querySelectorAll('.aib-li'), function (l) {
    return !l.querySelector('[data-move]').hidden;
  });
  r.forEach(function (l, i) {
    [
      ['up', !i],
      ['down', i === r.length - 1],
    ].forEach(function (e) {
      var b = l.querySelector('[data-move="' + e[0] + '"]');
      if (e[1]) b.setAttribute('aria-disabled', 'true');
      else b.removeAttribute('aria-disabled');
    });
  });
}
function syncFoot(k, box) {
  var o = load(k),
    base = baseItems(k, null, lang()).map(function (b) {
      return b.id;
    });
  box.querySelector('.aib-lback').hidden = !(
    moved(k, o) ||
    base.some(function (id) {
      return o.edit[id] || o.hide.indexOf(id) >= 0;
    })
  );
}
// drawn again, the focus on the control with this key (else on Add), the other copies of the settings too
function redraw(k, box, key, say) {
  if (!box.isConnected) box = document.querySelector('.aib-settings [data-list="' + k + '"]') || box; // the settings were drawn again meanwhile (Undo later)
  mounted.settings.forEach(function (el) {
    var b = el.querySelector('[data-list="' + k + '"]');
    if (b) drawList(k, b);
  });
  relabelDlg();
  if (say) box.querySelector('.aib-lfoot [role="status"]').textContent = say;
  if (key) {
    var f =
      [].filter.call(box.querySelectorAll('[data-k]'), function (e) {
        return e.dataset.k === key;
      })[0] || box.querySelector('.aib-ladd');
    f.focus({ preventScroll: true });
    if (f.scrollIntoView) f.scrollIntoView({ block: 'nearest' });
  }
}
