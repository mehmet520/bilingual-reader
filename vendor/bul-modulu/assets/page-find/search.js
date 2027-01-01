// search.js - looking for a word, the number of the match, going from one to the next

function run(q, keepPlace) {
  var t0 = performance.now();
  lastQ = q;
  var oldRange = keepPlace && hi >= 0 && hits[hi] ? hits[hi].range : null; // the page changed: stay at the same match
  if (!index) build_index();
  hits = q ? matchAll(index.U, queryUnits(q, root.lang)) : [];
  hi = -1;
  countAll();
  if (hits.length) {
    // the first match the reader sees (below the bar, in the window), else the next one below: the browsers' find (Claude L4)
    var hd = document.querySelector(cfg.bar || 'header'),
      y =
        (hd ? Math.max(0, hd.getBoundingClientRect().bottom) : 0) +
        (bar && bar.classList.contains('fnd-float') ? bar.offsetHeight + 6 : 0),
      first = -1;
    if (keepPlace && oldRange) {
      for (var i = 0; i < hits.length; i++) {
        var c = rangeOf(hits[i]).compareBoundaryPoints(Range.START_TO_START, oldRange);
        if (c >= 0) {
          first = i;
          break;
        }
      }
    } else
      for (var k = 0; k < hits.length; k++) {
        var rr = rangeOf(hits[k]).getBoundingClientRect();
        if ((rr.width || rr.height) && rr.top >= y - 4) {
          first = k;
          break;
        }
      }
    hi = first < 0 ? 0 : first;
  }
  paint();
  status();
  if (hi >= 0 && !keepPlace) show(false);
  if (CP && CP.refresh) CP.refresh();
  if (cfg.onResults)
    try {
      cfg.onResults(hits.length, counts);
    } catch (e) {
      console.error(e);
    }
  api.lastMs = Math.round(performance.now() - t0);
}
function status() {
  if (!out) return;
  out.textContent = !lastQ ? '' : hits.length ? mt('{i} / {n}', { i: hi + 1, n: hits.length }) : mt('No matches');
  out.classList.toggle('none', !!lastQ && !hits.length);
  bar.querySelectorAll('.fnd-nav').forEach(function (b) {
    b.disabled = hits.length < 2;
  });
}
// the current match: a hidden part opens first (closed <details>, or the host's hook), then it comes to the middle of the screen
function show(focusless) {
  var r = rangeOf(hits[hi]),
    node = r.startContainer.parentElement;
  // a closed <details> opens whatever the range's rectangles say (Chromium gives a range in a closed <details> rectangles, Codex 44);
  // a match in a <summary> needs nothing opened
  for (var d = node.closest('details'); d; d = d.parentElement && d.parentElement.closest('details')) {
    var sm = d.querySelector(':scope > summary');
    if (!(sm && sm.contains(node)) && !d.open) d.open = true;
  }
  if (cfg.reveal && !r.getClientRects().length)
    try {
      cfg.reveal(node);
    } catch (e) {
      console.error(e);
    }
  var b = r.getBoundingClientRect(),
    hd = document.querySelector(cfg.bar || 'header'),
    top = hd ? Math.max(0, hd.getBoundingClientRect().bottom) : 0;
  // out of sight (or behind the bar): to the middle of the space under the bar
  if ((b.width || b.height) && (b.top < top + 8 || b.bottom > innerHeight - 24)) {
    PC.places.ownScroll(300);
    window.scrollBy({ top: b.top + b.height / 2 - (top + innerHeight) / 2, behavior: 'instant' });
  }
  if (!HL) {
    var s = getSelection();
    s.removeAllRanges();
    s.addRange(r);
    if (!focusless && input) input.focus();
  } else paint();
}
function go(d) {
  if (!hits.length) {
    status();
    return;
  }
  hi = (hi + d + hits.length) % hits.length;
  show();
  status();
}
