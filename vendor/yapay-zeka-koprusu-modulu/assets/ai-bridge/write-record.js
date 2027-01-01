// write-record.js - a record written into the folder

// the job keeps the folder and mode it was asked with.
// Resolves: the path written ("Folder/ai/ai-question.md"), false (no folder), {error: 'denied' | 'failed', partly}
// wrote (given empty): gets what was written and what stood there before, for unwrite()
function writeRecord(text, note0, m, wrote) {
  if (F.state !== 'live') return Promise.resolve(F.state === 'paused' ? { error: 'denied' } : false);
  var to = { dir: F.dir, name: F.dir.name, m: m || mode() };
  return inTurn(function () {
    return write1(text, note0, to, wrote || {});
  });
}
function write1(text, note0, to, wrote) {
  var first = false,
    ai,
    out,
    mine = pageInfo().file;
  var fail = function (e) {
    return { error: denied(e, to.dir) ? 'denied' : 'failed', partly: first };
  };
  // the question at the end of the list, as the list is now
  function addToList() {
    return Promise.all(
      [readIn(ai, 'ai-questions.md')].concat(
        readNames('html')
          .concat(readNames('md'))
          .map(function (n) {
            return readIn(out, n);
          })
      )
    ).then(function (r) {
      var es = r[0].split(NEXT).slice(1),
        t = r.slice(1).join('\n'),
        list = note0 + SEP + prune(es.concat([shorter(text, es)]), answeredIds(t, t), mine).join(SEP);
      wrote.files = wrote.files.slice(0, 1).concat([[ai, 'ai-questions.md', list, r[0]]]);
      return putIn(ai, 'ai-questions.md', list, r[0]);
    });
  }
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
      return FC.again(function () {
        return readIn(ai, 'ai-question.md').then(function (was) {
          wrote.id = (text.match(/\nid: (\S+)/) || [])[1];
          wrote.files = [[ai, 'ai-question.md', note0 + '\n' + text, was]];
          return putIn(ai, 'ai-question.md', note0 + '\n' + text, was);
        });
      });
    })
    .then(function () {
      first = true;
      // In Chat (no file): only ai-question.md, for an AI that reads the folder; no entry in the list, so it is not listed as answered
      if (to.m === 'chat') return;
      return to.dir
        .getDirectoryHandle('output', { create: true })
        .then(function (o) {
          out = o;
          return FC.again(addToList);
        })
        .then(function () {
          var n = answerName(to.m);
          return out.getFileHandle(n).then(
            function () {},
            function () {
              var empty = newAnswerText(to.m);
              wrote.files.push([out, n, empty, '']);
              // the AI has written the file meanwhile: it is there, and stays
              return putIn(out, n, empty, '').catch(function (e) {
                if (!e || !e.changed) throw e;
                wrote.files.pop();
              });
            }
          );
        });
    })
    .then(function () {
      return to.name + '/ai/ai-question.md';
    }, fail);
}
// a save taken back: each file gets what stood there before, a file that was not there goes. What was written since (another question, an answer) stays: of the list
// only this question's entry goes then. Resolves: whether the folder took it
function unwrite(w) {
  return inTurn(function () {
    return w.files.reduce(function (p, f) {
      var d = f[0],
        n = f[1];
      return p.then(function () {
        return FC.again(function () {
          return readIn(d, n).then(function (now) {
            if (now === f[2]) return f[3] ? putIn(d, n, f[3], now) : d.removeEntry(n);
            if (n !== 'ai-questions.md') return;
            var es = now.split(NEXT),
              rest = es.slice(1).filter(function (e) {
                return (e.match(/\nid: (\S+)/) || [])[1] !== w.id;
              });
            if (rest.length < es.length - 1)
              return putIn(d, n, es[0] + SEP + keepN(rest, 300, es.slice(1)).join(SEP), now);
          });
        });
      });
    }, Promise.resolve());
  }).then(
    function () {
      return true;
    },
    function (e) {
      denied(e, F.dir);
      return false;
    }
  );
}
