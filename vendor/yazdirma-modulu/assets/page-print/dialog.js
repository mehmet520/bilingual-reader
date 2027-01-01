// dialog.js - the dialog

function openDialog() {
  if (!document.body) return api;
  if (!dlg) {
    dlg = document.createElement('dialog');
    dlg.className = 'prn-dlg';
    dlg.setAttribute('aria-labelledby', uid + '-h');
    document.body.appendChild(dlg);
    dlg.addEventListener('close', function () {
      var go = dlg.returnValue === 'print',
        f = back && back.isConnected ? back : btn;
      if (go) {
        Object.keys(draft).forEach(function (id) {
          setOn(id, draft[id]);
        });
        if (rdraft != null) setRange(rdraft);
      }
      draft = {};
      rdraft = null;
      handles.forEach(function (h) {
        try {
          if (go) {
            if (h.commit) h.commit();
          } else if (h.cancel) h.cancel();
        } catch (e) {
          console.error(e);
        }
      });
      handles = [];
      if (go)
        setTimeout(function () {
          print();
          if (f && f.focus) f.focus();
        }, 60);
      else if (f && f.focus) f.focus();
    });
    PC.wireDialog(dlg, {
      kind: 'choice',
      onCancel: function () {
        dlg.close('cancel');
      },
    }); // an outside click (pressed and let go outside) cancels
  }
  if (dlg.open) return api;
  PC.panels.closeOthers(null);
  back = document.activeElement;
  fill();
  dlg.returnValue = '';
  dlg.showModal();
  var first = dlg.querySelector('[role=radio][aria-checked="true"], input') || dlg.querySelector('.prn-go');
  if (first) first.focus();
  return api;
}
function print() {
  if (cfg.print) cfg.print();
  else window.print();
  return api;
}
