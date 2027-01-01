// keys.js - the keys: /, ⌘ G

// keys: / through the page core's shortcut registry: it runs while the settings module's Single-key shortcuts switch is on (they
// need ayarlar-modulu: there the reader can turn them off, WCAG 2.1.4); without it only when the host asks (keySlash: true)
if (PC.keys.info) {
  // the keys of the open find bar, listed in "?" (Gemini 22)
  PC.keys.info(
    'Enter',
    function () {
      return mt('Next Match');
    },
    { id: 'find.next', owner: 'bul-modulu' }
  );
  PC.keys.info(
    PC.combo('shift', 'Enter'),
    function () {
      return mt('Previous Match');
    },
    { id: 'find.previous', owner: 'bul-modulu' }
  );
  PC.keys.info(
    PC.combo('mod', 'G') + ' · ' + PC.combo('shift+mod', 'G'),
    function () {
      return mt('Next Match') + ' · ' + mt('Previous Match');
    },
    { id: 'find.step', owner: 'bul-modulu' }
  );
}
// ⌘ G / ⇧ ⌘ G (Ctrl+G, F3 elsewhere): next / previous match while the bar is open (Apple HIG, Safari, Chrome; Claude L3)
document.addEventListener('keydown', function (e) {
  if (!open || e.defaultPrevented || e.altKey) return;
  var g = (PC.MAC ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey) && String(e.key).toLowerCase() === 'g',
    f3 = !PC.MAC && e.key === 'F3' && !e.ctrlKey && !e.metaKey;
  if (!g && !f3) return;
  e.preventDefault();
  clearTimeout(timer);
  var q = input.value.trim();
  if (q && q !== lastQ) run(q);
  else go(e.shiftKey ? -1 : 1);
});
if (cfg.keySlash !== false)
  PC.keys.add(
    '/',
    function () {
      if (!(cfg.busy && cfg.busy())) doOpen();
    },
    {
      id: 'find',
      label: function () {
        return mt('Find');
      },
      owner: 'bul-modulu',
      standalone: cfg.keySlash === true,
    }
  );
