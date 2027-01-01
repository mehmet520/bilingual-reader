// settings-panel.js - the settings window of a single-file page (ayarlar-modulu skill). The host declares tabs,
// groups and rows (switch, select, segmented, number, range, colour, text, button, custom element, theme); the module draws the
// ⚙ Settings panel (tabs, grouped boxes, scope notes, ⓘ box, Reset All Settings…, bottom sheet on a phone), keeps the values in
// localStorage (for every page or for this page, per row) and tells the host of every change. The notices, the single-key shortcut
// registry, the dialogs, light dismiss and the display language are the page core's (sayfa-cekirdegi, PageCore): this module owns
// their setting rows (Notices, Single-key shortcuts, Display language) and hands their values to the core. One global: SettingsPanel;
// needs PageCore (its head() brings it). No network. API and embedding: the skill's README.md; the rules:
// arayuz-tasarimi skill, references/ui-template.md (§3 Settings, §4 Reset, §10.8 ⓘ box, §10.10 notices, §10.13 keyboard).
var SettingsPanel = (function () {
  'use strict';
  var VERSION = '2.10.0';
  var PC = window.PageCore;
  var TEXT = []; // [[en, tr, de]] (settings-panel-text.json, pushed by head() or the host)
  // the shared theme set (tema-modulu): the ids of each appearance, in the set's order
  var THEMES = window.PageCore.THEMES; // the theme set's ids: the core's one list (ÖNERİ-523)
  var THEME_NAMES = {
    original: 'Original',
    ivory: 'Ivory',
    paper: 'Paper',
    sepia: 'Sepia',
    parchment: 'Parchment',
    green: 'Green',
    fresh: 'Fresh',
    blue: 'Blue',
    night: 'Night',
    quiet: 'Quiet',
    gray: 'Gray',
    slate: 'Slate',
    calm: 'Calm',
    focus: 'Focus',
    ocean: 'Ocean',
    forest: 'Forest',
  };
  // the common tabs keep their place and name in every tool (ui-template.md §3): General, Appearance, the tool's tabs, Languages, Advanced
  var STD = { general: 0, appearance: 1, languages: 3, advanced: 4 };
  var STD_LABEL = { general: 'General', appearance: 'Appearance', languages: 'Languages', advanced: 'Advanced' };
  var ICONS = {
    close: '<path d="M4 4l8 8M12 4l-8 8"/>',
    minus: '<path d="M3.5 8h9"/>',
    plus: '<path d="M3.5 8h9M8 3.5v9"/>',
    info: '<circle cx="8" cy="8" r="6.5"/><path d="M8 7.2v4.2"/><path d="M8 4.6v.2" stroke-width="2"/>',
    reset: '<path d="M3.6 8.6A4.5 4.5 0 1 0 5 4.6"/><path d="M4.6 1.9v2.9h2.9"/>',
    pencil: '<path d="M10.4 2.6l3 3-7.9 7.9H2.5v-3z"/><path d="M8.9 4.1l3 3"/>',
    gear: '<circle cx="8" cy="8" r="2.1"/><path d="M8 1.6v1.8M8 12.6v1.8M1.6 8h1.8M12.6 8h1.8M3.5 3.5l1.3 1.3M11.2 11.2l1.3 1.3M3.5 12.5l1.3-1.3M11.2 4.8l1.3-1.3"/><circle cx="8" cy="8" r="4.4"/>',
  };
  function icon(n) {
    return (
      '<svg class="spm-ic" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false" fill="none" stroke="currentColor"' +
      ' stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">' +
      (ICONS[n] || '') +
      '</svg>'
    );
  }
  var N = 0;
  // one panel at a time (ui-template.md §10.9): the page core's register (SettingsPanel.panels stays as its other name)
  var panels = PC.panels;

  // ---- small helpers
  var esc = PC.esc,
    norm = PC.norm; // the page core's (no copies; Gemini 34)
  function browserLang() {
    return norm(navigator.language || 'en');
  }
  function same(a, b) {
    return JSON.stringify(a) === JSON.stringify(b);
  }
  function clone(v) {
    return v && typeof v === 'object' ? JSON.parse(JSON.stringify(v)) : v;
  }
  var editable = PC.editable,
    noticeMs = PC.noticeMs;

  // the theme of a page: its attribute, light or dark, and the reader's edit of it as inline variables (those of the theme before go)
  var EDITS = [];
  function storedEdit(editKey, id) {
    var TE = window.ThemeEditor;
    return (TE && TE.stored && TE.stored(editKey, id)) || null;
  }
  function setTheme(id, dark, attr, editKey) {
    var root = document.documentElement,
      t = storedEdit(editKey, id);
    root.setAttribute(attr || 'data-theme-name', id);
    root.setAttribute('data-appearance', dark ? 'dark' : 'light');
    EDITS.forEach(function (p) {
      root.style.removeProperty(p);
    });
    EDITS = [];
    if (t)
      Object.keys(t).forEach(function (k) {
        if (/^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(t[k])) {
          root.style.setProperty('--' + k, t[k]);
          EDITS.push('--' + k);
        }
      });
  }
  // for a page that calls create() at its end: in <head>, after this script and the theme module, the stored theme before the first paint.
  // o: {key, attr, editKey, light, dark, mode} as cfg.key and cfg.themes
  function paintTheme(o) {
    var v = null;
    try {
      v = JSON.parse(localStorage.getItem(o.key + '.theme'));
    } catch (e) {}
    v = Object.assign({ mode: o.mode || 'system', light: o.light || 'ivory', dark: o.dark || 'night' }, v || {});
    var dk =
      v.mode === 'dark' ||
      (v.mode === 'system' && !!window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches);
    setTheme(dk ? v.dark : v.light, dk, o.attr, o.editKey || o.key + '.themes');
  }

  function create(cfg) {
    cfg = cfg || {};
    var root = document.documentElement,
      P = cfg.key || 'settings',
      uid = 'spm' + ++N;
    var PAGE = cfg.page || PC.pagePath(); // NFC; keys of the older form carried over once (Claude L18)
    if (!cfg.page) PC.carryPageKeys(P);
    var store = cfg.store || {
      get: function (k) {
        try {
          return localStorage.getItem(k);
        } catch (e) {
          return null;
        }
      },
      set: function (k, v) {
        try {
          localStorage.setItem(k, v);
        } catch (e) {}
      },
      remove: function (k) {
        try {
          localStorage.removeItem(k);
        } catch (e) {}
      },
    };
    var tabs = [],
      groups = [],
      rows = [],
      known = {}, // what this page last knew of a row, and of the theme edits, as it stands in the storage
      knownThemes,
      byKey = {},
      listeners = [],
      langHooks = [];
    var el = null,
      scrim = null,
      dlg = null,
      btn = null,
      built = false,
      cur = null,
      isOpen = false,
      back = null;
    var PRESETS = null,
      paintN = 0,
      tEd = null;
    var mq = window.matchMedia ? matchMedia('(prefers-color-scheme: dark)') : null;
    var MAC = PC.MAC;
    var narrow = function () {
      return innerWidth < 600;
    };
    var coarse = function () {
      return !!(window.matchMedia && matchMedia('(pointer: coarse)').matches);
    };

    // ---- texts: the module's own (TEXT) and the host's ({en, tr, de}, a function of the language, or a key for cfg.t)
    function lang() {
      if (typeof cfg.lang === 'function') return norm(cfg.lang());
      if (cfg.displayLanguage) {
        // read directly: the row's options are texts in the language (get() would ask lang() again)
        var s = null;
        try {
          s = JSON.parse(store.get(P + '.uiLang'));
        } catch (e) {}
        if (s == null) s = LANGDEF;
        return s === 'en' || s === 'de' || s === 'tr' ? s : s === 'page' ? pageLang() : browserLang();
      }
      return norm(cfg.lang || root.lang || 'en');
    }
    // Page Language (the user's decision 28.12.2026): the interface in the language the page is written in (cfg.pageLang, else the
    // page's lang attribute) when the modules have it (en, de, tr), else the host's fallback (cfg.fallbackLang, else the browser's);
    // a host makes it the default with displayLanguage: {default: 'page'}
    var LANGDEF =
      (cfg.displayLanguage && typeof cfg.displayLanguage === 'object' && cfg.displayLanguage.default) || 'auto';
    function pageLang() {
      var l = String((typeof cfg.pageLang === 'function' ? cfg.pageLang() : cfg.pageLang) || root.lang || '')
        .slice(0, 2)
        .toLowerCase();
      return l === 'en' || l === 'de' || l === 'tr' ? l : cfg.fallbackLang ? norm(cfg.fallbackLang) : browserLang();
    }
    // the module's strings (mt) and the host's (ht) through the page core: a notice or a window that is open follows a new display language
    var words = PC.texts(TEXT, { lang: lang, t: cfg.t, texts: cfg.texts });
    function mt(s, v) {
      return words(s, v);
    }
    function ht(x, v) {
      return words.host(x, v);
    }
    // a topic text of the ⓘ box: [[name]] is a setting's or option's name, bold and blue (§10.8)
    function rich(x) {
      return esc(x).replace(/\[\[(.+?)\]\]/g, '<b>$1</b>');
    }

    // ---- values
    function skey(r) {
      return r.scope === 'page' ? P + '@' + PAGE + '.' + r.key : P + '.' + r.key;
    }
    function stores(r) {
      return r.type !== 'button' && (r.type !== 'custom' || r.store === true);
    }
    function opts(r) {
      var o = typeof r.options === 'function' ? r.options() : r.options;
      return o || [];
    }
    function decimals(r) {
      var s = String(r.step || 1),
        i = s.indexOf('.');
      return i < 0 ? 0 : s.length - i - 1;
    }
    function clamp(r, v) {
      v = typeof v === 'string' ? parseFloat(v.replace(',', '.')) : v;
      if (typeof v !== 'number' || !isFinite(v)) return NaN;
      var d = decimals(r);
      v = Math.round(v * Math.pow(10, d)) / Math.pow(10, d);
      return v;
    }
    function valid(r, v) {
      switch (r.type) {
        case 'switch':
          return typeof v === 'boolean';
        case 'select':
        case 'segmented':
          return opts(r).some(function (o) {
            return o[0] === v;
          });
        case 'number':
        case 'range':
          return typeof v === 'number' && isFinite(v) && !(r.min != null && v < r.min) && !(r.max != null && v > r.max);
        case 'colour':
          return typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);
        case 'text':
          return typeof v === 'string' && !(r.validate && r.validate(v));
        case 'theme':
          return (
            !!v &&
            typeof v === 'object' &&
            /^(light|dark|system)$/.test(v.mode) &&
            THEMES.light.indexOf(v.light) >= 0 &&
            THEMES.dark.indexOf(v.dark) >= 0
          );
        default:
          return r.valid ? !!r.valid(v) : v !== undefined;
      }
    }
    // a default may be a function: a value that follows another row until the reader chooses one (Arabic text at 1.3 times the text size)
    function dflt(r) {
      return typeof r.default === 'function' ? r.default() : r.default;
    }
    // storedAs {value: name}: the name a choice has in the storage, where other pages of the tool in this browser know it by that one
    function fromStore(r, s) {
      var v = JSON.parse(s);
      for (var k in r.storedAs || {}) if (r.storedAs[k] === v) return k;
      return v;
    }
    function toStore(r, v) {
      var as = r.storedAs || {};
      return JSON.stringify(typeof v === 'string' && Object.prototype.hasOwnProperty.call(as, v) ? as[v] : v);
    }
    function get(key) {
      var r = byKey[key];
      if (!r) return undefined;
      if (!stores(r)) return undefined;
      var s = store.get(skey(r));
      if (s != null) {
        var v;
        try {
          v = fromStore(r, s);
        } catch (e) {
          v = undefined;
        }
        if (valid(r, v)) return v;
      }
      return clone(dflt(r));
    }
    function values() {
      var o = {};
      rows.forEach(function (r) {
        if (stores(r)) o[r.key] = get(r.key);
      });
      return o;
    }
    // whether the last value reached the storage (full or blocked: it does not); a host's own store may answer nothing, so it is read back
    var kept = true,
      keptNote = null;
    function put(k, v) {
      store.set(k, v);
      return store.get(k) === v;
    }
    function set(key, v, src) {
      var r = byKey[key];
      if (!r || !stores(r)) return false;
      if (r.type === 'number' || r.type === 'range') {
        v = clamp(r, v);
        if (r.min != null && v < r.min) v = r.min;
        if (r.max != null && v > r.max) v = r.max;
      }
      if (r.type === 'colour' && typeof v === 'string') v = v.toLowerCase();
      if (!valid(r, v)) return false;
      var old = get(key);
      kept = true;
      if (same(v, dflt(r))) store.remove(skey(r));
      else kept = put(skey(r), toStore(r, v));
      changed(r, old, src || 'api');
      PC.stored();
      if (!kept && src !== 'migrate' && !(keptNote && keptNote.el.isConnected))
        keptNote = notify(mt('This setting could not be kept in this browser (its storage is full or blocked).'), {
          stay: true,
        });
      return kept;
    }
    function changed(r, old, src) {
      var v = get(r.key);
      known[r.key] = store.get(skey(r));
      if (r.type === 'theme') applyTheme();
      if (built) {
        syncRow(r);
        marks();
        rows.forEach(function (x) {
          if (x !== r && (typeof x.default === 'function' || x.display)) syncRow(x);
        });
        shown();
      }
      if (!same(old, v)) emit(r.key, v, src, old);
    }
    // Differentiate without color: while the tool's switch row of that name (cfg.marks, default 'marks') is on, the chosen part of a segmented control carries ✓ (settings-panel.css)
    function marks() {
      var r = cfg.marks === false ? null : byKey[cfg.marks || 'marks'];
      if (el) el.classList.toggle('spm-marks', !!r && r.type === 'switch' && get(r.key) === true);
    }
    function emit(key, v, src, old) {
      var info = { source: src, old: old, row: byKey[key] };
      listeners.forEach(function (l) {
        if (l[0] === '*' || l[0] === key)
          try {
            l[1](v, key, info);
          } catch (e) {
            console.error(e);
          }
      });
      if (cfg.onChange)
        try {
          cfg.onChange(key, v, info);
        } catch (e) {
          console.error(e);
        }
    }
    function on(key, fn) {
      if (typeof key === 'function') {
        fn = key;
        key = '*';
      }
      listeners.push([key, fn]);
      return api;
    }

    // ---- registration
    function find(list, id) {
      for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
      return null;
    }
    var dirty = function () {
      if (built) render();
    };
    function tab(t) {
      var x = find(tabs, t.id);
      if (!x) {
        x = { id: t.id, order: t.id in STD ? STD[t.id] : 2, seq: tabs.length };
        tabs.push(x);
      }
      ['label', 'title', 'render', 'info', 'resetKeys', 'onReset', 'order'].forEach(function (k) {
        if (t[k] !== undefined) x[k] = t[k];
      });
      dirty();
      return api;
    }
    function group(g) {
      var id = g.id || (g.tab || 'general') + ':' + groups.length,
        x = find(groups, id);
      if (!x) {
        x = { id: id, tab: g.tab || 'general', rows: [], pos: 0, seq: groups.length };
        groups.push(x);
        if (!find(tabs, x.tab)) tab({ id: x.tab });
      }
      ['title', 'note', 'pos'].forEach(function (k) {
        if (g[k] !== undefined) x[k] = g[k];
      });
      dirty();
      return api;
    }
    function row(r) {
      r = Object.assign({}, r);
      r.type = r.type || 'switch';
      if (r.type === 'color') r.type = 'colour';
      if (!r.key) r.key = '_' + r.type + rows.length;
      var gid = r.group || (r.tab || 'general') + ':main',
        g = find(groups, gid);
      if (!g) {
        group({ id: gid, tab: r.tab || 'general' });
        g = find(groups, gid);
      }
      r.group = gid;
      if (r.default === undefined)
        r.default = {
          switch: false,
          number: r.min || 0,
          range: r.min || 0,
          colour: '#000000',
          text: '',
          theme: { mode: 'system', light: 'ivory', dark: 'night' },
        }[r.type];
      if ((r.type === 'select' || r.type === 'segmented') && r.default === undefined && opts(r).length)
        r.default = opts(r)[0][0];
      var old = byKey[r.key];
      if (old) {
        rows.splice(rows.indexOf(old), 1);
        var og = find(groups, old.group);
        og.rows.splice(og.rows.indexOf(old), 1);
      }
      rows.push(r);
      g.rows.push(r);
      if (stores(r)) known[r.key] = store.get(skey(r));
      byKey[r.key] = r;
      if (r.type === 'theme') {
        applyTheme();
        if (mq && mq.addEventListener && !r._mq) {
          r._mq = 1;
          followDevice(r);
        }
      }
      dirty();
      return api;
    }

    // ---- the module's own rows: Single-key shortcuts and Notices in General, Display language in Languages, themes in Appearance
    // Single-key shortcuts: the switch of the page core's shortcut registry. The row comes with cfg.shortcuts, or by itself as soon as
    // a module registers a single key (a key without a switch the reader can reach would break WCAG 2.1.4, Codex 29); shortcuts:
    // false keeps it out (and then no single key runs)
    function keysRow() {
      if (cfg.shortcuts === false) {
        PC.keys.setEnabled(false);
        return;
      } // no switch the reader could reach: no single key runs (Gemini 26)
      if (byKey.keys) return;
      row({
        key: 'keys',
        type: 'switch',
        group: 'general:module',
        default: true,
        label: function () {
          return mt('Single-key shortcuts');
        },
        tip: function () {
          return mt("Lets you run the page's commands with one key, without ⌘ or Ctrl");
        },
        hint: function () {
          return mt('Turn off if you use voice control or a screen reader: a single letter could set off a command.');
        },
      });
      PC.keys.setEnabled(get('keys') !== false);
      on('keys', function (v) {
        PC.keys.setEnabled(v !== false);
      });
      if (cfg.shortcutsList !== false)
        PC.keys.add(
          '?',
          function () {
            showShortcuts();
          },
          {
            id: 'shortcutList',
            label: function () {
              return mt('Keyboard Shortcuts');
            },
            owner: 'ayarlar-modulu',
          }
        );
    }
    if (cfg.shortcuts) keysRow();
    PC.keys.onChange(function () {
      if (PC.keys.count()) keysRow();
    });
    if (PC.keys.count()) keysRow();
    if (cfg.notices !== false)
      row({
        key: 'notices',
        type: 'segmented',
        group: 'general:module',
        default: 'standard',
        wrap: true,
        label: function () {
          return mt('Notices');
        },
        tip: function () {
          return mt(
            "Decides how long the short notices at the bottom stay, so that you have time to read them; the standard time grows with the notice's length, up to 10 seconds; a longer notice stays until you close it."
          );
        },
        options: function () {
          return [
            ['standard', mt('Standard')],
            ['longer', mt('Longer')],
            ['closed', mt('Until Closed')],
          ];
        },
      });
    var gm = find(groups, 'general:module');
    if (gm) gm.pos = 1;
    if (byKey.notices) {
      PC.setNoticeMode(get('notices'));
      on('notices', function (v) {
        PC.setNoticeMode(v);
      });
    }
    if (cfg.displayLanguage) {
      group({ id: 'languages:module', tab: 'languages', pos: -1 });
      row({
        key: 'uiLang',
        type: 'select',
        group: 'languages:module',
        default: LANGDEF,
        label: function () {
          return mt('Display language');
        },
        tip: function () {
          return mt('Sets the language of menus, buttons and messages');
        },
        options: function () {
          return [
            ['auto', mt('Browser Language')],
            ['page', mt('Page Language')],
            ['en', 'English'],
            ['de', 'Deutsch'],
            ['tr', 'Türkçe'],
          ];
        },
      });
    }
    if (cfg.themes) {
      var TC = typeof cfg.themes === 'object' ? cfg.themes : {};
      group({ id: 'appearance:module', tab: 'appearance', pos: -1 });
      row({
        key: 'theme',
        type: 'theme',
        group: 'appearance:module',
        editor: TC.editor !== false,
        attr: TC.attr,
        editKey: TC.editKey,
        editorOptions: TC.editorOptions,
        swatch: TC.swatch,
        default: { mode: TC.mode || 'system', light: TC.light || 'ivory', dark: TC.dark || 'night' },
      });
    }

    // ---- themes (tema-modulu): Light · Dark · System, the tiles of the shown appearance, ✎ the theme editor
    function presets() {
      if (PRESETS === null) {
        var s = document.getElementById('te-themes');
        PRESETS = s && window.ThemeEditor ? window.ThemeEditor.parseThemes(s.textContent) : false;
      }
      return PRESETS;
    }
    function themeRow() {
      for (var i = 0; i < rows.length; i++) if (rows[i].type === 'theme') return rows[i];
      return null;
    }
    function themeKey(r) {
      return r.editKey || P + '.themes';
    }
    function darkNow(v) {
      return v.mode === 'dark' || (v.mode === 'system' && !!(mq && mq.matches));
    }
    // the device turns dark or light. For the paper the browser says "light" too, after 'beforeprint', where the print module has set its light theme: that one stays (the reader's own
    // Dark came back over it and was printed). Without a print module System goes light with the device. After printing the theme is the reader's again
    function followDevice(r) {
      var printing = false,
        go = function () {
          applyTheme();
          if (built) syncRow(r);
        };
      mq.addEventListener('change', function () {
        if (!printing || (get(r.key).mode === 'system' && root.getAttribute('data-appearance') !== 'light')) go();
      });
      addEventListener('beforeprint', function () {
        printing = true;
      });
      addEventListener('afterprint', function () {
        printing = false;
        setTimeout(go, 0);
      }); // after the print module has put its own back
    }
    function applyTheme() {
      var r = themeRow();
      if (!r) return;
      var v = get(r.key),
        dk = darkNow(v),
        id = dk ? v.dark : v.light;
      knownThemes = store.get(themeKey(r));
      setTheme(id, dk, r.attr, themeKey(r));
      if (!presets()) root.style.colorScheme = dk ? 'dark' : 'light';
    }

    // ---- drawing
    function rid(r) {
      return r.id || uid + '-r-' + String(r.key).replace(/[^\w-]/g, '_');
    }
    function visibleTabs() {
      return tabs
        .filter(function (t) {
          return (
            t.render ||
            groups.some(function (g) {
              return g.tab === t.id && g.rows.length;
            })
          );
        })
        .sort(function (a, b) {
          return a.order - b.order || a.seq - b.seq;
        });
    }
    function tabLabel(t) {
      return t.label ? ht(t.label) : STD_LABEL[t.id] ? mt(STD_LABEL[t.id]) : t.id;
    }
    function themeName(id) {
      return mt(THEME_NAMES[id] || id);
    }
    function tilesHtml(r) {
      var TE = window.ThemeEditor,
        pr = presets();
      if (!pr || !TE) return '';
      var v = get(r.key),
        dk = darkNow(v);
      return THEMES[dk ? 'dark' : 'light']
        .map(function (id) {
          var ed = TE.stored ? TE.stored(themeKey(r), id) : null,
            t = Object.assign({}, pr[id] || {}, ed || {});
          return (
            '<button type="button" class="spm-tile' +
            (ed ? ' edited' : '') +
            '" role="radio" aria-checked="false" data-v="' +
            id +
            '" aria-label="' +
            esc(themeName(id) + (ed ? ' (' + mt('edited') + ')' : '')) +
            '">' +
            (t.paper ? TE.swatch(t, r.swatch) : '') +
            '<span class="spm-tn">' +
            esc(themeName(id)) +
            '</span></button>'
          );
        })
        .join('');
    }
    function control(r) {
      var id = rid(r),
        lab = esc(ht(r.label)),
        o;
      switch (r.type) {
        case 'switch':
          return (
            '<label class="spm-l" for="' +
            id +
            '">' +
            lab +
            '</label><input type="checkbox" role="switch" class="spm-sw" id="' +
            id +
            '">'
          );
        case 'select':
          o = opts(r)
            .map(function (x, i) {
              return '<option value="' + i + '"' + (x[3] ? ' disabled' : '') + '>' + esc(ht(x[1])) + '</option>';
            })
            .join('');
          return '<label class="spm-l" for="' + id + '">' + lab + '</label><select id="' + id + '">' + o + '</select>';
        case 'segmented':
          o = opts(r)
            .map(function (x, i) {
              return (
                '<button type="button" role="radio" aria-checked="false" tabindex="-1" data-i="' +
                i +
                '"' +
                (x[2] ? ' title="' + esc(ht(x[2])) + '"' : '') +
                '>' +
                esc(ht(x[1])) +
                '</button>'
              );
            })
            .join('');
          return (
            '<span class="spm-l" id="' +
            id +
            '-l">' +
            lab +
            '</span><span class="spm-seg" role="radiogroup" aria-labelledby="' +
            id +
            '-l" id="' +
            id +
            '">' +
            o +
            '</span>'
          );
        case 'number':
          return (
            '<span class="spm-l" id="' +
            id +
            '-l">' +
            lab +
            '</span><span class="spm-num" role="group" aria-labelledby="' +
            id +
            '-l">' +
            '<button type="button" class="spm-sb" data-act="dec" aria-label="' +
            esc(mt('Decrease')) +
            '">' +
            icon('minus') +
            '</button>' +
            '<span class="spm-val"><input type="text" inputmode="decimal" role="spinbutton" id="' +
            id +
            '" aria-labelledby="' +
            id +
            '-l" autocomplete="off" spellcheck="false"' +
            (r.min != null ? ' aria-valuemin="' + r.min + '"' : '') +
            (r.max != null ? ' aria-valuemax="' + r.max + '"' : '') +
            '>' +
            (r.unit ? '<span class="spm-u" aria-hidden="true">' + esc(ht(r.unit)) + '</span>' : '') +
            '</span>' +
            '<button type="button" class="spm-sb" data-act="inc" aria-label="' +
            esc(mt('Increase')) +
            '">' +
            icon('plus') +
            '</button>' +
            (r.reset
              ? '<button type="button" class="spm-sb spm-rst" data-act="reset">' + icon('reset') + '</button>'
              : '') +
            '</span>'
          );
        case 'range':
          return (
            '<label class="spm-l" for="' +
            id +
            '">' +
            lab +
            '</label><span class="spm-rng"><input type="range" id="' +
            id +
            '" min="' +
            (r.min || 0) +
            '" max="' +
            (r.max == null ? 100 : r.max) +
            '" step="' +
            (r.step || 1) +
            '"><span class="spm-val"><input type="text" inputmode="decimal" data-act="box" aria-label="' +
            lab +
            '" autocomplete="off">' +
            (r.unit ? '<span class="spm-u" aria-hidden="true">' + esc(ht(r.unit)) + '</span>' : '') +
            '</span></span>'
          );
        case 'colour':
          return (
            '<label class="spm-l" for="' +
            id +
            '">' +
            lab +
            '</label><span class="spm-colw"><input type="color" class="spm-col" id="' +
            id +
            '"><output class="spm-hex" for="' +
            id +
            '"></output></span>'
          );
        case 'text':
          return (
            '<label class="spm-l" for="' +
            id +
            '">' +
            lab +
            '</label><input type="text" class="spm-txt" id="' +
            id +
            '" autocomplete="off" spellcheck="false"' +
            (r.placeholder ? ' placeholder="' + esc(ht(r.placeholder)) + '"' : '') +
            ' aria-describedby="' +
            id +
            '-e">'
          );
        case 'button':
          return r.button
            ? '<span class="spm-l">' +
                lab +
                '</span><button type="button" class="spm-btn" id="' +
                id +
                '">' +
                esc(ht(r.button)) +
                '</button>'
            : '<button type="button" class="spm-btn wide" id="' + id + '">' + lab + '</button>';
        case 'custom':
          return (
            (r.label ? '<span class="spm-l spm-cl">' + lab + '</span>' : '') +
            '<div class="spm-custom" id="' +
            id +
            '"></div>'
          );
        case 'theme':
          var tiles = tilesHtml(r),
            TE = window.ThemeEditor;
          return (
            '<div class="spm-theme"><div class="spm-segrow"><span class="spm-seg spm-seg3" role="radiogroup" aria-label="' +
            esc(mt('Appearance')) +
            '" id="' +
            id +
            '">' +
            [
              ['light', 'Light'],
              ['dark', 'Dark'],
              ['system', 'System', 'Follows the light or dark setting of your device'],
            ]
              .map(function (x) {
                return (
                  '<button type="button" role="radio" aria-checked="false" tabindex="-1" data-mode="' +
                  x[0] +
                  '"' +
                  (x[2] ? ' title="' + esc(mt(x[2])) + '"' : '') +
                  '>' +
                  esc(mt(x[1])) +
                  '</button>'
                );
              })
              .join('') +
            '</span>' +
            (tiles && r.editor && TE && TE.mount
              ? '<button type="button" class="spm-sb spm-tedit" aria-label="' +
                esc(mt('Edit Theme')) +
                '" title="' +
                esc(mt('Opens the colours of the selected theme for changing; the other themes stay as they are')) +
                '" aria-expanded="false" aria-controls="' +
                id +
                '-ed">' +
                icon('pencil') +
                '</button>'
              : '') +
            '</div>' +
            (tiles
              ? '<div class="spm-tiles" role="radiogroup" aria-label="' +
                esc(mt('Theme')) +
                '">' +
                tiles +
                '</div><div class="spm-teditor" id="' +
                id +
                '-ed" role="group" aria-label="' +
                esc(mt('Edit Theme')) +
                '" hidden></div>'
              : '') +
            '</div>'
          );
      }
      return '';
    }
    function rowHtml(r) {
      var id = rid(r),
        tip = r.tip ? ht(r.tip) : '',
        wide = r.type === 'theme' || (r.type === 'custom' && !r.label) || (r.type === 'button' && !r.button);
      return (
        '<div class="spm-item" data-key="' +
        esc(r.key) +
        '">' +
        '<div class="spm-row' +
        (wide ? ' spm-wide' : '') +
        (r.wrap ? ' spm-wrap' : '') +
        '"' +
        (tip ? ' title="' + esc(tip) + '"' : '') +
        '>' +
        control(r) +
        '</div>' +
        (tip ? '<span class="spm-sr spm-desc" id="' + id + '-d" data-for="' + id + '">' + esc(tip) + '</span>' : '') +
        (r.hint ? '<p class="spm-hint" id="' + id + '-h">' + esc(ht(r.hint)) + '</p>' : '') +
        (r.type === 'text' || r.type === 'number' || r.type === 'range'
          ? '<p class="spm-err" id="' + id + '-e" role="alert" hidden></p>'
          : '') +
        '</div>'
      );
    }
    // a scope note under a group (§3, §10.4b): the host's, else one sentence naming the rows saved for this page only
    function noteOf(g) {
      if (g.note === false) return '';
      if (g.note) return ht(g.note);
      var names = g.rows
        .filter(function (r) {
          return r.scope === 'page' && stores(r);
        })
        .map(function (r) {
          return ht(r.label);
        });
      if (!names.length) return '';
      var list = names.join(', ');
      try {
        list = new Intl.ListFormat(lang(), { type: 'conjunction' }).format(names);
      } catch (e) {}
      return mt(
        names.length > 1
          ? '{names} are saved for this page; another page opens with its own choices.'
          : '{names} is saved for this page; another page opens with its own choice.',
        { names: list }
      );
    }
    function groupHtml(g, i) {
      if (!g.rows.length) return '';
      var gid = uid + '-g' + i,
        note = noteOf(g),
        title = g.title ? ht(g.title) : '';
      return (
        '<section class="spm-g" role="group"' +
        (title ? ' aria-labelledby="' + gid + '-t"' : '') +
        (note ? ' aria-describedby="' + gid + '-n"' : '') +
        '>' +
        (title ? '<h3 class="spm-gh" id="' + gid + '-t">' + esc(title) + '</h3>' : '') +
        '<div class="spm-gb">' +
        g.rows.map(rowHtml).join('') +
        '</div>' +
        (note ? '<p class="spm-note" id="' + gid + '-n">' + esc(note) + '</p>' : '') +
        '</section>'
      );
    }
    function render() {
      if (!el) return;
      if (tEd) {
        try {
          tEd.destroy();
        } catch (e) {}
        tEd = null;
      } // the editor's element goes with the old content (Gemini 27)
      var T = visibleTabs(),
        fid = el.contains(document.activeElement) ? document.activeElement.id : '';
      if (!cur || !find(T, cur)) {
        var s = store.get(P + '.tab');
        cur = s && find(T, s) ? s : T[0] ? T[0].id : null;
      }
      var gi = 0;
      el.setAttribute('lang', lang());
      el.innerHTML =
        '<div class="spm-hd"><h2 id="' +
        uid +
        '-h">' +
        esc(mt('Settings')) +
        '</h2>' +
        '<button type="button" class="spm-ib" id="' +
        uid +
        '-i" aria-haspopup="dialog" aria-expanded="false" aria-controls="' +
        uid +
        '-ibox" aria-label="' +
        esc(mt('About this tab')) +
        '" title="' +
        esc(mt('Shows what to know about the settings on this tab')) +
        '" hidden>' +
        icon('info') +
        '</button>' +
        '<button type="button" class="spm-x" title="' +
        esc(mt('Closes the settings (Esc)')) +
        '">' +
        icon('close') +
        '<span>' +
        esc(mt('Close')) +
        '</span></button>' +
        '<div class="spm-tabsx"><button type="button" class="spm-more spm-ml" tabindex="-1" aria-hidden="true">‹</button><button type="button" class="spm-more spm-mr" tabindex="-1" aria-hidden="true">›</button><div class="spm-tabsw"><div class="spm-tabs" role="tablist" aria-label="' +
        esc(mt('Settings')) +
        '">' +
        T.map(function (t) {
          return (
            '<button type="button" role="tab" id="' +
            uid +
            '-t-' +
            t.id +
            '" data-tab="' +
            esc(t.id) +
            '" aria-controls="' +
            uid +
            '-p-' +
            t.id +
            '" aria-selected="false" tabindex="-1"' +
            (t.title ? ' title="' + esc(ht(t.title)) + '"' : '') +
            '>' +
            esc(tabLabel(t)) +
            '</button>'
          );
        }).join('') +
        '</div></div></div></div>' +
        T.map(function (t) {
          var gs = groups
            .filter(function (g) {
              return g.tab === t.id;
            })
            .sort(function (a, b) {
              return (a.pos || 0) - (b.pos || 0) || a.seq - b.seq;
            });
          return (
            '<div class="spm-tp" role="tabpanel" id="' +
            uid +
            '-p-' +
            t.id +
            '" aria-labelledby="' +
            uid +
            '-t-' +
            t.id +
            '" hidden>' +
            (t.render ? '<div class="spm-tabc"></div>' : '') +
            gs
              .map(function (g) {
                return groupHtml(g, gi++);
              })
              .join('') +
            (t.id === 'general' && cfg.resetAll !== false
              ? '<button type="button" class="spm-btn spm-reset" title="' +
                esc(mt('Sets every setting on every tab back to its default; what you made yourself stays')) +
                '">' +
                esc(mt('Reset All Settings…')) +
                '</button>'
              : '') +
            '</div>'
          );
        }).join('') +
        '<div class="spm-ibox" id="' +
        uid +
        '-ibox" role="dialog" aria-labelledby="' +
        uid +
        '-ih" hidden><div class="spm-ibhd"><h3 id="' +
        uid +
        '-ih" tabindex="-1"></h3>' +
        '<button type="button" class="spm-sb spm-ibx" aria-label="' +
        esc(mt('Close')) +
        '" title="' +
        esc(mt('Closes this box (Esc)')) +
        '">' +
        icon('close') +
        '</button></div><div class="spm-ibb"></div></div>';
      T.forEach(function (t) {
        if (!t.render) return;
        var box = el.querySelector('#' + uid + '-p-' + t.id + ' > .spm-tabc');
        try {
          t.render(box, api);
        } catch (e) {
          console.error(e);
        }
      });
      rows.forEach(function (r) {
        if (r.type !== 'custom' || !r.render) return;
        var box = document.getElementById(rid(r));
        if (box)
          try {
            r.render(box, api);
          } catch (e) {
            console.error(e);
          }
      });
      // the tooltip's text is the control's description for a screen reader too (it reads a row's title on no control; Claude M9)
      el.querySelectorAll('.spm-desc').forEach(function (d) {
        var c = document.getElementById(d.dataset.for);
        if (!c) return;
        var was = c.getAttribute('aria-describedby');
        c.setAttribute('aria-describedby', (was ? was + ' ' : '') + d.id);
      });
      rows.forEach(syncRow);
      marks();
      shown();
      touchTips();
      var strip = el.querySelector('.spm-tabsw');
      strip.addEventListener('scroll', edges, { passive: true });
      // ‹ › scroll the strip by a pointer (ui-template §10.15); the arrow keys walk the tabs, a finger draws the strip
      el.querySelectorAll('.spm-more').forEach(function (b) {
        b.addEventListener('click', function () {
          strip.scrollBy({
            left: (b.classList.contains('spm-ml') ? -0.7 : 0.7) * strip.clientWidth,
            behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth',
          });
        });
      });
      if (cur) setTab(cur);
      if (fid && document.getElementById(fid)) document.getElementById(fid).focus();
      place();
    }
    function fmt(r, v) {
      var d = decimals(r);
      try {
        return new Intl.NumberFormat(lang(), {
          minimumFractionDigits: d,
          maximumFractionDigits: d,
          useGrouping: false,
        }).format(v);
      } catch (e) {
        return v.toFixed(d);
      }
    }
    function syncRow(r) {
      if (!el) return;
      var id = rid(r),
        c = document.getElementById(id),
        v = get(r.key);
      if (!c) return;
      switch (r.type) {
        case 'switch':
          c.checked = !!v;
          break;
        case 'select': {
          var sv = r.display ? r.display(v) : v;
          opts(r).forEach(function (x, i) {
            if (x[0] === sv) c.selectedIndex = i;
          });
          break;
        } // display: what is in use now when the page cannot follow the choice
        case 'segmented':
          radios(c, function (b) {
            return opts(r)[+b.dataset.i][0] === v;
          });
          break;
        case 'number':
          if (document.activeElement !== c) c.value = fmt(r, v);
          var item = c.closest('.spm-item'),
            rs = item.querySelector('.spm-rst');
          item.querySelector('[data-act=dec]').disabled = r.min != null && v <= r.min;
          item.querySelector('[data-act=inc]').disabled = r.max != null && v >= r.max;
          if (rs) {
            rs.hidden = same(v, dflt(r));
            var rl =
              typeof r.reset === 'object' || typeof r.reset === 'function'
                ? ht(r.reset)
                : mt('Reset to {value}', { value: fmt(r, dflt(r)) + (r.unit ? ' ' + ht(r.unit) : '') });
            rs.setAttribute('aria-label', rl);
            rs.title = rl;
          }
          c.setAttribute('aria-valuenow', String(v));
          c.setAttribute('aria-valuetext', fmt(r, v) + (r.unit ? ' ' + ht(r.unit) : '')); // a spin button (APG; Claude L6)
          break;
        case 'range':
          c.value = v;
          var bx = c.parentNode.querySelector('[data-act=box]');
          if (document.activeElement !== bx) bx.value = fmt(r, v);
          c.setAttribute('aria-valuetext', fmt(r, v) + (r.unit ? ' ' + ht(r.unit) : ''));
          break;
        case 'colour':
          c.value = v;
          c.parentNode.querySelector('.spm-hex').textContent = v;
          break;
        case 'text':
          if (document.activeElement !== c) c.value = v;
          break;
        case 'theme':
          radios(c, function (b) {
            return b.dataset.mode === v.mode;
          });
          var tl = c.closest('.spm-theme').querySelector('.spm-tiles');
          if (!tl) break;
          var dk = darkNow(v),
            want = THEMES[dk ? 'dark' : 'light'];
          if (
            want.indexOf(tl.querySelector('.spm-tile') && tl.querySelector('.spm-tile').dataset.v) < 0 ||
            tl.dataset.paint !== String(paintN)
          ) {
            tl.innerHTML = tilesHtml(r);
            tl.dataset.paint = String(paintN);
          }
          radios(tl, function (b) {
            return b.dataset.v === (dk ? v.dark : v.light);
          });
          break;
      }
    }
    function radios(box, on) {
      var any = false,
        all = box.querySelectorAll('[role=radio]');
      Array.prototype.forEach.call(all, function (b) {
        var x = !!on(b);
        any = any || x;
        b.setAttribute('aria-checked', x ? 'true' : 'false');
        b.tabIndex = x ? 0 : -1;
      });
      if (!any && all[0]) all[0].tabIndex = 0;
    }
    // a row bound to another one is hidden while that one is off (web-uygulama-standartlari.md §4)
    function shown() {
      if (!el) return;
      rows.forEach(function (r) {
        if (!r.showIf) return;
        var it = el.querySelector('.spm-item[data-key="' + r.key + '"]');
        if (!it) return;
        var ok = true;
        try {
          ok = !!r.showIf(get, values());
        } catch (e) {}
        it.hidden = !ok;
      });
      el.querySelectorAll('.spm-g').forEach(function (g) {
        g.hidden = !g.querySelector('.spm-item:not([hidden])');
      });
    }
    // touch: no tooltips; a row with an explanation gets ⓘ, which shows it under the row (§10.16)
    function touchTips() {
      if (!coarse()) return;
      el.querySelectorAll('.spm-row[title]').forEach(function (row, k) {
        var t = row.getAttribute('title');
        row.removeAttribute('title');
        var lab = (row.querySelector('.spm-l') || row).textContent.trim(),
          id = uid + '-tip' + k;
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'spm-tipb';
        b.innerHTML = icon('info');
        b.setAttribute('aria-label', mt('About {name}', { name: lab }));
        b.setAttribute('aria-expanded', 'false');
        b.setAttribute('aria-controls', id);
        var p = document.createElement('p');
        p.className = 'spm-tip';
        p.id = id;
        p.hidden = true;
        p.textContent = t;
        // the label and its ⓘ stay on one line; the control wraps after them (Claude L24)
        row.after(p);
        var l = row.querySelector('.spm-l');
        if (l) {
          var lw = document.createElement('span');
          lw.className = 'spm-lw';
          l.before(lw);
          lw.appendChild(l);
          lw.appendChild(b);
        } else row.prepend(b);
        b.addEventListener('click', function (e) {
          e.preventDefault();
          e.stopPropagation();
          p.hidden = !p.hidden;
          b.setAttribute('aria-expanded', String(!p.hidden));
          sheet();
        });
      });
    }

    // ---- tabs, ⓘ box, placing
    function setTab(t, focus) {
      if (!el) return;
      infoOpen(false, true);
      cur = t;
      if (store.get(P + '.tab') !== t) store.set(P + '.tab', t); // the last tab opened comes back (§3)
      el.querySelectorAll('.spm-tabs [role=tab]').forEach(function (b) {
        var x = b.dataset.tab === t;
        b.setAttribute('aria-selected', String(x));
        b.tabIndex = x ? 0 : -1;
        if (x) {
          if (focus) b.focus();
          if (b.scrollIntoView && isOpen) {
            b.scrollIntoView({ block: 'nearest', inline: 'nearest' });
          }
        }
      });
      el.querySelectorAll('.spm-tp').forEach(function (p) {
        p.hidden = p.id !== uid + '-p-' + t;
      });
      edges();
      el.querySelector('.spm-ib').hidden = !topics(find(tabs, t)).topics.length;
      sheet();
    }
    // a tab strip wider than the panel scrolls (its wrapper, whose padding keeps the tabs' 44 px touch areas unclipped; Gemini 4); a faded
    // edge shows that more tabs lie beyond it (§10.15)
    function edges() {
      var s = el && el.querySelector('.spm-tabsw');
      if (!s) return;
      s.parentNode.classList.toggle('fl', s.scrollLeft > 1);
      s.parentNode.classList.toggle('fr', s.scrollLeft + s.clientWidth < s.scrollWidth - 1);
      s.classList.toggle('fl', s.scrollLeft > 1);
      s.classList.toggle('fr', s.scrollLeft + s.clientWidth < s.scrollWidth - 1);
    }
    function topics(t) {
      var out = [],
        note = '';
      if (!t) return { topics: out, note: note };
      var inf = typeof t.info === 'function' ? t.info() : t.info;
      if (inf) {
        if (Array.isArray(inf))
          inf.forEach(function (x) {
            out.push([ht(x[0]), ht(x[1])]);
          });
        else {
          if (inf.note) note = ht(inf.note);
          (inf.topics || []).forEach(function (x) {
            out.push([ht(x[0]), ht(x[1])]);
          });
        }
      }
      groups
        .filter(function (g) {
          return g.tab === t.id;
        })
        .sort(function (a, b) {
          return (a.pos || 0) - (b.pos || 0) || a.seq - b.seq;
        })
        .forEach(function (g) {
          g.rows.forEach(function (r) {
            if (!r.info) return;
            var ok = true;
            if (r.showIf)
              try {
                ok = !!r.showIf(get, values());
              } catch (e) {}
            if (ok) out.push([ht(r.label), ht(r.info)]);
          });
        });
      return { topics: out, note: note };
    }
    function infoOpen(o, quiet) {
      if (!el) return;
      var x = el.querySelector('.spm-ibox'),
        b = el.querySelector('.spm-ib');
      if (!x || o === !x.hidden) return;
      if (o) {
        var t = find(tabs, cur),
          tp = topics(t);
        if (!tp.topics.length) return;
        x.querySelector('h3').textContent = tabLabel(t);
        x.classList.toggle('lined', tp.topics.length >= 4);
        x.querySelector('.spm-ibb').innerHTML =
          (tp.note ? '<p class="spm-inote">' + rich(tp.note) + '</p>' : '') +
          tp.topics
            .map(function (p) {
              return '<p class="spm-it"><b>' + esc(p[0]) + '</b> — ' + rich(p[1]) + '</p>';
            })
            .join('');
        var hd = el.querySelector('.spm-hd'); // under the title bar and the tab strip, which stay usable (§10.8)
        x.style.top =
          Math.round(el.scrollTop + hd.getBoundingClientRect().bottom - el.getBoundingClientRect().top + 4) + 'px';
      }
      x.hidden = !o;
      b.setAttribute('aria-expanded', String(!!o));
      // a short tab: the panel grows to hold the box (else the box is cut off at the panel's lower edge)
      el.style.minHeight = o
        ? Math.min(x.offsetTop + x.offsetHeight + 12, parseFloat(el.style.maxHeight) || innerHeight * 0.78) + 'px'
        : '';
      if (o) x.querySelector('h3').focus();
      else if (!quiet) b.focus();
    }
    // phone: a bottom sheet of one height on every tab (the tallest, at most 78 % of the screen); wider: a panel under the bar
    function sheet() {
      if (!el) return;
      el.style.height = '';
      if (el.hidden || !narrow()) return;
      var ps = Array.prototype.slice.call(el.querySelectorAll('.spm-tp')),
        was = ps.map(function (x) {
          return x.hidden;
        }),
        top = el.scrollTop,
        h = 0;
      ps.forEach(function (x) {
        ps.forEach(function (y) {
          y.hidden = y !== x;
        });
        h = Math.max(h, el.scrollHeight);
      });
      ps.forEach(function (x, i) {
        x.hidden = was[i];
      });
      el.style.height = Math.min(h + el.offsetHeight - el.clientHeight, innerHeight * 0.78) + 'px';
      el.scrollTop = top;
    }
    function anchorEl() {
      var a = typeof cfg.anchor === 'string' ? document.querySelector(cfg.anchor) : cfg.anchor;
      return a || (btn && (btn.closest('header') || btn));
    }
    function place() {
      if (!el || el.hidden) return;
      if (narrow()) {
        el.style.top = '';
        el.style.maxHeight = '';
        sheet();
        return;
      }
      var a = anchorEl(),
        t = (a ? Math.max(0, a.getBoundingClientRect().bottom) : 0) + 6;
      if (innerHeight - t - 12 < 220) t = 6; // a low window: the panel covers the bar instead of running off the screen
      el.style.top = t + 'px';
      el.style.maxHeight = 'calc(' + (innerHeight - t - 12) + 'px - var(--bar-bottom,0px))';
      edges();
    }
    // phone: the sheet is a modal dialog (aria-modal, the page behind it inert); the notices stay usable
    function modal(m) {
      // the core's helper (ÖNERİ-523)
      el.setAttribute('aria-modal', m ? 'true' : 'false');
      PC.inertOthers(uid, m, [el, scrim]);
    }

    // ---- open, close
    function open(t) {
      if (!build()) return api;
      if (t && find(visibleTabs(), t)) {
        cur = t;
      }
      if (!isOpen) {
        panels.closeOthers(closeMe);
        back = document.activeElement;
        isOpen = true;
        el.hidden = false;
        scrim.hidden = !narrow();
        if (btn) btn.setAttribute('aria-expanded', 'true');
        root.classList.add('spm-open');
        modal(narrow());
      }
      render();
      var tb = el.querySelector('.spm-tabs [aria-selected=true]');
      if (tb) tb.focus();
      return api;
    }
    function close(focusBack) {
      if (!isOpen) return api;
      infoOpen(false, true);
      isOpen = false;
      el.hidden = true;
      scrim.hidden = true;
      if (btn) btn.setAttribute('aria-expanded', 'false');
      root.classList.remove('spm-open');
      modal(false);
      var ed = el.querySelector('.spm-teditor:not([hidden])');
      if (ed) closeEditor(ed);
      var f = btn || back;
      if (focusBack && f && f.focus) f.focus();
      return api;
    }
    var closeMe = function () {
      close(false);
    };
    panels.add(closeMe, function () {
      return el;
    });

    // ---- theme editor (✎): the module's editor for the theme of the shown appearance; it stores the edit itself
    function openEditor(ed) {
      var r = themeRow(),
        TE = window.ThemeEditor,
        v = get(r.key),
        dk = darkNow(v),
        id = dk ? v.dark : v.light;
      if (tEd) tEd.destroy();
      ed.hidden = false;
      el.querySelector('.spm-tedit').setAttribute('aria-expanded', 'true');
      // the host's own part of the editor (cfg.themes.editorOptions(id, preset) -> {profile, preset, extra, fileTokens})
      tEd = TE.mount(
        Object.assign(
          {
            el: ed,
            preset: presets()[id],
            themeId: id,
            dark: dk,
            lang: lang(),
            storageKey: themeKey(r),
            onChange: function () {
              applyTheme();
              paintN++;
              syncRow(r);
            },
          },
          r.editorOptions ? r.editorOptions(id, presets()[id]) : null
        )
      );
      sheet();
    }
    function closeEditor(ed) {
      if (tEd) {
        tEd.destroy();
        tEd = null;
      }
      ed.hidden = true;
      ed.innerHTML = '';
      var b = el.querySelector('.spm-tedit');
      if (b) b.setAttribute('aria-expanded', 'false');
      sheet();
    }

    // ---- input from the panel
    function rowOf(n) {
      var it = n.closest && n.closest('.spm-item');
      return it ? byKey[it.dataset.key] : null;
    }
    function numberFrom(r, c) {
      var e = document.getElementById(rid(r) + '-e'),
        v = clamp(r, c.value);
      if (!isFinite(v) || (r.min != null && v < r.min) || (r.max != null && v > r.max)) {
        e.textContent =
          r.min != null && r.max != null
            ? mt('Enter a number from {min} to {max}', { min: fmt(r, r.min), max: fmt(r, r.max) }) // only the bounds there are (Claude L6)
            : r.min != null
              ? mt('Enter a number of at least {min}', { min: fmt(r, r.min) })
              : r.max != null
                ? mt('Enter a number of at most {max}', { max: fmt(r, r.max) })
                : mt('Enter a number');
        e.hidden = false;
        c.setAttribute('aria-invalid', 'true');
        return;
      }
      e.hidden = true;
      c.removeAttribute('aria-invalid');
      set(r.key, v, 'user');
      syncRow(r);
    }
    function wire() {
      el.addEventListener('click', function (e) {
        var t = e.target,
          b;
        if ((b = t.closest('[role=tab]')) && el.contains(b)) {
          setTab(b.dataset.tab);
          return;
        }
        if (t.closest('.spm-x')) {
          close(true);
          return;
        }
        if (t.closest('.spm-ib')) {
          var x = el.querySelector('.spm-ibox');
          infoOpen(x.hidden);
          return;
        }
        if (t.closest('.spm-ibx')) {
          infoOpen(false);
          return;
        }
        if (t.closest('.spm-reset')) {
          confirmReset();
          return;
        }
        var r = rowOf(t);
        if (!r) return;
        if (r.type === 'segmented' && (b = t.closest('[role=radio]'))) {
          set(r.key, opts(r)[+b.dataset.i][0], 'user');
          return;
        }
        if (r.type === 'theme') {
          var v = get(r.key);
          if ((b = t.closest('[data-mode]'))) {
            v.mode = b.dataset.mode;
            set(r.key, v, 'user');
            refreshEditor();
            return;
          }
          if ((b = t.closest('.spm-tile'))) {
            if (darkNow(v)) v.dark = b.dataset.v;
            else v.light = b.dataset.v;
            set(r.key, v, 'user');
            refreshEditor();
            return;
          }
          if ((b = t.closest('.spm-tedit'))) {
            var ed = el.querySelector('.spm-teditor');
            if (ed.hidden) {
              openEditor(ed);
              var f = ed.querySelector('input');
              if (f) f.focus();
            } else closeEditor(ed);
            return;
          }
        }
        if (r.type === 'number' && (b = t.closest('[data-act]'))) {
          var cv = get(r.key),
            st = r.step || 1;
          if (b.dataset.act === 'dec') set(r.key, cv - st, 'user');
          else if (b.dataset.act === 'inc') set(r.key, cv + st, 'user');
          else {
            set(r.key, dflt(r), 'user');
            var inc = b.parentNode.querySelector('[data-act=inc]');
            if (inc) inc.focus();
          }
          return;
        }
        if (r.type === 'button' && t.closest('.spm-btn')) {
          try {
            r.onClick(api);
          } catch (er) {
            console.error(er);
          }
        }
      });
      el.addEventListener('change', function (e) {
        var t = e.target,
          r = rowOf(t);
        if (!r) return;
        if (r.type === 'switch') set(r.key, t.checked, 'user');
        else if (r.type === 'select') set(r.key, opts(r)[+t.value][0], 'user');
        else if (r.type === 'number') numberFrom(r, t);
        else if (r.type === 'range' && t.dataset.act === 'box') numberFrom(r, t);
        else if (r.type === 'text') {
          var msg = r.validate ? r.validate(t.value.trim()) : '',
            er = document.getElementById(rid(r) + '-e');
          er.textContent = msg ? ht(msg) : '';
          er.hidden = !msg;
          if (msg) t.setAttribute('aria-invalid', 'true');
          else {
            t.removeAttribute('aria-invalid');
            set(r.key, t.value.trim(), 'user');
          }
        }
      });
      el.addEventListener('input', function (e) {
        var t = e.target,
          r = rowOf(t);
        if (!r) return;
        if (r.type === 'range' && t.type === 'range') set(r.key, parseFloat(t.value), 'user');
        else if (r.type === 'colour') set(r.key, t.value, 'user');
      });
      el.addEventListener('keydown', function (e) {
        var t = e.target,
          d;
        if (t.getAttribute('role') === 'tab') {
          d = { ArrowLeft: -1, ArrowRight: 1, Home: -99, End: 99 }[e.key];
          if (!d) return;
          var all = Array.prototype.slice.call(el.querySelectorAll('.spm-tabs [role=tab]')),
            i = all.indexOf(t);
          e.preventDefault();
          e.stopPropagation();
          setTab(all[d === -99 ? 0 : d === 99 ? all.length - 1 : (i + d + all.length) % all.length].dataset.tab, true);
          return;
        }
        if (t.getAttribute('role') === 'radio' && !t.closest('.te') && (rowOf(t) || t.closest('.spm-theme'))) {
          // a radio group of its own rows (a mounted module's radios keep their own keys, Codex 24): arrows move and choose
          d = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key];
          if (!d) return;
          var g = t.closest('[role=radiogroup]'),
            rs = Array.prototype.slice.call(g.querySelectorAll('[role=radio]')),
            n = rs[(rs.indexOf(t) + d + rs.length) % rs.length];
          e.preventDefault();
          e.stopPropagation();
          n.click();
          var again = g.isConnected ? g : null,
            sel = n.dataset.v
              ? '[data-v="' + n.dataset.v + '"]'
              : n.dataset.mode
                ? '[data-mode="' + n.dataset.mode + '"]'
                : '[data-i="' + n.dataset.i + '"]';
          var f = (again || el).querySelector(sel);
          if (f) f.focus();
          return;
        }
        var r = rowOf(t);
        if (r && r.type === 'number' && t.tagName === 'INPUT' && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
          e.preventDefault();
          set(r.key, get(r.key) + (e.key === 'ArrowUp' ? 1 : -1) * (r.step || 1), 'user');
          t.value = fmt(r, get(r.key));
          return;
        }
        if (r && (r.type === 'number' || r.type === 'text') && e.key === 'Enter') {
          t.blur();
          t.focus();
        }
        var ib = el.querySelector('.spm-ibox'),
          ibOpen = ib && !ib.hidden && ib.contains(document.activeElement);
        if (e.key === 'Tab' && (narrow() || ibOpen)) {
          // the sheet is modal, and so is the open ⓘ box: Tab goes round inside it (Gemini 27)
          PC.trapTab(ibOpen ? ib : el, e); // the core's Tab trap (ÖNERİ-523)
        }
      });
      // Tab out of the panel closes it (not on a phone, where the sheet is modal)
      el.addEventListener('focusout', function (e) {
        var to = e.relatedTarget;
        if (
          !narrow() &&
          isOpen &&
          to &&
          !el.contains(to) &&
          to !== btn &&
          !(to.closest && to.closest('dialog, .pc-ns'))
        )
          close(false);
      });
      scrim.addEventListener('click', function () {
        close(true);
      });
      addEventListener('resize', function () {
        if (isOpen) {
          scrim.hidden = !narrow();
          modal(narrow());
          place();
        }
      });
    }
    function refreshEditor() {
      var ed = el.querySelector('.spm-teditor');
      if (ed && !ed.hidden) openEditor(ed);
    }

    // Light dismiss (§10.8, the page core's): a press that starts and ends outside the panel only closes it; the page does not act on
    // that click. Inside, a click beside the open ⓘ box closes the box (not on a tab, which also goes to the tab).
    function modalOpen() {
      return PC.modalOpen ? PC.modalOpen() : !!document.querySelector('dialog[open]');
    }
    function wireDismiss() {
      PC.lightDismiss(
        el,
        function () {
          close(false);
        },
        {
          eat: true,
          when: function () {
            return isOpen;
          },
          inside: function () {
            return [btn, scrim];
          },
        }
      );
      // the ⓘ box: the page core's light dismiss too (a press that starts and ends beside it; Gemini 13); a press on a tab closes it and
      // goes to the tab, any other closing press does nothing else
      PC.lightDismiss(
        function () {
          return el.querySelector('.spm-ibox');
        },
        function () {
          infoOpen(false, true);
        },
        {
          when: function () {
            return isOpen;
          },
          inside: function () {
            return [el.querySelector('.spm-ib')];
          },
          eat: function (e) {
            var p = e.composedPath ? e.composedPath() : [e.target];
            return p.indexOf(el.querySelector('.spm-tabs')) < 0;
          },
        }
      );
    }
    document.addEventListener(
      'keydown',
      function (e) {
        if (e.key !== 'Escape' || !isOpen || modalOpen()) return;
        var x = el.querySelector('.spm-ibox');
        e.preventDefault();
        e.stopImmediatePropagation();
        if (x && !x.hidden) infoOpen(false);
        else close(true);
      },
      true
    );
    // other pages of this browser: a changed setting of this tool follows at once; without an event (Safari, a page opened from a file) when the reader comes back
    PC.onStored(function (e) {
      if (!e) return lookAgain();
      if (e.key !== null && String(e.key).indexOf(P) !== 0) return;
      var r0 = themeRow();
      if (r0 && e.key === themeKey(r0)) return themesChanged(r0);
      rows.forEach(function (r) {
        if (!stores(r)) return;
        var k = skey(r);
        if (e.key === null || e.key === k) changed(r, e.key === k ? safeParse(e.oldValue, r) : undefined, 'storage');
      });
    });
    function themesChanged(r) {
      applyTheme();
      paintN++;
      syncRow(r);
    }
    function lookAgain() {
      var r0 = themeRow();
      if (r0 && knownThemes !== undefined && store.get(themeKey(r0)) !== knownThemes) themesChanged(r0);
      rows.forEach(function (r) {
        if (!stores(r) || !(r.key in known)) return;
        var was = known[r.key];
        if (store.get(skey(r)) !== was) changed(r, safeParse(was, r), 'storage');
      });
    }
    function safeParse(s, r) {
      if (s == null) return clone(dflt(r));
      try {
        var v = fromStore(r, s);
        return valid(r, v) ? v : clone(dflt(r));
      } catch (er) {
        return clone(dflt(r));
      }
    }

    // ---- Reset All Settings… (§4): every setting back to its default; what the reader made (rows with keep, theme edits, the host's
    // own data) stays. A confirmation names what stays; the page is not reloaded.
    // a small modal dialog of the module (Clear This File's Browser Data…, Keyboard Shortcuts, Reset All Settings…): the page core's
    // (name, Esc, focus back, an outside click closes a window of choices like Cancel); buttons [[value, label, class]]
    function dialog(title, body, buttons, done) {
      return PC.dialog({ title: title, html: body, buttons: buttons, lang: lang(), onClose: done });
    }
    // Clear This File's Browser Data… (§4, the last command of ⋯): everything this browser keeps for this page (its rows saved for this
    // page, the host's pageKeys and keys under its pagePrefixes); a dialog counts them; the file does not change
    function pageKeys() {
      var out = [],
        pre = [P + '@' + PAGE + '.'].concat(
          cfg.pagePrefixes ? (typeof cfg.pagePrefixes === 'function' ? cfg.pagePrefixes() : cfg.pagePrefixes) : []
        );
      var extra = (cfg.pageKeys ? (typeof cfg.pageKeys === 'function' ? cfg.pageKeys() : cfg.pageKeys) : []).concat(
        PC.pageKeys ? PC.pageKeys.list() : []
      );
      try {
        for (var i = 0; i < localStorage.length; i++) {
          var k = localStorage.key(i);
          if (
            pre.some(function (p) {
              return k.indexOf(p) === 0;
            })
          )
            out.push(k);
        }
      } catch (e) {}
      extra.forEach(function (k) {
        if (store.get(k) != null && out.indexOf(k) < 0) out.push(k);
      });
      return out;
    }
    function clearPage() {
      var before = values(),
        ks = pageKeys();
      ks.forEach(function (k) {
        store.remove(k);
      });
      // every module empties what it keeps in memory (the page core's 'clear' event): else the next save wrote it back
      if (PC.clear) PC.clear({ keys: ks });
      if (cfg.onClearPage)
        try {
          cfg.onClearPage(api);
        } catch (e) {
          console.error(e);
        }
      applyTheme();
      if (built) render();
      rows.forEach(function (r) {
        if (stores(r) && !same(before[r.key], get(r.key))) emit(r.key, get(r.key), 'clear', before[r.key]);
      });
      return ks.length;
    }
    // what the reader made is named in the dialog with its number ("3 sticky notes"): a module that keeps the reader's own data under
    // the page's keys registers it (pageData); the rest is counted (ui-template §10.11, Apple HIG Alerts; Claude H2)
    var pageData = [];
    function pageDataAdd(d) {
      pageData.push(d);
      return api;
    }
    function clearBody(ks) {
      var named = [],
        used = {};
      pageData.forEach(function (d) {
        var dk = (typeof d.keys === 'function' ? d.keys() : d.keys) || [],
          hit = dk.filter(function (k) {
            return ks.indexOf(k) >= 0;
          });
        if (!hit.length) return;
        hit.forEach(function (k) {
          used[k] = 1;
        });
        var t = '';
        try {
          t = ht(d.label);
        } catch (e) {}
        if (t) named.push(t);
      });
      var rest = ks.filter(function (k) {
        return !used[k];
      }).length;
      if (!named.length)
        return (
          '<p>' +
          esc(
            mt(
              rest === 1
                ? 'Removes 1 item this browser keeps for this file (settings for this file, marks, reading position). The file itself does not change.'
                : 'Removes {n} items this browser keeps for this file (settings for this file, marks, reading position). The file itself does not change.',
              { n: rest }
            )
          ) +
          '</p>'
        );
      if (rest)
        named.push(
          mt(
            rest === 1
              ? '1 other item (settings for this file, marks, reading position)'
              : '{n} other items (settings for this file, marks, reading position)',
            { n: rest }
          )
        );
      return (
        '<p>' +
        esc(mt('Removes what this browser keeps for this file:')) +
        '</p><ul class="pc-list">' +
        named
          .map(function (x) {
            return '<li>' + esc(x) + '</li>';
          })
          .join('') +
        '</ul><p>' +
        esc(mt('The file itself does not change.')) +
        '</p>'
      );
    }
    function confirmClearPage() {
      var ks = pageKeys(),
        n = ks.length;
      if (!n) {
        notify(mt('This browser keeps nothing for this file.'));
        return api;
      }
      dialog(
        mt("Clear this file's browser data?"),
        clearBody(ks),
        [
          ['cancel', mt('Cancel')],
          ['clear', mt('Clear Data'), 'pc-danger'],
        ],
        function (v) {
          if (v === 'clear') {
            clearPage();
            notify(mt("This file's browser data was removed."));
          }
        }
      );
      return api;
    }
    // a key as the list shows it: a capital letter is ⇧ and the letter ("⇧ N", Apple's notation; "N" alone was n and N alike, Gemini 26)
    function keyShown(x) {
      var k = x.key;
      if (x.info) return k;
      if (x.shown && x.key === x.key0) return x.shown;
      if (PC.keys.shownOf) return PC.keys.shownOf(k);
      if (k === ' ') return 'Space';
      if (k.length === 1 && k !== k.toLowerCase()) return PC.combo ? PC.combo('shift', k) : '⇧ ' + k;
      return k.length === 1 ? k.toUpperCase() : k;
    }
    // Keyboard Shortcuts (?): the single keys of the page core's registry and the ⌘ / ⌃ shortcuts the modules list (Gemini 22); "?" last
    function showShortcuts() {
      if (cfg.showShortcuts) {
        cfg.showShortcuts(shortcuts());
        return api;
      }
      dialog(mt('Keyboard Shortcuts'), keysHtml({}), [['close', mt('Close')]]);
      return api;
    }
    // the list itself, for the window above and for a host's own place (a view of the side panel, ui-template §2): SP.shortcutsList(el, {groups, rest}).
    // groups: [{title, rows: [[label, keys, text]]}], what the host sorts and explains itself: keys is a list of key names of the registry ('find',
    // 'reader.next': shown as they are now, a key turned off goes) and of keys written out ({key: 'Space'}); a row without a key left goes. Every other key of the
    // page follows under rest (a title). Drawn again when a key or the display language changes, while el is in the page
    var KL = [];
    function keysHtml(o) {
      var off = byKey.keys && get('keys') === false,
        all = PC.keys.all().filter(function (x) {
          return !x.scope || !o.groups;
        }),
        info = PC.keys.infos ? PC.keys.infos() : [],
        used = {},
        h = '';
      var kb = function (s) {
          return '<kbd>' + esc(s) + '</kbd>';
        },
        li = function (l, k, t) {
          return (
            '<li><span>' +
            esc(l) +
            (t ? '<small>' + esc(t) + '</small>' : '') +
            '</span> <span class="pc-kbs">' +
            k +
            '</span></li>'
          );
        };
      (typeof o.groups === 'function' ? o.groups() : o.groups || []).forEach(function (g) {
        var rows = g.rows
          .map(function (r) {
            var ks = []
              .concat(r[1] || [])
              .map(function (k) {
                if (k && typeof k === 'object') return kb(k.key);
                used[k] = 1;
                var s = PC.keys.shown(k);
                return s ? kb(s) : '';
              })
              .filter(Boolean);
            return ks.length ? li(ht(r[0]), ks.join(' '), r[2] ? ht(r[2]) : '') : '';
          })
          .join('');
        if (rows) h += '<h3 class="pc-keysh">' + esc(ht(g.title)) + '</h3><ul class="pc-keys">' + rows + '</ul>';
      });
      var rest =
        all
          .filter(function (x) {
            return x.key !== '?' && x.label && !used[x.id];
          })
          .concat(
            info,
            all.filter(function (x) {
              return x.key === '?' && !used[x.id];
            })
          )
          .map(function (x) {
            return li(ht(x.label), kb(keyShown(x)));
          })
          .join('') + li(mt('Close a panel or box'), kb('Esc'));
      return (
        (off && o.groups
          ? '<p class="pc-hint">' + esc(mt('Single-key shortcuts are off (Settings > General).')) + '</p>'
          : '') +
        h +
        (o.rest ? '<h3 class="pc-keysh">' + esc(ht(o.rest)) + '</h3>' : '') +
        '<ul class="pc-keys">' +
        rest +
        '</ul>' +
        (off && !o.groups
          ? '<p class="pc-hint">' + esc(mt('Single-key shortcuts are off (Settings > General).')) + '</p>'
          : '')
      );
    }
    function shortcutsList(e, o) {
      if (!e) return api;
      KL = KL.filter(function (x) {
        return x[0] !== e;
      });
      KL.push([e, o || {}]);
      e.classList.add('pc-keylist');
      e.innerHTML = keysHtml(o || {});
      return api;
    }
    function redrawKeys() {
      KL.forEach(function (x) {
        if (x[0].isConnected) x[0].innerHTML = keysHtml(x[1]);
      });
    }
    // renamed storage keys: an old key's value is carried over once into a row (the old key stays; a flag keeps it from coming back
    // after a reset). map: {'old-key': 'rowKey'} or {'old-key': function (raw) { return {rowKey: value, …}; }}
    function migrate(map) {
      Object.keys(map || {}).forEach(function (old) {
        var flag = P + '.migrated:' + old;
        if (store.get(flag)) return;
        var raw = store.get(old),
          all = true;
        if (raw == null) {
          store.set(flag, '1');
          return;
        }
        var got = {},
          m = map[old];
        if (typeof m === 'function') {
          try {
            got = m(raw) || {};
          } catch (e) {
            got = {};
          }
        } else {
          var v = raw;
          try {
            v = JSON.parse(raw);
          } catch (e) {}
          got[m] = v;
        }
        Object.keys(got).forEach(function (k) {
          var r = byKey[k];
          if (r && stores(r) && store.get(skey(r)) == null) {
            kept = true;
            set(k, got[k], 'migrate');
            all = all && kept;
          }
        });
        if (all) store.set(flag, '1'); // a value without room in the storage is carried over at the next opening
      });
      return api;
    }
    function confirmReset() {
      dialog(
        mt('Reset all settings?'),
        '<p>' +
          esc(mt('Every setting on every tab goes back to its default. What you made yourself stays.')) +
          '</p>' +
          (cfg.resetNote ? '<p>' + esc(ht(cfg.resetNote)) + '</p>' : ''),
        [
          ['cancel', mt('Cancel')],
          ['reset', mt('Reset All Settings'), 'pc-danger'],
        ],
        function (v) {
          if (v === 'reset') reset();
          var rb = el && el.querySelector('.spm-reset');
          if (rb) rb.focus();
        }
      );
    }
    function reset() {
      var before = values();
      rows.forEach(function (r) {
        if (stores(r) && !r.keep) store.remove(skey(r));
      });
      tabs.forEach(function (t) {
        (t.resetKeys || []).forEach(function (k) {
          store.remove(k);
        });
      });
      (cfg.resetKeys || []).forEach(function (k) {
        store.remove(k);
      });
      applyTheme();
      tabs.forEach(function (t) {
        if (t.onReset)
          try {
            t.onReset(api);
          } catch (e) {
            console.error(e);
          }
      });
      if (cfg.onReset)
        try {
          cfg.onReset(api);
        } catch (e) {
          console.error(e);
        }
      if (built) render();
      rows.forEach(function (r) {
        if (stores(r) && !same(before[r.key], get(r.key))) emit(r.key, get(r.key), 'reset', before[r.key]);
      });
      notify(mt('All settings are back to their defaults.'));
      return api;
    }

    // ---- display language
    function relang() {
      PC.setLang(lang());
      if (built && el) render();
      if (btn) label();
      langHooks.forEach(function (f) {
        try {
          f(lang());
        } catch (e) {
          console.error(e);
        }
      });
      if (cfg.onLang)
        try {
          cfg.onLang(lang());
        } catch (e) {
          console.error(e);
        }
    }
    on('uiLang', function () {
      relang();
    });
    function setLang(l) {
      if (cfg.displayLanguage) set('uiLang', l === 'auto' ? 'auto' : norm(l), 'api');
      else {
        cfg.lang = norm(l);
        relang();
      }
      return api;
    }

    // ---- notices (§10.10): the page core's; the Notices row gives it its mode. o: {undo, undoLabel, action: {label, run}, stay, …}
    function notify(text, o) {
      o = o || {};
      var c = {};
      for (var k in o) c[k] = o[k];
      if (o.undoLabel) c.undoLabel = ht(o.undoLabel);
      if (o.action) c.action = { label: ht(o.action.label), run: o.action.run };
      c.lang = lang();
      return PC.notify(text, c);
    }
    // ---- single-key shortcuts (§10.13): the page core's registry; the Single-key shortcuts row is its switch
    // a host's own single key; o.id names it (the host's keys map can then change or turn it off, keys.configure)
    function key(k, fn, o) {
      var lb = o && o.label;
      PC.keys.add(k, fn, {
        id: o && o.id,
        label: lb
          ? function () {
              return ht(lb);
            }
          : '',
        tip: o && o.tip,
        owner: o && o.owner,
        scope: o && o.scope,
      });
      return api;
    }
    // [[key, name]]: the single keys that run now, then the ⌘ / ⌃ shortcuts the modules handle themselves
    function shortcuts() {
      return PC.keys
        .list()
        .map(function (x) {
          return [x[0], x[1]];
        })
        .concat(
          (PC.keys.infos ? PC.keys.infos() : []).map(function (x) {
            return [x.key, ht(x.label)];
          })
        );
    }
    PC.keys.pause(function () {
      return isOpen || !!(cfg.busy && cfg.busy());
    });
    if (cfg.undoKey === false) PC.undoKey(false);
    PC.setLang(lang());

    // ---- the host's ⚙ button and the panel's element
    function label() {
      btn.setAttribute('aria-label', mt('Settings'));
      btn.title = mt('Changes how the page looks and behaves ({key:settings})');
    }
    function wireButton() {
      var b = typeof cfg.button === 'string' ? document.querySelector(cfg.button) : cfg.button;
      if (!b || b === btn) return;
      btn = b;
      btn.setAttribute('aria-haspopup', 'dialog');
      btn.setAttribute('aria-expanded', 'false');
      btn.setAttribute('aria-controls', uid);
      if (!btn.innerHTML.trim()) btn.innerHTML = icon('gear');
      label();
      btn.addEventListener('click', function () {
        if (isOpen) close(false);
        else open();
      });
    }
    function build() {
      if (built) return true;
      if (!document.body) return false;
      el = document.createElement('div');
      el.className = 'spm-panel';
      el.id = uid;
      el.hidden = true;
      el.setAttribute('role', 'dialog');
      el.setAttribute('aria-labelledby', uid + '-h');
      scrim = document.createElement('div');
      scrim.className = 'spm-scrim';
      scrim.hidden = true;
      document.body.appendChild(scrim);
      document.body.appendChild(el);
      built = true;
      wire();
      wireDismiss();
      render();
      return true;
    }
    // "," opens the settings (as ⌘ , in a Mac app; the user's decision 28.12.2026); the host's keys map may change or turn it off
    if (cfg.keySettings !== false)
      PC.keys.add(
        ',',
        function () {
          if (isOpen) close(false);
          else open();
        },
        {
          id: 'settings',
          label: function () {
            return mt('Settings');
          },
          owner: 'ayarlar-modulu',
        }
      );
    PC.keys.onChange(function () {
      if (btn) label();
      redrawKeys();
    });
    if (document.readyState === 'loading')
      document.addEventListener('DOMContentLoaded', function () {
        wireButton();
        build();
      });
    else {
      wireButton();
      build();
    }

    var api = {
      tab: tab,
      group: group,
      row: row,
      get: get,
      set: function (k, v) {
        return set(k, v, 'api');
      },
      values: values,
      on: on,
      open: open,
      close: function () {
        return close(false);
      },
      toggle: function (t) {
        return isOpen ? close(false) : open(t);
      },
      isOpen: function () {
        return isOpen;
      },
      notify: notify,
      key: key,
      shortcuts: shortcuts,
      reset: reset,
      confirmReset: confirmReset,
      lang: lang,
      setLang: setLang,
      onLang: function (f) {
        langHooks.push(f);
        return api;
      },
      text: mt,
      refresh: function () {
        if (built) render();
        return api;
      },
      element: function () {
        build();
        return el;
      },
      // for the print module: the attribute the theme stands in and the reader's edit of a theme ({token: colour} or null)
      themeAttr: function () {
        var r = themeRow();
        return r ? r.attr || 'data-theme-name' : '';
      },
      themeEdit: function (id) {
        var r = themeRow();
        return r ? storedEdit(themeKey(r), id) : null;
      },
      storageKey: function (k) {
        return byKey[k] ? skey(byKey[k]) : null;
      },
      button: function (b) {
        cfg.button = b;
        wireButton();
        return api;
      },
      resetKeys: function (ks) {
        cfg.resetKeys = (cfg.resetKeys || []).concat(ks || []);
        return api;
      }, // another module's keys for Reset All Settings…
      panels: panels,
      clearPage: clearPage,
      confirmClearPage: confirmClearPage,
      pageKeys: pageKeys,
      pageData: pageDataAdd,
      showShortcuts: showShortcuts,
      shortcutsList: shortcutsList,
      migrate: migrate,
    };
    return api;
  }

  return {
    create: create,
    paintTheme: paintTheme,
    TEXT: TEXT,
    THEMES: THEMES,
    panels: panels,
    noticeMs: noticeMs,
    icon: icon,
    version: VERSION,
  };
})();
