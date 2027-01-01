// toolbar.js - the toolbar that moves away

// its height in the page's flow stays what it was: a second row that comes or goes with the section, or a timer's chip, would move the
// text and, at the end of the page, change the section again (the bar went in and out there, 48 px each time)
var flow = 0;
function flowHeight(again) {
  if (!bar) return;
  var h = bar.offsetHeight;
  if (again || !flow) flow = h;
  bar.style.marginBottom = flow - h ? flow - h + 'px' : '';
  root.style.setProperty('--rv-bar', h + 'px');
  root.style.setProperty('--rv-top', (hiddenBar() ? 0 : h) + 'px');
}
function hiddenBar() {
  return root.classList.contains('rv-bar-hidden');
}
function hideBar(h) {
  if (!bar || h === hiddenBar()) return;
  root.classList.toggle('rv-bar-hidden', h);
  flowHeight();
  fire('bar', { shown: !h, height: bar.offsetHeight });
}
function showNow() {
  // also when it is on its way already
  bar.style.transition = 'none';
  hideBar(false);
  void bar.offsetHeight;
  bar.style.transition = '';
}
var barUntil = 0;
var overBar = false; // the mouse; a tap leaves :hover behind
function holdBar(ms) {
  P.ownScroll(ms || 300);
  barUntil = Date.now() + (ms || 300);
  went = 0;
  hideBar(false);
}
function busy() {
  var a = document.activeElement;
  if (pinned || Date.now() < barUntil || (SP && SP.isOpen && SP.isOpen()) || (cfg.busy && cfg.busy())) return true;
  if (PC.modalOpen() || document.querySelector('[role=menu]:not([hidden])')) return true;
  // a control of the bar with the keyboard's focus is never taken out of sight (WCAG 2.4.11), nor one under the pointer
  try {
    if (bar.contains(a) && a.matches(':focus-visible')) return true;
  } catch (e) {}
  return overBar;
}
var lastY = scrollY;
var went = 0; // how far the page went in one direction
function barScroll() {
  var dy = scrollY - lastY;
  lastY = scrollY;
  if (!bar || !dy) return;
  if (scrollY <= bar.offsetHeight) return hideBar(false);
  if (P.ownScroll()) {
    went = 0;
    return;
  }
  went = went > 0 === dy > 0 ? went + dy : dy;
  if (went < -UP) hideBar(false);
  else if (went > DOWN && !busy()) hideBar(true);
}
if (bar) {
  bar.classList.add('rv-bar');
  bar.addEventListener('focusin', showNow);
  // a panel is about to open (each one asks the others to close): it takes its place from the bar, which stands there at once
  PC.panels.add(showNow);
  bar.addEventListener('pointerenter', function (e) {
    overBar = e.pointerType === 'mouse';
  });
  bar.addEventListener('pointerleave', function () {
    overBar = false;
  });
  addEventListener(
    'pointermove',
    function (e) {
      if (e.pointerType === 'mouse' && e.clientY < 24) hideBar(false);
    },
    { passive: true }
  );
  if (typeof ResizeObserver !== 'undefined')
    new ResizeObserver(function () {
      flowHeight(scrollY < 1);
    }).observe(bar);
}
