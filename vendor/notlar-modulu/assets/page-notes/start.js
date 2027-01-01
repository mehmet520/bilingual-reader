// start.js - the icons are kept in place; the notes are drawn

var rt = 0,
  dt = 0;
function later() {
  clearTimeout(rt);
  rt = setTimeout(function () {
    resolveAll();
  }, 250);
}
addEventListener('resize', function () {
  clearTimeout(dt);
  dt = setTimeout(drawMarks, 100);
});
function start() {
  resolveAll();
  drawLists();
  if (cfg.list) list(typeof cfg.list === 'string' ? document.querySelector(cfg.list) : cfg.list);
  // a host without a list on the page (cfg.list): a list of the module's own after the text, seen only in print
  var pbox = null,
    printed = function () {
      var on = lists.filter(function (el) {
        return !el.closest('.cpm-panel, .pnt-print');
      });
      if (cfg.list) return on;
      if (!pbox) {
        pbox = document.createElement('section');
        pbox.className = 'pnt-print';
        pbox.innerHTML = '<h2></h2><div></div>';
      }
      if (!pbox.isConnected) {
        scopeEl().appendChild(pbox);
        list(pbox.lastChild);
      }
      pbox.firstChild.textContent = mt('Sticky Notes');
      return [pbox];
    };
  if (PR && PR.part)
    PR.part({
      id: 'notes',
      label: function () {
        return mt('Sticky Notes');
      },
      tip: function () {
        return mt('Prints your sticky notes with the text they stand at');
      },
      elements: printed,
      default: true,
      order: 40,
      // which place each card belongs to: a range of the page (This Section) prints with its own notes
      rows: function () {
        var out = [];
        printed().forEach(function (el) {
          el.querySelectorAll('.pnt-card, .pnt-lost-h, .pnt-hint').forEach(function (c) {
            var r = ranges[c.dataset.id],
              x = r && r.startContainer;
            out.push([c, x ? (x.nodeType === 1 ? x : x.parentElement) : null]);
          });
        });
        return out;
      },
      when: function () {
        return notes.length > 0;
      },
    });
  if (window.MutationObserver)
    new MutationObserver(function (ms) {
      if (
        ms.every(function (m) {
          var t = m.target.nodeType === 1 ? m.target : m.target.parentElement;
          return t && t.closest && t.closest('.pnt-layer, .pnt-list, .pnt-fly, .pnt-plus, .fnd-bar, .pnt-dlg');
        })
      )
        return;
      later();
    }).observe(scopeEl(), {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: ['hidden', 'open', 'class'],
    });
  if (window.ResizeObserver)
    new ResizeObserver(function () {
      clearTimeout(dt);
      dt = setTimeout(drawMarks, 60);
    }).observe(scopeEl());
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
else start();
