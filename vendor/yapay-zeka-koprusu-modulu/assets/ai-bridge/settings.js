// settings.js - the settings in the tool's panel, the answer language

function languageEl() {
  var sel = document.createElement('select');
  sel.dataset.k = 'sel:ailang';
  sel.setAttribute('aria-label', T('AI answer language'));
  var cur0 = get('ailang', 'auto');
  [['auto', T('Display Language')]]
    .concat(
      (cfg.answerLanguages || ['en', 'de', 'tr', 'es', 'nl']).map(function (c) {
        return [c, langName(c, c)];
      })
    )
    .forEach(function (o) {
      var e = document.createElement('option');
      e.value = o[0];
      e.textContent = o[1];
      e.selected = o[0] === cur0;
      sel.appendChild(e);
    });
  sel.addEventListener('change', function () {
    set('ailang', sel.value);
  });
  var w = document.createElement('div');
  w.className = 'aib-settings';
  w.appendChild(
    group('', [
      row(T('AI answer language'), T('The language the AI answers in, whatever the display language is.'), sel),
    ])
  );
  return w;
}
B.settings = function (el) {
  if (mounted.settings.indexOf(el) < 0) mounted.settings.push(el);
  el.innerHTML = '';
  el.appendChild(settingsEl());
  return el;
};
B.languageSetting = function (el) {
  if (mounted.language.indexOf(el) < 0) mounted.language.push(el);
  el.innerHTML = '';
  el.appendChild(languageEl());
  var row = el.closest('.spm-row');
  if (row && !row.title) row.title = el.querySelector('.aib-srow').title; // the settings module makes its ⓘ of the row's title on a touch screen
  return el;
};
var later = false;
function renderSettings() {
  mounted.settings = mounted.settings.filter(function (e) {
    return e.isConnected;
  });
  mounted.language = mounted.language.filter(function (e) {
    return e.isConnected;
  });
  var a = document.activeElement,
    key = a && a.dataset && a.dataset.k,
    cls = a && a.className,
    inS =
      a &&
      mounted.settings.concat(mounted.language).some(function (e) {
        return e.contains(a);
      });
  if (inS && /^(TEXTAREA|INPUT)$/.test(a.tagName)) {
    // never while the reader types in it: when the field is left
    if (!later) {
      later = true;
      a.addEventListener(
        'blur',
        function () {
          later = false;
          setTimeout(renderSettings, 250);
        },
        { once: true }
      );
    }
    return;
  }
  mounted.settings.forEach(function (e) {
    e.innerHTML = '';
    e.appendChild(settingsEl());
  });
  mounted.language.forEach(function (e) {
    // on a touch screen the settings module put the row's ⓘ beside its name: it stays
    var i = e.querySelector('.spm-lw>.spm-tipb'),
      l;
    e.innerHTML = '';
    e.appendChild(languageEl());
    if (i && (l = e.querySelector('.spm-l'))) {
      var w = document.createElement('span');
      w.className = 'spm-lw';
      l.before(w);
      w.appendChild(l);
      w.appendChild(i);
    }
  });
  // the focus back on the same control (a stable key each control carries; Codex 21), else on the first of its class
  // a control that is gone after its own click (Restore Default, a removed service) gives the focus to the one beside it (Gemini 24)
  var gone = { 'x:service': '[data-k="sel:service"]' };
  if (inS) {
    var n = key
      ? document.querySelector('.aib-settings [data-k="' + key.replace(/"/g, '\\"') + '"]')
      : cls
        ? document.querySelector('.aib-settings .' + String(cls).split(' ')[0])
        : null;
    if (!n && key)
      n = document.querySelector(
        '.aib-settings ' + (gone[key] || gone[key.split(':').slice(0, 2).join(':')] || '[data-k="sel:service"]')
      );
    if (n) n.focus({ preventScroll: true });
  }
}
// ⓘ of the AI tab: [{title, text}] in the display language, in the order of the settings
B.info = function () {
  return [
    {
      title: T('Show “Ask AI” button at selected text'),
      text: T('Mark some text and press “✦ Ask AI”, or press ⌥ (Option) while text is marked.'),
    },
    {
      title: T('Folder'),
      text: T(
        'Questions go to ai/ai-question.md in the folder; tell the AI “read my question”. Its answers come back into output/ and are listed under AI Answers (Edge, Chrome). Safari saves into Downloads only.'
      ),
    },
    {
      title: T('Ready questions'),
      text: T(
        'A button of this row writes its question into the question box, where you can add to it; nothing is sent. Press it again to take it back. A dot marks the questions that suit the marked place; every question works everywhere. Change, hide, sort and add questions here.'
      ),
    },
    {
      title: T('AI answer file'),
      text: T('HTML shows formulas and drawings; Markdown is plain text; In Chat keeps the answer in the chat only.'),
    },
    {
      title: T('AI services'),
      text: T(
        'ChatGPT and Claude get the question in their input field, Perplexity and Le Chat send it at once, the others get it from the clipboard. Nothing is sent to an AI without your click.'
      ),
    },
  ];
};
