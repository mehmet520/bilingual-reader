// back.js - ↩ Back after a link inside the page

// "↩ Back": a chip at the target goes back to where the reader was; it goes away after 15 s or
// when the reader scrolls on by most of a screen
var chip = null,
  from = null,
  chipT = 0,
  chipY = 0;
function hideChip() {
  if (chip) chip.hidden = true;
  clearTimeout(chipT);
}
if (cfg.backChip !== false) {
  document.addEventListener(
    'click',
    function (e) {
      var a = e.target.closest && e.target.closest('a[href^="#"]');
      if (!a || a.getAttribute('href').length < 2 || e.defaultPrevented) return;
      if (a.closest('.cpm-panel, header, nav, [data-no-back]' + (cfg.backChipSkip ? ', ' + cfg.backChipSkip : '')))
        return;
      var t = document.getElementById(PC.safeDecode(a.getAttribute('href').slice(1)));
      if (!t) return;
      from = { y: scrollY, hash: location.hash, id: currentId() };
      setTimeout(function () {
        var r = t.getBoundingClientRect();
        if (!r.height && !r.width) return;
        if (!chip) {
          chip = document.createElement('button');
          chip.type = 'button';
          chip.className = 'cpm-chip';
          chip.hidden = true;
          document.body.appendChild(chip);
          chip.addEventListener('click', function () {
            var f = from;
            hideChip();
            if (!f) return;
            if (cfg.onNavigate && f.id) cfg.onNavigate(f.id, null, true);
            PC.places.ownScroll(300);
            window.scrollTo({ top: f.y, behavior: 'instant' });
            from = null;
            try {
              history.replaceState(history.state, '', f.hash || location.pathname + location.search);
            } catch (er) {}
          });
        }
        chipLabel();
        chip.hidden = false;
        chip.style.top = Math.max(r.top, barBottom() + 8) + scrollY + 'px';
        chip.style.left =
          Math.max(
            8,
            Math.min(
              r.right + scrollX - chip.offsetWidth,
              scrollX + document.documentElement.clientWidth - chip.offsetWidth - 8
            )
          ) + 'px';
        chipY = scrollY;
        clearTimeout(chipT);
        chipT = setTimeout(hideChip, 15000);
      }, 350);
    },
    true
  );
  addEventListener(
    'scroll',
    function () {
      if (chip && !chip.hidden && Math.abs(scrollY - chipY) > innerHeight * 0.75) hideChip();
    },
    { passive: true }
  );
}
