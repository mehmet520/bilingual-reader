// selection-button.js - the button beside marked text

// the button beside a selection (template §7: after the mouse is let go, about 350 ms, at least 28 px away from the pointer;
// it acts on a press that starts and ends on it). "→ Sticky Note", with the Scratchpad on the page also ▾ "Add to Scratchpad"; the setting
// "Button at selected text" says which (→ Notes, → Scratch, both, none)
var ptr = { x: -99, y: -99 },
  flyT = 0,
  pressed = null;
// which buttons show at selected text: two switches of the settings module (Buttons shown at selected text: → Sticky Note, → Scratchpad)
function noteOn() {
  return cfg.selectionButton !== false && !(SP && SP.get && SP.get('noteButton') === false);
}
function scratchOn() {
  return !!file.parts.scratch && cfg.selectionButton !== false && !(SP && SP.get && SP.get('scratchButton') === false);
}
function hideFly() {
  if (fly) {
    fly.hidden = true;
    var m = fly.querySelector('.pnt-flym');
    if (m) m.hidden = true;
  }
}
function showFly() {
  if (!noteOn() && !scratchOn()) return;
  var r = selRange();
  if (!r) {
    hideFly();
    return;
  }
  if (!fly) {
    fly = document.createElement('div');
    fly.className = 'pnt-fly';
    fly.setAttribute('data-notes-skip', '');
    document.body.appendChild(fly);
    fly.addEventListener('pointerdown', function (e) {
      pressed = e.target.closest('button');
      e.preventDefault();
    }); // keeps the selection
    fly.addEventListener('click', function (e) {
      var b = e.target.closest('button');
      if (!b || (e.detail > 0 && pressed !== b)) return;
      pressed = null;
      if (b.classList.contains('pnt-flyn')) add();
      else if (b.classList.contains('pnt-flys')) toScratch();
      else if (b.classList.contains('pnt-flyv')) {
        var m = fly.querySelector('.pnt-flym');
        m.hidden = !m.hidden;
        b.setAttribute('aria-expanded', String(!m.hidden));
        if (!m.hidden) m.querySelector('button').focus();
      }
    });
  }
  var notesB = noteOn(),
    scrB = scratchOn(),
    SN = PC.keys.shown('scratchpad');
  fly.innerHTML =
    (notesB
      ? '<button type="button" class="pnt-flyb pc-hit pnt-flyn" title="' +
        esc(mt('Keeps a note at the marked place ({key:stickyNote})')) +
        '">' +
        icon('note') +
        '<span>' +
        esc('→ ' + mt('Sticky Note')) +
        '</span></button>'
      : '') +
    (notesB && scrB
      ? '<button type="button" class="pnt-flyb pc-hit pnt-flyv" aria-haspopup="menu" aria-expanded="false" aria-label="' +
        esc(mt('More')) +
        '" title="' +
        esc(mt('Other places for the marked text')) +
        '">' +
        icon('down') +
        '</button>' +
        '<div class="pnt-flym" role="menu" hidden><button type="button" role="menuitem" class="pnt-flys">' +
        esc(mt('Add to Scratchpad')) +
        (SN ? ' <kbd>' + esc(SN) + '</kbd>' : '') +
        '</button></div>'
      : '') +
    (!notesB && scrB
      ? '<button type="button" class="pnt-flyb pc-hit pnt-flys" title="' +
        esc(mt('Adds the marked text with its place to the Scratchpad ({key:scratchpad})')) +
        '"><span>' +
        esc('→ ' + mt('Scratchpad')) +
        '</span></button>'
      : '');
  if (!fly.children.length) {
    hideFly();
    return;
  }
  fly.hidden = false;
  var rs = r.getClientRects(),
    b = rs[rs.length - 1] || r.getBoundingClientRect(),
    w = fly.offsetWidth,
    h = fly.offsetHeight;
  var x = Math.min(Math.max(8, b.right - w), document.documentElement.clientWidth - w - 8),
    y = b.bottom + 8;
  if (y + h > innerHeight - 8) y = rs[0].top - h - 8;
  if (Math.abs(ptr.x - (x + w / 2)) < w / 2 + 28 && Math.abs(ptr.y - (y + h / 2)) < h / 2 + 28)
    y = ptr.y + 28 + h / 2 > innerHeight - 8 ? ptr.y - 28 - h : ptr.y + 28;
  fly.style.left = Math.round(x + scrollX) + 'px';
  fly.style.top = Math.round(y + scrollY) + 'px';
}
function toScratch(range) {
  var S = file.parts.scratch;
  range = range || selRange();
  if (!S || !range) return false;
  var q = readText(range).slice(0, 600),
    start = range.startContainer.nodeType === 1 ? range.startContainer : range.startContainer.parentElement;
  var pl = headingPlace(start);
  try {
    getSelection().removeAllRanges();
  } catch (e) {}
  hideFly();
  S.addQuote(q, pl);
  return true; // the pad then puts its caret at the added line
}
document.addEventListener('pointerup', function (e) {
  ptr = { x: e.clientX, y: e.clientY };
  if (fly && fly.contains(e.target)) return;
  clearTimeout(flyT);
  flyT = setTimeout(showFly, 350);
});
document.addEventListener('keyup', function (e) {
  if (e.shiftKey || e.key === 'Shift') {
    clearTimeout(flyT);
    flyT = setTimeout(showFly, 350);
  }
});
document.addEventListener('selectionchange', function () {
  if (fly && !fly.hidden && !selRange()) hideFly();
});
document.addEventListener(
  'pointerdown',
  function (e) {
    if (fly && !fly.contains(e.target)) {
      pressed = null;
      hideFly();
    }
  },
  true
);
document.addEventListener('keydown', function (e) {
  if (e.key !== 'Escape' || !fly || fly.hidden) return;
  var m = fly.querySelector('.pnt-flym'),
    v = fly.querySelector('.pnt-flyv');
  if (m && !m.hidden && fly.contains(document.activeElement)) {
    e.preventDefault();
    e.stopPropagation();
    m.hidden = true;
    if (v) {
      v.setAttribute('aria-expanded', 'false');
      v.focus();
    }
    return;
  } // the menu first, the focus back on ▾ (§10.3)
  hideFly();
});
