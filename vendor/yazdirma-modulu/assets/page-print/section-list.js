// section-list.js - the sections with a checkbox each

// the sections with a checkbox each in the box: Select All, a section with sub-sections folded (mixed while some of them are chosen). One Tab stop with
// the keys of the Contents tree: ↑ ↓ Home End, → opens, ← closes or goes to the section above; Space checks, ⌘ A all or none. on(ids) after a change
var refit = null;
addEventListener('resize', function () {
  if (refit && dlg.open) refit();
});
function picker(box, ids, on) {
  var tree = treeOf(sections()),
    sel = {},
    rows = [],
    CH = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 6l4 4 4-4"/></svg>';
  tree.leaves.forEach(function (n) {
    for (var x = n; x; x = x.up) if (ids.indexOf(x.id) >= 0) sel[n.id] = 1;
  });
  var html = function (list, depth) {
    return (
      '<ul>' +
      list
        .map(function (n) {
          var k = (tree.by[n.id].i = rows.push(n) - 1),
            sub = uid + '-s' + k;
          return (
            '<li><div class="prn-sec" style="--d:' +
            depth +
            '"><label><input type="checkbox" data-sec="' +
            k +
            '" tabindex="-1"' +
            (n.kids.length ? ' aria-expanded="false" aria-controls="' + sub + '"' : '') +
            '> <span class="pc-name"' +
            (n.lang ? ' lang="' + esc(n.lang) + '"' : '') +
            '>' +
            esc(ht(n.label)) +
            '</span></label>' +
            (n.kids.length
              ? '<span class="prn-n"></span><button type="button" class="prn-fold pc-hit" tabindex="-1" data-fold="' +
                k +
                '" aria-expanded="false" aria-controls="' +
                sub +
                '" aria-label="' +
                esc(mt('Sub-sections of {name}', { name: ht(n.label) })) +
                '">' +
                CH +
                '</button>'
              : '') +
            '</div>' +
            (n.kids.length ? '<div id="' + sub + '" hidden>' + html(n.kids, depth + 1) + '</div>' : '') +
            '</li>'
          );
        })
        .join('') +
      '</ul>'
    );
  };
  box.innerHTML =
    '<div class="prn-sec prn-all"><label><input type="checkbox" data-sec="all" tabindex="-1"> <span>' +
    esc(mt('Select All')) +
    '</span></label><span class="prn-n"></span></div><div class="prn-list">' +
    html(tree.top, 0) +
    '</div>';
  var all = box.querySelector('[data-sec="all"]'),
    lst = box.querySelector('.prn-list'),
    inp = [].slice.call(lst.querySelectorAll('[data-sec]')),
    stop = null;
  var state = function (c, L) {
    var n = L.filter(function (x) {
      return sel[x.id];
    }).length;
    c.checked = n === L.length;
    c.indeterminate = n > 0 && n < L.length;
    var t = c.closest('.prn-sec').querySelector('.prn-n');
    if (t) t.textContent = c === all || c.indeterminate ? mt('{n} of {m}', { n: n, m: L.length }) : '';
  };
  var draw = function () {
    inp.forEach(function (c, k) {
      state(c, leavesOf(rows[k]));
    });
    state(all, tree.leaves);
  };
  var seen = function () {
    return [all].concat(
      inp.filter(function (c) {
        return c.getClientRects().length;
      })
    );
  };
  var at = function (c, focus) {
    if (stop) stop.tabIndex = -1;
    stop = c;
    c.tabIndex = 0;
    if (focus) c.focus();
  };
  var fold = function (k, open) {
    [inp[k], lst.querySelector('[data-fold="' + k + '"]')].forEach(function (e) {
      e.setAttribute('aria-expanded', String(open));
    });
    document.getElementById(uid + '-s' + k).hidden = !open;
    if (!stop.getClientRects().length) at(inp[k]);
    fit();
  };
  var isOpen = function (k) {
    return inp[k].getAttribute('aria-expanded') === 'true';
  };
  box.addEventListener('change', function (e) {
    var c = e.target,
      L = c === all ? tree.leaves : leavesOf(rows[+c.dataset.sec]),
      v = c.checked;
    L.forEach(function (x) {
      if (v) sel[x.id] = 1;
      else delete sel[x.id];
    });
    draw();
    on(chosen(tree, sel));
  });
  box.addEventListener('click', function (e) {
    var b = e.target.closest('.prn-fold');
    if (b) fold(+b.dataset.fold, !isOpen(+b.dataset.fold));
  });
  box.addEventListener('focusin', function (e) {
    if (e.target.dataset.sec) at(e.target);
  });
  box.addEventListener('keydown', function (e) {
    var c = e.target,
      k = c.dataset.sec;
    if (k == null) return;
    if ((e.metaKey || e.ctrlKey) && String(e.key).toLowerCase() === 'a') {
      e.preventDefault();
      all.checked = !(all.checked && !all.indeterminate);
      all.dispatchEvent(new Event('change', { bubbles: true }));
      return;
    }
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    var V = seen(),
      i = V.indexOf(c),
      n = rows[+k],
      to = { ArrowDown: V[i + 1], ArrowUp: V[i - 1], Home: V[0], End: V[V.length - 1] }[e.key];
    if (e.key === 'ArrowRight' && n && n.kids.length) {
      if (isOpen(+k)) to = V[i + 1];
      else fold(+k, true);
    } else if (e.key === 'ArrowLeft' && n) {
      if (n.kids.length && isOpen(+k)) fold(+k, false);
      else if (n.up) to = inp[n.up.i];
    } else if (!/^(Arrow|Home$|End$)/.test(e.key)) return;
    e.preventDefault();
    if (to) at(to, true);
  });
  // the window fits the screen: the list scrolls in itself, what stands above and below it stays (28: the window's margins, its border and a rounding)
  var fit = (refit = function () {
    if (box.hidden) return;
    var y = lst.scrollTop;
    lst.style.maxHeight = 'none';
    var rest = dlg.scrollHeight - lst.offsetHeight;
    lst.style.maxHeight = Math.max(132, Math.min(340, innerHeight - 28 - rest)) + 'px';
    lst.scrollTop = y;
  });
  draw();
  at(all);
  return {
    ids: function () {
      return chosen(tree, sel);
    },
    show: function (v) {
      if (box.hidden !== v) return;
      box.hidden = !v;
      if (!v) return;
      fit();
      var c = inp.filter(function (x) {
        return (x.checked || x.indeterminate) && x.getClientRects().length;
      })[0];
      if (c) {
        at(c);
        lst.scrollTop += c.getBoundingClientRect().top - lst.getBoundingClientRect().top - lst.clientHeight / 3;
      }
    },
  };
}
