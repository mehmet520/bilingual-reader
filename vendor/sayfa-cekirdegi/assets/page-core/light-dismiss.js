// light-dismiss.js - a press outside closes

// light dismiss (§10.8): a panel, menu or box closes on a press that
// starts AND ends outside it (a drag or a text selection that starts inside never closes it). o.inside: more elements (its button)
// that count as inside; o.eat: the closing click does nothing else on the page (a function(e): only when it returns true);
// o.when(): only while it returns true. el may be a function (an element drawn again). Only the primary button counts: a right-click
// outside neither closes nor eats the next click (Gemini 13); a notice and a modal dialog count as inside, a non-modal window does not
function lightDismiss(el0, close, o) {
  o = o || {};
  var downOut = false,
    eatT = 0,
    el = function () {
      return typeof el0 === 'function' ? el0() : el0;
    };
  var inside = function (e) {
    var E = el(),
      p = e.composedPath ? e.composedPath() : [e.target],
      els = [E].concat(typeof o.inside === 'function' ? o.inside() : o.inside || []);
    return (
      els.some(function (x) {
        return x && p.indexOf(x) >= 0;
      }) ||
      p.some(function (n) {
        return (
          n.nodeType === 1 &&
          n !== E &&
          !(E && n.contains(E)) &&
          (n.classList.contains('pc-ns') || (n.tagName === 'DIALOG' && n.open && isModal(n)))
        );
      })
    );
  };
  var primary = function (e) {
    return (e.button == null || e.button === 0) && e.isPrimary !== false;
  };
  var active = function () {
    var E = el();
    return (o.when ? o.when() : true) && !!E && E.isConnected && !E.hidden;
  };
  var down = function (e) {
    eatT = 0;
    downOut = primary(e) && active() && !inside(e);
  }; // a new press: a click that never came is not eaten later
  var up = function (e) {
    // a focus change on the press may have closed it already: the click is still eaten
    var ok = downOut && primary(e) && !inside(e);
    downOut = false;
    if (!ok) return;
    if (o.eat && (typeof o.eat !== 'function' || o.eat(e))) eatT = Date.now();
    if (active()) close(e);
  };
  var click = function (e) {
    var t = eatT;
    eatT = 0;
    if (t && e.detail > 0 && Date.now() - t < 1000) {
      e.stopPropagation();
      e.preventDefault();
    }
  }; // a keyboard click (detail 0) is never eaten
  document.addEventListener('pointerdown', down, true);
  document.addEventListener('pointerup', up, true);
  document.addEventListener('click', click, true);
  return function () {
    document.removeEventListener('pointerdown', down, true);
    document.removeEventListener('pointerup', up, true);
    document.removeEventListener('click', click, true);
  };
}
