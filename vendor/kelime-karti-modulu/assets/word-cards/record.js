// record.js - the picked words in the browser: a record of the page core, safe with two open pages; a damaged one, one of an older version

// a stored list without its broken words (null, no word): the sound ones stay, a field that is no text goes
var mend = function (a, lost) {
  return a.filter(function (x) {
    if (!x || typeof x.w !== 'string' || !x.w.trim()) {
      lost();
      return false;
    }
    ['lang', 's', 't', 'tl', 'l', 'm', 'k', 'x'].forEach(function (f) {
      if (x[f] != null && typeof x[f] !== 'string') {
        lost();
        delete x[f];
      }
    });
    return true;
  });
};
var good = function (a) {
    return Array.isArray(a) ? mend(a, function () {}) : [];
  },
  idOf = function (a) {
    return a.w.toLowerCase() + '|' + (a.lang || '');
  };
var items = [],
  wc = { items: items },
  bad = null;
var setItems = function (a) {
  items.length = 0;
  a.forEach(function (x) {
    items.push(x);
  });
};
// the list as a record of the page core: read again before every write. Another open copy of this page may have changed it: a word only here is new and
// stays, one only there is taken over, one taken off on either side goes
function merge(theirs, was) {
  var W = new Set(good(was).map(idOf)),
    M = new Set(items.map(idOf)),
    A = good(theirs),
    T = new Set(A.map(idOf));
  setItems(
    A.filter(function (x) {
      return M.has(idOf(x)) || !W.has(idOf(x));
    }).concat(
      items.filter(function (x) {
        return !W.has(idOf(x)) && !T.has(idOf(x));
      })
    )
  );
}
var rec =
  PC && PC.record
    ? PC.record(key, {
        store: cfg.store,
        page: true,
        valid: Array.isArray,
        mend: mend,
        value: function () {
          return items;
        },
        merge: merge,
        clear: function (was) {
          merge([], was);
        },
        changed: function () {
          changed();
        },
        failed: notKept,
        unreadable: function () {
          setTimeout(function () {
            if (PC.notify)
              PC.notify(T('Some Word Cards stored in this browser could not be read; they were kept aside.'), {
                stay: true,
              });
          }, 0);
        },
      })
    : {
        load: function () {
          try {
            return JSON.parse(store.get(key));
          } catch (e) {
            return null;
          }
        },
        save: function () {
          store.set(key, JSON.stringify(items));
          return true;
        },
      }; // without the page core
(function () {
  var a = rec.load();
  if (a || !old) {
    setItems(good(a));
    return;
  }
  // taken over once into the key of today; the old one stays: a page of that version in this browser goes on with it
  var f = PC.former(old, { by: key, page: true, store: cfg.store });
  if (!f) return;
  try {
    setItems(good(JSON.parse(f.text)));
  } catch (e) {}
  if (!items.length || rec.save()) f.took(); // without room for it it is read again at the next opening
})();
