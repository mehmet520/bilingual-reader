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
// put(dir, name, text, {was}) -> {modified}: the whole file written; a write that fails gives up its temporary file, the old one stays as it was.
// was: the text the new one was made from (null or '': no file). The browser writes into a temporary file and puts it in the place of the old one at the end: just before
// that the file is read once more, and when an editor, a cloud folder or another program has changed it, nothing is written (the error has changed: true)
function put(dir, name, text, o) {
  var was = o && 'was' in o ? o.was || '' : undefined;
  return dir.getFileHandle(name, { create: true }).then(function (fh) {
    return fh
      .createWritable()
      .then(function (w) {
        return w
          .write(text)
          .then(function () {
            return was === undefined ? null : read(dir, name);
          })
          .then(function (f) {
            if (was !== undefined && (f ? f.text : '') !== was)
              throw Object.assign(new Error('the file was changed meanwhile: ' + name), { changed: true });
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
// again(step) -> the step's promise: a step that reads a file and puts it with was, done once more from its beginning when the file was changed in between; five times, a little
// later each time. A file that changes all the time is left alone: the last error (changed: true) goes to the caller, who keeps what he has and tries later
var PAUSES = [0, 60, 150, 400];
function again(step, n) {
  n = n || 0;
  return Promise.resolve()
    .then(step)
    .catch(function (e) {
      if (!e || !e.changed || n >= PAUSES.length) throw e;
      return new Promise(function (r) {
        setTimeout(r, PAUSES[n]);
      }).then(function () {
        return again(step, n + 1);
      });
    });
}
// why nothing was written: 'paused' (the access has to be allowed again), 'missing' (the folder or file is gone), 'changed' (somebody else goes on writing it) or 'failed'
function kindOf(e) {
  if (e && e.changed) return 'changed';
  var n = (e && e.name) || '';
  return /NotAllowed|Security/.test(n) ? 'paused' : /NotFound/.test(n) ? 'missing' : 'failed';
}
// update(dir, name, change, {lock}) -> Promise of {written, text, modified}: the file read, changed and written as one step no other open page gets into. A program that is no
// page knows no such turn: when it has written between the reading and the writing, change() is asked again with the new text (again())
// change(old) -> the new text (or a promise of it) from the text there now, null when there is no file; null or the same text: nothing is
// written. A file that cannot be read is never written over, a failed write leaves the old one; both reject with the browser's error (kindOf).
// Between the last look and the end of the write a moment is left in which somebody else's write is replaced: the browser has no way to close it
function update(dir, name, change, o) {
  return inTurn((o && o.lock) || turnOf(dir, name), function () {
    return again(function () {
      return read(dir, name).then(function (f) {
        return Promise.resolve(change(f ? f.text : null)).then(function (t) {
          if (t == null || (f && t === f.text))
            return { written: false, text: f ? f.text : null, modified: f ? f.modified : 0 };
          return put(dir, name, t, { was: f && f.text }).then(function (r) {
            return { written: true, text: t, modified: r.modified };
          });
        });
      });
    });
  });
}
