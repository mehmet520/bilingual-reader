// copy.js - a text to the clipboard

// copy(text) -> Promise of true when the text is on the clipboard: execCommand's answer, else the Clipboard API's; the focus and the
// marked text stay where they were; inside an open modal dialog the helper field goes into it (outside it is inert)
function copy(text) {
  var was = document.activeElement,
    sel = window.getSelection(),
    keep = [],
    ok = false;
  for (var i = 0; sel && i < sel.rangeCount; i++) keep.push(sel.getRangeAt(i).cloneRange());
  var ta = document.createElement('textarea');
  ta.value = String(text);
  ta.setAttribute('readonly', '');
  ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0';
  (topModal() || document.querySelector('dialog[open]') || document.body).appendChild(ta);
  ta.select();
  try {
    ok = document.execCommand('copy');
  } catch (e) {}
  ta.remove();
  if (was && was !== document.body && was.focus) was.focus({ preventScroll: true });
  if (keep.length && sel) {
    sel.removeAllRanges();
    keep.forEach(function (r) {
      sel.addRange(r);
    });
  }
  if (ok) return Promise.resolve(true);
  if (navigator.clipboard && window.isSecureContext !== false)
    return navigator.clipboard.writeText(String(text)).then(
      function () {
        return true;
      },
      function () {
        return false;
      }
    );
  return Promise.resolve(false);
}
