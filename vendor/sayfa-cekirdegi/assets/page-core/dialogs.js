// dialogs.js - the module's windows

// dialogs (§10.9, §10.8)
// wireDialog(d, o): a module's own <dialog> gets the shared behaviour: an accessible name (aria-labelledby its first heading, an id
// made when it has none), the focus back to the element that had it when the dialog opened, and the outside click by its kind:
// 'choice' (only choices: closes like Cancel), 'view' (only shows something: closes), 'typed' (the reader typed something: never)
var DN = 0;
function nameDialog(d) {
  if (d.hasAttribute('aria-labelledby') && document.getElementById(d.getAttribute('aria-labelledby'))) return;
  var h = d.querySelector('h1, h2, h3, [data-dialog-title]');
  if (!h) return;
  if (!h.id) h.id = 'pc-dh-' + ++DN;
  d.setAttribute('aria-labelledby', h.id);
}
function wireDialog(d, o) {
  o = o || {};
  if (d._pc) {
    d._pc.o = o;
    return d;
  }
  var st = (d._pc = { o: o, back: null, downOut: false });
  var out = function (e) {
    var r = d.getBoundingClientRect();
    return e.target === d && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom);
  };
  d.addEventListener('pointerdown', function (e) {
    st.downOut = out(e);
  });
  d.addEventListener('click', function (e) {
    var ok = st.downOut && out(e);
    st.downOut = false;
    if (!ok) return;
    var k = st.o.kind || 'choice';
    if (k === 'typed') return;
    if (st.o.onOutside) st.o.onOutside();
    else if (k === 'choice' && st.o.onCancel) st.o.onCancel();
    else d.close('');
  });
  var show = d.showModal;
  d.showModal = function () {
    if (!d.open) st.back = document.activeElement; // a dialog opened from a panel (Reset All Settings…) leaves the panel open beneath it
    nameDialog(d);
    show.call(d);
  };
  d.addEventListener('close', function () {
    var b = st.o.returnFocus || st.back;
    st.back = null;
    setTimeout(function () {
      if (d.open) return;
      var a = document.activeElement;
      if (b && b.isConnected && b.focus && (!a || a === document.body || d.contains(a)))
        b.focus({ preventScroll: true });
    }, 0);
  });
  return d;
}
// dialog(o): a small dialog of its own: {title, html (body), buttons [[value, label, class?]], kind, className, lang, onClose(value)}
function dialog(o) {
  o = o || {};
  var d = document.createElement('dialog');
  d.className = 'pc-dlg' + (o.className ? ' ' + o.className : '');
  if (o.lang) d.setAttribute('lang', o.lang);
  d.innerHTML =
    '<form method="dialog"><h2></h2><div class="pc-dlgbody"></div><div class="pc-dlgb">' +
    (o.buttons || [['close', ct('Close')]])
      .map(function (b, i) {
        return (
          '<button value="' +
          esc(b[0]) +
          '"' +
          (b[2] ? ' class="' + esc(b[2]) + '"' : '') +
          (i === 0 ? ' autofocus' : '') +
          '>' +
          esc(b[1]) +
          '</button>'
        );
      })
      .join('') +
    '</div></form>';
  d.querySelector('h2').textContent = o.title || '';
  d.querySelector('.pc-dlgbody').innerHTML = o.html || '';
  document.body.appendChild(d);
  keepTexts(d);
  wireDialog(d, {
    kind: o.kind || 'choice',
    onCancel: function () {
      d.close('cancel');
    },
  });
  d.addEventListener('close', function () {
    var v = d.returnValue;
    setTimeout(function () {
      d.remove();
    }, 0);
    if (o.onClose)
      try {
        o.onClose(v);
      } catch (e) {
        console.error(e);
      }
  });
  d.returnValue = '';
  d.showModal();
  return d;
}
