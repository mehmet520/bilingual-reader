// page-bottom-bar.js - PageCore.bottomBar: the bars at the window's bottom (a player, a page's arrows) stand one above the other, and --bar-bottom says how much room
// they take together: panels, boxes and notices end above it (page-core.css and the modules read it).
//   var off = PageCore.bottomBar(element, {order})   order: the lower number stands lower (default 0); a hidden bar takes no room; off() gives the place back
(function (PC) {
  'use strict';
  if (PC.bottomBar) return; // a second copy of the core on the page
  const BARS = [];
  const root = document.documentElement;
  let seen = '';
  function lay() {
    let sum = 0;
    BARS.forEach((b) => {
      const h = b.el.isConnected && b.el.getClientRects().length ? b.el.getBoundingClientRect().height : 0;
      if (b.el.style.bottom !== sum + 'px') b.el.style.bottom = sum + 'px';
      sum += h;
    });
    const v = Math.ceil(sum) + 'px';
    if (v === seen) return;
    seen = v;
    if (sum) root.style.setProperty('--bar-bottom', v);
    else root.style.removeProperty('--bar-bottom');
  }
  const size = window.ResizeObserver ? new ResizeObserver(lay) : null;
  PC.bottomBar = function (el, o) {
    const b = { el, order: (o && o.order) || 0 };
    BARS.push(b);
    BARS.sort((x, y) => x.order - y.order);
    if (size) size.observe(el);
    const look = new MutationObserver(lay);
    look.observe(el, { attributes: true, attributeFilter: ['hidden', 'class'] });
    lay();
    return () => {
      if (!BARS.includes(b)) return;
      BARS.splice(BARS.indexOf(b), 1);
      if (size) size.unobserve(el);
      look.disconnect();
      el.style.bottom = '';
      lay();
    };
  };
  addEventListener('resize', lay);
})(window.PageCore);
