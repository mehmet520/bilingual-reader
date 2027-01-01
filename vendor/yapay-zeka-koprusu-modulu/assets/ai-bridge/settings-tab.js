// settings-tab.js - Settings > AI

function settingsEl() {
  var wrap = document.createElement('div');
  wrap.className = 'aib-settings';
  wrap.appendChild(
    group('', [
      row(
        T('Show “Ask AI” button at selected text'),
        T(
          'Shows “✦ Ask AI” near the text you mark, so you can ask about it with one click; ⌥ (Option) with marked text opens the window anyway.'
        ),
        sw(wantAsk(), T('Show “Ask AI” button at selected text'), function (on) {
          set('askbtn', on ? 'on' : 'off');
          if (!on) hideBar();
        })
      ),
    ])
  );
  var fb = document.createElement('span');
  fb.className = 'aib-fold';
  var fv = document.createElement('span');
  fv.className = 'aib-fname';
  fv.textContent = folderText();
  fb.appendChild(fv);
  if (FC && (F.state === 'paused' || FC.supported() || F.state !== 'downloads')) folderButton(fb);
  else if (!FC) fv.textContent = T('Questions are copied to the clipboard only: this page cannot save files.');
  wrap.appendChild(
    group(
      T('Where to save'),
      [
        row(
          T('Folder'),
          T(
            'The folder where this page saves the questions for the AI (ai/) and where the AI writes its answer file (output/).'
          ),
          fb
        ),
        row(
          T('AI answer file'),
          T(
            'Where the AI puts its answer: only in the chat, or in an answer file in output/ that this page lists under AI Answers.'
          ),
          seg(
            [
              ['chat', T('In Chat (no file)')],
              ['html', 'HTML', T('A web page with formulas and drawings; this page shows it at its place')],
              ['md', 'Markdown'],
            ],
            mode(),
            T('AI answer file'),
            function (v) {
              set('answer', v);
            }
          )
        ),
      ],
      T('The folder is saved for this page; the other AI settings apply to every page in this browser.')
    )
  );
  Object.keys(LISTS).forEach(function (k) {
    if (items(k).length) wrap.appendChild(listEl(k));
  });
  var sel = document.createElement('select');
  sel.dataset.k = 'sel:service';
  sel.setAttribute('aria-label', T('Ask with'));
  services().forEach(function (s) {
    var o = document.createElement('option');
    o.value = s.id;
    o.textContent = s.name;
    o.selected = s.id === service().id;
    sel.appendChild(o);
  });
  sel.addEventListener('change', function () {
    set('service', sel.value);
    relabelDlg();
  });
  var rows = [
    row(
      T('Ask with'),
      T('The AI service that “Ask …” in the Ask AI window opens; ▾ there asks another one once.'),
      sel
    ),
  ];
  own().forEach(function (s) {
    var x = document.createElement('button');
    x.type = 'button';
    x.className = 'aib-btn pc-hit aib-del';
    x.dataset.k = 'x:service:' + s.id;
    x.innerHTML = TRASH;
    x.setAttribute('aria-label', T('Remove') + ': ' + s.name);
    x.title = T('Remove');
    x.addEventListener('click', function () {
      var all = own(),
        i = all
          .map(function (o) {
            return o.id;
          })
          .indexOf(s.id);
      if (i < 0) return;
      all.splice(i, 1);
      set('services', JSON.stringify(all));
      relabelDlg();
      toast(T('Removed: {name}', { name: s.name }), [
        {
          label: T('Undo'),
          title: T('Brings the AI service back'),
          undo: true,
          run: function () {
            var a2 = own();
            a2.splice(i, 0, s);
            set('services', JSON.stringify(a2));
            relabelDlg();
          },
        },
      ]);
    });
    var line = document.createElement('span');
    line.className = 'aib-surl';
    line.textContent = s.url;
    var r2 = row(s.name, T('Your own AI service'), x);
    r2.querySelector('.aib-sline').insertBefore(line, x);
    rows.push(r2);
  });
  var form = document.createElement('div');
  form.className = 'aib-add pc-hits';
  form.innerHTML =
    '<label><span></span><input type="text" class="aib-an" autocomplete="off"></label><label><span></span><input type="url" class="aib-au" autocomplete="off" spellcheck="false"></label><button type="button" class="aib-btn pc-hit"></button><p class="aib-err" role="alert" hidden></p>';
  var ls = form.querySelectorAll('label span');
  ls[0].textContent = T('Name');
  ls[1].textContent = T('Address');
  form.querySelector('.aib-an').placeholder = T('My physics chat');
  form.querySelector('.aib-au').placeholder = 'https://chatgpt.com/c/…?prompt={q}';
  var ab = form.querySelector('button');
  ab.dataset.k = 'btn:add-service';
  ab.textContent = T('Add AI Service');
  ab.title = T('Adds this AI service to the list of the Ask AI window');
  ab.addEventListener('click', function () {
    var n = form.querySelector('.aib-an').value.trim(),
      u = form.querySelector('.aib-au').value.trim(),
      er = form.querySelector('.aib-err');
    var bad = !n
      ? T('Enter a name.')
      : !/^https:\/\/[^\s/]+\.[^\s]+/.test(u)
        ? T('Enter an address that starts with https://')
        : '';
    er.textContent = bad;
    er.hidden = !bad;
    if (bad) return;
    var all = own();
    all.push({ id: 'own-' + Date.now().toString(36), name: n, url: u });
    set('services', JSON.stringify(all));
    relabelDlg();
  });
  var ar = row(
    T('Add an AI service'),
    '',
    form,
    T(
      '{q} in the address marks where the question goes (e.g. a ChatGPT chat link + ?prompt={q}); without {q} the question is copied and the address opened.'
    )
  );
  ar.classList.add('aib-wide');
  rows.push(ar);
  wrap.appendChild(group(T('AI services'), rows));
  return wrap;
}
