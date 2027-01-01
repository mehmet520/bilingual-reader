// furniture.js - Skip to Text, ↑ ↓, the progress line

var skip = null;
var jump = null;
function furniture() {
  if (cfg.skip !== false) {
    skip = make('a', 'rv-skip');
    skip.href = '#';
    skip.setAttribute('data-no-back', '');
    skip.addEventListener('click', function (e) {
      e.preventDefault();
      e.stopPropagation();
      // at the beginning of a section its heading, else the paragraph being read; the page does not move
      var at = atStart() ? null : P.atLine();
      var h = cur && cur.el.querySelector('h1,h2,h3');
      focusOn(at ? at.el : h && drawn(h) ? h : cur ? cur.el : scope);
    });
    document.body.insertBefore(skip, document.body.firstChild);
  }
  if (cfg.progress !== false && bar) {
    line = make('div', 'rv-line');
    line.appendChild(make('span'));
    line.setAttribute('role', 'progressbar');
    line.setAttribute('aria-valuemin', '0');
    line.setAttribute('aria-valuemax', '100');
    bar.appendChild(line);
  }
  if (cfg.pagerTop && scope) {
    topNav = pager();
    topNav.classList.add('rv-topnav');
    topNav.insertBefore(make('span', 'rv-count'), topNav.lastChild);
    scope.insertBefore(topNav, scope.firstChild);
  }
  if (cfg.steps && cfg.stepButtons !== false) {
    jump = make('div', 'rv-jump pc-hits');
    [-1, 1].forEach(function (d) {
      var b = make('button', 'pc-hit');
      b.textContent = d < 0 ? '↑' : '↓';
      b.addEventListener('click', function () {
        step(d);
      });
      jump.appendChild(b);
    });
    jump.addEventListener('focusin', showNow); // in a narrow window the two go with the bar
    document.body.appendChild(jump);
    root.classList.add('rv-jumps');
    if (scope && typeof ResizeObserver !== 'undefined') new ResizeObserver(keepClear).observe(scope);
  }
}
// where the text ends close to ↑ ↓, the link to the next section stands 24 px away from them (a narrow window: the style sheet keeps room below it)
function keepClear() {
  var p = cur && cur.nav;
  if (!jump || !p) return;
  var a = p.getBoundingClientRect(),
    b = jump.getBoundingClientRect(),
    gap = getComputedStyle(p).direction === 'rtl' ? a.left - b.right : b.left - a.right;
  p.style.setProperty('--rv-clear', (a.width && b.width && innerWidth > 900 ? Math.min(72, Math.max(0, 24 - gap)) : 0) + 'px');
}
function label() {
  if (skip) skip.textContent = mt('Skip to Text');
  if (line) line.setAttribute('aria-label', mt('Reading progress'));
  if (jump)
    [].forEach.call(jump.children, function (b, i) {
      var t = mt(i ? 'Next sub-section' : 'Previous sub-section');
      b.setAttribute('aria-label', t);
      b.title = t + keyIn(i ? 'nextStep' : 'previousStep');
    });
  pagers();
  drawMarks();
}
