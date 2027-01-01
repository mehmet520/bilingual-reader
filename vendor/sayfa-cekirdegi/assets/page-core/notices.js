// notices.js - notices, Undo, what a screen reader hears

// notices (§10.10): at the bottom; ✕ closes; a new short notice takes
// the place of the last one, each notice with Undo keeps its own (at most three); the time stops while the pointer, the focus or a
// touch is on it and while the tab is hidden, afterwards at least 3 s are left; ⌘ Z / Ctrl Z takes the newest Undo. The Notices
// setting (the settings module): 'standard' (4 s + 0.4 s a word, at most 10 s; longer text stays), 'longer' (double, at most 20 s),
// 'closed' (every notice stays until closed)
var MODE = 'standard',
  ns = null,
  live = null,
  plain = null,
  acts = [],
  others = [];
function noticeMs(text, mode, stay) {
  var ms = 4000 + 400 * words(text);
  if (stay || mode === 'closed' || ms > 10000) return Infinity;
  return mode === 'longer' ? Math.min(20000, ms * 2) : ms;
}
// while a modal dialog is open everything outside it is inert (HTML): the notices and the live region go into it and come back to the
// page when it closes, so a notice shown over it can be read, heard and pressed (Claude L7)
function nsEl() {
  if (!ns) {
    ns = document.createElement('div');
    ns.className = 'pc-ns';
  }
  toTop(ns);
  toTop(liveEl());
  return ns;
}
function toTop(n) {
  var host = topModal() || document.body;
  if (!n || n.parentNode === host) return;
  host.appendChild(n);
  if (host !== document.body && !host._pcNs) {
    host._pcNs = true;
    host.addEventListener('close', function () {
      host._pcNs = false;
      [ns, live].forEach(function (x) {
        if (x && x.parentNode === host) document.body.appendChild(x);
      });
    });
  }
}
// the screen reader hears a notice from a live region that was there, empty, before it (APG live regions; a region made in the same
// step as its text is often not read; Gemini 28); the notices themselves with their buttons are not inside it
function liveEl() {
  if (!document.body) return null;
  if (!live || !live.isConnected) {
    live = document.createElement('div');
    live.className = 'pc-live';
    live.setAttribute('role', 'status');
    live.setAttribute('aria-live', 'polite');
    document.body.appendChild(live);
  }
  return live;
}
// say(text, {lang}): for a screen reader only, what a control's own place shows and does not announce (a slider at rest); one said before it was read is replaced. Without
// lang it is in the display language, which may be another one than the page's text
var sayT = 0;
function say(text, o) {
  var l = liveEl();
  if (!l) return;
  toTop(l);
  l.textContent = '';
  clearTimeout(sayT);
  sayT = setTimeout(function () {
    l.lang = (o && o.lang) || lang();
    l.textContent = String(text);
  }, 60);
}
if (document.body) liveEl();
else document.addEventListener('DOMContentLoaded', liveEl);
function timer(n, ms, done) {
  var why = {},
    left = ms,
    at = 0,
    t = 0,
    off = false,
    paused = false;
  function held() {
    return why.p || why.f || why.t || document.hidden;
  }
  function stop() {
    if (t) {
      clearTimeout(t);
      t = 0;
      left = Math.max(0, left - (Date.now() - at));
    }
  }
  function go() {
    if (off || t || left === Infinity || held()) return;
    at = Date.now();
    t = setTimeout(function () {
      t = 0;
      off = true;
      done();
    }, left);
  }
  function upd() {
    if (held()) {
      stop();
      paused = true;
    } else if (paused) {
      paused = false;
      if (left !== Infinity) left = Math.max(left, 3000);
      go();
    }
  }
  var h = function (k, v) {
    return function (e) {
      if (k === 'f' && !v && e.relatedTarget && n.contains(e.relatedTarget)) return;
      why[k] = v;
      upd();
    };
  };
  n.addEventListener('pointerenter', h('p', true));
  n.addEventListener('pointerleave', h('p', false));
  n.addEventListener('focusin', h('f', true));
  n.addEventListener('focusout', h('f', false));
  n.addEventListener('touchstart', h('t', true), { passive: true });
  n.addEventListener('touchend', h('t', false));
  n.addEventListener('touchcancel', h('t', false));
  document.addEventListener('visibilitychange', upd);
  if (held()) paused = true;
  go();
  return {
    stop: function () {
      off = true;
      stop();
      document.removeEventListener('visibilitychange', upd);
    },
    left: function () {
      return t ? left - (Date.now() - at) : left;
    },
  };
}
// notify(text, {undo, undoLabel, action: {label, run}, stay, ms, lang, focus, returnFocus, onClose(why)}) -> {el, close, left, action}
// Three kinds keep their places apart: a notice with Undo (at most three; ⌘ Z takes the newest), one with another button (Open in a
// New Tab, Download; at most three; ⌘ Z never presses it, Gemini 5), and a plain one (a new plain notice takes the place of the last
// short one; a plain notice that stays, an error, is not replaced by a short one, Gemini 23)
// a notice whose buttons leave its text a column under 200 px, on more than one line, has them under the text (class pc-low); one that fits stays on its line.
// Asked again when its width or its buttons change (the phone turned, a host that adds a second button)
function fit(n) {
  var t = n.querySelector('.pc-nt');
  n.classList.remove('pc-low');
  if (n.querySelector('.pc-na') && t.offsetWidth < 200 && t.offsetHeight > 28) n.classList.add('pc-low');
}
function notify(text, o) {
  o = o || {};
  var box = nsEl(),
    n = document.createElement('div'),
    l = o.lang || lang();
  var act = o.undo
    ? { label: o.undoLabel || T(TEXT, 'Undo', null, l), run: o.undo }
    : o.action
      ? { label: o.action.label, run: o.action.run }
      : null;
  n.className = 'pc-n';
  n.setAttribute('lang', l);
  n.innerHTML =
    '<span class="pc-nt"></span>' +
    (act ? '<button type="button" class="pc-na"></button>' : '') +
    '<button type="button" class="pc-nx" aria-label="' +
    esc(T(TEXT, 'Close notice', null, l)) +
    '" title="' +
    esc(T(TEXT, 'Closes the notice', null, l)) +
    '">' +
    icon('close') +
    '</button>';
  n.querySelector('.pc-nt').textContent = text;
  if (act) {
    var ab = n.querySelector('.pc-na');
    ab.textContent = act.label;
    if (o.undo) ab.title = T(TEXT, 'Takes back what was just done ({k})', { k: MAC ? '⌘ Z' : 'Ctrl+Z' }, l);
  }
  // the Notices setting applies to a given time too (Until Closed, Longer; Gemini 28)
  var ms =
      o.ms != null
        ? o.stay || MODE === 'closed'
          ? Infinity
          : MODE === 'longer'
            ? Math.min(20000, o.ms * 2)
            : o.ms
        : noticeMs(String(text) + (act ? ' ' + act.label : ''), MODE, o.stay),
    h = null,
    handle;
  function done(why) {
    // out of the lists first, also when the host took the notice out of the page itself: a notice left in them while gone from the
    // page made "at most three" loop for ever (the page froze when a fourth notice with Undo came)
    if (plain === handle) plain = null;
    [acts, others].forEach(function (a) {
      var i = a.indexOf(handle);
      if (i >= 0) a.splice(i, 1);
    });
    if (!n.isConnected) {
      if (h) h.stop();
      return;
    }
    if (h) h.stop();
    var hadFocus = n.contains(document.activeElement);
    if (ro) ro.disconnect();
    n.remove();
    if (hadFocus) o.returnFocus && o.returnFocus.focus ? o.returnFocus.focus() : toSeat();
    if (o.onClose)
      try {
        o.onClose(why || 'closed');
      } catch (e) {
        console.error(e);
      }
  }
  handle = {
    el: n,
    ms: ms,
    undo: !!o.undo,
    close: function (why) {
      done(why || 'closed');
    },
    left: function () {
      return h ? h.left() : ms;
    },
    action: act
      ? function () {
          done('action');
          act.run();
        }
      : null,
  };
  n.querySelector('.pc-nx').addEventListener('click', function () {
    done('closed');
  });
  if (act)
    n.querySelector('.pc-na').addEventListener('click', function () {
      done('action');
      try {
        act.run();
      } catch (e) {
        console.error(e);
      }
    });
  if (o.undo) {
    acts.push(handle);
    while (acts.length > 3) acts[0].close('replaced');
  } else if (act || ms === Infinity) {
    others.push(handle);
    while (others.length > 3) others[0].close('replaced');
  } else {
    if (plain) plain.close('replaced');
    plain = handle;
  }
  n.classList.toggle('stay', ms === Infinity);
  box.appendChild(n);
  keepTexts(n);
  say(String(text), { lang: l });
  fit(n);
  var ro =
    act && window.ResizeObserver
      ? new ResizeObserver(function () {
          fit(n);
        })
      : null;
  if (ro) ro.observe(n.querySelector('.pc-nt'));
  h = timer(n, ms, function () {
    done('timeout');
  });
  // o.focus: a notice that asks for something (Resume Saving…) takes the focus to its button; Esc in it closes it
  n.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      done('closed');
    }
  });
  if (o.focus) {
    var fb = n.querySelector('.pc-na') || n.querySelector('.pc-nx');
    if (fb) fb.focus({ preventScroll: true });
  }
  return handle;
}
// ⌘ Z / Ctrl Z: the newest notice's Undo while the focus is not in a text field (a module's own ⌘ Z in its list stops the event first)
document.addEventListener('keydown', function (e) {
  if (
    e.defaultPrevented ||
    !(e.metaKey || e.ctrlKey) ||
    e.shiftKey ||
    e.altKey ||
    String(e.key).toLowerCase() !== 'z' ||
    editable(e.target) ||
    !undoKey
  )
    return;
  var last = null;
  for (var i = acts.length - 1; i >= 0; i--)
    if (acts[i].undo && acts[i].el.isConnected && acts[i].action) {
      last = acts[i];
      break;
    }
  if (!last) return;
  e.preventDefault();
  last.action();
});
var undoKey = true;
