// page-reveal.js - PageCore.reveal: shows a place that is hidden (a closed step, a tab that is not in front, a folded list, a closed <details>) and brings it under the
// page's bar. A tool or a module says once how its own hidden places are opened (reveal.add); whoever wants to go somewhere (Find, the contents, a note's link) calls
// reveal(element) and knows nothing about them. It opens from the outside in, one place at a time, and looks at the page again after each: opening one may show what
// stands in it or close that again (a step → a set of questions → a gap).
(function (PC) {
  'use strict';
  if (!PC || PC.reveal) return; // a second copy of the core on the page: the first stays
  const OPENERS = []; // [{selector, open(element, target), closed(element)}]
  const TRIES = 2; // a place that an inner one closed again is opened a second time, not for ever
  const SPACE = 12; // px between the bar and the place

  const notShown = (el) => !!el.hidden || getComputedStyle(el).display === 'none';

  // a <details> is the browser's own; what stands in its <summary> is seen although it is closed
  const details = {
    open: (el) => {
      el.open = true;
    },
    closed: (el, target) => {
      const summary = el.querySelector(':scope > summary');
      return !el.open && !(summary && summary.contains(target));
    },
  };

  // what opens an element, when it is closed now
  function openerOf(el, target) {
    if (el.tagName === 'DETAILS' && details.closed(el, target)) return details;
    return OPENERS.find((x) => el.matches(x.selector) && (x.closed ? x.closed(el, target) : notShown(el)));
  }

  function outermostClosed(target, tries) {
    const path = [];
    for (let el = target; el && el !== document.documentElement; el = el.parentElement) path.unshift(el);
    for (const el of path) {
      const opener = (tries.get(el) || 0) < TRIES && openerOf(el, target);
      if (opener) return { el, opener };
    }
    return null;
  }

  // reveal(x, {scroll}) -> whether the reader can see it now. x: an element or its id; scroll: false: it is only opened, the caller scrolls itself
  PC.reveal = function (x, o) {
    const target = typeof x === 'string' ? document.getElementById(x) : x;
    if (!target || !target.isConnected) return false;
    const tries = new Map();
    for (let next = outermostClosed(target, tries); next; next = outermostClosed(target, tries)) {
      tries.set(next.el, (tries.get(next.el) || 0) + 1);
      try {
        next.opener.open(next.el, target);
      } catch (e) {
        console.error(e); // this place stays closed, the ones inside it are still tried
      }
    }
    if (!o || o.scroll !== false) toTop(target);
    return target.getClientRects().length > 0;
  };

  function toTop(target) {
    const top = PC.places.topOf(target);
    const by = top == null ? 0 : top - PC.places.barBottom() - SPACE;
    if (Math.abs(by) < 1) return;
    PC.places.ownScroll(300);
    window.scrollBy({ top: by, behavior: 'instant' });
  }

  // reveal.add(selector, open(element, target), closed(element, target)) -> off. closed: whether it is closed now (default: it is not shown)
  PC.reveal.add = function (selector, open, closed) {
    const x = { selector, open, closed };
    OPENERS.push(x);
    return () => {
      const i = OPENERS.indexOf(x);
      if (i >= 0) OPENERS.splice(i, 1);
    };
  };
  // the selector of every place that can be opened: Find looks in them although they are hidden
  PC.reveal.places = () => OPENERS.map((x) => x.selector).join(', ');
})(window.PageCore);
