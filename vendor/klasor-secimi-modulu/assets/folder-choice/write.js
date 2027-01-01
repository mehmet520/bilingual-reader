// write.js - one file written into the chosen place, or into Downloads

// write(target, name, text, {append, keep}) -> Promise of {where: 'folder' | 'downloads', name, folder}; name: the file written. Into a folder:
// appended to the file when append is true (made when missing); keep: a file of that name stays and the new one is numbered ("copy (1).html");
// else the file is replaced (a page writing its own file again). Into Downloads: a new file (the browser numbers a second one)
// Writes to one file go one after the other (inTurn): two appends never read the same old text (Gemini 29). What is added to, and a name that was free, is looked at once
// more before the write ends (put, again); a file that is replaced on purpose is not
// the first free name in the folder: name, "name (1)", "name (2)" before the extension, as a browser numbers downloads
function freeName(h, name, i) {
  var dot = name.lastIndexOf('.'),
    n = !i ? name : dot > 0 ? name.slice(0, dot) + ' (' + i + ')' + name.slice(dot) : name + ' (' + i + ')';
  return h
    .getFileHandle(n)
    .then(
      function () {
        return true;
      },
      function (e) {
        if (e && e.name === 'NotFoundError') return false;
        if (e && e.name === 'TypeMismatchError') return true;
        throw e;
      }
    )
    .then(function (taken) {
      return taken ? freeName(h, name, (i || 0) + 1) : n;
    });
}
function write(t, name, text, o) {
  o = o || {};
  if (!t) return Promise.reject(new Error('no place chosen'));
  if (t.kind === 'downloads') {
    return Promise.resolve(
      FolderChoice.download(name, new Blob([text], { type: o.type || 'text/markdown;charset=utf-8' }))
    ).then(function () {
      return { where: 'downloads', name: name };
    });
  }
  return inTurn(turnOf(t.handle, name), function () {
    return again(function () {
      return (o.keep && !o.append ? freeName(t.handle, name) : Promise.resolve(name)).then(function (n) {
        return (o.append ? read(t.handle, n) : Promise.resolve(null))
          .then(function (f) {
            return put(t.handle, n, (f ? f.text : '') + text, o.append || o.keep ? { was: f && f.text } : null);
          })
          .then(function () {
            return { where: 'folder', name: n, folder: t.name };
          });
      });
    });
  });
}
