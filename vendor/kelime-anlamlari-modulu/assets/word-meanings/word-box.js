// word-box.js - the word box: the page core's popover, its actions

// the word box
// cfg.actions: the host's buttons at the box's foot [{id, label, onClick(current)}] (Bilingual Reader: Add to Word Cards)
var PP = null,
  uid = 'wm' + Math.random().toString(36).slice(2, 7),
  opening = null,
  openingAt = null;
var part = function (c) {
  var b = wm.box();
  return b.querySelector('.wpop-' + c);
};
wm.boxPart = part; // the popover's parts: 'w' word, 'm' meanings, 'o' explanation, 's' sentence, 't' translation, 'x' examples, 'close'
wm.box = function () {
  if (PP) return PP.el;
  var d = document.createElement('div');
  d.innerHTML = WordMeanings.boxHTML(cfg.actions || [], T, uid);
  var b = d.firstChild;
  PP = window.PageCore.popover({
    el: b,
    role: 'dialog',
    place: wm.pos,
    sheet: sheet,
    mode: wm.show,
    canHover: function () {
      return !!(D && D.items) && (!cfg.canHover || cfg.canHover());
    },
    hoverTarget: function (t) {
      return t && t.closest ? t.closest(cfg.hoverScope || scope + ' .wm') : null;
    },
    keyTarget: function (t) {
      return t && t.closest ? t.closest(scope + ' .wm') : null;
    },
    keyboard: trig.keyboard ? 'activate' : false,
    touch: !!trig.touch,
    dblclick: trig.dblclick === 'open' || trig.dblclick === true,
    open: triggered,
  });
  (cfg.actions || []).forEach(function (a) {
    var e = b.querySelector('[data-act="' + a.id + '"]');
    if (!e) return;
    if (a.onClick)
      e.addEventListener('click', function () {
        a.onClick(wm.current);
      });
    if (a.title) e.title = T(a.title);
  });
  syncActs();
  b.querySelector('.wpop-close').addEventListener('click', function () {
    wm.close('close');
  });
  var In = b.querySelector('.wpin'),
    scr = function () {
      b.toggleAttribute('data-scroll', In.scrollHeight > In.clientHeight + 1);
    }; // the box scrolls: room for × above the scroll bar
  if (window.ResizeObserver) {
    var ro = new ResizeObserver(scr);
    ro.observe(In);
    [].forEach.call(In.children, function (c) {
      ro.observe(c);
    });
  }
  return b;
};
function triggered(how, target, x, y) {
  var b = how === 'dblclick' || how === 'touch' ? control(target) : null,
    p = b && pressed(b),
    wd = p ? p.w : undefined;
  if (b && !p) return false;
  opening = how;
  openingAt = target;
  try {
    if (!wm.open(x, y, target, how === 'hover' || how === 'alt', how === 'key' ? wm.wordOf(target) : wd)) return false;
  } finally {
    opening = null;
    openingAt = null;
  }
  if (b) tellPage(b, how, x, y, p);
  return true;
}
// The box's buttons for the word shown (an action's when(current): shown only while true, e.g. Add to Word Cards only for a word
// with a meaning; state(current) -> {disabled, label}: e.g. Meaning Requested); the button row goes when none is shown
var syncActs = function () {
  if (!PP) return;
  var b = PP.el,
    any = false;
  (cfg.actions || []).forEach(function (a) {
    var e = b.querySelector('[data-act="' + a.id + '"]');
    if (!e) return;
    var on = !a.when || !!a.when(wm.current),
      st = on && a.state ? a.state(wm.current) || {} : {};
    e.hidden = !on;
    e.disabled = !!st.disabled;
    e.textContent = T(st.label || a.label);
    if (on) any = true;
    noteOf(a, e, on && !st.disabled);
  });
  var lv = b.querySelector('.wpin > .lv');
  if (lv) lv.hidden = !any;
};
// an action's note: what the button does, small under it and always seen (a tooltip is not, on touch), its description for a screen reader; not while the button is off
function noteOf(a, e, on) {
  if (!a.note) return;
  var id = a.id + '-n',
    n = e.parentNode.querySelector('[data-note="' + a.id + '"]');
  if (!n) {
    n = document.createElement('p');
    n.className = 'wact-n';
    n.id = id;
    n.dataset.note = a.id;
    e.after(n);
  }
  n.textContent = T(a.note);
  n.hidden = !on;
  if (on) e.setAttribute('aria-describedby', id);
  else e.removeAttribute('aria-describedby');
}
// whether the word shown has a meaning: its entry, or meanings the host gave without one (a gloss)
wm.hasMeaning = function (c) {
  c = c || wm.current;
  return !!(c && (c.entry || c.meaning));
};
// wm.addAction({id, label, title?, onClick(current), when(current)?, state(current)?}): another module adds its button to the box (the actions hook; the word
// cards module adds Add to Word Cards this way, so the button is there only when that module is on the page). A box the host
// wrote at build time gets the button in its foot; a box made later gets it with the others
wm.addAction = function (a) {
  if (
    !a ||
    !a.id ||
    (cfg.actions || []).some(function (x) {
      return x.id === a.id;
    })
  )
    return wm;
  (cfg.actions = cfg.actions || []).push(a);
  if (!PP) return wm;
  var b = PP.el,
    bt = b.querySelector('[data-act="' + a.id + '"]');
  if (!bt) {
    var lv = b.querySelector('.lv');
    if (!lv) {
      lv = document.createElement('div');
      lv.className = 'lv';
      (b.querySelector('.wpin') || b).appendChild(lv);
    }
    bt = document.createElement('button');
    bt.id = a.id;
    bt.type = 'button';
    bt.dataset.act = a.id;
    bt.textContent = T(a.label);
    if (a.title) bt.title = T(a.title);
    lv.appendChild(bt);
  }
  if (a.onClick)
    bt.addEventListener('click', function () {
      a.onClick(wm.current);
    });
  syncActs();
  return wm;
};
var sheet = function () {
  return COARSE || matchMedia('(max-width:600px)').matches;
}; // a bottom sheet on a phone
