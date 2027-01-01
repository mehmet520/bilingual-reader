// parts.js - the parts and the reader's choice

function saved() {
  try {
    return JSON.parse(store.get(KEY) || '{}') || {};
  } catch (e) {
    return {};
  }
}
function isOn(id) {
  var p = find(id);
  if (!p) return false;
  var s = saved();
  return id in s ? !!s[id] : p.default !== false;
}
function setOn(id, on) {
  var p = find(id);
  if (!p) return api;
  var s = saved();
  if (!!on === (p.default !== false)) delete s[id];
  else s[id] = !!on;
  if (Object.keys(s).length) store.set(KEY, JSON.stringify(s));
  else store.remove(KEY);
  return api;
}
function find(id) {
  for (var i = 0; i < parts.length; i++) if (parts[i].id === id) return parts[i];
  return null;
}
function offered(p) {
  if (!p.when) return true;
  try {
    return !!p.when();
  } catch (e) {
    return false;
  }
}
function elsOf(p) {
  var e = typeof p.elements === 'function' ? p.elements() : p.elements || p.select;
  if (!e) return [];
  if (typeof e === 'string') return Array.prototype.slice.call(document.querySelectorAll(e));
  return e.length !== undefined ? Array.prototype.slice.call(e) : [e];
}
// a part's heading goes with it: the part's own (heading option), else a heading right before the part's first element
function headingOf(p, els) {
  if (p.heading)
    return typeof p.heading === 'string'
      ? Array.prototype.slice.call(document.querySelectorAll(p.heading))
      : [].concat(p.heading);
  var f = els[0],
    h = f && f.previousElementSibling;
  return h && /^H[1-6]$/.test(h.tagName) ? [h] : [];
}
function part(p) {
  var old = find(p.id);
  if (old) parts.splice(parts.indexOf(old), 1);
  parts.push(p);
  parts.sort(function (a, b) {
    return (a.order || 0) - (b.order || 0);
  });
  if (dlg && dlg.open) fill();
  return api;
}
