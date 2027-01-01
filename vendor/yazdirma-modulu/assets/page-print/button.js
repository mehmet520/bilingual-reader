// button.js - ⌘ P and the Print button

// ⌘ P / Ctrl P: the dialog first (the browser lets a page take the key; File > Print still prints with the remembered choice)
if (cfg.keyP !== false)
  document.addEventListener('keydown', function (e) {
    if (
      !(MAC ? e.metaKey : e.ctrlKey) ||
      e.altKey ||
      e.shiftKey ||
      String(e.key).toLowerCase() !== 'p' ||
      e.defaultPrevented
    )
      return;
    if ((dlg && dlg.open) || (PC.modalOpen ? PC.modalOpen() : false)) return; // another modal window is open: not a second one over it (§10.9)
    e.preventDefault();
    openDialog();
  });
function label() {
  if (btn) {
    btn.title = mt('Chooses what goes into print, then opens the browser’s print window ({k})', {
      k: MAC ? '⌘ P' : 'Ctrl+P',
    });
    if (!btn.textContent.trim() || btn.dataset.prnLabel) {
      btn.textContent = mt('Print…');
      btn.dataset.prnLabel = '1';
    }
  }
}
function wireButton() {
  var b = typeof cfg.button === 'string' ? document.querySelector(cfg.button) : cfg.button;
  if (!b || b === btn) return;
  btn = b;
  label();
  btn.addEventListener('click', openDialog);
}
PC.onLang(function () {
  label();
  if (dlg && dlg.open) {
    var keep = draft,
      kr = rdraft;
    fill(kr);
    Object.keys(keep).forEach(function (id) {
      var c = dlg.querySelector('input[data-id="' + id + '"]');
      if (c) c.checked = keep[id];
    });
    draft = keep;
  }
});
if (cfg.keyP !== false && PC.keys.info)
  PC.keys.info(
    PC.combo('mod', 'P'),
    function () {
      return mt('Print…');
    },
    { id: 'print', owner: 'yazdirma-modulu' }
  );
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wireButton);
else wireButton();

if (cfg.range) range(cfg.range);
