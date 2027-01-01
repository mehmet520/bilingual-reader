// contents-view.js - the view in the Contents panel

if (CP && CP.addView) {
  CP.addView({
    id: 'scratch',
    title: function () {
      return mt('Scratchpad');
    },
    render: function (el) {
      view = el;
      el.classList.add('psc-view');
      el.setAttribute('lang', lang());
      el.innerHTML = html();
      el.querySelector('.psc-bar').remove();
      el.querySelector('.psc-ed').id = uid + '-ved';
      el.querySelectorAll('.psc-rz').forEach(function (z) {
        z.remove();
      });
      if (!el._psc) {
        el._psc = 1;
        wire(el);
      }
      render();
    },
  });
  CP.add({
    id: 'psc-scratch',
    title: function () {
      return mt('Scratchpad');
    },
    count: function () {
      return st.notes.filter(function (n) {
        return n.md.trim();
      }).length;
    },
    order: 51,
    onSelect: function () {
      if (narrow()) CP.show('scratch');
      else {
        CP.close();
        open();
      }
    },
  });
}
