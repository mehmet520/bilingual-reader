// record.js - what the reader made, kept in the browser

// record(key, o): one JSON value of the reader's (notes, answers, cards)
// in the browser's storage, safe with two open pages, a full storage and a value that cannot be read. o:
//   value() -> what to store now (null: nothing, the key goes)
//   merge(theirs, was, live) takes in what another open page has stored since; was: the value this page last read or wrote (null: none; after
//     a save that failed still the one before); live: it came while the reader may be writing here; return false to hold it back, the next
//     save() gives it again
//   clear(was) the key is gone since (Clear This File's Browser Data… in another open page): empty memory, but for what was changed since was
//   valid(v) -> false for a value of another shape (default: any)
//   mend(v, lost) takes out of v (it may change it) the members that are broken, calls lost() for each and returns v: the sound ones are used and
//     the text as it was is kept aside, so that one broken note never stops the page nor takes the others with it. Every value read goes through it
//   changed(why) draw again, 'merged' or 'cleared'; failed() the storage is
//     full or blocked, told once until a save works again; unreadable(v) the stored text could not be read, or not all of it (v: what could, else null),
//     and stands at <key>.unreadable: told once for a text
//   store: {get, set, remove} instead of localStorage (without remove a value goes as '', and '' counts as none)
//   page: true: the key belongs to this page alone: Clear This File's Browser Data… removes it and its .unreadable copy
// keys() -> the key and the names its copies may have, for a store with a prefix (PageCore.pageKeys wants the names in localStorage). load() -> the stored value or null. save() -> true, or false when nothing was written: the storage is read again first and another page's
// change taken in, a value that cannot be read is copied to <key>.unreadable before anything is written over it (no room for the copy:
// nothing is written), a failed write leaves the stored value as it was
// Two pages that write in the same moment: each has its own view of the storage, which learns of the other's write a little later (a slow machine: seconds), so
// the read before a write can miss it and the last write replaces the other one. The page that wrote last still gets the event of the write it replaced
// (its old and new text): that change is laid on this page's value and both are stored
function record(key, o) {
  var S = o.store || {
    get: function (k) {
      try {
        return localStorage.getItem(k);
      } catch (e) {
        return null;
      }
    },
    set: function (k, v) {
      try {
        localStorage.setItem(k, v);
      } catch (e) {}
    },
    remove: function (k) {
      try {
        localStorage.removeItem(k);
      } catch (e) {}
    },
  };
  var raw = null,
    stuck = null,
    bad = false,
    hurt = false,
    told = null,
    seen = [],
    late = null,
    lateT = 0; // seen: the last texts read or written; late: {was, now} a write this page replaced without knowing it; raw: the text this page last read or wrote; stuck: an unreadable text without a copy yet
  var get = function (k) {
    var v = S.get(k);
    return v == null || v === '' ? null : v;
  };
  var put = function (k, t) {
    if (t != null) S.set(k, t);
    else if (S.remove) S.remove(k);
    else S.set(k, '');
    return get(k) === t;
  }; // read back: a store need not say that it failed
  var copies = function () {
    var out = [];
    for (var i = 1; i < 10; i++) out.push(key + '.unreadable' + (i > 1 ? i : ''));
    return out;
  };
  function parse(t) {
    // -> the value, undefined: none could be read; hurt: a part of it was broken
    hurt = false;
    try {
      var v = JSON.parse(t);
      if (v === null) return v;
      if (o.valid && !o.valid(v)) return undefined;
      return o.mend
        ? o.mend(v, function () {
            hurt = true;
          })
        : v;
    } catch (e) {
      return undefined;
    }
  }
  function know(t) {
    raw = t;
    if (t !== null && seen[seen.length - 1] !== t) {
      seen.push(t);
      if (seen.length > 8) seen.shift();
    }
  }
  function aside(t) {
    for (var i = 0, ks = copies(); i < ks.length; i++) {
      var was = get(ks[i]);
      if (was === t) return true;
      if (was === null) return put(ks[i], t);
    }
    return false;
  }
  function unread(t, v) {
    stuck = aside(t) ? null : t;
    if (t === told) return;
    told = t;
    if (o.unreadable)
      try {
        o.unreadable(v === undefined ? null : v);
      } catch (e) {
        console.error(e);
      }
  }
  function fail() {
    if (!bad) {
      bad = true;
      if (o.failed) o.failed();
    }
    return false;
  }
  function take(now, live) {
    // -> 'merged', 'cleared' or '' (nothing to take)
    var was = raw === null ? null : parse(raw);
    if (was === undefined) was = null;
    if (now === null) {
      raw = null;
      stuck = null;
      late = null;
      if (o.clear) o.clear(was);
      return 'cleared';
    }
    var v = parse(now);
    if (v === undefined) {
      unread(now);
      know(now);
      return '';
    }
    if (hurt) unread(now, v);
    if (v !== null && o.merge && o.merge(v, was, !!live) === false) return 'merged';
    know(now);
    return 'merged';
  }
  // a storage event while the storage holds this page's own text: the write it tells of was known (taken in before this page wrote), or this page replaced it unseen
  function replaced(e) {
    if (!e || !e.key || !e.newValue || raw === null || e.key.slice(-key.length) !== key) return;
    var at = null;
    try {
      at = localStorage.getItem(e.key);
    } catch (x) {}
    if (at !== raw) return; // another key with the same ending
    if (seen.indexOf(e.newValue) >= 0) {
      late = null;
      return;
    } // known; what came before it is in it
    late = { was: late ? late.was : e.oldValue, now: e.newValue };
    clearTimeout(lateT);
    lateT = setTimeout(function () {
      if (lay(true)) save();
    }, 60);
  }
  function lay(live) {
    // the replaced change onto this page's value -> true when it was laid on
    if (!late || !o.merge) return false;
    var was = late.was ? parse(late.was) : null,
      v = parse(late.now);
    if (v == null) {
      late = null;
      return false;
    }
    if (o.merge(v, was === undefined ? null : was, !!live) === false) return false; // held back: the next save() takes it
    late = null;
    if (o.changed)
      setTimeout(function () {
        o.changed('merged');
      }, 0);
    return true;
  }
  function load() {
    know(get(key));
    late = null;
    stuck = null;
    if (raw === null) return null;
    var v = parse(raw);
    if (v === undefined) {
      unread(raw);
      return null;
    }
    if (hurt) unread(raw, v);
    return v;
  }
  // the other tabs hear of it where no event tells them, with the value itself: one that wrote in the same moment lays it onto its own
  function tell(was, t) {
    if (!TELL || was === t) return;
    var full = null;
    try {
      for (var i = 0; i < localStorage.length && !full; i++) {
        var k = localStorage.key(i);
        if (k.slice(-key.length) === key && localStorage.getItem(k) === t) full = k;
      }
    } catch (e) {}
    // not a long one: the words must not fill the storage while the reader types
    stored(full && t && t.length + (was || '').length < 40000 ? { key: full, oldValue: was, newValue: t } : null);
  }
  function save() {
    lay(false);
    var now = get(key),
      why = now === raw ? '' : take(now, false);
    if (stuck !== null) {
      if (!aside(stuck)) return fail();
      stuck = null;
    }
    var v = o.value(),
      t = v == null ? null : JSON.stringify(v);
    if (!put(key, t)) return fail();
    tell(raw, t);
    know(t);
    bad = false;
    if (why && o.changed)
      setTimeout(function () {
        o.changed(why);
      }, 0);
    return true;
  }
  onStored(function (e, told) {
    // the event's key is not asked: a store may put a prefix before it
    var now = get(key);
    if (now === raw) {
      replaced(e || told);
      return;
    }
    var why = take(now, true);
    if (why && o.changed) o.changed(why);
  });
  onClear(function () {
    if (get(key) === null) {
      raw = null;
      stuck = null;
      late = null;
    }
  }); // this page's own Clear…: the module empties its memory itself
  if (o.page)
    pageKeys.add(function () {
      return [key].concat(copies());
    });
  return {
    key: key,
    load: load,
    save: save,
    keys: function () {
      return [key].concat(copies());
    },
  };
}
