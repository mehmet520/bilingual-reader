// answer-list.js - the list AI Answers

// The answer list ("AI Answers"): only the questions the AI has answered, newest first, each in its own card (template § 10.5):
// the place, the question and the answer style, the marked text, Go to Passage, Answer, 🗑 Delete. Delete hides the answer in the answer file
// after a few seconds (each deletion its own Undo notice); "Hidden (n)" at the end shows them with Restore.
B.answerList = function (el) {
  if (mounted.list.indexOf(el) < 0) mounted.list.push(el);
  renderList(el);
  return el;
};
function renderLists() {
  mounted.list = mounted.list.filter(function (e) {
    return e.isConnected;
  });
  mounted.list.forEach(renderList);
}
function folderButton(box) {
  var st = F.state,
    b = document.createElement('button');
  b.type = 'button';
  b.className = 'aib-btn pc-hit';
  b.textContent = st === 'paused' ? T('Resume Saving…') : T('Choose Folder…');
  b.title =
    st === 'paused'
      ? T('Asks the browser again to let this page write to the folder')
      : T('Chooses where the questions for the AI are saved');
  b.addEventListener('click', function () {
    st === 'paused' ? resume() : chooseFolder();
  });
  box.appendChild(b);
}
function renderList(el) {
  el.classList.add('aib-list');
  el.innerHTML = '';
  var intro = document.createElement('p');
  intro.className = 'aib-intro';
  el.appendChild(intro);
  var st = F.state,
    ans = answered;
  var shown = QS.filter(function (q) {
      return ans[q.id] === 'shown' && !left(q.id);
    }),
    hid = QS.filter(function (q) {
      return ans[q.id] === 'hidden';
    });
  intro.textContent = !FC
    ? T('Questions are copied to the clipboard only: this page cannot save files.')
    : st === 'wait'
      ? T('Reading the folder …')
      : st === 'downloads' && FC.supported()
        ? T(
            'The page cannot read Downloads: open the answer file there yourself, or choose a folder to list the answers here.'
          )
        : st === 'downloads' || (st === 'none' && !(FC && FC.supported()))
          ? T(
              'This browser cannot read files: open the answer file in the folder output/ yourself (Edge and Chrome list the answers here).'
            )
          : st === 'none'
            ? T("Choose a folder for the AI to list your questions and the AI's answers here.")
            : st === 'paused'
              ? T('Saving is paused for the folder “{f}”: “Resume Saving…” lists the answers here again.', {
                  f: F.dir ? F.dir.name : '',
                })
              : shown.length
                ? T('The questions about this page that the AI has answered, newest first.')
                : T('No answered question about this page yet.');
  if (FC && (st === 'none' || st === 'paused' || (st === 'downloads' && FC.supported()))) folderButton(el);
  if (st !== 'live') return;
  if (shown.length) el.appendChild(cards(shown, false));
  if (hid.length) {
    var det = document.createElement('details');
    det.className = 'aib-hidden';
    det.innerHTML = '<summary></summary>';
    det.firstChild.textContent = T('Hidden ({n})', { n: hid.length });
    det.appendChild(cards(hid, true));
    el.appendChild(det);
  }
}
function cards(rows, hiddenRows) {
  var ul = document.createElement('ul');
  ul.className = 'aib-cards';
  rows.forEach(function (q) {
    var li = document.createElement('li');
    li.className = 'aib-card';
    li.dataset.id = q.id;
    li.innerHTML =
      '<div class="aib-c-main"><p class="aib-c-place"></p><p class="aib-c-q"></p><p class="aib-c-quote"></p></div><div class="aib-c-act pc-hits"></div>' +
      (hiddenRows ? '' : '<div class="aib-c-ans"></div>');
    if (!hiddenRows) fillAnswer(li.querySelector('.aib-c-ans'), q.id);
    li.querySelector('.aib-c-place').textContent = plain(q.place) || pageInfo().title;
    var qq = [q.name || q.question, q.style ? styleName(q.style) : ''].filter(Boolean);
    li.querySelector('.aib-c-q').textContent = qq.length ? qq.join(' · ') : P().chatq;
    if (q.quote) li.querySelector('.aib-c-quote').textContent = quoted(plain(q.quote), 140);
    else li.querySelector('.aib-c-quote').remove();
    var acts = li.querySelector('.aib-c-act');
    var go = document.createElement('a');
    go.className = 'aib-btn pc-hit';
    go.href = '#' + q.anchor;
    go.textContent = T('Go to Passage');
    go.title = T('Shows the place on the page this question is about');
    if (cfg.goTo)
      go.addEventListener('click', function (e) {
        e.preventDefault();
        cfg.goTo(q.anchor, q);
      });
    acts.appendChild(go);
    if (!hiddenRows && ANS[q.anchor]) {
      var a = document.createElement('button');
      a.type = 'button';
      a.className = 'aib-btn pc-hit';
      a.textContent = T('Answer');
      a.title = T("Shows the AI's answers about this place");
      a.addEventListener('click', function () {
        showAnswer(q.anchor);
      });
      acts.appendChild(a);
    }
    var d = document.createElement('button');
    d.type = 'button';
    if (hiddenRows) {
      d.className = 'aib-btn pc-hit aib-restore';
      d.textContent = T('Restore');
      d.title = T('Shows this answer in the list and at its place again');
      d.addEventListener('click', function () {
        hide([q.id], false).then(B.reload);
      });
    } else {
      d.className = 'aib-btn pc-hit aib-del';
      d.innerHTML = TRASH;
      d.title = T('Delete');
      d.setAttribute('aria-label', T('Delete') + ': ' + plain(q.place).slice(0, 60));
      d.addEventListener('click', function () {
        del(q, li);
      });
    }
    acts.appendChild(d);
    ul.appendChild(li);
  });
  return ul;
}
function del(q, li) {
  var next = li.nextElementSibling || li.previousElementSibling,
    nextId = next && next.dataset ? next.dataset.id : null; // taken before the list is drawn again (Gemini 24)
  pend[q.id] = 1;
  owe([q.id], true);
  renderLists();
  var what = q.name || q.question || plain(q.quote) || plain(q.place);
  var commit = function () {
    if (!pend[q.id]) return;
    hide([q.id], true).then(function (ok) {
      if (!pend[q.id]) return;
      if (ok) owe([q.id], false);
      delete pend[q.id];
      B.reload();
    });
  };
  var btns = [
    {
      label: T('Undo'),
      title: T('Brings the question back into the list'),
      undo: true,
      run: function () {
        delete pend[q.id];
        owe([q.id], false);
        renderLists();
        hide([q.id], false).then(B.reload);
      },
    },
  ]; // another open copy of the page may have written it meanwhile
  btns.onClose = commit;
  btns.onTime = commit;
  var tt = toast(T('Deleted question: {q}', { q: quoted(what, 60) }), btns);
  undos.push(commit);
  // the focus goes to the row now in the same place, else to the first button of the list
  var f =
    nextId && mounted.list[0]
      ? mounted.list[0].querySelector('[data-id="' + String(nextId).replace(/"/g, '\\"') + '"] .aib-del')
      : null;
  if (!f && mounted.list[0]) f = mounted.list[0].querySelector('.aib-del, .aib-btn');
  if (f) f.focus({ preventScroll: true });
  return tt;
}
var undos = [];
window.addEventListener('pagehide', function () {
  undos.forEach(function (c) {
    c();
  });
}); // leaving the page commits waiting deletions
