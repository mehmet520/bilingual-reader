// links.js - links inside the page, the browser's Back

function hashEl() {
  var id = PC.safeDecode(location.hash.slice(1));
  return id ? document.getElementById(id) : null;
}
document.addEventListener(
  'click',
  function (e) {
    var a = e.target.closest && e.target.closest('a[href^="#"]');
    if (!a || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    keepPlaceNow(); // where the reader was, for Back
    // the address is this already: the browser moves but says nothing
    if (a.getAttribute('href').length > 1 && PC.safeDecode(a.getAttribute('href')) === PC.safeDecode(location.hash))
      setTimeout(function () {
        if (!e.defaultPrevented && hashEl()) show(hashEl(), { history: 'replace' });
      }, 0);
  },
  true
);
function keepPlaceNow() {
  moved = true;
  keepPlace();
}
addEventListener('hashchange', function () {
  if (history.state && history.state.rv) return; // an entry of this page's own: popstate has brought its place back
  var el = hashEl();
  if (el) show(el, { history: 'replace' });
});
addEventListener('popstate', function (e) {
  clearTimeout(placeT);
  if (!e.state || !e.state.rv) return;
  restore(e.state.rv);
  unpin();
  place = e.state.rv;
  REC.save();
});
