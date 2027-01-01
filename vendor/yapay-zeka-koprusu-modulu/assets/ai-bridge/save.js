// save.js - saved for the AI, or only copied

// Save for the AI: the record into ai/ in the folder (and the list) and to the clipboard at once (still inside the click)
function save(x, q, style, kind) {
  var text = record(x, q || '', style || '', kind),
    pre = preamble(x),
    md = modeOf(q);
  B.lastRecord = text;
  var cp = copy(pre + '\n' + text);
  // Downloads has no output/ folder: the answer file is named beside the question there
  var toDownloads = function (c) {
    FC.download(
      'ai-question.md',
      new Blob([pre + '\n' + text.replace(/(\nanswer_file: "?)\.\.\/output\//, '$1')], {
        type: 'text/markdown;charset=utf-8',
      })
    );
    toast(
      c(
        T('Saved in Downloads as ai-question.md and copied. Tell the AI: “read my question”.'),
        T('Saved in Downloads as ai-question.md. Tell the AI: “read my question”.')
      )
    );
  };
  // every notice says what happened to the clipboard too: one that says "copied" never stands over a failed copy (Gemini 23); a
  // failed copy has its own notice that stays (copied()) and the file's notice says only what happened to the file
  return Promise.all([cp, B.ready]).then(function (r) {
    var ok = r[0],
      c = function (withCopy, without) {
        return ok ? withCopy : without;
      };
    if (!ok) copied(cp, function () {});
    if (!FC) {
      if (ok) toast(T('Copied with its place. Paste it into any chat with {v}.'));
      return false;
    } // the page has no folder choice module: clipboard only
    if (F.state === 'downloads' && FC) {
      toDownloads(c);
      return 'downloads';
    }
    var wrote = {};
    return writeRecord(text, pre, md, wrote).then(function done(f) {
      if (f && f.error === 'denied')
        note(
          c(
            T('Copied, but not saved: the page may no longer write to the folder “{f}”.', {
              f: F.dir ? F.dir.name : '',
            }),
            T('Not saved: the page may no longer write to the folder “{f}”.', { f: F.dir ? F.dir.name : '' })
          ),
          [
            {
              label: T('Resume Saving…'),
              title: T('Asks the browser again to let this page write to the folder'),
              run: function () {
                resume().then(function (ok2) {
                  if (ok2) writeRecord(text, pre, md, wrote).then(done);
                });
              },
            },
            { label: T('Not Now') },
          ]
        );
      else if (f && f.error)
        toast(
          f.partly
            ? T('Copied; ai-question.md was written, the list ai-questions.md or the answer file was not.')
            : c(T('Copied, but the file could not be written.'), T('The file could not be written.'))
        );
      else if (f) {
        toast(
          c(
            T('Saved in {f} and copied. Tell the AI: “read my question”.', { f: f }),
            T('Saved in {f}. Tell the AI: “read my question”.', { f: f })
          ),
          // a single key saves: a press by mistake is taken back (⌘ Z too)
          [
            {
              label: T('Undo'),
              undo: true,
              run: function () {
                unwrite(wrote).then(function (ok2) {
                  if (!ok2) toast(T('The file could not be written.'));
                  B.reload();
                });
              },
            },
          ]
        );
        B.reload();
      } else
        note(
          c(
            T('Copied, not saved as a file: this page has no folder for the AI yet.'),
            T('Not saved as a file: this page has no folder for the AI yet.')
          ),
          [
            {
              label: T('Choose Folder…'),
              title: T('Chooses where the questions for the AI are saved'),
              run: function () {
                chooseFolder().then(function (ok2) {
                  if (!ok2) return;
                  if (F.state === 'downloads') {
                    toDownloads(c);
                  } else writeRecord(text, pre, md, wrote).then(done);
                });
              },
            },
            { label: T('Not Now') },
          ]
        );
      return f;
    });
  });
}
function copyOnly(x, q, style) {
  var text = record(x, q || '', style || '');
  B.lastRecord = text;
  return copied(copy(preamble(x) + '\n' + text), function () {
    toast(T('Copied with its place. Paste it into any chat with {v}.'));
  });
}
