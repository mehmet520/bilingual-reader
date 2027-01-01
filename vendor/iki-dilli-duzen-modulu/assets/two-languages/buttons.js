// buttons.js - the language buttons

var bars = [],
  controls = [];
// a radio group (one Tab stop, the arrows choose): {cls, name(), options() -> [{v, text, tip, lang, name}], value(), pick(v)}
function radios(o) {
  var box = document.createElement('div'),
    drawn = '';
  box.className = 'tl-seg pc-hits ' + o.cls;
  box.setAttribute('role', 'radiogroup');
  box.addEventListener('click', function (e) {
    var b = e.target.closest('[role=radio]');
    if (b) o.pick(b.dataset.l);
  });
  box.addEventListener('keydown', function (e) {
    var d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key],
      b = e.target.closest('[role=radio]');
    if (!d || !b || e.metaKey || e.ctrlKey || e.altKey) return;
    var all = slice(box.children),
      n = all[(all.indexOf(b) + d + all.length) % all.length];
    e.preventDefault();
    e.stopPropagation();
    n.focus();
    o.pick(n.dataset.l);
  });
  box.tlDraw = function () {
    var L = o.options(),
      sig = JSON.stringify([L, mt.lang()]),
      on = o.value();
    box.setAttribute('aria-label', o.name());
    box.lang = mt.lang();
    if (sig !== drawn) {
      var had = box.contains(document.activeElement) && document.activeElement.dataset.l;
      drawn = sig;
      box.textContent = '';
      L.forEach(function (x) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'tl-b pc-hit';
        b.setAttribute('role', 'radio');
        b.dataset.l = x.v;
        b.textContent = x.text;
        b.title = x.tip;
        if (x.lang) b.lang = x.lang;
        if (x.lang && RTL.test(x.lang)) b.dir = 'rtl';
        if (x.name) b.setAttribute('aria-label', x.name);
        box.appendChild(b);
        if (had === x.v) b.focus({ preventScroll: true });
      });
    }
    slice(box.children).forEach(function (b) {
      b.setAttribute('aria-checked', String(b.dataset.l === on));
      b.tabIndex = b.dataset.l === on ? 0 : -1;
    });
    if (box.firstChild && !box.querySelector('[tabindex="0"]')) box.firstChild.tabIndex = 0;
  };
  return box;
}
function keyTip(s, l, id) {
  return tip(mt(s, { l: sayName(l), k: '{k}' }), PC.keys.shown(id + l));
}
function makeBars() {
  bars.forEach(function (b) {
    b.remove();
  });
  bars = [];
  if (cfg.buttons === false) return;
  var list = groups.filter(function (g) {
    return !g.sib && g.langs.length > 1;
  });
  list.forEach(function (g) {
    var many = list.length > 1,
      half = function (second) {
        return radios({
          cls: second ? 'tl-n' : 'tl-m',
          name: function () {
            return mt((second ? 'Second language' : 'Main language') + (many ? ' (all texts)' : ''));
          },
          options: function () {
            return languages
              .filter(function (l) {
                return g.parts[l];
              })
              .map(function (l) {
                return {
                  v: l,
                  text: langName(l),
                  lang: l,
                  tip: second
                    ? keyTip('Shows {l} as the second language of all texts ({k})', l, 'languages.second.')
                    : keyTip('Shows all texts in {l} ({k})', l, 'languages.main.'),
                };
              });
          },
          value: function () {
            return second ? g.second : g.main;
          },
          pick: function (v) {
            choose(v, second);
          },
        });
      },
      bar = document.createElement('div'),
      all = [half(false), half(true)];
    bar.className = 'tl-bar';
    all.forEach(function (x) {
      var c = document.createElement('div');
      c.className = 'tl-half';
      c.append(x);
      if (many) c.append(Object.assign(document.createElement('span'), { className: 'tl-all' }));
      bar.append(c);
    });
    bar.tlDraw = function () {
      bar.dataset.how = g.how || 'one';
      all.forEach(function (x) {
        x.tlDraw();
        if (many) x.nextSibling.textContent = mt('All texts');
      });
    };
    versionsOf(g)[0].before(bar);
    bars.push(bar);
  });
}
// the reader's choice by a button or a key. The language that stands there already: the sentence being read shows itself, the notice says what is shown
function choose(l, second) {
  if (l !== (second ? state.second : state.main)) {
    if (second && l === state.main && !state.second)
      return void PC.notify(mt('{l} is the main language already.', { l: sayName(l) }));
    return void set(second ? { second: l } : { main: l }, BY);
  }
  if (!cfg.same || cfg.same() !== true) change(function () {});
  say();
}
// one control for the tool's bar: Türkçe · Deutsch · Both
function control(el, o) {
  o = o || {};
  el = one(el);
  if (!el) return null;
  var C = radios({
    cls: 'tl-c',
    name: function () {
      return o.name ? mt.host(o.name) : mt('Language of the text');
    },
    options: function () {
      var L = languages.map(function (l) {
        var n = langName(l);
        return {
          v: l,
          text: o.short ? l.toUpperCase() : n,
          name: o.short ? n : '',
          lang: l,
          tip: keyTip('Shows only {l} ({k})', l, 'languages.main.'),
        };
      });
      if (L.length > 1)
        L.push({
          v: '+',
          text: mt('Both'),
          tip: mt('Shows the second language with the first ({key:languages.layout})'),
        });
      return L;
    },
    value: function () {
      return state.second ? '+' : state.main;
    },
    pick: function (v) {
      set(v === '+' ? { second: state.second || nextSecond() } : { main: v, second: null }, BY);
    },
  });
  el.textContent = '';
  el.append(C);
  controls.push(C);
  if (ready) C.tlDraw();
  return C;
}
function drawBars() {
  bars.concat(controls).forEach(function (b) {
    b.tlDraw();
  });
}
