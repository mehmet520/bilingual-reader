// record.js - the choice without the settings module; what a page opens with

function record() {
  var S = { main: 'string', second: 'string', layout: 'string', terms: 'boolean' };
  REC = PC.record(P + '@' + PAGE + '.languages', {
    page: true,
    store: cfg.store,
    valid: function (v) {
      return !!v && typeof v === 'object' && !Array.isArray(v);
    },
    mend: function (v, lost) {
      Object.keys(S).forEach(function (k) {
        if (k in v && typeof v[k] !== S[k]) {
          lost();
          delete v[k];
        }
      });
      return v;
    },
    value: function () {
      return kept;
    },
    merge: function () {}, // the choice made last is the one kept; a page that is open does not change under the reader
    clear: function () {
      kept = null;
    },
  });
  kept = REC.load();
}
function keep(o) {
  kept = Object.assign({}, kept, o);
  REC.save();
}
function store() {
  if (self) return;
  if (!SP) return keep({ main: state.main, second: state.second, layout: state.layout });
  self = true;
  SP.set(ROW.main, state.main);
  SP.set(ROW.two, !!state.second);
  if (state.second) SP.set(ROW.second, state.second);
  if (layouts.length > 1) SP.set(ROW.layout, state.layout);
  self = false;
}
// what the page opens with: the reader's choice, else the tool's
function opening() {
  var x = { main: known(cfg.main) ? cfg.main : languages[0], layout: firstLayout() },
    two = cfg.second !== null,
    on = true;
  if (SP) {
    x = fromRows();
    two = !!x.second;
    on = x.terms;
  } else {
    var v = kept || {};
    if (known(v.main)) x.main = v.main;
    if (v.second !== undefined) two = !!v.second;
    x.second = v.second;
    if (layouts.indexOf(v.layout) >= 0) x.layout = v.layout;
    on = v.terms !== false;
  }
  var q = cfg.address && new RegExp('[?&]' + cfg.address + '=([\\w-]+)').exec(location.search);
  if (q && known(q[1])) x.main = q[1];
  if (terms && !on) html.dataset.tlTerms = 'off';
  x.second = !two ? null : x.second !== x.main && known(x.second) ? x.second : defaultSecond(x.main);
  return x;
}
