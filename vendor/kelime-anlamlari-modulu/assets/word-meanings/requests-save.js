// requests-save.js - the requests by hand: a download, a copy for an AI

function reqSaved() {
  try {
    return reqOn && JSON.parse(store.get(REQK) || 'null');
  } catch (e) {
    return null;
  }
}
function reqSig() {
  var o = JSON.parse(requestsText());
  delete o.written;
  return JSON.stringify(o);
}
function saveDown() {
  var f = AIB.downloadFile({ suffix: REQ_SUFFIX, text: requestsText });
  store.set(
    REQK,
    JSON.stringify({
      f: f,
      ids: wm.requests().map(function (r) {
        return r.id;
      }),
      sig: reqSig(),
    })
  );
  reqFoot();
  window.PageCore.notify(T('Saved in Downloads as {f}. Tell the AI: “add the requested words”.', { f: f }), {
    lang: uiLang(),
  });
}
function downText() {
  var s = reqSaved(),
    n = s
      ? wm.requests().filter(function (r) {
          return s.ids.indexOf(r.id) < 0;
        }).length
      : 0;
  return !s
    ? T('These words are not saved by themselves. Save them to Downloads, then tell the AI: “add the requested words”.')
    : n
      ? T('Saved in Downloads as {f}. New requests since then, not saved yet: {n}.', { f: s.f, n: n })
      : s.sig !== reqSig()
        ? T('Saved in Downloads as {f}. The list has changed since then: save it again.', { f: s.f })
        : T('Saved in Downloads as {f}. Tell the AI: “add the requested words”.', { f: s.f });
}
// under the list Requested: where the requests are saved, or the ways to bring them to the AI
function reqFoot() {
  if (!AIB) return;
  var st = AIB.folder().state,
    FC = window.FolderChoice,
    can = !!(FC && FC.supported && FC.supported());
  [].forEach.call(document.querySelectorAll('.wpan[data-req]'), function (p) {
    if (!mine.has(p)) return;
    var f = p.querySelector('.wreq-foot');
    if (!f) {
      f = document.createElement('div');
      f.className = 'wreq-foot';
      p.append(f);
    }
    f.textContent = '';
    if (!wm.requests().length) return;
    var t = document.createElement('p'),
      down = !!AIB.downloadFile && (st === 'downloads' || (!can && st !== 'live'));
    f.append(t);
    t.textContent =
      st === 'live' && savedTo
        ? T('Saved for the AI in {f}. Tell the AI: “add the requested words”.', { f: savedTo })
        : down
          ? downText()
          : can
            ? T(
                'The AI adds these meanings when it makes the page again. Choose the folder the AI works in, or copy the list and paste it into its chat.'
              )
            : T('The AI adds these meanings when it makes the page again. Copy the list and paste it into its chat.');
    if (st === 'live' && savedTo) return;
    var b = function (label, title, run) {
      var x = document.createElement('button');
      x.type = 'button';
      x.className = 'wselact';
      x.textContent = T(label);
      x.title = T(title);
      x.addEventListener('click', run);
      f.append(x);
    };
    if (down)
      b(
        'Save to Downloads',
        'Saves the requested words as a file in Downloads, for the AI that makes the page again',
        saveDown
      );
    if (can && st === 'paused')
      b('Resume Saving…', 'Asks the browser again to let this page write to the folder', function () {
        AIB.resume();
      });
    else if (can && st !== 'live')
      b('Choose Folder…', 'Chooses the folder where the requested words are saved for the AI', function () {
        AIB.chooseFolder();
      });
    b('Copy for an AI', 'Copies the requested words with their sentences, to paste into the chat with the AI', copyReq);
  });
}
// what is copied says by itself what is wanted, for any AI chat: the reader has the meanings there (the page takes none back). The agent that makes the page again finds its file at the end
function requestsAsked() {
  var page = AIB && AIB.page ? AIB.page().title : document.title;
  return [
    T(
      'Please explain the words in this list to me, each as it is used in its sentence. I read your answer here in the chat.'
    ),
    T(
      'Write a short paragraph for each word that begins with the word in bold: its dictionary form (a noun with article and plural, a verb in the infinitive), its meaning in this sentence, and a short example sentence of your own with its translation. For a technical term add a short explanation, for an abbreviation its full form. Write the meanings, explanations and translations in this language: {m}.',
      { m: langName(langsOf(D)[0] || uiLang()) }
    ),
    '',
    T('The words, from the page “{t}”:', { t: page }),
  ]
    .concat(
      wm.requests().map(function (r) {
        return '- ' + r.w + (r.lang ? ' (' + langName(r.lang) + ')' : '') + (r.s ? ' — ' + r.s : '');
      }),
      '',
      T(
        '(For an agent with the skill kelime-anlamlari-modulu: python3 -m word_meanings requests puts these words into the page; its file:)'
      ),
      '',
      '```json',
      requestsText() + '```',
      ''
    )
    .join('\n');
}
function copyReq() {
  window.PageCore.copy(requestsAsked()).then(function (ok) {
    window.PageCore.notify(
      ok ? T('Copied. Paste it into the chat with the AI.') : T('Not copied: the browser did not allow the clipboard.'),
      { stay: !ok, lang: uiLang() }
    );
  });
}
function reqDrawn() {
  if (listSig() !== builtSig) {
    if (listsEl) wm.buildLists();
    if (cfg.onChange) cfg.onChange('lists');
  } else drawReq();
  wm.counts();
}
