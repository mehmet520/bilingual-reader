// window.js - the note's window

// the window's keys (ÖNERİ-524, 525; established apps: Finder, Mail, Notes): in the text field keys type, ⌘ ↩ (Ctrl+Enter) or Esc is
// Done; with the focus on the window's buttons (Tab) ⌫ or Delete deletes the note (⌘ Z brings it back), Esc closes, G goes to the place,
// P puts the window on the other side, 1–6 choose the colour. Single keys go through the page core's registry, scoped to the window
// (the Single-key shortcuts switch holds them too)
var DONEK = PC.combo('mod', '↩');
// the title names the note by its number; its colour shows in the swatches (ÖNERİ-526 c)
function titleText(id) {
  return mt('Sticky Note') + ' ' + numOf(id);
}
var cur = null; // the open window's note: {id, finish(why)}
function edit(id, near) {
  var n = byId(id);
  if (!n) return;
  // another note's window open (or one shrinking after Done): its closing work is done now, at once; the browser's close event comes
  // later and is ignored (it ran the new note's handler and deleted the new, empty note: Claude H1, M2)
  if (dlg && (dlg.open || doneT) && dlg.dataset.id !== id) {
    var prev = cur,
      wasDone = !!doneT;
    if (doneT) {
      clearTimeout(doneT);
      doneT = 0;
      dlg.style.transition = '';
      dlg.style.transform = '';
      dlg.style.opacity = '';
      dlg.style.pointerEvents = '';
    }
    if (dlg.open) dlg.close(wasDone ? 'done' : 'switch');
    if (prev) prev.finish(wasDone ? 'done' : 'switch', true);
  } else if (doneT) {
    clearTimeout(doneT);
    doneT = 0;
    dlg.style.transition = '';
    dlg.style.transform = '';
    dlg.style.opacity = '';
    dlg.style.pointerEvents = '';
    if (dlg.open) dlg.close('done');
    if (cur) cur.finish('done', true);
  }
  var back = document.activeElement;
  if (!dlg) {
    dlg = document.createElement('dialog');
    dlg.className = 'pnt-dlg';
    dlg.setAttribute('aria-labelledby', DH);
    dlg.setAttribute('data-notes-skip', '');
    document.body.appendChild(dlg);
    dlg.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        if (cur) done(cur.id);
        return;
      }
      if (e.key === 'Enter' && (PC.MAC ? e.metaKey : e.ctrlKey) && cur) {
        e.preventDefault();
        done(cur.id);
      }
    });
    // a close event while the window is open again belongs to a window already finished (Claude H1)
    dlg.addEventListener('close', function () {
      if (dlg.open || !cur || cur.done) return;
      cur.finish(dlg.returnValue || '');
    });
  }
  PC.panels.closeOthers(closeWin); // one panel at a time (§10.9): Settings, Peek or Find opened later close it, its text kept (Gemini 1)
  dlg.setAttribute('lang', lang());
  dlg.dataset.id = id;
  winManual = false;
  var col = n.color || 'yellow',
    blkEl = blockOf(id),
    K = function (k) {
      return k ? ' (' + k + ')' : '';
    },
    KN = function (id) {
      return K(PC.keys.shown('noteWindow.' + id));
    };
  dlg.innerHTML =
    '<div class="pnt-in"><div class="pnt-bar" title="' +
    esc(mt('Drag to move the window')) +
    '"><h2 id="' +
    DH +
    '"><span class="pnt-dic">' +
    icon('note', col) +
    '</span> <span class="pnt-dt">' +
    esc(titleText(id)) +
    '</span></h2>' +
    '<button type="button" class="pnt-btn pc-hit pnt-side">' +
    icon('swap') +
    '</button></div>' +
    '<p class="pnt-place">' +
    esc(n.place || '') +
    (n.lost ? ' · ' + esc(mt('place not found')) : '') +
    '</p>' +
    '<blockquote class="pnt-q">' +
    esc(n.quote) +
    '</blockquote>' +
    '<label class="pnt-lab" for="' +
    DH +
    '-t">' +
    esc(mt('Your note')) +
    '</label><textarea id="' +
    DH +
    '-t" rows="5" spellcheck="true" title="' +
    esc(mt('Done: {k} or Esc; Tab goes to the buttons', { k: DONEK })) +
    '">' +
    esc(n.text) +
    '</textarea>' +
    '<p class="pnt-date">' +
    esc(dateStr(n.updated || n.created)) +
    '</p>' +
    '<div class="pnt-cols"><span class="pnt-coll" id="' +
    DH +
    '-c">' +
    esc(mt('Colour')) +
    '</span><span class="pnt-colg" role="radiogroup" aria-labelledby="' +
    DH +
    '-c">' +
    COLOR_IDS.map(function (c, i) {
      var k = COLORS[c];
      return (
        '<button type="button" role="radio" class="pnt-col pc-hit" data-c="' +
        c +
        '" aria-checked="' +
        (c === col) +
        '" tabindex="' +
        (c === col ? 0 : -1) +
        '" aria-label="' +
        esc(mt(COLOR_NAMES[c])) +
        '" title="' +
        esc(mt('Gives the note and its icon this colour') + KN('color' + (i + 1))) +
        '" style="background:' +
        k[0] +
        ';border-color:' +
        k[2] +
        '"></button>'
      );
    }).join('') +
    '</span>' +
    (n.icon
      ? '<button type="button" class="pnt-btn pc-hit pnt-reset" aria-label="' +
        esc(mt('Reset Icon Position')) +
        '" title="' +
        esc(mt('Reset Icon Position')) +
        '">' +
        icon('reset') +
        '</button>'
      : '') +
    '</div>' +
    '<div class="pnt-b"><button type="button" class="pnt-del pc-hit" aria-label="' +
    esc(mt('Delete Note')) +
    '" title="' +
    esc(mt('Delete Note') + KN('delete')) +
    '">' +
    icon('trash') +
    '</button><span class="pnt-gap"></span>' +
    (n.lost
      ? ''
      : '<button type="button" class="pnt-goto pc-hit" title="' +
        esc(mt('Goes to the place of this note') + KN('goTo')) +
        '">' +
        esc(mt('Go to Place')) +
        '</button>') +
    '<button type="button" class="pnt-done pc-hit" title="' +
    esc(mt('Keeps the note and closes the window') + K(DONEK + ', Esc')) +
    '">' +
    esc(mt('Done')) +
    '</button></div></div>' +
    ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw']
      .map(function (k) {
        return '<div class="pnt-rz pnt-rz-' + k + '" data-e="' + k + '" aria-hidden="true"></div>';
      })
      .join('');
  var ta = dlg.querySelector('textarea');
  var me = (cur = {
    id: id,
    done: false,
    pick: null,
    finish: function (why, quiet) {
      // the window's closing work, once
      if (me.done) return;
      me.done = true;
      clearTimeout(ta._t);
      if (ta.value !== textOf(n)) setText(n, ta.value);
      if (n.draft && !n.text.trim() && why !== 'delete')
        drop(id); // a new note closed empty, however it was closed (another note, N, a panel): gone
      else {
        delete n.draft;
        if (why !== 'delete') {
          save();
          drawMarks();
        }
        if (why === 'done') {
          var mg = markOf(id);
          if (mg) {
            mg.classList.add('pnt-glow');
            setTimeout(function () {
              mg.classList.remove('pnt-glow');
            }, 1100);
          }
        }
      }
      if (quiet || why === 'go' || why === 'switch' || why === 'panel') return;
      // the focus: the note's icon (the window shrank into it), else where the reader was, else the note's paragraph (Codex 46, Claude L8)
      focusEl(
        markOf(id) || (back && back.isConnected && back !== document.body && !dlg.contains(back) ? back : null) || blkEl
      );
    },
  });
  var pick = (me.pick = function (b) {
    // a note colour: chosen at once (ui-template §10.4: no OK), the icon follows; new notes start in it
    n.color = b.dataset.c === 'yellow' ? undefined : b.dataset.c;
    if (!n.color) delete n.color;
    n.updated = stamp(n);
    saveLocal();
    doc.changed();
    dlg.querySelectorAll('.pnt-col').forEach(function (x) {
      var on = x === b;
      x.setAttribute('aria-checked', String(on));
      x.tabIndex = on ? 0 : -1;
    });
    dlg.querySelector('.pnt-dic').innerHTML = icon('note', b.dataset.c);
    dlg.querySelector('.pnt-dt').textContent = titleText(id);
    store.set(COLK, b.dataset.c);
    drawMarks();
    drawLists();
  });
  dlg.querySelectorAll('.pnt-col').forEach(function (b) {
    b.addEventListener('click', function () {
      pick(b);
    });
    b.addEventListener('keydown', function (e) {
      var d = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key];
      if (!d) return;
      e.preventDefault();
      var all = Array.prototype.slice.call(dlg.querySelectorAll('.pnt-col')),
        nb = all[(all.indexOf(b) + d + all.length) % all.length];
      pick(nb);
      nb.focus();
    });
  });
  var rb = dlg.querySelector('.pnt-reset');
  if (rb)
    rb.addEventListener('click', function () {
      resetIcon(id);
      rb.remove();
      ta.focus({ preventScroll: true });
    });
  ta.addEventListener('input', function () {
    setText(n, ta.value);
    saveLocal();
    doc.changed();
    clearTimeout(ta._t);
    ta._t = setTimeout(function () {
      drawLists();
      drawMarks();
    }, 300);
  });
  var mv = {
    el: dlg,
    minW: 260,
    minH: 200,
    move: function (b, how) {
      // the core's dragBox (ÖNERİ-523)
      if (how === 'move') winManual = true;
      var L = Math.max(4 - b.w + 80, Math.min(b.x, document.documentElement.clientWidth - 80)),
        T = Math.max(0, Math.min(b.y, innerHeight - 40));
      dlg.style.left = Math.round(L) + 'px';
      dlg.style.top = Math.round(T) + 'px';
      dlg.style.width = Math.round(b.w) + 'px';
      dlg.style.height = Math.round(b.h) + 'px';
    },
    end: function (how) {
      if (how !== 'move')
        store.set(WINK, JSON.stringify({ w: Math.round(dlg.offsetWidth), h: Math.round(dlg.offsetHeight) }));
    },
  };
  dlg.querySelector('.pnt-bar').addEventListener('pointerdown', function (e) {
    if (!e.target.closest('button')) PC.dragBox(e, 'move', e.currentTarget, mv);
  });
  dlg.querySelectorAll('.pnt-rz').forEach(function (z) {
    z.addEventListener('pointerdown', function (e) {
      PC.dragBox(e, z.dataset.e, z, mv);
    });
  });
  dlg.querySelector('.pnt-side').addEventListener('click', function () {
    placeWin(id, winSide === 'margin' ? 'below' : 'margin');
    sideLabel();
  });
  dlg.querySelector('.pnt-del').addEventListener('click', function () {
    delNote(id);
  });
  var g = dlg.querySelector('.pnt-goto');
  if (g)
    g.addEventListener('click', function () {
      dlg.close('go');
      me.finish('go');
      go(id);
    });
  dlg.querySelector('.pnt-done').addEventListener('click', function () {
    done(id);
  });
  dlg.returnValue = '';
  if (!dlg.open) dlg.show();
  placeWin(id, 'auto', near);
  sideLabel();
  ta.focus({ preventScroll: true });
  ta.setSelectionRange(ta.value.length, ta.value.length);
  flash(id);
}
