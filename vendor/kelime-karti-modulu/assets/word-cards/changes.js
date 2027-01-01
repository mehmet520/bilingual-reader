// changes.js - add, remove, bring back, empty; who hears of it; Clear This File's Browser Data…

var same = function (a, w, lang) {
  return a.w.toLowerCase() === String(w).toLowerCase() && (a.lang || '') === (lang || '');
};
wc.has = function (w, lang) {
  return items.some(function (a) {
    return same(a, w, lang);
  });
};
var lists = []; // the drawn Word Cards lists: drawn again on every change
wc.save = function () {
  rec.save();
  changed(true);
  return wc;
};
// own: the reader changed the list here; else it came from another open copy, the page's document or Clear
function changed(own) {
  if (cfg.onChange) cfg.onChange(items, { own: !!own });
  live();
  lists.forEach(function (l) {
    draw(l);
  });
}
// a list taken out of the page (a view of the Contents panel closed) is not drawn again, and its width is not watched any more
function live() {
  lists = lists.filter(function (l) {
    if (l.el.isConnected) return true;
    if (l.ro) l.ro.disconnect();
    return false;
  });
}
function notKept() {
  if (!PC.notify || (bad && bad.el && bad.el.isConnected)) return;
  bad = PC.notify(
    T(
      'The Word Cards could not be kept in this browser (its storage is full or blocked). They stay until this page is closed: copy them first.'
    ),
    { stay: true, action: { label: T('Copy for an AI'), run: copyAll } }
  );
}
// Clear This File's Browser Data… (the page core's 'clear' event): the picked words of this page go from memory too
if (PC && PC.pageKeys) {
  PC.pageKeys.add(key);
  if (old) PC.pageKeys.add(old);
} // removed by Clear This File's Browser Data… with the page's own keys
if (PC && PC.onClear)
  PC.onClear(function (info) {
    if (info.keys && info.keys.indexOf(key) < 0) return;
    items.length = 0;
    changed();
  });
// Clear This File's Browser Data… names the picked words with their number (the settings module's pageData; cfg.settings)
if (cfg.settings && cfg.settings.pageData)
  cfg.settings.pageData({
    keys: function () {
      return items.length ? [key] : [];
    },
    label: function () {
      return T(items.length === 1 ? '1 word picked for Word Cards' : '{n} words picked for Word Cards', {
        n: items.length,
      });
    },
  });
// an item: {w: the word as it stands, lang, s: its sentence, t: the sentence's translation, tl: its language, l: dictionary
// form, m: the meaning the page has, k: "term" for a term, x: the page's example}; false when it is already there
wc.add = function (it) {
  if (!it || !it.w || wc.has(it.w, it.lang)) return false;
  items.push(it);
  wc.save();
  return true;
};
wc.remove = function (i) {
  items.splice(i, 1);
  return wc.save();
};
// an item back at its place (the Undo of Remove)
wc.restore = function (it, i) {
  if (!it || wc.has(it.w, it.lang)) return wc;
  items.splice(Math.min(Math.max(0, i), items.length), 0, it);
  return wc.save();
};
wc.clear = function () {
  items.length = 0;
  return wc.save();
};
