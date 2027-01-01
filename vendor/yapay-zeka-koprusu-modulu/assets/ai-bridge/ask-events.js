// ask-events.js - what the reader does in it

function bindDlg() {
  dlg.querySelectorAll('[data-act]').forEach(function (b) {
    b.addEventListener('click', function () {
      doAct(b.dataset.act);
    });
  });
  dlg.querySelector('.aib-no').addEventListener('click', close);
  dlg.querySelectorAll('.aib-chip').forEach(function (b) {
    b.addEventListener('click', function () {
      var on = b.getAttribute('aria-pressed') !== 'true';
      dlg.querySelectorAll('.aib-chip').forEach(function (o) {
        o.setAttribute('aria-pressed', 'false');
      });
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
      hint();
      syncText();
    });
  });
  var tb = dlg.querySelector('.aib-tb'),
    tt = dlg.querySelector('.aib-tt');
  if (tb) {
    tb.addEventListener('click', function () {
      textOpen = !textOpen;
      syncText();
      if (textOpen) showText();
    });
    tt.addEventListener('input', function () {
      var q = chosenItem();
      if (!q) return;
      if (tt.value === q.text) delete styleText[q.id];
      else styleText[q.id] = tt.value;
      var was = dlg.querySelector('.aib-tr').hidden;
      syncText(true);
      if (was && !dlg.querySelector('.aib-tr').hidden) showText();
    });
    tt.addEventListener('keydown', enter);
    dlg.querySelector('.aib-tr').addEventListener('click', function () {
      var q = chosenItem();
      if (!q) return;
      fillBox(q.text, tt);
      delete styleText[q.id];
      syncText(true);
      if (!dlg.contains(document.activeElement) || document.activeElement !== tt) tb.focus();
    });
  }
  dlg.querySelectorAll('.aib-q').forEach(function (b) {
    b.addEventListener('click', function () {
      pressQuestion(b.dataset.q);
    });
  });
  dq().addEventListener('input', function () {
    if (rq && (!dq().value.trim() || (dq().value === rq.before && rq.before.indexOf(rq.text) < 0))) {
      rq = null;
      markQuestion();
    }
  });
  dq().addEventListener('keydown', enter);
  dlg.querySelector('.aib-more').addEventListener('click', function () {
    menu(dlg.querySelector('.aib-menu').hidden);
  });
  var m = dlg.querySelector('.aib-menu');
  m.querySelectorAll('[data-svc]').forEach(function (b) {
    b.addEventListener('click', function () {
      doAct('send', b.dataset.svc);
    });
  });
  // the menu closes when the focus leaves it (Tab) or a press starts and ends outside it and ▾ (WAI-ARIA APG menu; Codex 47)
  m.addEventListener('focusout', function (e) {
    var t = e.relatedTarget;
    if (!m.hidden && t && !m.contains(t) && t !== dlg.querySelector('.aib-more')) menu(false, true);
  });
  if (menuOff) menuOff();
  menuOff = PageCore.lightDismiss(
    m,
    function () {
      menu(false, true);
    },
    {
      when: function () {
        return !m.hidden;
      },
      inside: function () {
        return [dlg.querySelector('.aib-more')];
      },
    }
  );
  m.addEventListener('keydown', function (e) {
    var it = [].slice.call(m.querySelectorAll('button')),
      i = it.indexOf(document.activeElement);
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      menu(false);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      it[(i + 1) % it.length].focus();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      it[(i - 1 + it.length) % it.length].focus();
    } else if (e.key === 'Home') {
      e.preventDefault();
      it[0].focus();
    } else if (e.key === 'End') {
      e.preventDefault();
      it[it.length - 1].focus();
    }
  });
}
