// draw-marks.js - the icons drawn, each beside its line

var slots = []; // the icons of the last drawing, [left, top] in page coordinates: the "+" takes the next free place
function geom() {
  // the space right of the text: where a line's first icon goes and how many fit side by side
  var se = scopeEl(),
    sc = se.getBoundingClientRect(),
    docW = document.documentElement.clientWidth,
    S = markSize();
  var textRight = sc.right - (parseFloat(getComputedStyle(se).paddingRight) || 0),
    x0 = Math.min(textRight + 4, docW - S - 2);
  return { S: S, x0: x0, cap: Math.max(1, Math.floor((docW - 2 - x0 + 4) / (S + 4))) };
}
function lineBox(r) {
  var rs = r.getClientRects();
  for (var i = 0; i < rs.length; i++) if (rs[i].width > 0.5 && rs[i].height > 0.5) return rs[i];
  return rs[0] || null;
}
function lineStep(r, S) {
  var e = r.startContainer.nodeType === 1 ? r.startContainer : r.startContainer.parentElement,
    lh = parseFloat(getComputedStyle(e).lineHeight) || 0;
  return Math.max(S + 2, lh);
}
function freeSlot(box, step, used, g) {
  // the next free place at a line's height: left to right, then a line further down
  var S = g.S,
    top = Math.round(box.top + scrollY + (box.height - S) / 2);
  for (var row = 0; row < 400; row++, top = Math.round(top + step))
    for (var j = 0; j < g.cap; j++) {
      var x = Math.round(g.x0 + j * (S + 4) + scrollX),
        hit = false;
      for (var i = 0; i < used.length && !hit; i++)
        hit = Math.abs(used[i][1] - top) < S && Math.abs(used[i][0] - x) < S + 2;
      if (!hit) return [x, top];
    }
  return [Math.round(g.x0 + scrollX), top];
}
function drawMarks() {
  if (!document.body) return;
  ensureLayer();
  var focusId =
    layer.contains(document.activeElement) && document.activeElement.dataset ? document.activeElement.dataset.id : null;
  var se = scopeEl(),
    sc = se.getBoundingClientRect(),
    docW = document.documentElement.clientWidth,
    html = '',
    S = markSize();
  // no margin beside the text (a phone): the text gives the icons a gutter on its right, so they never cover it (Claude L9)
  var gw = S + 8,
    gon = se.classList.contains('pnt-gutter'),
    pad = parseFloat(getComputedStyle(se).paddingRight) || 0,
    pad0 = gon ? pad - gw : pad;
  var need = (notes.length > 0 || (coarse() && cfg.plus !== false)) && sc.right - pad0 + 4 + S + 2 > docW;
  if (need !== gon) {
    se.style.setProperty('--pnt-gw', gw + 'px');
    se.style.setProperty('--pnt-pad0', pad0 + 'px');
    se.classList.toggle('pnt-gutter', need);
  }
  var g = geom(),
    used = [],
    pos = {},
    list = sorted();
  var shown = list.filter(function (n) {
    var r = ranges[n.id];
    return r && r.getClientRects().length;
  }); // not in a hidden part
  shown.forEach(function (n) {
    var at = n.icon ? iconAt(n) : null;
    if (at) {
      pos[n.id] = [Math.round(at.x - S / 2), Math.round(at.y - S / 2)];
      used.push(pos[n.id]);
    }
  });
  // the others in the order of their numbers: icons of a line read 1 2 3; a new note takes its number's place and the icons after it
  // move one place on (the user's decision 28.12.2026)
  shown.forEach(function (n) {
    if (pos[n.id]) return;
    var r = ranges[n.id],
      bx = lineBox(r);
    if (!bx) return;
    pos[n.id] = freeSlot(bx, lineStep(r, S), used, g);
    used.push(pos[n.id]);
  });
  slots = used;
  var lo = layer.getBoundingClientRect(),
    ox = Math.round(lo.left + scrollX),
    oy = Math.round(lo.top + scrollY); // the layer's own place on the page
  list.forEach(function (n, k) {
    var p = pos[n.id];
    if (!p) return;
    p = [p[0] - ox, p[1] - oy];
    var short = clean(n.text || n.quote).slice(0, 60);
    html +=
      '<button type="button" class="pnt-mark" data-id="' +
      n.id +
      '" style="top:' +
      p[1] +
      'px;left:' +
      p[0] +
      'px" aria-label="' +
      esc(mt('Sticky Note {n}: {text}', { n: k + 1, text: short })) +
      '" title="' +
      esc(
        mt(
          pvMode() === 'alt'
            ? 'Opens the note; hold {k} over it to see its first lines; drag the icon anywhere on the page, or move it with {k} + arrow keys'
            : 'Opens the note; rest the pointer on it to see its first lines; drag the icon anywhere on the page, or move it with {k} + arrow keys',
          { k: ALT }
        )
      ) +
      '">' +
      icon('note', n.color) +
      '<span class="pnt-num" aria-hidden="true">' +
      (k + 1) +
      '</span></button>';
  });
  layer.innerHTML = html;
  if (focusId) {
    var f = layer.querySelector('.pnt-mark[data-id="' + focusId + '"]');
    if (f) f.focus({ preventScroll: true });
  } // the focus stays on its note (Codex 46)
  if (PV && PV.isOpen() && PV.trigger() && !PV.trigger().isConnected) {
    var pm = markOf(PV.trigger().dataset.id);
    if (pm) preview(pm, PV.how());
    else PV.close('gone');
  } // drawn again: the preview stays with its note
  // the "+" goes to the line's next free place again: a note made with the pointer resting on the line took the place the "+" had, and
  // a click on the new icon opened another, empty note (the review's H1)
  if (plus && !plus.hidden && plus._b && plus._b.isConnected) showPlus(plus._b, plus._y - scrollY);
}
function markOf(id) {
  return layer && layer.querySelector('.pnt-mark[data-id="' + id + '"]');
}
