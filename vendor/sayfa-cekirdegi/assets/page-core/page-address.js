// page-address.js - the page's path in the storage keys, the name of its file

// a percent-encoded text that may be malformed (a folder "100% Physics", a link "#100%"): what can be decoded is, the rest stays; in
// Unicode NFC, so a file name reached in its decomposed form (macOS, NFD) gives the same storage key (Claude L18)
function nfc(s) {
  return s.normalize ? s.normalize('NFC') : s;
}
function safeDecode(s) {
  s = String(s);
  try {
    return nfc(decodeURIComponent(s));
  } catch (e) {}
  return nfc(
    s.replace(/(?:%[0-9a-f]{2})+/gi, function (m) {
      try {
        return decodeURIComponent(m);
      } catch (e) {
        return m;
      }
    })
  );
}
// the page's path as the modules' storage keys use it ("<key>@<path>."), and the keys of an older form (not NFC) carried over
function pagePath() {
  return safeDecode(location.pathname || '');
}
// the page's path as older versions wrote it into their keys; '' when it is the same (a module with one key reads the older one once)
function oldPath() {
  var raw;
  try {
    raw = decodeURIComponent(location.pathname || '');
  } catch (e) {
    raw = String(location.pathname || '');
  }
  return raw === pagePath() ? '' : raw;
}
// the tool's keys of this page (P@<path>.…) from the older form into the one of today, each state once (PageCore.former); the older ones stay for a page of that version.
// Where both are there, today's counts and the older one is left as it is: a record (record.js) lays the two together when it is loaded, because it knows what they
// hold. -> how many were copied
function carryPageKeys(P) {
  var raw = oldPath();
  if (!raw) return 0;
  var a = P + '@' + raw + '.',
    b = P + '@' + pagePath() + '.',
    ks = [],
    n = 0;
  try {
    for (var i = 0; i < localStorage.length; i++) {
      var k = localStorage.key(i);
      if (k.indexOf(a) === 0) ks.push(k);
    }
  } catch (e) {}
  ks.forEach(function (k) {
    var to = b + k.slice(a.length),
      f = window.PageCore.former(k, { by: to, page: true }),
      now = null;
    if (!f) return;
    try {
      now = localStorage.getItem(to);
      if (now === null) {
        localStorage.setItem(to, f.text);
        now = localStorage.getItem(to);
        if (now === f.text) n++;
      }
    } catch (e) {}
    // a plain setting (a word, a number, on or off) has nothing to lay together
    if (now === f.text || (now !== null && /^(?:"[^"]*"|-?[\d.]+|true|false)$/.test(f.text))) f.took();
  });
  return n;
}
// ownName(o) -> Promise of a name: the file a page keeps in a folder it may share with other pages. The name comes from the page's title, so
// two pages with one title meet in one file: when the file there is another page's, this page takes a name of its own beside it ("Title
// (k3q8)_my notes.md"; the short code comes from its path) and never writes over the other's. o: name (the usual one), now (the one used so
// far), page (its path), taken(name) -> true or a Promise of it: the file belongs to another page; renamed(name, was): the new name to
// keep; suffix: the end of the name the code goes before (default: "_kind.ext"). Three tries, then the Promise is rejected
function hash4(s) {
  var h = 5381;
  for (var i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
  return h.toString(36).slice(0, 4);
}
function ownName(o) {
  var re = o.suffix || /(_[^_]*)?\.\w+$/;
  var own = function (n) {
    var tag = ' (' + hash4(o.page) + (n ? '-' + (n + 1) : '') + ')';
    return re.test(o.name)
      ? o.name.replace(re, function (m) {
          return tag + m;
        })
      : o.name + tag;
  };
  var step = function (name, n) {
    return Promise.resolve(o.taken(name)).then(function (t) {
      if (!t) return name;
      if (n >= 3) throw new Error('no free name for ' + o.name);
      var to = own(n);
      if (o.renamed) o.renamed(to, name);
      return step(to, n + 1);
    });
  };
  return step(o.now || o.name, 0);
}
