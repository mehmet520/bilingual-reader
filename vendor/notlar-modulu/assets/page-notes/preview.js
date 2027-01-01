// preview.js - the first lines of a note when its icon is pointed at

// the note preview (the page core's popover; ui-template §10.8): the note's first lines when the pointer rests on the icon
// (about 500 ms, as Acrobat's comment preview; the default) or only while ⌥ is held, and ⌥ with the focus on the icon; right of the icons and the + of that line (default), below or above; the reader chooses both in
// Settings > General > Note Preview. It stays while the pointer is on it, Esc closes it; the icon's tooltip is held back meanwhile
function pvMode() {
  var v = SP && SP.get ? SP.get('notePreviewOpen') : null;
  return v === 'alt' ? 'alt' : 'hover';
}
function pvPlace() {
  var v = SP && SP.get ? SP.get('notePreviewPlace') : null;
  return v === 'auto' ? 'room' : v === 'below' || v === 'above' ? v : 'right';
}
var PV = PC.popover
  ? PC.popover({
      className: 'pnt-peek',
      role: 'tooltip',
      mode: pvMode,
      place: pvPlace,
      keyboard: 'alt',
      onClose: function () {
        hidePlace('force');
      },
      hoverTarget: function (t) {
        var m = t && t.closest && t.closest('.pnt-mark');
        return m && layer && layer.contains(m) ? m : null;
      },
      keyTarget: function (t) {
        var m = t && t.closest && t.closest('.pnt-mark');
        return m && layer && layer.contains(m) ? m : null;
      },
      open: function (how, m) {
        return preview(m, how);
      },
    })
  : null;
if (PV) {
  PV.el.setAttribute('data-notes-skip', '');
}
// what the preview goes right of: the icon and the icons and the + after it on its row
function rowRight(m) {
  var r = m.getBoundingClientRect(),
    R = { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height };
  var others = Array.prototype.slice.call(layer.querySelectorAll('.pnt-mark'));
  if (plus && !plus.hidden) others.push(plus);
  others.forEach(function (o) {
    var b = o.getBoundingClientRect();
    if (Math.abs(b.top - r.top) < r.height / 2 && b.left >= r.left) {
      R.right = Math.max(R.right, b.right);
      R.bottom = Math.max(R.bottom, b.bottom);
    }
  });
  return R;
}
function preview(m, how) {
  var n = m && byId(m.dataset.id);
  if (!n || !PV) return false;
  showPlace(n.id);
  var t = String(n.text || '').trim(),
    lines = t.split('\n').slice(0, 4).join('\n');
  PV.el.innerHTML =
    '<p class="pnt-pk-h">' +
    icon('note', n.color) +
    '<span>' +
    esc(mt('Sticky Note') + ' ' + numOf(n.id)) +
    '</span></p>' +
    (t
      ? '<p class="pnt-pk-t">' +
        esc(lines.length > 280 ? lines.slice(0, 280) + '…' : lines + (t.length > lines.length ? ' …' : '')) +
        '</p>'
      : '<blockquote class="pnt-q">' + esc(n.quote) + '</blockquote>');
  PV.el.setAttribute('lang', lang());
  var r = m.getBoundingClientRect();
  // Auto never on the side of the text: an icon right of the text's middle does not show its preview to the left, over the line
  PV.show(
    m,
    function () {
      var b = m.isConnected ? m.getBoundingClientRect() : r,
        sc = scopeEl().getBoundingClientRect();
      return {
        x: (b.left + b.right) / 2,
        line: b,
        block: b,
        right: rowRight(m),
        fallback: 'room',
        avoid: (b.left + b.right) / 2 > (sc.left + sc.right) / 2 ? 'left' : 'right',
      };
    },
    how || 'alt'
  );
  return true;
}
