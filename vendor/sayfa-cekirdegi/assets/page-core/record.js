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
// (its old and new text): that change is laid on this page's value and both are stored. A removal is such a change as well (the last read mark taken back removes
// the key): what was removed there goes here too, what was added here in the same moment stays
// The event's old text is the one that write replaced, not always the one it was made on: when both pages write several times in the same moment, what this page had added in between
// would count as removed there. So every page says of each write on which text it was made (other-tabs.js wrote()), and the change is taken from that text on
// In Safari's engine a write is told by a word that can come late, after this page has read that write and changed it again. The text does not say so (a list returns to what it was), the time of
// the write does: what was in this page once is known and not laid on again
// A record under the page's address in its older form (page-address.js oldPath): each state of it is laid together with this one once (PageCore.former); it stays for
// a page of that version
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
    log = [],
    own = false,
    full = o.store ? null : key,
    late = null,
    lateT = 0,
    made = [],
    laid = [],
    gone = -1;
  // raw: the text this page last read or wrote (null: no key); own: it wrote it, and nothing was read since; log: [{t, mark, when, ahead, at}] those texts, the newest last (ahead:
  // read before the event of that write came; at: when, if that event is sure to come); made: {t, on, at, mine} of the last writes, here and in other pages: the text and the one it was made on (as marks, mark()), and when; laid: what was laid on since the last save; gone: when this page cleared the data; full: the key as localStorage has it, when the store puts a prefix before it; late: {was, now} a write this page replaced without knowing it; stuck: an
  // unreadable text without a copy yet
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
  function note(t, ahead, at) {
    raw = t;
    log.push({ t: t, mark: mark(t), when: Date.now(), ahead: ahead, at: at || 0 });
    if (log.length > 12) log.shift();
  }
  // nothing up to this place of the log waits for its event any more
  function met(n) {
    for (var i = 0; i <= n; i++) log[i].ahead = false;
  }
  // the other page's write was read: with its own event, or ahead of it (sure: that event is still to come)
  function read(t, e, sure) {
    var told_ = !!e && (e.newValue || null) === t;
    own = false;
    note(t, !told_, sure && !DEAF ? Date.now() : 0);
    settled();
    if (told_) met(log.length - 1);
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
  function take(now, live, e) {
    // -> 'merged', 'cleared' or '' (nothing to take)
    var was = raw === null ? null : parse(raw);
    if (was === undefined) was = null;
    if (now === null) {
      read(null, e, !live);
      stuck = null;
      late = null;
      if (o.clear) o.clear(was);
      return 'cleared';
    }
    var v = parse(now);
    if (v === undefined) {
      unread(now);
      read(now, e, !live);
      return '';
    }
    if (hurt) unread(now, v);
    if (v !== null && o.merge && o.merge(v, was, !!live) === false) return 'merged';
    read(now, e, !live);
    return 'merged';
  }
  // the event of another page's write while the storage holds what this page has: that write was known, or this page replaced it unseen. Events come in the order of the
  // writes: as long as the event of something read ahead is still to come, every other one is older than what was read. A text this page had itself is known too, unless
  // the write follows on something later: a list can return to what it was. hint: not an event, what the other page said of its write (other-tabs.js)
  function replaced(e, hint) {
    if (!e || !e.key || e.newValue === undefined || e.key.slice(-key.length) !== key) return;
    var at = null,
      was = e.oldValue || null,
      now = e.newValue || null,
      had = -1,
      since = -1;
    try {
      at = localStorage.getItem(e.key) || null;
    } catch (x) {}
    if (at !== raw || (at === null && e.key !== full)) return; // another key with the same ending
    if (hint && e.at && (e.at <= gone || inside(mark(now), e.at))) return;
    for (var i = 0; i < log.length; i++) {
      if (log[i].ahead && log[i].t === now) {
        met(i);
        late = null; // what came before it is in it
        return;
      }
      if (log[i].t === now) had = i;
      if (log[i].t === was) since = i;
    }
    if (
      log.some(function (x) {
        return x.ahead && x.at && Date.now() - x.at < 10000;
      })
    )
      return;
    if (was === now || (!own && !hint)) return;
    if (late && late.now === was) {
      // one more write after an unseen one: both are one change, or none when it went back
      if (late.was === now) {
        late = null;
        return;
      }
    } else if (now === raw || had > since) return;
    if (since >= 0) met(since);
    late = { was: late ? late.was : was, now: now, at: when(now, e) };
    clearTimeout(lateT);
    lateT = setTimeout(function () {
      if (lay(true)) save();
    }, 60);
  }
  // the text another page's text `t` was made on, as far as this page had it: back over the writes that page made in a row. undefined: not told
  function base(t) {
    var h = mark(t);
    for (var n = made.length - 1; n >= 0; n--) {
      if (made[n].mine || made[n].t !== h) continue;
      h = made[n].on;
      for (var i = log.length - 1; i >= 0; i--) if (log[i].mark === h) return log[i].t;
    }
  }
  function wasMade(t, on, at, mine) {
    made.push({ t: t, on: on, at: at, mine: mine });
    if (made.length > 48) made.shift();
  }
  // was the write of the text `t` (a mark) at the time `at` ever in what this page read or wrote? Back from each of those texts over what it was made on
  function inside(t, at) {
    var todo = log.map(function (x) {
        return { t: x.mark, at: x.when };
      }),
      seen = [];
    for (var i = 0; i < todo.length; i++) {
      if (todo[i].t === t && at <= todo[i].at) return true;
      made.forEach(function (x) {
        if (x.t !== todo[i].t || x.at > todo[i].at || seen.indexOf(x) >= 0) return;
        seen.push(x);
        todo.push({ t: x.on, at: x.at });
      });
    }
    return false;
  }
  // when another page wrote `t`; Infinity: not told, nothing can be said of it
  function when(t, e) {
    if (e.at) return e.at;
    var h = mark(t);
    for (var n = made.length - 1; n >= 0; n--) if (!made[n].mine && made[n].t === h) return made[n].at;
    return Infinity;
  }
  // a write waits to be laid on, and what was read since was made from it: it is in there
  function settled() {
    if (late && inside(mark(late.now), late.at)) late = null;
  }
  function lay(live) {
    // the replaced change onto this page's value -> true when it was laid on
    if (!late) return false;
    var on = base(late.now);
    if (on !== undefined) late.was = on;
    var why = 'merged',
      was = late.was ? parse(late.was) : null;
    if (was === undefined) was = null;
    if (late.now === null) {
      late = null;
      if (was === null || !o.clear) return false;
      o.clear(was);
      why = 'cleared';
    } else {
      if (!o.merge) return false;
      var v = parse(late.now);
      if (v == null) {
        late = null;
        return false;
      }
      if (o.merge(v, was, !!live) === false) return false; // held back: the next save() takes it
      laid.push(mark(late.now));
      late = null;
    }
    if (o.changed)
      setTimeout(function () {
        o.changed(why);
      }, 0);
    return true;
  }
  function load() {
    read(get(key), null, false);
    late = null;
    stuck = null;
    setTimeout(former, 0); // what is loaded here stands in the caller's memory by then
    if (raw === null) return null;
    var v = parse(raw);
    if (v === undefined) {
      unread(raw);
      return null;
    }
    if (hurt) unread(raw, v);
    return v;
  }
  // the same record under the page's address in its older form
  function former() {
    var raw1 = o.page === true ? oldPath() : '',
      at = '@' + pagePath(),
      i = key.indexOf(at);
    if (!raw1 || i < 0 || !/^(?:[.?]|$)/.test(key.slice(i + at.length))) return;
    var f = window.PageCore.former(key.slice(0, i) + '@' + raw1 + key.slice(i + at.length), {
      by: key,
      page: true,
      store: o.store,
    });
    var v = f && o.merge ? parse(f.text) : null;
    if (v == null || o.merge(v, null, false) === false) return; // held back: at the next opening
    if (save()) f.took();
    if (o.changed) o.changed('merged');
  }
  // the key of `t` in localStorage, for a store with a prefix
  function where(t) {
    try {
      for (var i = 0; i < localStorage.length && !full; i++) {
        var k = localStorage.key(i);
        if (k.slice(-key.length) === key && localStorage.getItem(k) === t) full = k;
      }
    } catch (e) {}
    return full;
  }
  // the other tabs hear on which text it was made. Where no event tells them of the write, they get the value itself too: one that wrote in the same moment lays it onto its own.
  // t: null: the key is gone
  function tell(was, t) {
    if (was === t) return;
    var d = full ? { key: full, text: mark(t), on: mark(was), at: Date.now() } : null;
    // not a long one: the words must not fill the storage while the reader types
    if (d && TELL && (t || '').length + (was || '').length < 40000) {
      d.oldValue = was;
      d.newValue = t;
    }
    wrote(d);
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
    if (!full && raw !== null) where(raw); // before it goes
    // what stands there already is not written again: it would replace what another page writes in this moment
    if (t !== now && !put(key, t)) return fail();
    if (!full && t !== null) where(t);
    tell(raw, t);
    if (t !== raw) laid.push(mark(raw));
    laid.forEach(function (x) {
      wasMade(mark(t), x, Date.now(), true);
    });
    laid = [];
    if (t !== raw) {
      own = true;
      note(t, false);
    }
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
      replaced(e || told, !e);
      return;
    }
    var why = take(now, true, e || told);
    if (why && o.changed) o.changed(why);
  });
  onWrote(function (d) {
    if (!d.text || !d.key || d.key.slice(-key.length) !== key) return;
    wasMade(d.text, d.on, d.at || 0, false);
    settled();
  });
  onClear(function () {
    if (get(key) === null) {
      gone = Date.now();
      if (raw !== null) {
        tell(raw, null);
        wasMade(mark(null), mark(raw), gone, true);
      }
      laid = [];
      raw = null;
      own = false; // what another page wrote in the same moment does not come back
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
