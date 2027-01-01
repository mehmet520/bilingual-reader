// page-menu.js - PageCore.menu: the menu of commands behind a button (⋯ More, ▾, a speed list), one behaviour for every tool and module.
// WAI-ARIA Authoring Practices, Menu Button and Menu: Enter, Space and a click open it on the first command, ↓ and ↑ on the button on the
// first and the last one; ↑ ↓ go round, Home and End, letters go to the command whose name begins so; Esc closes it and the button has the
// focus again; Tab closes it and goes on from the button (⇧ Tab: to the button). The commands are no Tab stops. Apple HIG, Menus: groups
// with a line between them, a command that cannot run now stays in its place, dimmed. A part of the page core (README.md, "Menu");
// page_core.head() puts it behind page-core.js.
(function (PC) {
  'use strict';
  if (!PC || PC.menu) return; // a second copy on the page: the first stays
  var DOTS =
    '<svg class="pc-ic" viewBox="0 0 16 16" aria-hidden="true" focusable="false" fill="currentColor"><circle cx="3" cy="8" r="1.4"/><circle cx="8" cy="8" r="1.4"/><circle cx="13" cy="8" r="1.4"/></svg>';
  var ids = 0;

  function plain(s) {
    return String(s)
      .toLowerCase()
      .replace(/ı/g, 'i')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim();
  }

  // menu(button, o) -> M. o: items [{id, group, order, label, title, key, shortcut, run(), hidden, disabled, checked, radio, from}], label (the
  // button's and the menu's name), title (the button's tooltip), id (the menu element's), before() (told before the menu takes the focus,
  // also at the press on the button: the marked text is still there), onToggle(open). A text is {en, tr, de}, a function or a string;
  // hidden, disabled and checked may be functions, asked each time the menu opens
  PC.menu = function (button, o) {
    o = o || {};
    var mt = PC.texts([], o.t ? { t: o.t } : null);
    var el = document.createElement('div');
    var items = [];
    var typed = '';
    var typedAt = 0;
    var open = false;

    button = typeof button === 'string' ? document.querySelector(button) : button;
    el.className = 'pc-menu' + (o.className ? ' ' + o.className : '');
    el.id = o.id || 'pc-menu-' + ++ids;
    el.hidden = true;
    el.setAttribute('role', 'menu');
    button.setAttribute('aria-haspopup', 'menu');
    button.setAttribute('aria-expanded', 'false');
    button.setAttribute('aria-controls', el.id);
    if (!button.firstElementChild && !button.textContent.trim()) button.innerHTML = DOTS;

    function text(x) {
      if (x == null) return '';
      return PC.fill(typeof x === 'function' ? x(PC.lang()) : mt.host(x));
    }
    function asked(x) {
      return typeof x === 'function' ? x() : x;
    }
    function names() {
      var name = text(o.label);
      if (name) {
        button.setAttribute('aria-label', name);
        el.setAttribute('aria-label', name);
      } else {
        if (!button.id) button.id = el.id + '-button';
        el.setAttribute('aria-labelledby', button.id);
      }
      if (o.title) button.title = text(o.title);
    }
    function nodes() {
      return [].slice.call(el.querySelectorAll('[role^=menuitem]'));
    }

    function draw() {
      var had = open && document.activeElement && el.contains(document.activeElement) ? document.activeElement : null;
      var at = had && had.getAttribute('data-id');
      var index = had ? nodes().indexOf(had) : -1;
      var group = null;
      el.textContent = '';
      el.setAttribute('lang', PC.lang());
      items.forEach(function (it) {
        var b, name, checked, key;
        if (asked(it.hidden)) return;
        if (group !== null && it.group !== group) {
          b = document.createElement('div');
          b.className = 'pc-msep';
          b.setAttribute('role', 'separator');
          el.appendChild(b);
        }
        group = it.group;
        b = document.createElement('button');
        b.type = 'button';
        b.tabIndex = -1;
        b.id = el.id + '-' + it.id;
        b.setAttribute('data-id', it.id);
        if (it.from) b.setAttribute('data-from', it.from);
        checked = asked(it.checked);
        b.setAttribute('role', checked == null ? 'menuitem' : it.radio ? 'menuitemradio' : 'menuitemcheckbox');
        if (checked != null) b.setAttribute('aria-checked', String(!!checked));
        if (asked(it.disabled)) b.setAttribute('aria-disabled', 'true');
        if (it.title) b.title = text(it.title);
        if (items.some((x) => x.checked != null)) {
          name = document.createElement('span');
          name.className = 'pc-mck';
          name.setAttribute('aria-hidden', 'true');
          name.textContent = checked ? '✓' : '';
          b.appendChild(name);
        }
        name = document.createElement('span');
        name.className = 'pc-mname pc-name';
        name.textContent = text(it.label);
        b.appendChild(name);
        key = it.key ? PC.keys.shown(it.key) : '';
        if (key) b.setAttribute('aria-keyshortcuts', PC.keys.key(it.key));
        if (key || it.shortcut) {
          name = document.createElement('kbd');
          name.textContent = key || text(it.shortcut);
          if (key) name.setAttribute('aria-hidden', 'true');
          b.appendChild(name);
        }
        el.appendChild(b);
      });
      if (had) {
        var list = nodes();
        var again = list.filter((x) => x.getAttribute('data-id') === at)[0] || list[Math.min(index, list.length - 1)];
        if (again) again.focus({ preventScroll: true });
        else close(true);
      }
    }

    // under the button, its right edge at the button's unless that leaves the window; above it where there is more room
    function place() {
      var b = button.getBoundingClientRect();
      var gap = 4;
      if (!b.width || b.bottom < 0 || b.top > innerHeight) return close(el.contains(document.activeElement));
      el.style.maxHeight = '';
      var w = el.offsetWidth;
      var h = el.offsetHeight;
      var under = innerHeight - b.bottom - gap - 8;
      var above = b.top - gap - 8;
      var up = h > under && above > under;
      // in the right half of its panel or of the window it opens to the left
      var host =
        el.parentNode === document.body ? { left: 0, right: innerWidth } : el.parentNode.getBoundingClientRect();
      var left = b.left + b.right > host.left + host.right ? b.right - w : b.left;
      el.style.maxHeight = Math.max(96, up ? above : under) + 'px';
      el.style.left = Math.max(8, Math.min(left, innerWidth - w - 8)) + 'px';
      el.style.top = (up ? Math.max(8, b.top - gap - Math.min(h, above)) : b.bottom + gap) + 'px';
    }

    function show(which) {
      var list;
      if (open) return;
      if (o.before) o.before();
      PC.panels.closeOthers(shut, button);
      // a menu of a window or a panel stands in it: a click on a command is then no click outside, and on a phone the rest of the page is inert
      (button.closest('dialog, [role="dialog"]') || document.body).appendChild(el);
      names();
      draw();
      open = true;
      addEventListener('keydown', esc, true);
      el.hidden = false;
      // in the top layer no bar, panel or clipping box of the page lies over it
      if (el.showPopover) {
        el.setAttribute('popover', 'manual');
        el.showPopover();
      }
      button.setAttribute('aria-expanded', 'true');
      place();
      list = nodes();
      if (!list.length) return close(true);
      list[which === 'last' ? list.length - 1 : 0].focus({ preventScroll: true });
      typed = '';
      if (o.onToggle) o.onToggle(true);
    }
    function close(back) {
      if (!open) return;
      open = false;
      removeEventListener('keydown', esc, true);
      if (back) button.focus({ preventScroll: true });
      if (el.hidePopover && el.matches(':popover-open')) el.hidePopover();
      el.hidden = true;
      button.setAttribute('aria-expanded', 'false');
      if (o.onToggle) o.onToggle(false);
    }
    // before any other listener: Esc closes the menu alone, not the panel its button stands in
    function esc(e) {
      if (e.key !== 'Escape' || e.metaKey || e.ctrlKey || e.altKey) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      close(true);
    }
    function shut() {
      close(el.contains(document.activeElement));
    }
    function choose(node) {
      var it = items.filter((x) => x.id === node.getAttribute('data-id'))[0];
      if (!it || node.getAttribute('aria-disabled') === 'true') return;
      close(true); // the command's window gives the focus back to the button
      if (it.run) it.run();
    }

    // ---- the button
    button.addEventListener('pointerdown', function () {
      if (!open && o.before) o.before();
    });
    button.addEventListener('click', function () {
      if (open) close(true);
      else show('first');
    });
    button.addEventListener('keydown', function (e) {
      if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey || (e.key !== 'ArrowDown' && e.key !== 'ArrowUp')) return;
      e.preventDefault();
      e.stopPropagation();
      if (!open) show(e.key === 'ArrowUp' ? 'last' : 'first');
    });

    // ---- the menu
    el.addEventListener('click', function (e) {
      var b = e.target.closest('[role^=menuitem]');
      if (b) choose(b);
    });
    el.addEventListener('pointermove', function (e) {
      var b = e.pointerType === 'mouse' && e.target.closest('[role^=menuitem]');
      if (b && b !== document.activeElement) b.focus({ preventScroll: true });
    });
    el.addEventListener('keydown', function (e) {
      var list = nodes();
      var i = list.indexOf(document.activeElement);
      var to = null;
      if (e.key === 'Tab') {
        // from the button the browser goes on to what comes after it; the button itself is what comes before the menu
        close(true);
        if (e.shiftKey) e.preventDefault();
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === 'ArrowDown') to = (i + 1) % list.length;
      else if (e.key === 'ArrowUp') to = i <= 0 ? list.length - 1 : i - 1;
      else if (e.key === 'Home') to = 0;
      else if (e.key === 'End') to = list.length - 1;
      else if (/^(PageUp|PageDown|ArrowLeft|ArrowRight)$/.test(e.key)) to = i;
      else if (e.key.length === 1 && e.key !== ' ') {
        var now = Date.now();
        typed = now - typedAt < 700 ? typed + plain(e.key) : plain(e.key);
        typedAt = now;
        var same = /^(.)\1*$/.test(typed);
        var want = same ? typed[0] : typed;
        // the same letter again goes on to the next such command; a longer beginning may stay on this one
        for (var k = same ? 1 : 0; k <= list.length && to === null; k++) {
          var n = (Math.max(0, i) + k) % list.length;
          if (plain(list[n].querySelector('.pc-mname').textContent).indexOf(want) === 0) to = n;
        }
        if (to === null) to = i;
      }
      if (to === null) {
        if (e.key === ' ' || e.key === 'Enter') e.stopPropagation(); // the button's own click follows
        return;
      }
      e.preventDefault();
      e.stopPropagation(); // no letter of the page runs, the page does not scroll
      if (list[to]) list[to].focus();
    });
    el.addEventListener('focusout', function (e) {
      if (open && e.relatedTarget && e.relatedTarget !== button && !el.contains(e.relatedTarget)) close(false);
    });
    var offs = [PC.lightDismiss(el, shut, { inside: button, eat: true })];
    PC.panels.add(shut);
    offs.push(
      PC.onLang(function () {
        names();
        if (open) draw();
      })
    );
    offs.push(PC.keys.onChange(names));
    function again() {
      if (open) place();
    }
    function scrolled(e) {
      if (e.target !== el) again();
    }
    addEventListener('resize', again);
    document.addEventListener('scroll', scrolled, { passive: true, capture: true });
    names();

    var M = {
      el: el,
      button: button,
      add: function (it) {
        M.remove(it.id);
        items.push(Object.assign({ group: 0, order: 0 }, it));
        items.sort((a, b) => a.group - b.group || a.order - b.order);
        if (open) draw();
        return M;
      },
      remove: function (id) {
        items = items.filter((x) => x.id !== id);
        if (open) draw();
        return M;
      },
      items: function () {
        return items.slice();
      },
      refresh: function () {
        names();
        if (open) draw();
        return M;
      },
      open: function (which) {
        show(which);
        return M;
      },
      close: function () {
        close(el.contains(document.activeElement));
        return M;
      },
      isOpen: function () {
        return open;
      },
      // for a button that goes away (a panel drawn anew)
      destroy: function () {
        close(false);
        PC.panels.remove(shut);
        offs.forEach((off) => typeof off === 'function' && off());
        removeEventListener('resize', again);
        document.removeEventListener('scroll', scrolled, { capture: true });
        el.remove();
      },
    };
    (o.items || []).forEach(M.add);
    return M;
  };
})(window.PageCore);
