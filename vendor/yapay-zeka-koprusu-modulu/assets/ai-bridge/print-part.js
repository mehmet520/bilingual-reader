// print-part.js - AI Answers in the print window

// Print… of the print module (yazdirma-modulu; cfg.print): "AI Answers" is a part of its list while the page has answers. The list the host
// puts on the page (answerList) prints where it stands; without one the module prints its own list after the text (never on the screen)
B.printWith = function (PR) {
  if (!PR || !PR.part) return B;
  var box = null;
  var els = function () {
    var on = mounted.list.filter(function (e) {
      return e.isConnected && !e.closest('.cpm-panel, .aib-print');
    });
    if (on.length) return on;
    if (!box) {
      box = document.createElement('section');
      box.className = 'aib-print';
      box.innerHTML = '<h2></h2><div></div>';
    }
    if (!box.isConnected) {
      rootEl().appendChild(box);
      B.answerList(box.lastChild);
    }
    box.firstChild.textContent = T('AI Answers');
    return [box];
  };
  PR.part({
    id: 'ai-answers',
    order: 60,
    default: true,
    label: function () {
      return T('AI Answers');
    },
    tip: function () {
      return T('Prints the questions about this page with the answers of the AI');
    },
    when: function () {
      return QS.some(function (q) {
        return answered[q.id] === 'shown' && !left(q.id);
      });
    },
    elements: els,
    // which place each card belongs to: a range of the page (This Section) prints with its own answers
    rows: function () {
      var by = {},
        out = [];
      QS.forEach(function (q) {
        by[q.id] = q;
      });
      els().forEach(function (el) {
        el.querySelectorAll('.aib-card').forEach(function (c) {
          var q = by[c.dataset.id];
          out.push([c, q && q.anchor ? document.getElementById(q.anchor) : null]);
        });
      });
      return out;
    },
  });
  return B;
};
