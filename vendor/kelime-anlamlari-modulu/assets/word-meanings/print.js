// print.js - the lists on paper, and the print module

// Print and PDF (hook 5: the host calls these around printing): the marked lists chosen in the print options open, the
// others hide; an open off-list prints as it is
var printed = null;
wm.beforePrint = function () {
  if (PRW) return; // the print module's parts do it (printWith)
  var kinds = wm.printKinds();
  printed = [];
  document.querySelectorAll('.wpan').forEach(function (p) {
    var on = p.dataset.list ? kinds.indexOf(p.dataset.list) >= 0 : !p.hidden;
    printed.push([p, p.hidden]);
    p.hidden = !on;
    if (on) wm.open_(p);
  });
};
wm.afterPrint = function () {
  (printed || []).forEach(function (x) {
    x[0].hidden = x[1];
  });
  printed = null;
};
// Print… of the print module (yazdirma-modulu): every list is an ordinary part of its one "Include in print" list (the dialog's
// draft: kept only with Print…): Abbreviations, Terms and Words on offer whenever the page has them; an off-list and Requested only
// while open (as before: an open list prints as it is). A closed list chosen for print opens for print and closes again after;
// a list left out goes with its heading. The choice is the print module's (Reset All Settings… resets it); the earlier choice of
// this module (wordPrintOff) is carried over once
var PRW = null;
// the rows of a list for a print of some sections only (the print module's part.rows): [row, place, further places …], the entry's own place first, then every
// text of the page its word stands in, by the matcher of the marks (a list that is not marked too). A list not drawn yet is drawn
function rowsOf(P, x) {
  if (!x) return [];
  var out = [],
    L = x.req
      ? wm.requests().map(function (q) {
          return { id: q.id, k: q.k, e: { w: q.w } };
        })
      : pool(x.kind),
    M = byLang(L),
    at = {};
  segments().forEach(function (g) {
    var m = M[short(g.lang)];
    if (m)
      m.find(textOf(g.k)).forEach(function (h) {
        var a = (at[h[2].id] = at[h[2].id] || []);
        if (a.indexOf(g.el) < 0) a.push(g.el);
      });
  });
  P.forEach(function (p) {
    wm.open_(p);
    if (x.all && !p.querySelector('li')) wm.draw(x.kind);
    p.querySelectorAll('li[data-id]').forEach(function (li) {
      var id = li.dataset.id,
        k = id.split('|')[0],
        own = placeOf(k, id.slice(k.length + 1));
      out.push(
        [li, own || null].concat(
          (at[id] || []).filter(function (el) {
            return el !== own;
          })
        )
      );
    });
  });
  return out;
}
wm.printWith = function (PR) {
  if (!PR || !PR.part) return wm;
  PRW = PR;
  var want = cfg.lists || ['abbr', 'term', 'word', 'all-word', 'all-term', 'req'];
  want.forEach(function (w, i) {
    var lid = w === 'req' ? 'wl-req' : (w.indexOf('all-') === 0 ? 'wall-' : 'wl-') + w.replace(/^all-/, ''),
      keep = [];
    var cur = function () {
      return (
        wm.lists().filter(function (x) {
          return x.id === lid;
        })[0] || null
      );
    };
    var panels = function () {
      var x = cur();
      if (!x) return [];
      return [].slice
        .call(
          document.querySelectorAll(
            x.req
              ? '.wpan[data-req]'
              : x.all
                ? '.wpan[data-kind="' + x.kind + '"]'
                : '.wpan[data-list="' + x.kind + '"]'
          )
        )
        .filter(function (p) {
          return mine.has(p);
        });
    };
    PR.part({
      id: 'words-' + lid,
      order: 100 + i,
      default: true,
      label: function () {
        var x = cur();
        return x ? T(x.name) : lid;
      },
      elements: panels,
      when: function () {
        var x = cur();
        if (!x) return false;
        return x.all || x.req
          ? panels().some(function (p) {
              return !p.hidden;
            })
          : true;
      },
      before: function () {
        keep = panels().map(function (p) {
          var h = p.hidden;
          p.hidden = false;
          wm.open_(p);
          var x = cur();
          if (x && x.all && h) wm.draw(x.kind);
          return [p, h];
        });
      },
      after: function () {
        keep.forEach(function (x) {
          x[0].hidden = x[1];
        });
        keep = [];
      },
      rows: function () {
        return rowsOf(panels(), cur());
      },
    });
  });
  // a heading of a list that says its number of entries ("Terms (42)": a host's own heading with the list's id) says the number of rows printed
  var said = [];
  if (PR.on) {
    PR.on('before', function () {
      wm.lists().forEach(function (x) {
        var h = byId(x.id),
          t = h && h.lastChild,
          P = [].filter.call(
            document.querySelectorAll(
              x.req
                ? '.wpan[data-req]'
                : x.all
                  ? '.wpan[data-kind="' + x.kind + '"]'
                  : '.wpan[data-list="' + x.kind + '"]'
            ),
            function (p) {
              return mine.has(p) && !p.closest('.prn-off');
            }
          )[0];
        if (!P || !t || t.nodeType !== 3 || !/\(\d+\)\s*$/.test(t.nodeValue)) return;
        said.push([t, t.nodeValue]);
        t.nodeValue = t.nodeValue.replace(
          /\(\d+\)\s*$/,
          '(' + P.querySelectorAll('li[data-id]:not(.prn-off)').length + ')'
        );
      });
    });
    PR.on('after', function () {
      said.forEach(function (x) {
        x[0].nodeValue = x[1];
      });
      said = [];
    });
  }
  var off = list('wordPrintOff') || [];
  if (off.length) {
    off.forEach(function (k) {
      if (
        PR.parts().some(function (p) {
          return p.id === 'words-wl-' + k;
        })
      )
        PR.set('words-wl-' + k, false);
    });
    store.set('wordPrintOff', '');
  }
  return wm;
};
