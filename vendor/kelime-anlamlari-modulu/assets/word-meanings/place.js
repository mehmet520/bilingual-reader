// place.js - where the box stands

// Word box position (ui-template.md 10.8): Auto puts the box right under the sentence being read (above it when there is no
// room), 8 px away, so the sentence stays readable; a sentence taller than a third of the window, Below the Word and Above the
// Word use the word's line. No room on the chosen side: the other side. The notch points at the word; a phone: bottom sheet
var anchor = function (x, y, unit, wd) {
  var L = null,
    W = null;
  try {
    var t = wd.node.textContent,
      i = wd.i != null && t.substr(wd.i, wd.w.length) === wd.w ? wd.i : t.indexOf(wd.w);
    if (i >= 0) {
      var r = document.createRange();
      r.setStart(wd.node, i);
      r.setEnd(wd.node, i + wd.w.length);
      var rs = [].slice.call(r.getClientRects());
      L =
        rs.find(function (b) {
          return y >= b.top - 2 && y <= b.bottom + 2;
        }) ||
        rs[0] ||
        null;
      W = L && r.getBoundingClientRect(); // the whole word, also when it breaks over two lines
    }
  } catch (e) {}
  if (!L) {
    var lh = parseFloat(getComputedStyle(unit).lineHeight) || 24;
    L = { top: y - lh / 2, bottom: y + lh / 2 };
  }
  // Right: in the free space right of the text column (in a side-by-side layout the column of the word's language), at the word's line
  var col = (unit.closest && unit.closest(scope)) || unit,
    cr = col.getBoundingClientRect(),
    cx = cr.right - (parseFloat(getComputedStyle(col).paddingRight) || 0);
  // the free space ends where the next column begins (side by side: the other language's column at this height; the review's M2):
  // the box never covers the translation; without room there, Auto
  var lim = 0;
  var kind = function (e) {
    return e.tagName + '.' + (e.classList[0] || '');
  }; // a column of the same kind (side by side: the other language's .v)
  if (col.parentElement)
    [].forEach.call(col.parentElement.children, function (sb) {
      var cs = getComputedStyle(sb);
      if (
        sb === col ||
        kind(sb) !== kind(col) ||
        /^(fixed|absolute|sticky)$/.test(cs.position) ||
        cs.visibility === 'hidden'
      )
        return;
      var b = sb.getBoundingClientRect();
      if (
        b.width &&
        b.height &&
        b.left >= cr.right - 1 &&
        b.top < L.bottom &&
        b.bottom > L.top &&
        (!lim || b.left < lim)
      )
        lim = b.left;
    });
  return {
    x: x,
    y: y,
    line: L,
    word: W,
    block: unit.getBoundingClientRect(),
    right: { left: cx, right: cx, top: L.top, bottom: L.bottom, limit: lim || undefined },
  };
};
// the anchor as a function: the page core places the box again when the window is resized, then at the word's line as it is now
// (centred on the word; the pointer's x was where the word stood before)
var anchorOf = function (x, y, unit, wd) {
  var first = true;
  return function () {
    var a = anchor(x, y, unit, wd);
    if (first) first = false;
    else if (a.line && a.line.left !== undefined) a.x = (a.line.left + a.line.right) / 2;
    return a;
  };
};
// a promise of the box's last placing (the page core places it asynchronously; a host or a test that measures the box waits for it)
wm.placed = function () {
  return PP ? PP.placed() : Promise.resolve();
};
// the box placed for a word (an open box: at once; hosts that open it themselves call wm.present)
wm.place = function (pop, x, y, unit, wd) {
  wm.box();
  PP.place(anchorOf(x, y, unit, wd));
};
// the filled box opened at a word: x, y the pointer (or the word's middle), unit its sentence, wd the word {w, node, i}, hov: opened by
// hovering; trigger: what gets the focus back on closing (default the unit; opened by a key, the marked word)
wm.present = function (x, y, unit, wd, hov, trigger) {
  wm.box();
  var how = opening || (hov ? 'hover' : 'click');
  PP.el.setAttribute('lang', uiLang()); // the interface language (its texts), each language part keeps its own
  if (wm.current) {
    wm.current.unit = unit;
    wm.current.key = wm.current.info.key || placeKey(unit);
    syncActs();
  } // the word's segment (Add Meaning needs it)
  PP.show(how === 'key' && openingAt ? openingAt : trigger || unit, anchorOf(x, y, unit, wd), how);
  return true;
};
