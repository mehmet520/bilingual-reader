// sections.js - the sections, and the one being read

function list() {
  var L = typeof cfg.sections === 'function' ? cfg.sections() : document.querySelectorAll(cfg.sections);
  var had = secs;
  secs = [].map.call(L, function (x) {
    var s = x.nodeType === 1 ? { id: x.id, el: x } : x;
    var old = had.filter((o) => o.el === s.el)[0]; // its row and links stand in the page already
    return Object.assign(old || { with: [] }, s);
  });
}
function away(s) {
  return s.el.hidden || (cfg.hidden ? !!cfg.hidden(s.el) : false);
}
function shown() {
  return secs.filter((s) => !away(s));
}
function titleOf(s) {
  if (s.title) return host(s.title);
  if (cfg.title) return host(cfg.title(s.el)) || s.id;
  var h = s.el.querySelector('h1,h2,h3');
  return h ? PC.plainText(h, { flat: true }) : s.id;
}
function byId(id) {
  return secs.filter((s) => s.id === id)[0] || null;
}
function near(d, from) {
  var i = secs.indexOf(from || cur) + d;
  while (secs[i] && away(secs[i])) i += d;
  return secs[i] || null;
}
// the section an element stands in; of a heading above sections the first one under it
function sectionOf(el) {
  var s = secs.filter((x) => x.el.contains(el))[0];
  if (s) return s;
  return secs.filter((x) => x.el.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_PRECEDING && !away(x))[0] || null;
}
// Single Page: everything but the section read is out of sight (on screen only; what is printed is the print module's)
function mark() {
  var all = [];
  secs.forEach(function (s) {
    all = all.concat(s.el, s.with);
  });
  var keep = cur ? [cur.el].concat(cur.with) : [];
  all.forEach(function (e) {
    e.classList.toggle('rv-off', single() && keep.indexOf(e) < 0);
  });
  root.classList.toggle('rv-single', single());
}
// by: how the reader came here: 'scroll', 'go' (a key, a link, the contents), 'back' (the browser's Back, a place kept), or what show() was told
function setCur(s, by) {
  var was = cur;
  if (!s || s === cur) return;
  cur = s;
  mark();
  if (single()) flowHeight(true);
  pagers();
  stepNow = -1;
  fire('section', { section: s, was: was, by: by || 'scroll' });
  if (single()) flowHeight(true); // a row of the bar the tool draws for this section
  progress();
}
