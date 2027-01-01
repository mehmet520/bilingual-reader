// print-options.js - which lists are printed

// The print options of a page without the print module (hook 5: the host gives a mount point): which marked lists go into print
// and PDF, kept at once. A page with the print module uses printWith (its parts); a slot of that module's window stays empty then.
// Inside the print window without printWith the choice is a draft like the window's own: kept only with Print… (the returned
// {commit, cancel}), Cancel, Esc and an outside click leave it as it was
var prEl = null;
wm.printOptions = function (el) {
  if (
    PRW &&
    ((el && el.closest && el.closest('.prn-dlg')) || (!el && prEl && prEl.closest && prEl.closest('.prn-dlg')))
  ) {
    if (el) {
      el.hidden = true;
      el.textContent = '';
    }
    return { commit: function () {}, cancel: function () {} };
  } // the lists are the print module's parts
  prEl = el || prEl;
  if (!prEl) return;
  var draft = !!(prEl.closest && prEl.closest('.prn-dlg'));
  var write = function () {
    var off = [];
    wm.lists()
      .filter(function (x) {
        return !x.all && !x.req;
      })
      .forEach(function (x) {
        var c = prEl.querySelector('#wprint-' + x.kind);
        if (c && !c.checked) off.push(x.kind);
        else if (!c && wm.printKinds().indexOf(x.kind) < 0) off.push(x.kind);
      });
    store.set('wordPrintOff', off.join(','));
  };
  var L = wm.lists().filter(function (x) {
    return !x.all && !x.req;
  });
  prEl.hidden = !L.length;
  prEl.innerHTML = L.length
    ? '<fieldset class="wm-print"><legend>' +
      esc(T('Include in print')) +
      '</legend>' +
      L.map(function (x) {
        return (
          '<label><input type="checkbox" id="wprint-' +
          x.kind +
          '"' +
          (wm.printKinds().indexOf(x.kind) >= 0 ? ' checked' : '') +
          '> ' +
          esc(T(x.name)) +
          '</label>'
        );
      }).join('') +
      '</fieldset>'
    : '';
  L.forEach(function (x) {
    prEl.querySelector('#wprint-' + x.kind).addEventListener('change', function () {
      if (draft) return;
      var off = (list('wordPrintOff') || []).filter(function (k) {
        return k !== x.kind;
      });
      if (!this.checked) off.push(x.kind);
      store.set('wordPrintOff', off.join(','));
    });
  });
  return {
    commit: function () {
      if (draft && prEl && prEl.isConnected) write();
    },
    cancel: function () {},
  };
};
