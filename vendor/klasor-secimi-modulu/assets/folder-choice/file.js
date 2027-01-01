// file.js - a file the page writes again and again: one writer after the other, read, written whole, changed

// a file a page keeps in a folder and writes again and again (notes, questions, answers): the steps every module shares
// inTurn(name, job) -> the job's promise: jobs of one name run one after the other, in this page (a queue) and across the open pages of the
// browser (the Web Locks API; without it, or where it refuses, the queue alone). A job never asks for its own name again
var queues = {};
function inTurn(name, job) {
  var run = function () {
    var begun = false,
      go = function () {
        begun = true;
        return job();
      },
      p;
    if (!navigator.locks) return go();
    try {
      p = navigator.locks.request(name, go);
    } catch (e) {
      return go();
    }
    return p.catch(function (e) {
      if (begun) throw e;
      return go();
    });
  };
  var p = (queues[name] || Promise.resolve()).then(run, run);
  queues[name] = p.catch(function () {});
  return p;
}
// the name of the turn for one file, for everything that writes it: from the folder itself, never from a name a caller shows for it
function turnOf(dir, name) {
  return 'folder-choice:' + dir.name + '/' + name;
}
// read(dir, name) -> {text, modified}, or null when there is no such file; any other error rejects (a file that cannot be read is not an empty one)
function read(dir, name) {
  return dir
    .getFileHandle(name)
    .then(function (fh) {
      return fh.getFile();
    })
    .then(function (f) {
      return f.text().then(function (t) {
        return { text: t, modified: f.lastModified };
      });
    })
    .catch(function (e) {
      if (kindOf(e) === 'missing') return null;
      throw e;
    });
}
// put(dir, name, text) -> {modified}: the whole file written; a write that fails gives up its temporary file, the old one stays as it was
function put(dir, name, text) {
  return dir.getFileHandle(name, { create: true }).then(function (fh) {
    return fh
      .createWritable()
      .then(function (w) {
        return w
          .write(text)
          .then(function () {
            return w.close();
          })
          .catch(function (e) {
            return Promise.resolve()
              .then(function () {
                return w.abort && w.abort();
              })
              .catch(function () {})
              .then(function () {
                throw e;
              });
          });
      })
      .then(function () {
        return fh.getFile().then(
          function (f) {
            return { modified: f.lastModified };
          },
          function () {
            return { modified: 0 };
          }
        );
      });
  });
}
// why the browser refused: 'paused' (the access has to be allowed again), 'missing' (the folder or file is gone) or 'failed'
function kindOf(e) {
  var n = (e && e.name) || '';
  return /NotAllowed|Security/.test(n) ? 'paused' : /NotFound/.test(n) ? 'missing' : 'failed';
}
// update(dir, name, change, {lock}) -> Promise of {written, text, modified}: the file read, changed and written as one step no other open page gets into.
// change(old) -> the new text (or a promise of it) from the text there now, null when there is no file; null or the same text: nothing is
// written. A file that cannot be read is never written over, a failed write leaves the old one; both reject with the browser's error (kindOf)
function update(dir, name, change, o) {
  return inTurn((o && o.lock) || turnOf(dir, name), function () {
    return read(dir, name).then(function (f) {
      return Promise.resolve(change(f ? f.text : null)).then(function (t) {
        if (t == null || (f && t === f.text))
          return { written: false, text: f ? f.text : null, modified: f ? f.modified : 0 };
        return put(dir, name, t).then(function (r) {
          return { written: true, text: t, modified: r.modified };
        });
      });
    });
  });
}
