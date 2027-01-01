// ask-window.js - opened, filled, closed

// new texts keep what the reader did in the window: the typed question, the chosen answer style, the focus (Codex 20)
function relabelDlg() {
  var open = dlg.open,
    q = dlg.querySelector('textarea') ? dq().value : '',
    chip = dlg.querySelector('.aib-chip[aria-pressed="true"]'),
    ci = chip ? chip.dataset.i : null;
  var a = document.activeElement,
    fsel =
      open && dlg.contains(a)
        ? a.tagName === 'TEXTAREA'
          ? a.classList.contains('aib-tt')
            ? '.aib-tt'
            : 'textarea'
          : a.classList.contains('aib-tb')
            ? '.aib-tb'
            : a.dataset.act
              ? '[data-act="' + a.dataset.act + '"]'
              : a.classList.contains('aib-chip')
                ? '.aib-chip[data-i="' + a.dataset.i + '"]'
                : a.classList.contains('aib-q')
                  ? '.aib-q[data-q="' + a.dataset.q + '"]'
                  : null
        : null;
  dlg.innerHTML = dlgHtml();
  bindDlg();
  if (open && cur) fillDlg();
  if (open) {
    dq().value = q;
    markQuestion();
    if (ci != null) {
      var c = dlg.querySelector('.aib-chip[data-i="' + ci + '"]');
      if (c) c.setAttribute('aria-pressed', 'true');
    }
    hint();
    syncText();
    if (fsel) {
      var f = dlg.querySelector(fsel);
      if (f) f.focus();
    }
  }
}
function fillDlg() {
  dlg.querySelectorAll('[data-act]').forEach(function (b) {
    b.classList.toggle('aib-primary', b.dataset.act === act);
  });
  // the default button rightmost, Cancel at the left (Apple HIG, ui-template §10.2; Claude M10): Save, or Ask ▾ when it was opened for that
  var row = dlg.querySelector('.aib-row'),
    sv = row.querySelector('[data-act="save"]'),
    sp = row.querySelector('.aib-split');
  if (act === 'send') row.appendChild(sp);
  else row.appendChild(sv);
  var p = placeInfo(cur);
  dlg.querySelector('.aib-where').textContent =
    plain(p.place || pageInfo().title) + (cur.text ? ' — ' + quoted(cur.text, 120) : '');
}
dlg.innerHTML = dlgHtml();
bindDlg();
document.body.appendChild(dlg);
PageCore.wireDialog(dlg, { kind: 'typed' }); // named by its heading; an outside click never closes it (the typed question; ui-template § 10.8)
dlg.addEventListener('cancel', function (e) {
  e.preventDefault();
  if (!dlg.querySelector('.aib-menu').hidden) {
    menu(false);
    return;
  }
  close();
});
function ask(how, x) {
  x = x || captured();
  if (!x) {
    toast(T('Select some text first.'));
    return;
  }
  if (how === 'copy') {
    copyOnly(x);
    return;
  }
  if (cfg.beforeOpen) cfg.beforeOpen();
  cur = withKind(x);
  rq = null;
  styleText = {};
  textOpen = false;
  act = how === 'send' ? 'send' : 'save';
  relabelDlg();
  fillDlg();
  dlg.querySelectorAll('.aib-chip').forEach(function (b) {
    b.setAttribute('aria-pressed', 'false');
  });
  hint();
  syncText();
  back = document.activeElement;
  dq().value = '';
  if (!dlg.isConnected) document.body.appendChild(dlg);
  dlg.showModal();
  dq().focus();
}
// the focus back to the opener; opened from the bar or ⌥ (no opener): the marked text's paragraph (Claude L8)
function close() {
  var x = cur;
  if (dlg.open) dlg.close();
  cur = null;
  styleText = {};
  textOpen = false;
  var b = back;
  back = null;
  if (!(b && b.isConnected && b !== document.body)) {
    var n = x && ((x.range && x.range.startContainer) || x.el);
    b = n && (n.nodeType === 1 ? n : n.parentElement);
    b = b && (b.closest('p, li, h2, h3, h4, dd, td, blockquote, figcaption, pre, section, article') || b);
    if (b && b.tabIndex < 0 && !b.hasAttribute('tabindex')) b.setAttribute('tabindex', '-1');
  }
  if (b && b.isConnected && b.focus) b.focus({ preventScroll: true });
}
function doAct(a, id) {
  var x = cur,
    q = boxQuestion(),
    s = chosenStyle();
  close();
  if (!x) return;
  if (a === 'send') send(x, q, s, id);
  else if (a === 'copy') copyOnly(x, q, s);
  else save(x, q, s);
}
B.ask = function (how, x) {
  ask(how || 'save', x);
};
B.close = close;
B.dialog = dlg;
