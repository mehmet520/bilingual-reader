// modal.js - which window is in front, the page behind it at rest

function topModal() {
  var all;
  try {
    all = document.querySelectorAll('dialog:modal');
  } catch (e) {
    all = [];
  }
  return all.length ? all[all.length - 1] : null;
}
// inertOthers(owner, on, keep): a panel that is modal on a phone makes the rest of the page inert (its own element, the notices, the
// live region and dialogs stay usable); owner tells whose marks are taken back
function inertOthers(owner, on, keep) {
  keep = [].concat(keep || []);
  Array.prototype.forEach.call(document.body.children, function (c) {
    if (
      keep.indexOf(c) >= 0 ||
      /^(SCRIPT|STYLE|DIALOG)$/.test(c.tagName) ||
      c.classList.contains('pc-ns') ||
      c.classList.contains('pc-live')
    )
      return;
    if (on) {
      if (!c.hasAttribute('inert')) {
        c.setAttribute('inert', '');
        c.dataset.pcInert = owner;
      }
    } else if (c.dataset.pcInert === owner) {
      c.removeAttribute('inert');
      delete c.dataset.pcInert;
    }
  });
}
// trapTab(box, e): Tab and ⇧ Tab go round inside box (a modal panel); true when the key was taken
function trapTab(box, e) {
  if (e.key !== 'Tab' || !box) return false;
  var fs = Array.prototype.slice
    .call(
      box.querySelectorAll(
        'a[href], button, select, input, textarea, [tabindex], [contenteditable]:not([contenteditable="false"])'
      )
    )
    .filter(function (x) {
      return !x.disabled && x.tabIndex >= 0 && x.getClientRects().length;
    });
  if (!fs.length) return false;
  var k = fs.indexOf(document.activeElement);
  if (e.shiftKey && k <= 0) {
    e.preventDefault();
    fs[fs.length - 1].focus();
    return true;
  }
  if (!e.shiftKey && (k === fs.length - 1 || k < 0)) {
    e.preventDefault();
    fs[0].focus();
    return true;
  }
  return false;
}
// a modal dialog is open (showModal): a non-modal one (show(), the note window beside the text) does not stop keys or Esc
function isModal(d) {
  try {
    return d.matches(':modal');
  } catch (e) {
    return d.open && d.hasAttribute('aria-modal');
  }
}
function modalOpen() {
  try {
    return !!document.querySelector('dialog:modal');
  } catch (e) {
    return Array.prototype.some.call(document.querySelectorAll('dialog[open]'), isModal);
  }
}
