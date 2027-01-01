// write-record.js - a record written into the folder

// the job keeps the folder and mode it was asked with.
// Resolves: the path written ("Folder/ai/ai-question.md"), false (no folder), {error: 'denied' | 'failed', partly}
function writeRecord(text, note0, m) {
  if (F.state !== 'live') return Promise.resolve(F.state === 'paused' ? { error: 'denied' } : false);
  var to = { dir: F.dir, name: F.dir.name, m: m || mode() };
  return inTurn(function () {
    return write1(text, note0, to);
  });
}
function write1(text, note0, to) {
  var first = false,
    ai,
    out,
    mine = pageInfo().file;
  var fail = function (e) {
    return { error: denied(e, to.dir) ? 'denied' : 'failed', partly: first };
  };
  // the record names the answer file: when the page has just taken a name of its own, the record says that one
  return ownNames(to.dir)
    .then(function () {
      if (to.m !== 'chat')
        text = text.replace(/\nanswer_file: .*/, function () {
          return '\nanswer_file: ' + y('../output/' + answerName(to.m));
        });
      return to.dir.getDirectoryHandle('ai', { create: true });
    })
    .then(function (d) {
      ai = d;
      return putIn(ai, 'ai-question.md', note0 + '\n' + text);
    })
    .then(function () {
      first = true;
      // In Chat (no file): only ai-question.md, for an AI that reads the folder; no entry in the list, so it is not listed as answered
      if (to.m === 'chat') return;
      return to.dir
        .getDirectoryHandle('output', { create: true })
        .then(function (o) {
          out = o;
          return Promise.all(
            [readIn(ai, 'ai-questions.md')].concat(
              readNames('html')
                .concat(readNames('md'))
                .map(function (n) {
                  return readIn(out, n);
                })
            )
          );
        })
        .then(function (r) {
          var es = r[0].split(NEXT).slice(1),
            t = r.slice(1).join('\n');
          return putIn(
            ai,
            'ai-questions.md',
            note0 + SEP + prune(es.concat([shorter(text, es)]), answeredIds(t, t), mine).join(SEP)
          );
        })
        .then(function () {
          var n = answerName(to.m);
          return out.getFileHandle(n).then(
            function () {},
            function () {
              return putIn(out, n, newAnswerText(to.m));
            }
          );
        });
    })
    .then(function () {
      return to.name + '/ai/ai-question.md';
    }, fail);
}
