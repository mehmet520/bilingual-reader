// keys.js - C and ⌃ ⌘ S

// C (peek) through the page core's shortcut registry: it runs while the settings module's Single-key shortcuts switch is
// on (single-key shortcuts need ayarlar-modulu, WCAG 2.1.4); without it only when the host asks (keyC: true). ⌃ ⌘ S (keep open) always
var KS = PC.combo ? PC.combo('ctrl+meta', 'S') : '⌃ ⌘ S';
if (PC.keys.info)
  PC.keys.info(
    KS,
    function () {
      return mt('Keep Sidebar Open');
    },
    { id: 'contents.keep', owner: 'icindekiler-modulu' }
  );
if (PC.keys.info)
  PC.keys.info(
    '↑ ↓ → ←',
    function () {
      return mt('Move through the contents; → ← open or close a part');
    },
    { id: 'contents.move', owner: 'icindekiler-modulu' }
  ); // Claude L2
// the phone's Peek is modal (the page behind it inert): no single key runs behind it (§10.13; Gemini 17)
PC.keys.pause(function () {
  return state === 'peek' && innerWidth < PHONE;
});
if (cfg.keyC !== false)
  PC.keys.add(
    'c',
    function () {
      if (!(cfg.busy && cfg.busy())) togglePeek(true);
    },
    {
      id: 'contents',
      label: function () {
        return mt('Contents for a moment');
      },
      owner: 'icindekiler-modulu',
      standalone: cfg.keyC === true,
    }
  );
// Clear This File's Browser Data… (the page core's 'clear' event): the folded parts of this page open again in memory too
if (PC.onClear)
  PC.onClear(function (info) {
    if (info.keys && info.keys.indexOf(FOLDK) < 0) return;
    folded = {};
    if (el) render();
  });
document.addEventListener('keydown', function (e) {
  var modal = PC.modalOpen ? PC.modalOpen() : !!document.querySelector('dialog[open]');
  if (e.key === 'Escape' && state === 'peek' && !el.contains(e.target) && !modal) {
    e.preventDefault();
    setState('');
    return;
  }
  if (
    e.ctrlKey &&
    e.metaKey &&
    !e.altKey &&
    !e.shiftKey &&
    !modal &&
    (e.code === 'KeyS' || String(e.key).toLowerCase() === 's')
  ) {
    e.preventDefault();
    toggleKeep();
  }
});
