// page-files.js - a file of the page, in that folder or in Downloads

// for another module that keeps a file of the page in the same folder (the word meanings module's word requests):
// B.onFolder(f): told when the folder or its state changes. B.saveFile({sub, suffix, whose(text), text(name)}) -> Promise of the path written, or
// false (no folder, or it cannot be written): <folder>/<sub>/<page title><suffix>; whose(text) gives the page a file that is there belongs to (null: nobody's),
// another page's is left alone and this page takes a name of its own (the page core's ownName). One write after the other with the questions' writes
B.onFolder = function (f) {
  if (folderHooks.indexOf(f) < 0) folderHooks.push(f);
  return B;
};
B.fileName = function (suffix) {
  return store.get('file:' + suffix + ':' + pageInfo().file) || base() + suffix;
};
B.page = function () {
  return pageInfo();
};
B.saveFile = function (o) {
  if (F.state !== 'live') return Promise.resolve(false);
  var dir = F.dir,
    name0 = F.dir.name,
    mine = pageInfo().file,
    d = null,
    there = {}; // {name: the text read}
  var job = function () {
    return dir
      .getDirectoryHandle(o.sub, { create: true })
      .then(function (x) {
        d = x;
        return PageCore.ownName({
          name: base() + o.suffix,
          now: B.fileName(o.suffix),
          page: mine,
          suffix: new RegExp(o.suffix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$'),
          taken: function (n) {
            return readIn(d, n).then(function (t) {
              there[n] = t;
              if (!t) return false;
              var w = o.whose ? o.whose(t) : null;
              return w != null && String(w).normalize('NFC') !== mine;
            });
          },
          renamed: function (n) {
            store.set('file:' + o.suffix + ':' + mine, n);
          },
        });
      })
      .then(function (n) {
        return putIn(d, n, o.text(n), there[n]).then(function () {
          return name0 + '/' + o.sub + '/' + n;
        });
      });
  };
  return inTurn(function () {
    return FC.again(job);
  }).catch(function (e) {
    denied(e, dir);
    return false;
  });
};
// one write after the other, also across open pages; every file is read and written by the folder choice module (its put gives up a failed write)
function inTurn(job) {
  return FC.inTurn('ai-bridge-questions', job);
}
function denied(e, dir) {
  var no = FC.kindOf(e) === 'paused';
  if (no && dir === F.dir) PL.trouble(e);
  return no;
} // the access ended: saving is paused, the page says so
// the same file into Downloads, for the reader's own click only (Downloads chosen, or a browser without the folder window: the page cannot write there by
// itself). -> the file's name; the browser numbers a second one ("… (1).json")
B.downloadFile = function (o) {
  var n = base() + o.suffix;
  PageCore.download(n, new Blob([o.text(n)], { type: o.type || 'application/json;charset=utf-8' }));
  return n;
};
