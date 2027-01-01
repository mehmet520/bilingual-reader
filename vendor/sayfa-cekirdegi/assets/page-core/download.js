// download.js - files into Downloads, one after the other

// download(name, text or Blob, type) -> Promise, kept when the browser has been given the file: it saves it into Downloads. One after the other, 300 ms apart:
// Safari drops the first of two that begin in the same moment (measured in WebKit 01.01.2027: both arrive from 50 ms on). While one waits, the browser asks
// before the page is left
var DOWNS = [],
  downAt = 0,
  downT = 0;
function waits(e) {
  e.preventDefault();
  e.returnValue = ''; // Safari before 18 asks only for this
}
function nextDown() {
  if (downT || !DOWNS.length) return;
  var left = downAt ? downAt + 300 - performance.now() : 0;
  if (left > 0) {
    addEventListener('beforeunload', waits);
    downT = setTimeout(function () {
      downT = 0;
      nextDown();
    }, left);
    return;
  }
  downAt = performance.now();
  var d = DOWNS.shift();
  if (!DOWNS.length) removeEventListener('beforeunload', waits);
  try {
    give(d.name, d.blob);
    d.done();
  } catch (e) {
    d.fail(e);
  }
  nextDown();
}
function download(name, data, type) {
  var blob = data instanceof Blob ? data : new Blob([String(data)], { type: type || 'text/markdown;charset=utf-8' });
  return new Promise(function (done, fail) {
    DOWNS.push({ name: name, blob: blob, done: done, fail: fail });
    nextDown();
  });
}
function give(name, blob) {
  var a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  // the address stays while the browser may still ask whether the page may download
  setTimeout(function () {
    URL.revokeObjectURL(a.href);
  }, 40000);
  setTimeout(function () {
    a.remove();
  }, 1000);
}
