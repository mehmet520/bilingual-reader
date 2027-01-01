// tab-name.js - a tab's name edited where it is

// a tab's name edited where it is (Finder, Safari's tab groups; ÖNERİ-529): double-click or Return on the tab; Return or a click
// elsewhere keeps the name, Esc keeps the old one; the focus back on the tab
function rename(tab) {
  var h = host();
  tab = tab || (h && h.querySelector('.psc-tabs [aria-selected="true"]'));
  if (!tab || tab.hidden) return;
  var n = st.notes.filter(function (x) {
    return x.id === +tab.dataset.id;
  })[0];
  if (!n) return;
  if (st.cur !== n.id) {
    st.cur = n.id;
    save();
    render();
    tab = host().querySelector('.psc-tabs [data-id="' + n.id + '"]');
    if (!tab) return;
  }
  var p = at,
    inp = document.createElement('input');
  inp.type = 'text';
  inp.className = 'psc-tabin';
  inp.value = n.name;
  inp.size = Math.max(8, n.name.length + 2);
  inp.setAttribute('aria-label', mt('Name of the note'));
  inp.autocomplete = 'off';
  inp.spellcheck = false;
  tab.hidden = true;
  tab.after(inp);
  inp.focus();
  inp.select();
  var over = false,
    end = function (keep) {
      if (over) return;
      over = true;
      var nm = inp.value.trim();
      if (keep && nm && nm !== n.name) {
        if (!n.v && n.md) n.was = hash(n.md);
        n.name = nm;
        touch(n, p);
        save(p);
      }
      var back = document.activeElement === inp || !document.activeElement || document.activeElement === document.body;
      inp.remove();
      tab.hidden = false;
      render(true);
      if (back) {
        var f = host();
        f = f && f.querySelector('.psc-tabs [data-id="' + n.id + '"]');
        if (f) f.focus();
      }
    };
  inp.addEventListener('keydown', function (e) {
    e.stopPropagation(); // the pad's Esc and the tabs' keys are not this field's
    if (e.key === 'Enter') {
      e.preventDefault();
      end(true);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      end(false);
    }
  });
  inp.addEventListener('blur', function () {
    end(true);
  });
}
