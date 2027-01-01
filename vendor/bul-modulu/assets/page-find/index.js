// index.js - the searchable text, built once and again after the page changed

// the hidden places that can be opened: a selector, or a function giving it
function revealable() {
  return (typeof cfg.revealable === 'function' ? cfg.revealable() : cfg.revealable) || '';
}
function hiddenOk(el, memo, places) {
  // shown, or hidden only in a way search can open (closed <details>, a part the host can show)
  if (memo.has(el)) return memo.get(el);
  var ok = true;
  for (var e = el; e && e.nodeType === 1 && e !== document.body; e = e.parentElement) {
    if (memo.has(e) && e !== el) {
      ok = memo.get(e);
      break;
    }
    if (e.hidden || getComputedStyle(e).display === 'none') {
      if (!(places && e.matches(places)) && !(e.parentElement && e.parentElement.tagName === 'DETAILS')) {
        ok = false;
        break;
      }
    }
  }
  memo.set(el, ok);
  return ok;
}
function build_index() {
  var nodes = [],
    U = [],
    memo = new Map(),
    lmemo = new Map(),
    bmemo = new Map(),
    g = 0,
    places = revealable(),
    lastBlock = null;
  scopes().forEach(function (sc) {
    // the text the reader sees, a formula by its drawn part (the page core's list of what is no text)
    PC.textNodes(sc, {
      base: cfg.skipBase,
      skip: '[data-find-skip]' + (cfg.skip ? ', ' + cfg.skip : ''),
      accept: function (t) {
        return hiddenOk(t.parentElement, memo, places);
      },
    }).forEach(function (t) {
      var p = t.parentElement,
        n = nodes.length;
      var lg = lmemo.get(p);
      if (lg === undefined) {
        var le = p.closest('[lang]');
        lg = le ? le.getAttribute('lang') : '';
        lmemo.set(p, lg);
      }
      var blk = bmemo.get(p);
      if (blk === undefined) {
        blk = p.closest(BLOCK);
        bmemo.set(p, blk);
      }
      if (blk !== lastBlock) {
        g++;
        lastBlock = blk;
      }
      var k = !!p.closest('.katex'),
        v = t.nodeValue;
      nodes.push(t);
      for (var o = 0; o < v.length; o++) {
        var ch = v[o];
        if (WS.test(ch)) {
          if (U.length && U[U.length - 1].s && U[U.length - 1].g === g) continue;
          U.push({ c: ' ', b: ' ', n: n, o: o, k: k, s: true, g: g });
          continue;
        }
        pushChar(U, ch, lg, n, o, k, g);
      }
    });
  });
  index = { nodes: nodes, U: U };
  return index;
}
function invalidate() {
  index = null;
}
function watch() {
  if (mo || !window.MutationObserver) return;
  mo = new MutationObserver(function (ms) {
    if (
      ms.every(function (m) {
        return m.target.closest && m.target.closest('.fnd-bar');
      })
    )
      return;
    invalidate();
    if (open && lastQ) {
      clearTimeout(changeT);
      changeT = setTimeout(function () {
        if (open) run(lastQ, true);
      }, 300);
    }
  });
  scopes().forEach(function (s) {
    mo.observe(s, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: ['hidden', 'class', 'open', 'lang'],
    });
  });
}
