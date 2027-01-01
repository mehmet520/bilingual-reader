// button.js - the ⚙ button, the panel's element, the start

function label() {
  btn.setAttribute('aria-label', mt('Settings'));
  btn.title = mt('Changes how the page looks and behaves ({key:settings})');
}
function wireButton() {
  var b = typeof cfg.button === 'string' ? document.querySelector(cfg.button) : cfg.button;
  if (!b || b === btn) return;
  btn = b;
  btn.setAttribute('aria-haspopup', 'dialog');
  btn.setAttribute('aria-expanded', 'false');
  btn.setAttribute('aria-controls', uid);
  if (!btn.innerHTML.trim()) btn.innerHTML = icon('gear');
  label();
  btn.addEventListener('click', function () {
    if (isOpen) close(false);
    else open();
  });
}
function build() {
  if (built) return true;
  if (!document.body) return false;
  el = document.createElement('div');
  el.className = 'spm-panel';
  el.id = uid;
  el.hidden = true;
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-labelledby', uid + '-h');
  scrim = document.createElement('div');
  scrim.className = 'spm-scrim';
  scrim.hidden = true;
  document.body.appendChild(scrim);
  document.body.appendChild(el);
  built = true;
  wire();
  wireDismiss();
  render();
  return true;
}
// "," opens the settings (as ⌘ , in a Mac app; the user's decision 28.12.2026); the host's keys map may change or turn it off
if (cfg.keySettings !== false)
  PC.keys.add(
    ',',
    function () {
      if (isOpen) close(false);
      else open();
    },
    {
      id: 'settings',
      label: function () {
        return mt('Settings');
      },
      owner: 'ayarlar-modulu',
    }
  );
PC.keys.onChange(function () {
  if (btn) label();
  redrawKeys();
});
if (document.readyState === 'loading')
  document.addEventListener('DOMContentLoaded', function () {
    wireButton();
    build();
  });
else {
  wireButton();
  build();
}
