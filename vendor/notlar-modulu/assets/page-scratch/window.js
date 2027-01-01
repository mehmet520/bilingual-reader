// window.js - the window drawn, its place

function host() {
  return view && view.isConnected ? view : panel;
}
function render(keepEd) {
  // keepEd: the text being written stays as it is (the caret too); only the tabs and the place line change
  var h = host();
  if (!h || (h === panel && panel.hidden)) return;
  // the tabs (APG Tabs: only tabs in the tablist, one in the Tab order, ← → Home End go through them) and + beside them; drawn again only
  // when the notes or their names changed (a double-click on a tab then reaches the same tab), never while a name is being edited
  var tabs = h.querySelector('.psc-tabs'),
    acts = h.querySelector('.psc-tabacts'),
    edId = (h.querySelector('.psc-ed') || {}).id || '';
  var sig =
    st.notes
      .map(function (n) {
        return n.id + ':' + n.name;
      })
      .join('|') +
    '|' +
    lang();
  if (tabs._sig !== sig && !tabs.querySelector('.psc-tabin')) {
    tabs.innerHTML = '';
    tabs._sig = sig;
    st.notes.forEach(function (n) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'psc-tab pc-hit';
      b.setAttribute('role', 'tab');
      b.textContent = n.name;
      if (edId) b.setAttribute('aria-controls', edId);
      b.title = mt('Shows this note; double-click or {k} renames it', { k: PC.MAC ? '↩' : 'Enter' });
      b.dataset.id = n.id;
      tabs.appendChild(b);
    });
  }
  tabs.querySelectorAll('.psc-tab').forEach(function (b) {
    var on = +b.dataset.id === st.cur;
    b.setAttribute('aria-selected', String(on));
    b.tabIndex = on ? 0 : -1;
  });
  if (!acts.children.length) {
    var x = document.createElement('button');
    x.type = 'button';
    x.className = 'psc-b pc-hit psc-add';
    x.textContent = '+';
    x.setAttribute('aria-label', mt('New Note'));
    x.title = mt('Adds another Scratchpad note');
    acts.appendChild(x);
  }
  ed = h.querySelector('.psc-ed');
  if (!keepEd) ed.innerHTML = toHtml(cur().md, mt('Done'));
  empty();
  place();
  pressed();
}
// the place line alone, also when the folder's state changes by itself (paused, resumed, left): the text being written stays as it is; a button of the line that had the focus hands it on
function place() {
  var h = host(),
    w = h && h.querySelector('.psc-where');
  if (!w || (h === panel && panel.hidden)) return;
  var t = where();
  if (w._t === t) return;
  var had = w.contains(document.activeElement) && (document.activeElement.dataset.file || ' ');
  w.innerHTML = t;
  w._t = t;
  if (had) (w.querySelector('[data-file="' + had + '"]') || h.querySelector('.psc-ed')).focus({ preventScroll: true }); // its button is gone: back to the text
}
function empty() {
  if (ed) ed.classList.toggle('psc-empty', !ed.textContent.trim() && !ed.querySelector('li'));
} // the placeholder line (Claude L10)
// B, I, S: pressed while the marked text has them (APG Toolbar; Gemini 18)
function pressed() {
  var h = host();
  if (!h) return;
  ['bold', 'italic', 'strikeThrough'].forEach(function (f) {
    var b = h.querySelector('.psc-f[data-f="' + f + '"]');
    if (!b) return;
    var on = false;
    try {
      on = !!(ed && ed.contains(document.activeElement === ed ? ed : null) && document.queryCommandState(f));
    } catch (e) {}
    b.setAttribute('aria-pressed', String(on));
  });
}
document.addEventListener('selectionchange', function () {
  if (ed && document.activeElement === ed) pressed();
});
function ensure() {
  if (panel) return panel;
  panel = document.createElement('div');
  panel.className = 'psc-panel';
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('data-notes-skip', '');
  panel.hidden = true;
  panel.innerHTML = html();
  panel.setAttribute('aria-labelledby', uid + '-h'); // its heading names it (WCAG 4.1.2; Claude M6)
  document.body.appendChild(panel);
  wire(panel);
  // moving and resizing (the core's dragBox): delegated to the panel, so they still work after its content is written again (a new
  // display language; Gemini 7)
  var mv = {
    el: panel,
    minW: 280,
    minH: 240,
    move: function (b) {
      st.box = b;
      fit();
    },
    end: function () {
      save();
    },
  };
  panel.addEventListener('pointerdown', function (e) {
    var z = e.target.closest('.psc-rz');
    if (z) {
      PC.dragBox(e, z.dataset.e, z, mv);
      return;
    }
    var bar = e.target.closest('.psc-bar');
    if (bar && !e.target.closest('button')) PC.dragBox(e, 'move', bar, mv);
  });
  panel.addEventListener('dblclick', function (e) {
    if (e.target.closest('.psc-bar') && !e.target.closest('button')) {
      st.box = null;
      fit();
      save();
    }
  });
  panel.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      close();
    }
  });
  PC.panels.add(function () {
    if (panel && !panel.hidden) close(true);
  });
  return panel;
}
function fit() {
  var b = st.box;
  if (!panel) return;
  if (!b) {
    panel.style.left = panel.style.top = panel.style.width = panel.style.height = '';
    return;
  }
  var W = document.documentElement.clientWidth,
    H = innerHeight;
  b.w = Math.max(280, Math.min(b.w, W - 8));
  b.h = Math.max(240, Math.min(b.h, H - 8));
  b.x = Math.max(4, Math.min(b.x, W - b.w - 4));
  b.y = Math.max(4, Math.min(b.y, H - b.h - 4));
  panel.style.left = b.x + 'px';
  panel.style.top = b.y + 'px';
  panel.style.width = b.w + 'px';
  panel.style.height = b.h + 'px';
  panel.style.right = panel.style.bottom = 'auto';
}
