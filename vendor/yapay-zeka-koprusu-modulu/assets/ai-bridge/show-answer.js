// show-answer.js - answers loaded again, one shown in a window

var loading = null;
B.reload = function () {
  if (loading) return loading;
  loading = (F.state === 'live' ? ownNames(F.dir).catch(function () {}) : Promise.resolve())
    .then(readQuestions)
    .then(function (qs) {
      var mine = {};
      qs.forEach(function (q) {
        if (q.id) mine[q.id] = 1;
      });
      return readAnswers(mine).then(function (a) {
        return [a, qs];
      });
    })
    .then(function (r) {
      ANS = r[0] || {};
      QS = r[1] || [];
      renderLists();
      drawAnswers();
      if (cfg.onAnswers) cfg.onAnswers(ANS);
    })
    .catch(function () {})
    .then(function () {
      loading = null;
      if (F.state === 'live') settle();
    });
  return loading;
};
window.addEventListener('focus', function () {
  B.reload();
});
// an answer: the host shows it (its side panel) or a window with the answer file's own styles, formulas and drawings, sandboxed
var view = null;
function showAnswer(anchor) {
  var a = ANS[anchor];
  if (!a) return;
  var q = QS.filter(function (x) {
      return x.anchor === anchor;
    })[0],
    title = T('AI Answers') + ' · ' + plain(q ? q.place.split(' › ').pop() : anchor).slice(0, 60);
  if (cfg.showAnswer) {
    cfg.showAnswer(anchor, a.doc, title);
    return;
  }
  if (!view) {
    view = document.createElement('dialog');
    view.className = 'aib-view';
    view.innerHTML =
      '<div class="aib-in"><div class="aib-view-h"><h2></h2><button type="button" class="aib-x pc-hit"></button></div><iframe sandbox="allow-scripts allow-popups"></iframe></div>';
    view.querySelector('.aib-x').addEventListener('click', function () {
      view.close();
    });
    PageCore.wireDialog(view, { kind: 'view' }); // named by its heading (Codex 25); an outside click (pressed and let go outside) closes it
    document.body.appendChild(view);
  }
  view.querySelector('h2').textContent = title;
  var x = view.querySelector('.aib-x');
  x.textContent = '✕';
  x.setAttribute('aria-label', T('Close'));
  x.title = T('Closes this window');
  view.querySelector('iframe').title = T('AI Answers');
  view.querySelector('iframe').srcdoc = a.doc;
  view.showModal();
  x.focus();
}
B.showAnswer = showAnswer;
