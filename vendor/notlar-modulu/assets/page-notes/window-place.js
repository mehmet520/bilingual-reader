// window-place.js - where the note's window stands

// the note window: beside its paragraph in the right margin (comments in Word, Google Docs), never over it; without room in the
// margin under the paragraph, the page scrolled so that the paragraph stays in sight above it (ÖNERİ-491). It is a floating panel
// (position: fixed): the page scrolls under it and the reader moves the text away from it by scrolling. Its title bar moves it
// (ÖNERİ-492; ⇄ puts it on the other side without dragging, WCAG 2.5.7); every edge and corner resizes it, the size is remembered
// (ÖNERİ-494). What is typed is kept at once (Codex 2). Done shrinks it into its sticky note (ÖNERİ-493). Esc and Done close it; a
// click on the page never does (it holds typed text, ui-template §10.8). A new note closed empty is removed (ÖNERİ-506)
var winSide = 'auto',
  winManual = false,
  doneT = 0;
function winSize() {
  try {
    var o = JSON.parse(store.get(WINK) || 'null');
    return o && o.w ? o : null;
  } catch (e) {
    return null;
  }
}
// ⇄ says where it puts the window (the review's L4: "Move to the Other Side" with a left-right icon read as left ↔ right)
function sideLabel() {
  var b = dlg && dlg.querySelector('.pnt-side');
  if (!b) return;
  var t = winSide === 'margin' ? mt('Put Window Under the Paragraph') : mt('Put Window Beside the Paragraph'),
    k = PC.keys.shown('noteWindow.place');
  b.setAttribute('aria-label', t);
  b.title = t + (k ? ' (' + k + ')' : '');
  b.style.display = dlg.classList.contains('pnt-sheet') ? 'none' : ''; // a bottom sheet has no other place
}
// a phone (narrower than 600 px): the window is a bottom sheet and the noted line goes above it (ui-template §10.16, Apple HIG sheets
// on compact width; the review's M6: the window covered its line)
function sheet() {
  return innerWidth < 600;
}
function placeWin(id, side, near) {
  if (sheet()) {
    dlg.classList.add('pnt-sheet');
    dlg.style.left = '';
    dlg.style.top = '';
    dlg.style.width = '';
    dlg.style.height = '';
    winSide = 'sheet';
    var lb = ranges[id] && lineBox(ranges[id]),
      sh = dlg.getBoundingClientRect();
    PC.places.ownScroll(300);
    if (lb && lb.bottom > sh.top - 12) window.scrollBy({ top: lb.bottom - (sh.top - 24), behavior: 'instant' });
    else if (lb && lb.top < 60) window.scrollBy({ top: lb.top - 80, behavior: 'instant' });
    return;
  }
  dlg.classList.remove('pnt-sheet');
  var r = ranges[id],
    sz = winSize(),
    w = Math.min(sz ? sz.w : 340, innerWidth - 16),
    h = sz ? Math.min(sz.h, innerHeight - 24) : 0;
  dlg.style.width = w + 'px';
  dlg.style.height = h ? h + 'px' : '';
  if (near) {
    // opened from the "+": beside it (right, else left), never over it (the user's test, 27.12.2026)
    var cw = document.documentElement.clientWidth,
      nx = near.right + 8 + w <= cw - 8 ? near.right + 8 : Math.max(8, near.left - 8 - w),
      ny = Math.max(8, Math.min(near.top, innerHeight - (dlg.offsetHeight || 300) - 8));
    if (nx < near.right && nx + w > near.left) nx = Math.max(8, Math.min(cw - w - 8, near.right + 8));
    dlg.style.left = Math.round(nx) + 'px';
    dlg.style.top = Math.round(ny) + 'px';
    winSide = 'margin';
    return;
  }
  var se = scopeEl().getBoundingClientRect(),
    blk = r && (r.startContainer.parentElement.closest(BLOCK) || r.startContainer.parentElement),
    b = blk ? blk.getBoundingClientRect() : se;
  var right = document.documentElement.clientWidth - se.right,
    room = right >= Math.min(w, 220) + 24; // a narrower window fits a smaller margin
  var s = side === 'auto' ? (room ? 'margin' : 'below') : side;
  winSide = s;
  var x, y;
  if (s === 'margin' && room) {
    if (w > right - 24) {
      w = right - 24;
      dlg.style.width = w + 'px';
    }
    x = se.right + 12;
    y = b.top;
  } else if (s === 'margin') {
    x = Math.max(8, document.documentElement.clientWidth - w - 8);
    y = b.top;
  } else {
    x = Math.max(8, Math.min(b.left, document.documentElement.clientWidth - w - 8));
    y = b.bottom + 8;
  }
  dlg.style.left = Math.round(x) + 'px';
  dlg.style.top = Math.round(y) + 'px';
  var dh = dlg.offsetHeight,
    hd = document.querySelector(cfg.bar || 'header'),
    top = hd ? Math.max(0, hd.getBoundingClientRect().bottom) : 0;
  if (y + dh > innerHeight - 8) {
    // not enough room below: the page goes up as far as the paragraph stays in sight, the window with it
    var by = Math.min(y + dh - innerHeight + 16, b.top - top - 8),
      y0 = scrollY;
    PC.places.ownScroll(300);
    if (by > 0) window.scrollBy({ top: by, behavior: 'instant' });
    y = Math.max(top + 4, Math.min(y - (scrollY - y0), innerHeight - dh - 8));
    dlg.style.top = Math.round(y) + 'px';
  }
}
