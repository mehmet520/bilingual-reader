// notices.js - the clipboard, notices

// -> Promise of true when the text is on the clipboard: execCommand's answer, else the Clipboard API's (Codex 19)
function copy(text) {
  B.lastCopy = text;
  return PageCore.copy(text);
} // the core's helper (ÖNERİ-523): the marked text stays marked
// what the reader is told after a copy: the message when it worked, else that it did not
function copied(p, say) {
  return p.then(function (ok) {
    if (ok) say();
    else
      PageCore.notify(
        T('Not copied: the browser did not allow the clipboard. Allow it for this page, or copy the text yourself.'),
        { stay: true, lang: lang() }
      );
    return ok;
  });
}
B.copy = copy;
// notices: the page core's (ui-template § 10.10: times, the Notices setting, Undo, ⌘ Z); buttons: [{label, title, run}] with
// onClose / onTime (a deletion is committed when its notice goes without Undo). The host may give its own plain notice (cfg.toast).
function toast(text, buttons, ms) {
  if (cfg.toast && !buttons) {
    cfg.toast(text);
    return;
  }
  var b = (buttons || []).filter(function (x) {
    return x.run;
  })[0]; // an Undo button goes as Undo (⌘ Z, its tip; Gemini 5)
  return PageCore.notify(text, {
    lang: lang(),
    ms: ms,
    undo: b && b.undo ? b.run : null,
    undoLabel: b && b.undo ? b.label : null,
    action: b && !b.undo ? { label: b.label, run: b.run } : null,
    onClose: function (why) {
      if (!buttons || why === 'action') return;
      if (why === 'timeout' && buttons.onTime) buttons.onTime();
      else if (buttons.onClose) buttons.onClose();
    },
  });
}
B.toast = function (t) {
  return toast(t);
};
// a notice that stays until it is closed (what to do next): its action button has the focus, ✕ or Esc is "Not now"
function note(text, buttons) {
  if (cfg.notice) {
    cfg.notice(text, buttons);
    return;
  }
  var b = (buttons || []).filter(function (x) {
    return x.run;
  })[0];
  return PageCore.notify(text, {
    lang: lang(),
    stay: true,
    focus: true,
    action: b ? { label: b.label, run: b.run } : null,
    returnFocus: document.activeElement,
  });
}
B.notice = note;
