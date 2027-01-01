// setup.js - the options, what the topics share

cfg = Object.assign(
  { key: 'reading', bar: 'header', scope: 'main', sections: 'main > section[id]', view: 'scroll' },
  cfg
);
var SP = cfg.settings || null;
var mt = PC.texts(TEXT, cfg);
var page = cfg.page || PC.pagePath();
var bar = one(cfg.bar);
var scope = one(cfg.scope);
var store = cfg.store;
var hooks = {};
var REV = [];
var secs = []; // [{id, el, title, with: [elements shown with it]}]
var cur = null;
var view = '';
var pinned = false;

function host(x) {
  return mt.host(x);
}
function fire(name, info) {
  (hooks[name] || []).slice().forEach(function (f) {
    try {
      f(info);
    } catch (e) {
      console.error(e);
    }
  });
}
function single() {
  return view === 'single';
}
