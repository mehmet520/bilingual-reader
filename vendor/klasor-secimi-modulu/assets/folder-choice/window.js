// window.js - the window that asks for the place

// choose(o) -> Promise of {kind: 'folder', handle, name} | {kind: 'downloads'} | null (cancelled).
// o: {key: the purpose ("cards:<page>", "ai"), title: the question, description: what the page keeps there (a line under the
// question; both a text or a function of nothing), file: the file's name (shown), lang (a language or a function) | t, page: {folder, file}, ongoing: true: the place where the page keeps writing its files (a
// question to the AI, notes), not one file saved now: a page cannot write into Downloads by itself, and the choice says so}
// The display language changes while the window is open: its texts are written again in place (the choice, the focus and the promise stay). With a fixed language, or
// a title or description given as a text, it keeps the language it was opened in, whole
function choose(o) {
  o = o || {};
  // without a purpose of its own, the page's address: file:// pages share one browser storage, and a folder chosen on another page is
  // never offered here (ui-template §7; Gemini 36)
  var T = tr(o),
    key = o.key || 'folder@' + PC.pagePath(),
    pg = o.page || pageOf();
  return (picker() ? FolderChoice.db.get(key) : Promise.resolve(null)).then(function (prev) {
    return new Promise(function (done) {
      var opts = [];
      if (prev)
        opts.push({
          id: 'prev',
          text: function () {
            return [
              T('The folder chosen before: {name}', { name: prev.name }),
              T('Saves there again; the browser may ask to allow the access once more.'),
            ];
          },
        });
      if (picker())
        opts.push({
          id: 'page',
          text: function () {
            return [
              // a page at the top of a disk or a server has no folder name
              pg.folder ? T("This page's folder: {name}", { name: pg.folder }) : T("This page's folder"),
              T('Choose this folder in the next window and allow the access.'),
            ];
          },
        });
      opts.push({
        id: 'downloads',
        text: function () {
          return [
            T('Downloads'),
            o.ongoing
              ? T(
                  'The page cannot write there by itself: a file goes into Downloads only when you save it with a button.'
                )
              : T('The browser saves the file into your Downloads folder.'),
          ];
        },
      });
      if (picker())
        opts.push({
          id: 'other',
          note: true,
          text: function () {
            return [
              T('Another folder…'),
              T('Choose any folder in the next window and allow the access.'),
              T(
                'Downloads itself cannot be chosen there (Chrome and Edge do not allow it): choose “Downloads” above, or a folder inside it.'
              ),
            ];
          },
        });
      var d = document.createElement('dialog'),
        hid = 'fc-h-' + ++N;
      d.className = 'fc';
      d.setAttribute('aria-labelledby', hid); // named by its question (Codex 25)
      d.innerHTML =
        '<form method="dialog"><h2 class="fc-h" id="' +
        hid +
        '"></h2><p class="fc-d" id="' +
        hid +
        '-d"></p><p class="fc-f"></p><div class="fc-l" role="radiogroup" aria-labelledby="' +
        hid +
        '"></div>' +
        (picker() ? '' : '<p class="fc-n"></p>') +
        '<p class="fc-e" role="alert" hidden></p>' +
        '<div class="fc-b"><button type="button" class="fc-c pc-hit"></button><button type="submit" class="fc-ok pc-hit" value="ok"></button></div></form>';
      var q = function (s) {
          return d.querySelector(s);
        },
        own = function (v) {
          return typeof v === 'function' ? v() : v || '';
        },
        list = q('.fc-l'),
        wrong = null;
      if (o.description) d.setAttribute('aria-describedby', hid + '-d'); // read with the window's name
      opts.forEach(function (x, i) {
        var l = document.createElement('label');
        l.className = 'fc-o';
        l.innerHTML =
          '<input type="radio" name="fc"><span><span class="fc-t"></span><span class="fc-s"></span>' +
          (x.note ? '<span class="fc-s fc-s2"></span>' : '') +
          '</span>';
        l.querySelector('input').value = x.id;
        l.querySelector('input').checked = i === 0;
        list.appendChild(l);
      });
      var err = function (m) {
        wrong = m;
        var e = q('.fc-e'),
          t = own(m);
        if (e.textContent !== t) e.textContent = t;
        e.hidden = !t;
      }; // m: a text or a function of nothing
      // every text of the window, at its opening and when the display language changes
      function words() {
        q('.fc-h').textContent = own(o.title) || T('Where to save?');
        q('.fc-d').textContent = own(o.description);
        q('.fc-d').hidden = !o.description;
        q('.fc-f').textContent = o.file ? T('File: {name}', { name: o.file }) : '';
        q('.fc-f').hidden = !o.file;
        if (q('.fc-n')) q('.fc-n').textContent = T('This browser can save only into Downloads.');
        list.querySelectorAll('.fc-o').forEach(function (l, i) {
          var t = opts[i].text();
          l.querySelectorAll('.fc-t,.fc-s').forEach(function (e, k) {
            e.textContent = t[k];
          });
        });
        q('.fc-c').textContent = T('Cancel');
        // the page's own place is chosen, nothing is saved yet
        q('.fc-ok').textContent = T(o.ongoing ? 'Choose' : 'Save');
        q('.fc-c').title = T(
          o.ongoing ? 'Closes this window without changing the folder' : 'Closes this window without saving'
        );
        q('.fc-ok').title = o.ongoing
          ? T('Uses the chosen place for this page')
          : T('Saves the file into the chosen place');
        err(wrong);
      }
      words();
      var fixed = typeof o.lang === 'string' || typeof o.title === 'string' || typeof o.description === 'string',
        off = fixed ? null : PC.onLang(words);
      var ended = false,
        end = function (v) {
          if (ended) return;
          ended = true;
          if (off) off();
          d.close();
          d.remove();
          done(v);
        };
      d.querySelector('.fc-c').addEventListener('click', function () {
        end(null);
      });
      d.addEventListener('cancel', function (e) {
        e.preventDefault();
        end(null);
      });
      // a window that only offers choices closes on an outside click like Cancel (template § 10.8, the page core: the press must start AND
      // end outside its box)
      PC.wireDialog(d, {
        kind: 'choice',
        onCancel: function () {
          end(null);
        },
      });
      d.querySelector('form').addEventListener('submit', function (e) {
        e.preventDefault();
        err('');
        var id = (list.querySelector('input:checked') || {}).value;
        if (id === 'downloads') return end({ kind: 'downloads' });
        if (id === 'prev')
          return allowed(prev).then(function (ok) {
            ok
              ? end({ kind: 'folder', handle: prev, name: prev.name })
              : err(function () {
                  return T('The access to {name} was not allowed. Choose it again with “Another folder…”.', {
                    name: prev.name,
                  });
                });
          });
        FolderChoice.pick({
          id: ('fc-' + key).replace(/[^\w-]/g, '-').slice(0, 32),
          mode: 'readwrite',
          startIn: prev || 'documents',
        })
          .then(function (h) {
            if (!h) return;
            var check =
              id === 'page' && pg.file
                ? h.getFileHandle(pg.file).then(
                    function () {
                      return true;
                    },
                    function () {
                      return false;
                    }
                  )
                : Promise.resolve(true);
            return check
              .then(function (here) {
                // not the page's folder: asked in the page core's dialog (not the browser's confirm(); Gemini 42)
                return (
                  here ||
                  new Promise(function (ok) {
                    PC.dialog({
                      title: T("{name} has no {file}: it is not this page's folder. Save there anyway?", {
                        name: h.name,
                        file: pg.file,
                      }),
                      lang: langOf(o),
                      buttons: [
                        ['cancel', T('Cancel')],
                        ['save', T('Save')],
                      ],
                      onClose: function (v) {
                        ok(v === 'save');
                      },
                    });
                  })
                );
              })
              .then(function (go) {
                if (!go) return;
                return FolderChoice.db.set(key, h).then(function () {
                  end({ kind: 'folder', handle: h, name: h.name });
                });
              });
          })
          .catch(function (x) {
            if (!x || x.name !== 'AbortError') err(String((x && x.message) || x));
          });
      });
      document.body.appendChild(d);
      d.showModal();
    });
  });
}
