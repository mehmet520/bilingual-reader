// list-input.js - what the reader does in a list

// the panels and chips this instance made: its handlers act on them only (a page may hold more than one instance)
var mine = new WeakSet(),
  own = function (el) {
    var p = el && el.closest('.wpan');
    return !!p && mine.has(p);
  };
function listenLists() {
  document.addEventListener('click', function (e) {
    var c = e.target.closest('.wallbtn');
    if (c && !(listsEl && listsEl.contains(c))) c = null;
    if (c) {
      var on = c.getAttribute('aria-expanded') !== 'true',
        d = byId(c.getAttribute('aria-controls'));
      c.setAttribute('aria-expanded', on);
      d.hidden = !on;
      if (on && c.dataset.kind) wm.draw(c.dataset.kind);
      if (on) wm.open_(d);
      return;
    }
    var rq = e.target.closest('.wpan[data-req] .wdel');
    if (rq && own(rq)) {
      var rli = rq.closest('li'),
        rul = rli.parentElement,
        rat = [].indexOf.call(rul.children, rli);
      wm.unrequest(rli.dataset.id);
      var rul2 = document.querySelector('.wpan[data-req] ul.wreqs'),
        rnx = rul2 && rul2.children[Math.min(rat, rul2.children.length - 1)];
      var rf = rnx ? rnx.querySelector('.wdel') : byId('wl-req');
      if (rf) {
        if (!rnx) rf.tabIndex = -1;
        rf.focus();
      }
      return;
    }
    var x = e.target.closest('.wpan .wdel, .wpan .wmv');
    if (x && own(x)) {
      var li = x.closest('li'),
        list = li.parentElement,
        kind = list.dataset.kind || list.dataset.list,
        at = [].indexOf.call(list.children, li);
      var cls = x.className;
      if (x.classList.contains('wmv')) wm.move(kind, li.dataset.id, x.dataset.dir === 'down');
      else wm.remove(kind, li.dataset.id);
      var nx = list.children[Math.min(at, list.children.length - 1)]; // the row now at that place (the same button), else Undo
      var f = nx
        ? nx.querySelector('.' + cls.split(' ')[0]) || nx
        : byId((list.dataset.kind ? 'wall-' : 'wl-') + kind + '-u');
      if (f) f.focus();
      return;
    }
    var gb = e.target.closest('.wpan .wgo, .wpan .wract');
    if (gb && own(gb)) {
      var gl = gb.closest('li');
      if (gb.classList.contains('wgo')) {
        wm.goTo(gl.dataset.k, gl.dataset.w, e.detail === 0);
        return;
      }
      var ra = RACT.filter(function (a) {
          return a.id === gb.dataset.act;
        })[0],
        rx =
          ra &&
          wm.marked(gl.parentElement.dataset.list).filter(function (q) {
            return q.id === gl.dataset.id;
          })[0];
      if (rx)
        try {
          ra.run(ra.item ? ra.item(rx) : wm.rowItem(rx), rx);
        } catch (er) {
          console.error(er);
        }
      return;
    }
    var o2 = e.target.closest('.wpan .word-ord');
    if (o2 && own(o2)) {
      var row = reorder(o2.closest('li'), +o2.dataset.d);
      if (row) {
        var f2 = row.querySelector('.word-ord[data-d="' + o2.dataset.d + '"]');
        (f2 || row).focus();
      }
      return;
    }
    var u = e.target.closest('.wpan .wundo');
    if (u && own(u)) {
      wm.undo(u.id.replace(/^wa?l+-/, '').replace(/-u$/, ''));
      return;
    }
    var ab = e.target.closest('.wpan .wselact');
    if (ab && own(ab)) runAct(ab.dataset.act, ab.closest('.wpan').dataset.list);
  });
  document.addEventListener('change', function (e) {
    var c = e.target,
      p = c.closest && c.closest('.wpan[data-list]');
    if (!p || !own(c)) return;
    var kind = p.dataset.list,
      S = selOf(kind);
    if (c.classList.contains('wselall')) {
      var on = c.checked;
      S.clear();
      if (on)
        wm.marked(kind).forEach(function (x) {
          S.add(x.id);
        });
      syncSel(kind);
    } else if (c.classList.contains('wselrow')) {
      var id = c.closest('li').dataset.id;
      if (c.checked) S.add(id);
      else S.delete(id);
      syncSel(kind);
    }
  });
  document.addEventListener(
    'keydown',
    function (e) {
      // ⌘A / Ctrl+A in a selectable list: every entry (again: none)
      var p = e.target.closest && e.target.closest('.wpan[data-list]');
      if (
        !p ||
        !mine.has(p) ||
        !p.querySelector('.wselall') ||
        (e.key || '').toLowerCase() !== 'a' ||
        !(e.metaKey || e.ctrlKey) ||
        e.shiftKey ||
        e.altKey
      )
        return;
      if (/^(INPUT|TEXTAREA)$/.test(e.target.tagName) && e.target.type !== 'checkbox') return;
      e.preventDefault();
      var a = p.querySelector('.wselall');
      a.checked = !(a.checked && !a.indeterminate);
      a.dispatchEvent(new Event('change', { bubbles: true }));
    },
    true
  );
  document.addEventListener(
    'keydown',
    function (e) {
      var p = e.target.closest && e.target.closest('.wpan[data-kind], .wpan[data-list]');
      if (
        !p ||
        !mine.has(p) ||
        (e.key || '').toLowerCase() !== 'z' ||
        !(e.metaKey || e.ctrlKey) ||
        e.shiftKey ||
        e.altKey
      )
        return;
      e.preventDefault();
      e.stopPropagation();
      wm.undo(p.dataset.kind || p.dataset.list);
    },
    true
  );
  document.addEventListener(
    'keydown',
    function (e) {
      var li = e.target.closest && e.target.closest('.wpan ol.wcand li');
      if (!li || !own(li)) return;
      if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
        e.preventDefault();
        e.stopPropagation();
        var row = reorder(li, e.key === 'ArrowUp' ? -1 : 1);
        if (row) row.focus();
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        e.stopPropagation();
        li.querySelector('.wdel').click();
      }
    },
    true
  );
  var drag = null,
    dIds = null,
    dOrd = null;
  document.addEventListener('dragstart', function (e) {
    var li = e.target.closest && e.target.closest('.wpan ol.wcand li');
    if (!li || !own(li)) return;
    drag = li;
    dIds = idsOf(li.parentElement.dataset.kind).join('\n');
    dOrd = snap(li.parentElement.dataset.kind);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', li.dataset.id);
    li.classList.add('wdrag');
  });
  document.addEventListener('dragover', function (e) {
    var li = e.target.closest && e.target.closest('.wpan ol.wcand li');
    if (!drag || !li || li.parentElement !== drag.parentElement) return;
    e.preventDefault();
    var r = li.getBoundingClientRect(),
      after = e.clientY - r.top > r.height / 2;
    if (li !== drag) li.parentElement.insertBefore(drag, after ? li.nextSibling : li);
  });
  document.addEventListener('dragend', function () {
    if (!drag) return;
    var kind = drag.parentElement.dataset.kind;
    drag.classList.remove('wdrag');
    var id = drag.dataset.id;
    drag = null;
    var ids = idsOf(kind);
    if (ids.join('\n') !== dIds) {
      var s_ = (UNDO[kind] = UNDO[kind] || []);
      s_.push({ t: 'mv', id: id, w: nameOf(id), ed: dOrd });
    }
    setOrder(kind, ids);
    var f = byId('wall-' + kind + '-l').querySelector('[data-id="' + CSS.escape(id) + '"]');
    if (f) f.focus();
  });
  // a Contents link to a list opens its chip's panel
  document.addEventListener(
    'click',
    function (e) {
      var a = e.target.closest('a[href^="#wall-"],a[href^="#wl-"]');
      if (!a) return;
      var b = document.querySelector('.wallbtn[aria-controls="' + a.getAttribute('href').slice(1) + '-p"]');
      if (b && b.getAttribute('aria-expanded') !== 'true') b.click();
    },
    true
  );
}
