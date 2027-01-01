// hide-answers.js - this page's questions; answers hidden and shown

// this page's entries of ai/ai-questions.md, newest first
function readQuestions() {
  if (F.state !== 'live') return Promise.resolve([]);
  var mine = pageInfo().file,
    title = pageInfo().title;
  return sub('ai')
    .then(function (d) {
      return readIn(d, 'ai-questions.md');
    })
    .then(function (t) {
      return parseEntries(t)
        .filter(function (x) {
          return x.file === mine || (!x.file && x.page === title);
        })
        .reverse();
    })
    .catch(function () {
      return [];
    });
}
// Answers hidden and shown. The answer file belongs to the AI, which adds to it at any moment: the page never writes into it, so that no answer is lost. What the
// reader hid stands in a small file of the page's own beside the questions, ai/ai-hidden-answers.json: {"version": 1, "hidden": {question id: {"n": how many of its
// answers, the first ones, "at": when}}}; n 0: shown again, whatever an answer file of an earlier version says. An answer added later to the same question is new: it shows
var HIDDEN = 'ai-hidden-answers.json';
function hiddenIn(t) {
  try {
    var o = JSON.parse(t).hidden,
      r = {};
    Object.keys(o).forEach(function (id) {
      if (o[id] && o[id].n >= 0) r[id] = o[id];
    });
    return r;
  } catch (e) {
    return {};
  }
}
function hiddenAnswers() {
  return sub('ai')
    .then(function (d) {
      return readIn(d, HIDDEN);
    })
    .then(hiddenIn, function () {
      return {};
    });
}
function hide(ids, on) {
  if (F.state !== 'live' || !ids.length) return Promise.resolve(false);
  var dir = F.dir;
  return sub('ai', true)
    .then(function (d) {
      return FC.update(d, HIDDEN, function (t) {
        var o = hiddenIn(t);
        ids.forEach(function (id) {
          o[id] = { n: on ? counts[id] || 1 : 0, at: new Date().toISOString() };
        });
        return JSON.stringify({ version: 1, hidden: o }, null, 1) + '\n';
      });
    })
    .then(
      function () {
        return true;
      },
      function (e) {
        denied(e, dir);
        return false;
      }
    );
}
B.readAnswers = readAnswers;
B.readQuestions = readQuestions;
B.hide = hide;
B.answered = function () {
  return answered;
};
B.answers = function () {
  return ANS;
};
