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
// hide or show answers in the answer file: only the article's opening tag (Markdown: its comment) changes, the rest stays byte for byte
function hide(ids, on) {
  if (F.state !== 'live' || !ids.length) return Promise.resolve(false);
  var want = {};
  ids.forEach(function (i) {
    want[i] = 1;
  });
  // one write after the other with the question writes (the queue here, Web Locks across pages; Codex 17): read just before writing
  var job = function () {
    return sub('output').then(function (o) {
      return Promise.all(
        readNames('html')
          .concat(readNames('md'))
          .map(function (n) {
            return readIn(o, n).then(function (t) {
              if (!t) return;
              var t2 = t;
              if (/\.html$/.test(n))
                t2 = t.replace(/<article\b[^>]*>/g, function (tag) {
                  var id = (tag.match(/\bdata-id="([^"]+)"/) || [])[1];
                  if (!id || !want[id]) return tag;
                  var bare = tag.replace(/\s+hidden(="[^"]*")?(?=[\s>])/, '');
                  return on ? bare.replace(/^<article\b/, '<article hidden') : bare;
                });
              else
                t2 = t.replace(/<!-- ai-answer\b[^>]*-->/g, function (c) {
                  var id = (c.match(/\bid="([^"]+)"/) || [])[1];
                  if (!id || !want[id]) return c;
                  var bare = c.replace(/\s+hidden="1"/, '');
                  return on ? bare.replace(/\s*-->$/, ' hidden="1" -->') : bare;
                });
              if (t2 !== t) return putIn(o, n, t2);
            });
          })
      );
    });
  };
  var dir = F.dir;
  return inTurn(job).then(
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
