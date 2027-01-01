// folders.js - the folders chosen before (IndexedDB), the page's own folder, the access to a folder

// the folders chosen before, per purpose (a directory handle can only be kept in IndexedDB). Every way a transaction can end settles the
// promise: a full storage ends it with abort alone, and the window waited for ever (Gemini 35)
var db = {
  open: function () {
    return new Promise(function (ok, no) {
      var r = indexedDB.open('folder-choice', 1);
      r.onupgradeneeded = function () {
        r.result.createObjectStore('folders');
      };
      r.onsuccess = function () {
        ok(r.result);
      };
      r.onerror = r.onblocked = function () {
        no(r.error || new Error('blocked'));
      };
    });
  },
  run: function (mode, f) {
    return db.open().then(function (d) {
      return new Promise(function (ok, no) {
        var t = d.transaction('folders', mode),
          q = f(t.objectStore('folders'));
        t.oncomplete = function () {
          ok(q.result);
        };
        t.onerror = t.onabort = function () {
          no(t.error || new Error('aborted'));
        };
      }).finally(function () {
        d.close();
      });
    });
  },
  get: function (k) {
    return db
      .run('readonly', function (s) {
        return s.get(k);
      })
      .then(
        function (v) {
          return v || null;
        },
        function () {
          return null;
        }
      );
  },
  set: function (k, v) {
    return db
      .run('readwrite', function (s) {
        return s.put(v, k);
      })
      .then(
        function () {
          return true;
        },
        function () {
          return false;
        }
      );
  }, // false: not kept, the folder is good for this visit only
};

// The page's own folder and file, from its address (file:///…/Folder/page.html)
function pageOf() {
  var p = PC.pagePath(),
    parts = p.split('/');
  return { file: parts.pop() || '', folder: parts.pop() || '' };
}

function allowed(h) {
  if (!h || !h.queryPermission) return Promise.resolve(!!h);
  return h
    .queryPermission({ mode: 'readwrite' })
    .then(function (s) {
      return s === 'granted'
        ? true
        : h.requestPermission({ mode: 'readwrite' }).then(function (r) {
            return r === 'granted';
          });
    })
    .catch(function () {
      return false;
    });
}
