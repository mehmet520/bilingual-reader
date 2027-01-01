// prepare.js - the page made ready for print, and put back

function prepare() {
  if (prepared) return api;
  var undo = [];
  prepared = undo;
  root.classList.add('prn-printing');
  var E = rangeEls(rangeNow()),
    stay = E ? E.slice() : null;
  live = {};
  var off = function (e) {
    if (!e.classList.contains('prn-off')) {
      e.classList.add('prn-off');
      undo.push(function () {
        e.classList.remove('prn-off');
      });
    }
  };
  // excluded parts and their headings, parts not on offer now
  parts.forEach(function (p) {
    var els = elsOf(p),
      self = !!E && isRange(E, els),
      piece = !!E && !self && isPiece(E, els),
      on = offered(p) && (isOn(p.id) || self || piece);
    if (on && p.before)
      try {
        p.before();
      } catch (e) {
        console.error(e);
      }
    if (on && p.after)
      undo.push(function () {
        try {
          p.after();
        } catch (e) {
          console.error(e);
        }
      });
    // with a range: of a part's rows only those that belong to a place in it; a part that cannot say where its rows belong prints with the
    // whole page only (or when it stands in the range)
    if (on && piece) {
      // beside the piece only the rows that belong to a chosen section, by the checkbox; keep() below takes the rest away
      if (p.rows && isOn(p.id))
        p.rows().forEach(function (r) {
          if (here(E, r)) stay.push(r[0]);
        });
      stay = stay.concat(headingOf(p, els));
      live[p.id] = true;
      return;
    }
    if (on && E && !self) {
      var rows = p.rows ? p.rows() : null,
        mine = (rows || []).filter(function (r) {
          return here(E, r);
        });
      if (rows)
        rows.forEach(function (r) {
          if (mine.indexOf(r) < 0) off(r[0]);
        });
      on = rows
        ? mine.length > 0
        : els.some(function (e) {
            return within(E, e);
          });
    }
    if (!on) els.concat(headingOf(p, els)).forEach(off);
    else if (E) stay = stay.concat(els, headingOf(p, els));
    live[p.id] = on;
  });
  // the whole page: closed <details> open, the parts the host hides show (not inside an excluded part)
  var scope = (typeof cfg.scope === 'string' ? document.querySelector(cfg.scope) : cfg.scope) || document.body;
  // everything beside the range and the parts that go with it goes; a section that holds only such a part stays whole (its heading)
  if (E) {
    (function keep(box) {
      Array.prototype.forEach.call(box.children, function (c) {
        if (stay.indexOf(c) >= 0 || /^(SCRIPT|STYLE|TEMPLATE|LINK)$/.test(c.tagName)) return;
        var inside = stay.filter(function (x) {
          return c.contains(x);
        });
        if (!inside.length) off(c);
        else if (
          inside.some(function (x) {
            return E.indexOf(x) >= 0;
          }) ||
          !only(c, inside)
        )
          keep(c);
      });
    })(scope);
  }
  scope.querySelectorAll('details:not([open])').forEach(function (d) {
    if (d.closest('.prn-off')) return;
    d.open = true;
    undo.push(function () {
      d.open = false;
    });
  });
  // a selector, or a function giving it: the page's hidden places may have been named after this module was made
  var expandSel = typeof cfg.expand === 'function' ? cfg.expand() : cfg.expand;
  if (expandSel)
    document.querySelectorAll(expandSel).forEach(function (e) {
      if (e.closest('.prn-off')) return;
      if (e.hidden) {
        e.hidden = false;
        undo.push(function () {
          e.hidden = true;
        });
      }
      e.classList.add('prn-show');
      undo.push(function () {
        e.classList.remove('prn-show');
      });
    });
  // the light theme: the light theme of the settings module's choice, else the host's, else Ivory; a dark theme's edit goes for print
  var attr = cfg.themeAttr || (SP && SP.themeAttr && SP.themeAttr()) || 'data-theme-name',
    cur = root.getAttribute(attr),
    light = typeof cfg.lightTheme === 'function' ? cfg.lightTheme() : cfg.lightTheme; // a function: the reader's choice now
  if (!light && SP && SP.get && SP.get('theme')) light = SP.get('theme').light;
  // always the light scheme, also on a page that is dark through prefers-color-scheme without the theme set (Gemini 15)
  var dark = cur && DARK.indexOf(cur) >= 0,
    ap = root.getAttribute('data-appearance'),
    st = root.getAttribute('style');
  if (dark || ap === 'dark' || root.style.colorScheme === 'dark') {
    if (cur) root.setAttribute(attr, light || 'ivory');
    root.setAttribute('data-appearance', 'light');
    // the dark theme's edit goes (its own tokens too, beyond the theme set's), the light theme's edit comes
    var ed = function (id) {
        return (SP && SP.themeEdit && SP.themeEdit(id)) || {};
      },
      lt = ed(light || 'ivory');
    themeTokens()
      .concat(Object.keys(ed(cur)))
      .forEach(function (t) {
        root.style.removeProperty('--' + t);
      });
    Object.keys(lt).forEach(function (t) {
      if (/^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(lt[t])) root.style.setProperty('--' + t, lt[t]);
    });
  }
  root.style.colorScheme = 'light';
  undo.push(function () {
    if (cur) root.setAttribute(attr, cur);
    if (ap) root.setAttribute('data-appearance', ap);
    else root.removeAttribute('data-appearance');
    if (st == null) root.removeAttribute('style');
    else root.setAttribute('style', st);
  });
  hooks.before.forEach(function (f) {
    try {
      f();
    } catch (e) {
      console.error(e);
    }
  });
  if (cfg.before)
    try {
      cfg.before();
    } catch (e) {
      console.error(e);
    }
  return api;
}
function themeTokens() {
  var s = document.getElementById('te-themes');
  if (!s || !window.ThemeEditor) return [];
  var all = ThemeEditor.parseThemes(s.textContent),
    out = {};
  Object.keys(all).forEach(function (id) {
    Object.keys(all[id]).forEach(function (t) {
      out[t] = 1;
    });
  });
  return Object.keys(out);
}
function restore() {
  if (!prepared) return api;
  var undo = prepared;
  prepared = null;
  if (cfg.after)
    try {
      cfg.after();
    } catch (e) {
      console.error(e);
    }
  hooks.after.forEach(function (f) {
    try {
      f();
    } catch (e) {
      console.error(e);
    }
  });
  for (var i = undo.length - 1; i >= 0; i--)
    try {
      undo[i]();
    } catch (e) {
      console.error(e);
    }
  root.classList.remove('prn-printing');
  live = null;
  return api;
}
// every way of printing (the dialog, ⌘ P, the browser's File > Print) passes through these two events
addEventListener('beforeprint', prepare);
addEventListener('afterprint', restore);
