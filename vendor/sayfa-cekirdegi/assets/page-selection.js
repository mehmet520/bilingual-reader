// page-selection.js - PageCore.selection: the row of buttons beside the marked text (→ Sticky Note, ✦ Ask AI, ⚑, 🔊), one row for all modules: each adds its button, in
// a fixed order, and none needs another one to be there. The row comes when the mouse button has been let go (350 ms; touch: 600 ms, the selection rests), above or
// below the marked text and never under the pointer (28 px away); a button acts only on a press that starts and ends on it, so the press that made the selection
// sets nothing off. A word marked by a double-click gets no row: the word's own box may open there. Esc, a press elsewhere and the end of the selection take it away.
// Nothing listens and nothing stands on the page before the first button is added. Look: page-selection.css.
(function (PC) {
  'use strict';
  if (!PC || PC.selection) return; // a second copy of the core on the page: the first stays
  const AWAY = 28; // px between the row and the pointer
  const GAP = 10; // px between the row and the marked text
  const EDGE = 8; // px to the window's sides
  const NOWHERE = { x: -1e4, y: -1e4, at: 0 };
  const FIELDS = 'textarea, input, select, button, [contenteditable="true"]';
  let ITEMS = [];
  let scope = 'main';
  let row = null;
  let timer = 0;
  let down = false; // a press that is not over yet
  let word = false; // marked by a double-click
  let pointer = NOWHERE;
  let lastType = '';
  let armed = null; // the button a press began on

  const text = (x) =>
    PC.fill(typeof x === 'function' ? x(PC.lang()) : x && typeof x === 'object' ? x[PC.lang()] || x.en : x || '');
  const scopeEl = () => (typeof scope === 'string' ? document.querySelector(scope) : scope) || document.body;

  // what the reader has marked in the text: {range, element, text}, or null. text is read when it is asked for
  function marked() {
    const s = getSelection();
    if (!s || s.isCollapsed || !s.rangeCount || !String(s).trim()) return null;
    const range = s.getRangeAt(0).cloneRange();
    const n = range.startContainer;
    const element = n.nodeType === 1 ? n : n.parentElement;
    if (!element || !scopeEl().contains(element) || element.closest(FIELDS)) return null;
    return {
      range,
      element,
      get text() {
        return PC.readText(range, { flat: true });
      },
    };
  }

  function hide() {
    clearTimeout(timer);
    armed = null;
    if (row && !row.hidden) {
      row.hidden = true;
      row.textContent = '';
    }
  }
  function soon(ms) {
    clearTimeout(timer);
    timer = setTimeout(show, ms);
  }

  function button(item, now) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'pc-sel-b pc-hit';
    b.dataset.id = item.id;
    if (item.from) b.dataset.from = item.from;
    b.textContent = (item.icon ? item.icon + ' ' : '') + text(item.label);
    if (item.title) b.title = text(item.title);
    const act = () => {
      hide();
      item.run(now);
    };
    b.addEventListener('pointerdown', (e) => {
      e.preventDefault(); // the text stays marked
      armed = b;
    });
    b.addEventListener('pointerup', (e) => {
      e.preventDefault();
      if (armed === b) act();
      armed = null;
    });
    b.addEventListener('pointerleave', () => {
      armed = null;
    });
    // Enter and Space: a click no pointer made
    b.addEventListener('click', (e) => {
      if (e.detail === 0) act();
    });
    return b;
  }

  function show() {
    const now = !down && !word && !PC.modalOpen() && marked();
    const items = now ? ITEMS.filter((x) => !x.show || x.show(now)) : [];
    if (!items.length) return hide();
    if (!row) {
      row = document.createElement('div');
      row.className = 'pc-sel pc-hits';
      row.setAttribute('role', 'toolbar');
      row.addEventListener('focusout', (e) => {
        if (!row.contains(e.relatedTarget) && !marked()) hide();
      });
      document.body.appendChild(row);
    }
    row.setAttribute('aria-label', PC.T(PC.TEXT, 'Marked text'));
    row.lang = PC.lang();
    row.replaceChildren(...items.map((x) => button(x, now)));
    row.hidden = false;
    place(now.range);
  }

  // over the marked text when the reader ended at its lower part, else under it; on the other side without room; aside or further off when the pointer is there
  function place(range) {
    const lines = [...range.getClientRects()].filter((r) => r.width > 1);
    const all = range.getBoundingClientRect();
    const first = lines[0] || all;
    const last = lines[lines.length - 1] || all;
    const top = PC.places.barBottom() + 4;
    const end = innerHeight - 4;
    const wide = document.documentElement.clientWidth;
    const w = row.offsetWidth;
    const h = row.offsetHeight;
    const over = first.top - h - GAP;
    const under = last.bottom + GAP;
    let above = pointer === NOWHERE || pointer.y >= (all.top + all.bottom) / 2;
    if (above ? over < top : under + h > end) above = above ? false : over >= top;
    let y = above ? over : under;
    let x = Math.max(EDGE, Math.min(all.left + all.width / 2 - w / 2, wide - w - EDGE));
    const near = () =>
      pointer.x > x - AWAY && pointer.x < x + w + AWAY && pointer.y > y - AWAY && pointer.y < y + h + AWAY;
    if (near()) {
      const other = above ? under : over;
      if (other >= top && other + h <= end) y = other;
    }
    if (near())
      x = Math.max(EDGE, Math.min(pointer.x > x + w / 2 ? pointer.x - w - AWAY : pointer.x + AWAY, wide - w - EDGE));
    if (near()) y = pointer.y > y + h / 2 ? pointer.y - h - AWAY : pointer.y + AWAY;
    row.style.left = x + scrollX + 'px';
    row.style.top = y + scrollY + 'px';
  }

  const onRow = (e) => !!row && row.contains(e.target);
  // Safari takes the marks off the text when a button gets the focus: the row stays while the keyboard is in it, its buttons know what was marked
  const inRow = () => !!row && row.contains(document.activeElement);
  function listen() {
    addEventListener(
      'pointerdown',
      (e) => {
        lastType = e.pointerType;
        if (onRow(e)) return;
        down = true;
        word = false;
        hide();
      },
      true
    );
    addEventListener(
      'pointerup',
      (e) => {
        if (onRow(e)) return;
        down = false;
        pointer = { x: e.clientX, y: e.clientY, at: Date.now() };
        // drawn on over more words, or a triple-click, it is a selection like any other
        if (word && /\S\s+\S/.test(String(getSelection()))) word = false;
        if (!word) soon(e.pointerType === 'touch' ? 600 : 350);
      },
      true
    );
    addEventListener(
      'pointercancel',
      () => {
        down = false;
      },
      true
    );
    // a pointer event does not count clicks, a mouse event does
    addEventListener(
      'mousedown',
      (e) => {
        if (e.detail === 2 && !onRow(e)) word = true;
      },
      true
    );
    addEventListener('keyup', (e) => {
      if (!e.shiftKey || !/^(Arrow|Home|End|Page)/.test(e.key)) return;
      word = false;
      pointer = NOWHERE;
      soon(500);
    });
    addEventListener('keydown', (e) => {
      if (e.key === 'Escape') hide();
    });
    document.addEventListener('selectionchange', () => {
      if (down || inRow()) return;
      const s = getSelection();
      if (!s || s.isCollapsed) hide();
      // a phone's own handles move the selection without a press the page hears of
      else if (!word && lastType !== 'mouse' && (!row || row.hidden) && Date.now() - pointer.at > 900) soon(600);
    });
    addEventListener(
      'scroll',
      () => {
        if (row && !row.hidden && !down && !inRow()) soon(150);
      },
      { passive: true }
    );
    PC.onLang(() => {
      if (row && !row.hidden) show();
    });
  }

  let heard = false;
  PC.selection = {
    // {id, order, icon, label, title, run(marked), show(marked)} -> off. Texts: {en, tr, de}, a function of the language or a string; the same id again replaces the
    // button; show: false leaves it out for this marked text
    add(item) {
      if (!heard) listen();
      heard = true;
      ITEMS = ITEMS.filter((x) => x.id !== item.id).concat(item);
      ITEMS.sort((a, b) => (a.order || 0) - (b.order || 0));
      return () => {
        ITEMS = ITEMS.filter((x) => x !== item);
      };
    },
    // where a marked text counts (default main)
    scope(x) {
      scope = x;
    },
    marked,
    hide,
    items: () => ITEMS.slice(),
  };
})(window.PageCore);
