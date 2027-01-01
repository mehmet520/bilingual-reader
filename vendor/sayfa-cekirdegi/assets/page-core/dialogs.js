// dialogs.js - the module's windows

// dialogs (§10.9, §10.8)
// wireDialog(d, o): a module's own <dialog> gets the shared behaviour: an accessible name (aria-labelledby its first heading, an id
// made when it has none), the focus back to the element that had it when the dialog opened (gone: to the control beside it), and the outside click by its kind:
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
    if (!d.open) st.back = around(document.activeElement); // a dialog opened from a panel (Reset All Settings…) leaves the panel open beneath it
    nameDialog(d);
    show.call(d);
  };
  d.addEventListener('close', function () {
    var back = st.back;
    st.back = null;
    setTimeout(function () {
      if (d.open) return;
      var a = document.activeElement;
      if (a && a !== document.body && !d.contains(a)) return;
      var b = canFocus(st.o.returnFocus) ? st.o.returnFocus : back && back();
      if (b) b.focus({ preventScroll: true });
    }, 0);
  });
  return d;
}
// dialog(o): a small dialog of its own: {title, html (body), buttons [[value, label, class?]], main, focus, kind, className, lang, onClose(value)}
// Enter presses one button of the window and no other, whatever field the focus is in: main (its value; drawn filled), else the first (Cancel before a button that deletes, Close).
// Only that one is a submit button: of several the browser takes the first in the page (HTML, implicit submission), and Enter on a choice of a form pressed Cancel.
// A button that cannot be taken back is never main.
// The focus at the opening: o.focus (a selector), else the first control of the body (of radio buttons the chosen one), else main; the heading when that one stands below
// the edge of a long window, which is read from its beginning (WAI-ARIA APG, Dialog)
function dialog(o) {
  o = o || {};
  var d = document.createElement('dialog'),
    L = o.buttons || [['close', ct('Close')]],
    main = o.main != null ? o.main : (L[0] || [])[0];
  d.className = 'pc-dlg' + (o.className ? ' ' + o.className : '');
  if (o.lang) d.setAttribute('lang', o.lang);
  d.innerHTML =
    '<form method="dialog"><h2></h2><div class="pc-dlgbody"></div><div class="pc-dlgb">' +
    L.map(function (b) {
      var c = (o.main === b[0] ? 'pc-main ' : '') + (b[2] || '');
      return (
        '<button type="' +
        (b[0] === main ? 'submit' : 'button') +
        '" value="' +
        esc(b[0]) +
        '"' +
        (c ? ' class="' + esc(c.trim()) + '"' : '') +
        '>' +
        esc(b[1]) +
        '</button>'
      );
    }).join('') +
    '</div></form>';
  d.querySelector('h2').textContent = o.title || '';
  d.querySelector('.pc-dlgbody').innerHTML = o.html || '';
  d.querySelectorAll('.pc-dlgb button[type="button"]').forEach(function (b) {
    b.addEventListener('click', function () {
      d.close(b.value);
    });
  });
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
  d.scrollTop = d.querySelector('.pc-dlgbody').scrollTop = 0; // the browser has scrolled to the first control already
  firstFocus(d, o.focus);
  // a tool may hide that control while it fills the window
  setTimeout(function () {
    var a = document.activeElement;
    if (d.open && (a === d || !d.contains(a) || !canFocus(a)) && !isAbove(d)) firstFocus(d, o.focus);
  }, 0);
  return d;
}
function isAbove(d) {
  var t = topModal();
  return !!t && t !== d;
}
function firstFocus(d, sel) {
  var body = d.querySelector('.pc-dlgbody'),
    e = [].find.call(sel ? d.querySelectorAll(sel) : body.querySelectorAll(CONTROLS), canFocus);
  if (!sel && e && e.type === 'radio')
    e = [].find.call(body.querySelectorAll('input[type="radio"]:checked'), canFocus) || e;
  e = e || d.querySelector('.pc-dlgb [type="submit"]');
  var low = Math.min(
    d.getBoundingClientRect().bottom,
    body.contains(e) ? body.getBoundingClientRect().bottom : Infinity
  );
  if (!e || (!sel && e.getBoundingClientRect().bottom > low + 1)) e = d.querySelector('h2');
  if (e.matches(':not(' + CONTROLS + ')')) e.tabIndex = -1;
  e.focus({ preventScroll: true });
}
