// dismiss.js - a press outside and Esc

// Light dismiss (§10.8, the page core's): a press that starts and ends outside the panel only closes it; the page does not act on
// that click. Inside, a click beside the open ⓘ box closes the box (not on a tab, which also goes to the tab).
function modalOpen() {
  return PC.modalOpen ? PC.modalOpen() : !!document.querySelector('dialog[open]');
}
function wireDismiss() {
  PC.lightDismiss(
    el,
    function () {
      close(false);
    },
    {
      eat: true,
      when: function () {
        return isOpen;
      },
      inside: function () {
        return [btn, scrim];
      },
    }
  );
  // the ⓘ box: the page core's light dismiss too (a press that starts and ends beside it; Gemini 13); a press on a tab closes it and
  // goes to the tab, any other closing press does nothing else
  PC.lightDismiss(
    function () {
      return el.querySelector('.spm-ibox');
    },
    function () {
      infoOpen(false, true);
    },
    {
      when: function () {
        return isOpen;
      },
      inside: function () {
        return [el.querySelector('.spm-ib')];
      },
      eat: function (e) {
        var p = e.composedPath ? e.composedPath() : [e.target];
        return p.indexOf(el.querySelector('.spm-tabs')) < 0;
      },
    }
  );
}
document.addEventListener(
  'keydown',
  function (e) {
    if (e.key !== 'Escape' || !isOpen || modalOpen()) return;
    var x = el.querySelector('.spm-ibox');
    e.preventDefault();
    e.stopImmediatePropagation();
    if (x && !x.hidden) infoOpen(false);
    else close(true);
  },
  true
);
