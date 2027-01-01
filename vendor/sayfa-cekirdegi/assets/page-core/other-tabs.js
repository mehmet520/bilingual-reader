// other-tabs.js - what another open tab changed or says

// the other open tabs of this browser
// onStored(fn) -> off: what stands in the browser's storage may have changed without this page: fn(e) with the 'storage' event of another tab, or fn(null, told):
// look yourself (told: what record() said of its write, {key, oldValue, newValue}). Safari tells a page opened from a file (file://) nothing of another tab any
// more once that page was loaded again, neither by the event nor by a BroadcastChannel (measured in WebKit 22625, 01.01.2027). So every page looks again when the reader comes back to it; what has not changed is not drawn again
// stored(told): this page has just written something the other tabs should hear of: needed only where the event does not arrive, does nothing elsewhere
// tabs(name, hear(data)) -> {say(data), close()}: a word to the other open tabs of this browser that use the same name, as over a BroadcastChannel; where that
// is deaf, over Web Locks: every tab holds a lock of its own and is told by having it taken away; the word itself stands in the storage for a moment. hear()
// without a word: another tab has come, or only rang
// wrote({key, text, on, at}), onWrote(fn): on which text a record() of another tab made its write and when, the texts as marks (mark()); the 'storage' event does not say it
var LOOKS = [],
  lookT = 0,
  TELL = null,
  tellT = 0,
  WROTE = null,
  WRITES = [];
var DEAF =
  location.protocol === 'file:' &&
  /AppleWebKit/.test(navigator.userAgent) &&
  !/Chrom(e|ium)\//.test(navigator.userAgent) &&
  !!(navigator.locks && navigator.locks.query);
function lookAll(e, told) {
  LOOKS.slice().forEach(function (f) {
    try {
      f(e || null, told || null);
    } catch (x) {
      console.error(x);
    }
  });
}
function lookSoon() {
  if (!lookT)
    lookT = setTimeout(function () {
      lookT = 0;
      lookAll(null);
    }, 0);
}
var looking = false;
function onStored(fn) {
  LOOKS.push(fn);
  if (!looking) {
    looking = true;
    addEventListener('storage', function (e) {
      lookAll(e);
    });
    addEventListener('focus', lookSoon);
    addEventListener('pageshow', lookSoon);
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) lookSoon();
    });
  }
  if (DEAF && !TELL)
    TELL = tabs('stored', function (told) {
      if (told) {
        heardOf(told);
        return lookAll(null, told);
      }
      lookSoon();
      setTimeout(lookSoon, 300); // as in tabs(): the ring may come before the value
    });
  return function () {
    var i = LOOKS.indexOf(fn);
    if (i >= 0) LOOKS.splice(i, 1);
  };
}
function stored(told) {
  if (!TELL) return;
  if (told) return TELL.say(told);
  if (tellT) return;
  tellT = setTimeout(function () {
    tellT = 0;
    TELL.say();
  }, 30);
}
// a text as a short mark; '-': none
function mark(t) {
  if (t === null) return '-';
  for (var h = 2166136261, i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 16777619) >>> 0;
  return h.toString(36) + '.' + t.length;
}
function heardOf(d) {
  WRITES.forEach(function (f) {
    f(d);
  });
}
function onWrote(fn) {
  WRITES.push(fn);
  if (!DEAF && !WROTE) WROTE = tabs('wrote', heardOf);
}
function wrote(d) {
  if (TELL) stored(d);
  else if (WROTE && d) WROTE.say(d);
}
function tabs(name, hear) {
  if (!DEAF) {
    var bc = null;
    try {
      bc = new BroadcastChannel('pc:' + name);
      bc.onmessage = function (e) {
        hear(e.data);
      };
    } catch (e) {}
    return {
      say: function (d) {
        if (bc)
          try {
            bc.postMessage(d);
          } catch (e) {}
      },
      close: function () {
        if (bc) bc.close();
        bc = null;
      },
    };
  }
  var all = 'pc.tab:' + name + ':',
    mine = all + Math.random().toString(36).slice(2),
    box = 'pc.said:' + name + ':', // each word under a key of its own: two tabs may speak in the same moment
    open = true,
    n = 0,
    end = null,
    peers = [],
    heard = said();
  function said() {
    // the words' keys, the oldest first; what a closed tab left behind goes
    var out = [];
    try {
      for (var i = localStorage.length - 1; i >= 0; i--) {
        var k = localStorage.key(i);
        if (k.indexOf(box) !== 0) continue;
        if (Math.abs(Date.now() - +k.slice(box.length).split(':')[0]) > 20000) localStorage.removeItem(k);
        else out.push(k);
      }
    } catch (e) {}
    return out.sort();
  }
  function take(l) {
    navigator.locks.request(l, { steal: true }, function () {}).catch(function () {});
  }
  // who else is there now
  function look(each) {
    navigator.locks.query().then(
      function (q) {
        peers = (q.held || [])
          .map(function (l) {
            return l.name;
          })
          .filter(function (l) {
            return l.indexOf(all) === 0 && l !== mine;
          });
        if (each) peers.forEach(each);
      },
      function () {}
    );
  }
  // what was said while no lock was held is read too: the lock comes back a moment after it was taken
  function listen(told) {
    if (!open) return;
    var there = said();
    there.forEach(function (k) {
      if (heard.indexOf(k) >= 0) return;
      heard.push(k);
      var d;
      try {
        d = JSON.parse(localStorage.getItem(k));
      } catch (e) {}
      told = false;
      hear(d);
    });
    // as long as a word stands it is known: one heard twice would bring back what was changed since
    heard = heard.filter(function (k) {
      return there.indexOf(k) >= 0;
    });
    if (told) hear();
    look();
  }
  (function hold() {
    navigator.locks
      .request(mine, function () {
        listen(false);
        return new Promise(function (r) {
          end = r;
        });
      })
      .catch(function (e) {
        if (!open || !e || e.name !== 'AbortError') return;
        listen(true);
        // the ring may come before what the other tab wrote can be read here
        setTimeout(listen, 50);
        setTimeout(listen, 300);
        hold();
      });
  })();
  var line = {
    say: function (d) {
      if (d !== undefined) {
        var k = box + Date.now() + ':' + String(++n).padStart(6, '0') + ':' + mine.slice(all.length);
        heard.push(k);
        said();
        try {
          localStorage.setItem(k, JSON.stringify(d));
        } catch (e) {} // no room: the others are rung for without the word, and look themselves
        setTimeout(function () {
          try {
            localStorage.removeItem(k);
          } catch (e) {}
        }, 2000);
      }
      // those known are told at once: a page that is closing has no time to ask who is there
      var told = peers;
      told.forEach(take);
      look(function (l) {
        if (told.indexOf(l) < 0) take(l);
      });
    },
    close: function () {
      open = false;
      if (end) end();
    },
  };
  line.say(); // the others know of this tab from now on
  return line;
}
