// start.js - the host's buttons, languages, clearing

function label() {
  if (btn) {
    btn.setAttribute('aria-label', mt('Contents'));
    btn.title = mt('Shows or hides the contents ({key:contents}); 📌 in the panel keeps them beside the text ({k})', {
      k: KS,
    });
  }
}
function wireButtons() {
  // one ☰ button (ÖNERİ-522 A); a host page made before still giving a ⌄ peek button: that button is hidden
  var b = typeof cfg.button === 'string' ? document.querySelector(cfg.button) : cfg.button,
    p = typeof cfg.peekButton === 'string' ? document.querySelector(cfg.peekButton) : cfg.peekButton;
  if (b && b !== btn) {
    btn = b;
    if (!btn.innerHTML.trim()) btn.innerHTML = icon('list');
    btn.setAttribute('aria-expanded', 'false');
    btn.removeAttribute('aria-pressed');
    btn.setAttribute('aria-controls', uid);
    btn.addEventListener('click', function (e) {
      back = btn;
      toggleOpen(e.detail === 0);
    });
  }
  if (p && p !== b) p.hidden = true;
  label();
}
function build() {
  if (built) return true;
  if (!document.body) return false;
  el = document.createElement('nav');
  el.className = 'cpm-panel';
  el.id = uid;
  el.hidden = true;
  el.setAttribute('aria-labelledby', uid + '-h');
  document.body.appendChild(el);
  built = true;
  wire();
  PC.lightDismiss(
    el,
    function () {
      setState('');
    },
    {
      eat: true,
      when: function () {
        return state === 'peek';
      },
      inside: function () {
        return [btn, split];
      },
    }
  );
  return true;
}
function start() {
  wireButtons();
  build();
  lastN = isNarrow();
  if (keepPref() && openPref() && !isNarrow()) setState('kept', false);
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
else setTimeout(start, 0);
