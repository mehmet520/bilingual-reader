// values.js - the value of a row: read, checked, stored, told to the host

function skey(r) {
  return r.scope === 'page' ? P + '@' + PAGE + '.' + r.key : P + '.' + r.key;
}
function stores(r) {
  return r.type !== 'button' && (r.type !== 'custom' || r.store === true);
}
function opts(r) {
  var o = typeof r.options === 'function' ? r.options() : r.options;
  return o || [];
}
function decimals(r) {
  var s = String(r.step || 1),
    i = s.indexOf('.');
  return i < 0 ? 0 : s.length - i - 1;
}
function clamp(r, v) {
  v = typeof v === 'string' ? parseFloat(v.replace(',', '.')) : v;
  if (typeof v !== 'number' || !isFinite(v)) return NaN;
  var d = decimals(r);
  v = Math.round(v * Math.pow(10, d)) / Math.pow(10, d);
  return v;
}
function valid(r, v) {
  switch (r.type) {
    case 'switch':
      return typeof v === 'boolean';
    case 'select':
    case 'segmented':
      return opts(r).some(function (o) {
        return o[0] === v;
      });
    case 'number':
    case 'range':
      return typeof v === 'number' && isFinite(v) && !(r.min != null && v < r.min) && !(r.max != null && v > r.max);
    case 'colour':
      return typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);
    case 'text':
      return typeof v === 'string' && !(r.validate && r.validate(v));
    case 'theme':
      return (
        !!v &&
        typeof v === 'object' &&
        /^(light|dark|system)$/.test(v.mode) &&
        THEMES.light.indexOf(v.light) >= 0 &&
        THEMES.dark.indexOf(v.dark) >= 0
      );
    default:
      return r.valid ? !!r.valid(v) : v !== undefined;
  }
}
// a default may be a function: a value that follows another row until the reader chooses one (Arabic text at 1.3 times the text size)
function dflt(r) {
  return typeof r.default === 'function' ? r.default() : r.default;
}
// storedAs {value: name}: the name a choice has in the storage, where other pages of the tool in this browser know it by that one
function fromStore(r, s) {
  var v = JSON.parse(s);
  for (var k in r.storedAs || {}) if (r.storedAs[k] === v) return k;
  return v;
}
function toStore(r, v) {
  var as = r.storedAs || {};
  return JSON.stringify(typeof v === 'string' && Object.prototype.hasOwnProperty.call(as, v) ? as[v] : v);
}
function get(key) {
  var r = byKey[key];
  if (!r) return undefined;
  if (!stores(r)) return undefined;
  var s = store.get(skey(r));
  if (s != null) {
    var v;
    try {
      v = fromStore(r, s);
    } catch (e) {
      v = undefined;
    }
    if (valid(r, v)) return v;
  }
  return clone(dflt(r));
}
function values() {
  var o = {};
  rows.forEach(function (r) {
    if (stores(r)) o[r.key] = get(r.key);
  });
  return o;
}
// whether the last value reached the storage (full or blocked: it does not); a host's own store may answer nothing, so it is read back
var kept = true,
  keptNote = null;
function put(k, v) {
  store.set(k, v);
  return store.get(k) === v;
}
function set(key, v, src) {
  var r = byKey[key];
  if (!r || !stores(r)) return false;
  if (r.type === 'number' || r.type === 'range') {
    v = clamp(r, v);
    if (r.min != null && v < r.min) v = r.min;
    if (r.max != null && v > r.max) v = r.max;
  }
  if (r.type === 'colour' && typeof v === 'string') v = v.toLowerCase();
  if (!valid(r, v)) return false;
  var old = get(key);
  kept = true;
  if (same(v, dflt(r))) store.remove(skey(r));
  else kept = put(skey(r), toStore(r, v));
  changed(r, old, src || 'api');
  PC.stored();
  if (!kept && src !== 'migrate' && !(keptNote && keptNote.el.isConnected))
    keptNote = notify(mt('This setting could not be kept in this browser (its storage is full or blocked).'), {
      stay: true,
    });
  return kept;
}
function changed(r, old, src) {
  var v = get(r.key);
  known[r.key] = store.get(skey(r));
  if (r.type === 'theme') applyTheme();
  if (built) {
    syncRow(r);
    marks();
    rows.forEach(function (x) {
      if (x !== r && (typeof x.default === 'function' || x.display)) syncRow(x);
    });
    shown();
  }
  if (!same(old, v)) emit(r.key, v, src, old);
}
// Differentiate without color: while the tool's switch row of that name (cfg.marks, default 'marks') is on, the chosen part of a segmented control carries ✓ (settings-panel.css)
function marks() {
  var r = cfg.marks === false ? null : byKey[cfg.marks || 'marks'];
  if (el) el.classList.toggle('spm-marks', !!r && r.type === 'switch' && get(r.key) === true);
}
function emit(key, v, src, old) {
  var info = { source: src, old: old, row: byKey[key] };
  listeners.forEach(function (l) {
    if (l[0] === '*' || l[0] === key)
      try {
        l[1](v, key, info);
      } catch (e) {
        console.error(e);
      }
  });
  if (cfg.onChange)
    try {
      cfg.onChange(key, v, info);
    } catch (e) {
      console.error(e);
    }
}
function on(key, fn) {
  if (typeof key === 'function') {
    fn = key;
    key = '*';
  }
  listeners.push([key, fn]);
  return api;
}
