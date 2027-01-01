// api.js - the panel's calls

var api = {
  open: function (how) {
    setState(how === 'peek' ? 'peek' : 'kept', true);
    return api;
  },
  close: function () {
    setState('');
    return api;
  },
  toggleKeep: function () {
    toggleKeep();
    return api;
  },
  togglePeek: function () {
    togglePeek(false);
    return api;
  },
  toggle: function () {
    toggleOpen(false);
    return api;
  },
  fit: function () {
    fit();
    return api;
  },
  state: function () {
    return state;
  },
  view: function () {
    return view;
  },
  refresh: function () {
    if (state && view === 'toc') render();
    return api;
  },
  marks: function () {
    mark(true);
    return api;
  },
  current: currentId,
  addView: addView,
  show: show,
  add: function (g) {
    extra = extra.filter(function (x) {
      return x.id !== g.id;
    });
    g.module = true;
    extra.push(g);
    if (state && view === 'toc') render();
    return api;
  },
  remove: function (id) {
    extra = extra.filter(function (x) {
      return x.id !== id;
    });
    if (state && view === 'toc') render();
    return api;
  },
  collapseAll: function (close) {
    if (!state || view !== 'toc') return api;
    foldable().forEach(function (x) {
      fold(x.id, close !== false);
    });
    allLabel();
    return api;
  },
  tree: function () {
    build_tree();
    return tree;
  },
  element: function () {
    build();
    return el;
  },
  lang: lang,
  text: mt,
  relabel: relabel,
  buttons: function (b) {
    cfg.button = b;
    wireButtons();
    return api;
  },
};
