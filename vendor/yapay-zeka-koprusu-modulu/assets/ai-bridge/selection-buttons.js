// selection-buttons.js - the buttons near the marked text

// The buttons near the marked text: the host's extras (e.g. "→ Notes")
// and "✦ Ask AI" in one row (Medium, Apple Books, Kindle, Edge's mini menu): only after the mouse button is let go (≈350 ms; touch:
// when the selection rests), above or below the selection, at least 28 px away from the pointer; a button acts only on a press that
// starts AND ends on it (that alone keeps the press that made the selection from acting on it; Codex 49: no wait after it appears);
// Enter and Space always. ⌥ (Option) with marked text opens the window.
var bar = document.createElement('div');
bar.className = 'aib-bar';
bar.hidden = true;
document.body.appendChild(bar);
var wantAsk = function () {
  return get('askbtn', 'on') !== 'off';
};
function hideBar() {
  bar.hidden = true;
  bar.innerHTML = '';
}
function selIn() {
  var sel = window.getSelection();
  if (!sel || sel.isCollapsed || !sel.rangeCount || !sel.toString().trim()) return false;
  var n = sel.getRangeAt(0).startContainer,
    el = n && (n.nodeType === 1 ? n : n.parentElement);
  return !!(el && rootEl().contains(el) && !el.closest('textarea,input,button,select,[contenteditable="true"]'));
}
function barButton(label, title, run) {
  var b = document.createElement('button');
  b.type = 'button';
  b.className = 'aib-bar-b pc-hit';
  b.textContent = label;
  b.title = title;
  b.addEventListener('pointerdown', function (e) {
    e.preventDefault();
    armed = b;
  });
  b.addEventListener('pointerup', function (e) {
    e.preventDefault();
    var ok = armed === b;
    armed = null;
    if (ok) {
      var x = barX;
      hideBar();
      run(x);
    }
  });
  b.addEventListener('pointerleave', function () {
    if (armed === b) armed = null;
  });
  b.addEventListener('click', function (e) {
    if (e.detail === 0) {
      var x = barX;
      hideBar();
      run(x);
    }
  }); // Enter or Space
  return b;
}
function placeBar() {
  if (!selIn() || dlg.open || down || cfg.selectionBar === false) {
    hideBar();
    return;
  }
  barX = target();
  if (!barX) {
    hideBar();
    return;
  }
  bar.innerHTML = '';
  (cfg.barExtras ? cfg.barExtras() : []).forEach(function (e) {
    if (!e.show || e.show(barX)) bar.appendChild(barButton(e.label, e.title || '', e.run));
  });
  if (wantAsk())
    bar.appendChild(
      barButton(
        '✦ ' + T('Ask AI'),
        T('Asks an AI about the marked text: save it for the AI, ask an AI service or copy it'),
        function (x) {
          ask('save', x);
        }
      )
    );
  if (!bar.children.length) {
    hideBar();
    return;
  }
  bar.hidden = false;
  var sel = window.getSelection(),
    rs = [].slice.call(sel.getRangeAt(0).getClientRects()).filter(function (r) {
      return r.width > 1;
    }),
    r = sel.getRangeAt(0).getBoundingClientRect();
  if (!rs.length) rs = [r];
  var first = rs[0],
    last = rs[rs.length - 1],
    top0 = cfg.topInset ? cfg.topInset() : 0,
    w = bar.offsetWidth,
    h = bar.offsetHeight,
    gap = 10;
  var above = upAt.y >= (r.top + r.bottom) / 2 || upAt.y < 0,
    y0;
  if (above && first.top - h - gap < top0 + 4) above = false;
  if (!above && last.bottom + h + gap > innerHeight - 4 && first.top - h - gap >= top0 + 4) above = true;
  y0 = above ? first.top - h - gap : last.bottom + gap;
  var cw = document.documentElement.clientWidth,
    x0 = Math.max(8, Math.min(r.left + r.width / 2 - w / 2, cw - w - 8));
  var near = function () {
    return upAt.x > x0 - 28 && upAt.x < x0 + w + 28 && upAt.y > y0 - 28 && upAt.y < y0 + h + 28;
  };
  if (near()) x0 = upAt.x - x0 - w / 2 > 0 ? Math.max(8, upAt.x - w - 32) : Math.min(upAt.x + 32, cw - w - 8);
  if (near()) {
    var y1 = above ? last.bottom + gap : first.top - h - gap;
    if (y1 >= top0 + 4 && y1 + h <= innerHeight - 4) y0 = y1;
  }
  if (near()) y0 = upAt.y - y0 > 0 ? upAt.y - h - 28 : upAt.y + 28;
  bar.style.top = y0 + scrollY + 'px';
  bar.style.left = x0 + scrollX + 'px';
}
function soon(ms) {
  clearTimeout(barT);
  barT = setTimeout(placeBar, ms);
}
