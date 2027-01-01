// send.js - into a browser AI; the three ways for the tool

// a browser AI: the prompt address fills its input field (or sends, as the service does), else copied and the service opened.
// chatgpt.com cuts the link to a tab it was opened in (Cross-Origin-Opener-Policy, measured 21.12.2026) and a new address starts a
// new chat elsewhere: so while a tab of that service is probably open (2 h) the next question is copied for pasting there.
function openTab(url, svc) {
  var w = window.open(url, '_blank');
  try {
    if (w) w.opener = null;
  } catch (e) {}
  if (w || cfg.openOk) store.set('opened:' + svc.id, String(Date.now()));
  return w;
}
// wait: the question never goes off before the reader presses Enter: only an input field known to keep it is filled, every other service opens empty and gets it pasted
function send(x, q, style, id, wait) {
  var svc = service(id),
    text = record(x, q || '', style || ''),
    withQ = /\{q\}/.test(svc.url) && (wait ? svc.fills === 'input' : svc.fills !== 'copy');
  var c = chatText(x, q || '', style || '', withQ ? svc.max || 6000 : 20000),
    extra = c.cut
      ? ' ' +
        T(
          'Your question was longer than 2,000 characters: the AI gets its beginning; the whole record with the whole question is on the clipboard ({v}).'
        )
      : '';
  B.lastRecord = text;
  B.lastChat = c.text;
  var cp = copy(c.cut ? preamble(x) + '\n' + text : c.text);
  var url = withQ ? svc.url.replace('{q}', encodeURIComponent(c.text)) : pageOf(svc);
  B.lastUrl = url;
  var last = +store.get('opened:' + svc.id) || 0,
    recent = Date.now() - last < RECENT;
  // the reader needs the clipboard here (no {q}, a cut question, or a tab of the service still open: pasted there; Gemini 23)
  if (!withQ || c.cut || recent)
    cp.then(function (ok) {
      if (!ok) copied(cp, function () {});
    });
  if (recent) {
    note(
      T('Copied for {name}. Your {name} tab is probably still open: switch to it, paste with {v} and press Enter.', {
        name: svc.name,
      }) + extra,
      [
        { label: T('OK') },
        {
          label: T('Open in a New Tab'),
          title: T('Opens {name} in a new tab with the question', { name: svc.name }),
          run: function () {
            openTab(url, svc);
          },
        },
      ]
    );
    return 'recent';
  }
  var w = openTab(url, svc);
  if (!w && !cfg.openOk) {
    toast(
      T('The browser blocked the new tab; the question is copied: paste it into {name} with {v}.', {
        name: svc.name,
      }) + extra
    );
    return 'blocked';
  }
  var say = !withQ
    ? T('Copied. {name} opens: paste the question with {v} and press Enter.', { name: svc.name })
    : svc.fills === 'input'
      ? T('{name} opens with the question in its input field: check it and press Enter.', { name: svc.name })
      : svc.fills === 'sends'
        ? T('{name} opens and sends the question at once.', { name: svc.name })
        : T('{name} opens with the question; if it was not sent, check it and press Enter.', { name: svc.name });
  // the question is on the clipboard at every press: the message says so once that is true. Of a cut question "extra" says it; a service that takes nothing from its
  // address has the sentence above, and nothing is called copied that is not (the reader then has the notice that stays)
  cp.then(function (ok) {
    if (ok || withQ) toast(say + (ok && withQ && !c.cut ? ' ' + T('It is copied too: {v} pastes it.') : '') + extra);
  });
  return 'opened';
}
B.save = function (x, q, s, kind) {
  x = x || target();
  if (!x) {
    toast(T('Select some text first.'));
    return Promise.resolve(null);
  }
  return save(x, q, s, kind);
};
B.copyOnly = function (x, q, s) {
  x = x || target();
  if (!x) {
    toast(T('Select some text first.'));
    return Promise.resolve(false);
  }
  return copyOnly(x, q, s);
};
// o.wait: see send()
B.send = function (x, q, s, id, o) {
  x = x || target();
  if (!x) {
    toast(T('Select some text first.'));
    return;
  }
  return send(x, q, s, id, !!(o && o.wait));
};
