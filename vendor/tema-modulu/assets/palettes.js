/* Colour palettes (tema-modulu skill): the numbered colours a tool puts on its text (sentence and paragraph colours) and the values that go
   with them (the read-aloud highlight). ThemeEditor.palettes(options) gives the list in Settings, the editor, the storage and the CSS
   variables; README.md "Colour palettes": options and API. Needs theme-editor.js and the page core (sayfa-cekirdegi).
   The chosen colour is stored; the page shows the nearest tone on which its text reads 7:1 in the theme shown (shownOf). One calculation for
   every theme, the reader's own edit of a theme included; the tone itself is the theme editor's fit(). */
(function (root) {
  'use strict';
  const TE = root.ThemeEditor;
  if (!TE || TE.palettes) return; // no theme editor, or a second copy of this file in the page
  const TEXT = [];
  const MIN = 7; // text on a colour of a palette (web-uygulama-standartlari.md §7)
  const HEX = /^#[0-9a-f]{6}$/i;
  const HEXA = /^#[0-9a-f]{6}([0-9a-f]{2})?$/i;
  const isRec = (o) => !!o && typeof o === 'object' && !Array.isArray(o);
  const copyOf = (v) => (Array.isArray(v) ? v.slice() : v);
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

  // ---------------------------------------------------------------- colours
  const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const hexOf = (c) => '#' + c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
  const byte = (v) => Math.round(v).toString(16).padStart(2, '0');
  const alphaOf = (h) => (h.length > 7 ? parseInt(h.slice(7, 9), 16) / 255 : 1);
  // a colour with opacity laid over the page; share: a weaker copy of it (0.55: the counterpart in the second language)
  function over(fill, page, share) {
    const a = alphaOf(fill) * (share == null ? 1 : share);
    const p = rgb(page);
    return hexOf(rgb(fill).map((v, i) => v * a + p[i] * (1 - a)));
  }
  // the tone of `hex` (hue and chroma kept) nearest to it that meets every [colour, contrast]
  const nearest = (hex, pairs) => TE.fit(hex, pairs).hex;
  // the colour of the text on a fill: the theme's own when it reads 7:1 there, else black or white, whichever reads better
  // (the app's autoHighlightText gives the same: tests/text-on-samples.json)
  function textOn(fill, page, ink, share) {
    const m = over(fill, page, share);
    if (TE.contrast(ink, m) >= MIN) return ink;
    return TE.contrast('#000000', m) >= TE.contrast('#ffffff', m) ? '#000000' : '#ffffff';
  }
  const memo = new Map();
  function readable(hex, inks) {
    const key = hex + inks.join('');
    let r = memo.get(key);
    if (r) return r;
    const ratio = (x) => Math.min(...inks.map((i) => TE.contrast(i, x)));
    const now = ratio(hex);
    r = { chosen: hex, hex, ratio: now, ok: true };
    if (now < MIN) {
      const f = TE.fit(
        hex,
        inks.map((i) => [i, MIN])
      );
      r.hex = f.hex;
      r.ok = f.ok;
    }
    if (memo.size > 4000) memo.clear();
    memo.set(key, r);
    return r;
  }

  // ---------------------------------------------------------------- the values beside the numbered colours (data, read by palettes.py too)
  // {key, type: 'color' | 'select' | 'ink', alpha, default, auto: {color: ['--a', '--b'], alpha: '--c'}, options: [[value, name, css]],
  //  same: {older: value}, on: 'the colour the text stands on', ink: '--text', css: {'--x': '{v}'} (ink: {'--x': share}), bodyClass}
  function fieldValue(f, v) {
    // -> the value as it is kept today, undefined: not one of this field's
    if (v === undefined || v === null) return undefined;
    if (f.same && Object.prototype.hasOwnProperty.call(f.same, String(v))) v = f.same[String(v)];
    if (f.type === 'select') {
      const o = f.options.find((x) => x[0] === v);
      return o ? o[0] : undefined;
    }
    if (v === 'auto') return 'auto';
    if (typeof v !== 'string' || !HEXA.test(v)) return undefined;
    return f.alpha ? v : v.slice(0, 7);
  }
  const fieldDefault = (f) => (f.default === undefined ? 'auto' : f.default);
  function autoColor(f, look) {
    const names = [].concat((f.auto && f.auto.color) || []);
    const c = names.map((n) => look.vars[n]).find((x) => x && HEXA.test(x)) || look.ink;
    if (!f.alpha) return c.slice(0, 7);
    const a = f.auto && f.auto.alpha ? parseFloat(look.vars[f.auto.alpha]) : NaN;
    return (
      c.slice(0, 7) +
      Math.round((isNaN(a) ? 100 : a) * 2.55)
        .toString(16)
        .padStart(2, '0')
    );
  }

  // What the page shows of a palette in one theme. look: {dark, page, ink, inks: [the texts that stand on the colours], vars: {'--hl': …}}
  // -> {colors: [{chosen, hex, ratio, ok}], values: {key: {chosen, value, color, ratio, ok, texts: [hex per share]}}}
  function shownOf(p, fields, look) {
    const values = {};
    const colors = p[look.dark ? 'dark' : 'light'].map((c) => readable(c, look.inks));
    fields.forEach((f) => {
      const v = p[f.key];
      values[f.key] = { chosen: v, value: v, ok: true };
      if (f.type !== 'color') return;
      if (v === 'auto') values[f.key].auto = autoColor(f, look);
      values[f.key].color = v === 'auto' ? values[f.key].auto : v;
    });
    fields
      .filter((f) => f.type === 'ink')
      .forEach((f) => {
        const own = values[f.key];
        const fill = values[f.on];
        const shares = Object.values(f.css);
        const ink =
          []
            .concat(f.ink || [])
            .map((n) => look.vars[n])
            .find((x) => x && HEX.test(x)) || look.ink;
        const textAt = (c, share) => {
          if (own.chosen === 'auto') return textOn(c, look.page, ink, share);
          const m = over(c, look.page, share);
          return TE.contrast(own.chosen, m) >= MIN ? own.chosen : nearest(own.chosen, [[m, MIN]]);
        };
        const ratio = (c, t, share) => TE.contrast(t, over(c, look.page, share));
        own.ratio = own.chosen === 'auto' ? null : Math.min(...shares.map((x) => ratio(fill.color, own.chosen, x)));
        // each strength of the fill by itself: one on which no text reads (a middle tone) moves to the nearest tone that carries one, the others stay
        fill.at = {};
        own.texts = shares.map((share) => {
          const t = textAt(fill.color, share);
          const now = ratio(fill.color, t, share);
          fill.at[share] = fill.color;
          if (now >= MIN) return t;
          const best = (c) => Math.max(...[ink, '#000000', '#ffffff'].map((x) => ratio(c, x, share)));
          const tail = fill.color.slice(7);
          const f = TE.fit(fill.color.slice(0, 7), [], null, (x) => best(x + tail) / MIN);
          fill.at[share] = f.hex + tail;
          if (share === shares[0]) fill.ratio = now;
          fill.ok = fill.ok && f.ok;
          return textAt(fill.at[share], share);
        });
        if (fill.at[shares[0]] !== fill.color) fill.color = fill.value = fill.at[shares[0]];
        own.value = own.texts[0];
      });
    return { colors, values };
  }

  // the CSS of one value: ["--name:value"]. {v}: the colour or the choice, {v:0.55}: the colour in that strength (its opacity times 0.55); both
  // 'initial' while it is auto: the tool's own rule counts. {over}, {over:0.55}: the opaque colour that is seen, laid over the page in that
  // strength, also while it is auto: what is measured is then what is drawn
  function cssOf(f, x, look) {
    return Object.keys(f.css || {}).map((n, i) => {
      if (f.type === 'ink') return n + ':' + x.texts[i];
      const t = String(f.css[n]);
      const m = f.type === 'color' && /^\{(v|over)(?::([0-9.]+))?\}$/.exec(t);
      if (!m) return n + ':' + (x.value === 'auto' ? 'initial' : t.split('{v}').join(String(x.value)));
      const share = m[2] ? +m[2] : 1;
      const c = (x.at && x.at[share]) || x.color;
      if (m[1] === 'over') return n + ':' + over(c, look.page, share);
      if (x.chosen === 'auto' && c === x.auto) return n + ':initial';
      return n + ':' + (share === 1 ? c : c.slice(0, 7) + byte(alphaOf(c) * share * 255));
    });
  }

  // ---------------------------------------------------------------- palettes(options)
  function palettes(o) {
    const PC = root.PageCore;
    const doc = document.documentElement;
    const json = (id) => {
      try {
        return JSON.parse(document.getElementById(id).textContent);
      } catch (e) {
        return null;
      }
    };
    const factoryIn = o.factory || json('colorFactory') || json('colorDefaults');
    if (!PC || !factoryIn) {
      console.error('ThemeEditor.palettes: ' + (PC ? 'no factory colours' : 'the page core is missing'));
      return null;
    }
    const mt = PC.texts(TEXT, {});
    const ht = (x) => (x == null ? '' : mt.host(x));
    const SP = o.themes && o.themes.themeAttr ? o.themes : null;
    const names = Array.isArray(o.slots) ? o.slots : null;
    const N = names ? names.length : o.slots || factoryIn.light.length;
    const cssVar = o.cssVar || ((i) => '--c' + i);
    const minOn = o.minOn == null ? 2 : o.minOn;
    const spec = o.fields || {};
    const F = Array.isArray(spec) ? spec : spec.fields || [];
    const KEYS = ['light', 'dark', 'off'].concat(F.map((f) => f.key));
    const store = o.store || {
      get: (k) => {
        try {
          return localStorage.getItem(k);
        } catch (e) {
          return null;
        }
      },
      set: (k, v) => {
        try {
          localStorage.setItem(k, v);
        } catch (e) {}
      },
      remove: (k) => {
        try {
          localStorage.removeItem(k);
        } catch (e) {}
      },
    };
    const stored = (k) => {
      try {
        return JSON.parse(store.get(k) || 'null');
      } catch (e) {
        return null;
      }
    };

    // ---- values. full: every key filled, older spellings in today's; o over base colour by colour (an older value may hold fewer)
    function full(p, base) {
      const r = {};
      ['light', 'dark'].forEach((k) => {
        const from = Array.isArray(p[k]) ? p[k] : [];
        r[k] = base[k].map((c, i) =>
          typeof from[i] === 'string' && HEXA.test(from[i]) ? from[i].slice(0, 7).toLowerCase() : c
        );
      });
      r.off = offOf(p.off === undefined ? base.off : p.off);
      F.forEach((f) => {
        const v = fieldValue(f, p[f.key]);
        r[f.key] = v === undefined ? base[f.key] : v;
      });
      return r;
    }
    const offOf = (a) =>
      (Array.isArray(a) ? a : [])
        .filter((i, j, all) => Number.isInteger(i) && i >= 0 && i < N && all.indexOf(i) === j)
        .sort((x, y) => x - y);
    const blank = { light: factoryIn.light, dark: factoryIn.dark || factoryIn.light, off: [] };
    F.forEach((f) => (blank[f.key] = fieldDefault(f)));
    const FACTORY = full(factoryIn, blank);
    const fileIn = o.file || json('colorDefaults');
    const FILE = fileIn ? full(fileIn, FACTORY) : FACTORY;
    const alike = (a, b) => KEYS.every((k) => same(a[k], b[k]));
    const OWN = !alike(FILE, FACTORY); // the file was made with colours of its own
    const SHIPPED = (o.shipped || json('palettes') || [])
      .filter((x) => isRec(x) && Array.isArray(x.light) && Array.isArray(x.dark) && x.light.length === N)
      .map((x) => Object.assign({ id: String(x.id || ''), name: String(x.name || '') }, full(x, FACTORY)))
      .filter((x) => x.id && x.name && x.id !== 'file' && x.id !== 'original');

    // ---- the reader's palettes: one record, shared by every page that gives the same storageKey
    let ALL = []; // also those with another number of colours (another tool's): kept as they are, never shown
    const usable = (p) => p.light.length === N;
    const mine = () => ALL.filter(usable);
    // a damaged palette goes, a damaged value in a sound one is replaced by the page's own (record keeps the text aside)
    function mend(list, lost) {
      return list.filter((p) => {
        if (
          !isRec(p) ||
          typeof p.id !== 'string' ||
          !p.id ||
          p.id === 'file' ||
          p.id === 'original' ||
          typeof p.name !== 'string' ||
          !Array.isArray(p.light) ||
          !Array.isArray(p.dark) ||
          p.light.length !== p.dark.length
        ) {
          lost();
          return false;
        }
        if (!usable(p)) return true;
        ['light', 'dark'].forEach((k) =>
          p[k].forEach((c, i) => {
            if (typeof c === 'string' && HEXA.test(c)) return;
            p[k][i] = FACTORY[k][i];
            lost();
          })
        );
        F.forEach((f) => {
          if (p[f.key] === undefined || p[f.key] === null || fieldValue(f, p[f.key]) !== undefined) return;
          delete p[f.key];
          lost();
        });
        if (p.off !== undefined && p.off !== null && !Array.isArray(p.off)) {
          delete p.off;
          lost();
        }
        return true;
      });
    }
    const both = (k, m, w, t) => (m && t ? PC.laid(m, w || {}, t) : undefined); // one palette changed in two tabs: value by value
    const take = (theirs, was) => {
      ALL = PC.laid.list(ALL, was || [], theirs, { id: 'id', both });
    };
    const rec = PC.kept(o.storageKey || 'palettes', {
      what: () => mt('color palettes'),
      store,
      valid: Array.isArray,
      mend,
      value: () => ALL,
      merge: take,
      clear: (was) => take([], was),
      changed: () => settle(),
      unreadable: () => setTimeout(() => save(true), 0), // what is sound goes back at once: the next opening has nothing to report
    });
    const save = (quiet) => rec.save(quiet);

    // ---- the list: File Colors (only when they differ), Original, the reader's
    function all() {
      const r = [];
      if (OWN) r.push(Object.assign({ id: 'file', name: mt('File Colors'), locked: true, sub: fileSource() }, FILE));
      r.push(Object.assign({ id: 'original', name: mt('Original'), locked: true }, FACTORY));
      return r.concat(mine());
    }
    const fileSource = () => (SHIPPED.find((x) => alike(x, FILE)) || {}).name || ''; // the app's palette the file was made with
    const byId = (id) => all().find((p) => p.id === id) || null;
    const newId = () => 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
    function freeName(n, skip) {
      const used = new Set(
        all()
          .filter((p) => p.id !== skip)
          .map((p) => p.name)
      );
      if (!used.has(n)) return n;
      let k = 2;
      while (used.has(n + ' ' + k)) k++;
      return n + ' ' + k;
    }
    // "Pastel copy", "Pastel copy 2" (Finder); a copy of "Pastel copy" is "Pastel copy 2" too
    function copyName(n) {
      const suf = mt('{n} copy', { n: '' });
      const b = n.replace(/ [0-9]+$/, '');
      return freeName(b.endsWith(suf) && b.length > suf.length ? b : n + suf);
    }
    function copy(p) {
      const keep = {};
      Object.keys(p).forEach((k) => {
        if (k !== 'locked' && k !== 'sub') keep[k] = copyOf(p[k]); // a value of a later version goes along
      });
      return Object.assign(keep, full(p, FACTORY), { id: newId(), name: copyName(p.name) });
    }

    // ---- the choice: this file's (choiceKey), else File Colors when it has them, else the palette chosen last, else `first`, else
    // Original. It is held here: what another file chooses does not change a page that is open
    const choiceKey = o.choiceKey || o.lastKey || 'lastPalette';
    const lastKey = o.choiceKey ? o.lastKey || '' : '';
    let cur = 'original';
    let choiceWas = null;
    function choose() {
      choiceWas = store.get(choiceKey);
      if (choiceWas && byId(choiceWas)) return (cur = choiceWas);
      if (OWN) return (cur = 'file');
      const last = lastKey && store.get(lastKey);
      if (last && last !== 'file' && byId(last)) return (cur = last);
      return (cur = o.first && byId(o.first) ? o.first : 'original');
    }
    function keepChoice(id) {
      cur = id;
      store.set(choiceKey, id);
      if (lastKey && id !== 'file') store.set(lastKey, id);
      choiceWas = store.get(choiceKey);
    }
    function settle() {
      // the palettes changed elsewhere: a selected palette that is gone gives its place to the next choice
      if (!byId(cur)) choose();
      apply();
    }

    // ---- at the opening: what is stored, the palettes the file brings, the colours of earlier versions
    const old = o.legacy || {};
    const seenKey = o.seenKey || (o.storageKey || 'palettes') + 'Seen';
    (function open() {
      const first = rec.load();
      ALL = first || [];
      let changed = false;
      // a palette this browser has not seen is added once; one the reader removed does not come back
      let seen = null;
      const seenRec = PC.record(seenKey, {
        store,
        valid: Array.isArray,
        mend: PC.mendList((x) => typeof x === 'string'),
        value: () => seen,
        merge: (theirs) => {
          seen = [...new Set(theirs.concat(seen || []))];
        },
      });
      seen = seenRec.load();
      if (!seen) {
        // before there was such a list: a browser with palettes, or with the older mark, had been offered `legacy.seen`
        seen = (first && first.length) || (old.flag && store.get(old.flag)) ? [].concat(old.seen || []) : [];
      }
      if (first === null) seen = [];
      const have = new Set(ALL.map((p) => p.id));
      SHIPPED.forEach((x) => {
        if (have.has(x.id) || seen.includes(x.id)) return;
        have.add(x.id);
        ALL.push(Object.assign({}, x, { name: freeName(x.name) }));
        changed = true;
      });
      const add = (v, name) => {
        let x = mine().find((y) => alike(full(y, FACTORY), v));
        if (!x) ALL.push((x = Object.assign({ id: newId(), name: freeName(name) }, v)));
        changed = true;
        return x.id;
      };
      const before = (k) => {
        const v = k && stored(k);
        return isRec(v) && Object.keys(v).length ? v : null;
      };
      const all1 = before(old.all);
      const file1 = before(old.file);
      let chosen = null;
      let last = null;
      if (all1) last = add(full(all1, FACTORY), mt('My Default Colors'));
      if (file1)
        chosen = add(
          full(file1, FILE),
          mt('Colors of “{t}”', {
            t: String(ht(o.title) || document.title)
              .trim()
              .slice(0, 40),
          })
        );
      if (changed && !save(true)) return; // without room the older keys stay for the next opening
      if (SHIPPED.length) {
        const list = [...new Set(seen.concat(SHIPPED.map((x) => x.id)))];
        seen = list;
        if (!same(list, stored(seenKey))) seenRec.save();
      }
      if (last && lastKey && !store.get(lastKey)) store.set(lastKey, last);
      if (chosen && !store.get(choiceKey)) store.set(choiceKey, chosen);
      if (old.all) store.remove(old.all);
      if (old.file) store.remove(old.file);
    })();
    choose();

    // ---- the theme shown
    let probe = null;
    function readVar(cs, name) {
      const v = cs.getPropertyValue(name).trim();
      if (!v || HEXA.test(v)) return v.toLowerCase();
      if (/^#[0-9a-f]{3}$/i.test(v))
        return (
          '#' +
          [...v.slice(1)]
            .map((x) => x + x)
            .join('')
            .toLowerCase()
        );
      if (!/\(|^[a-z]+$/i.test(v)) return v; // a number: 30%
      if (!probe) probe = document.createElement('span');
      probe.style.cssText = 'display:none;color:var(' + name + ')';
      document.head.appendChild(probe);
      const c = getComputedStyle(probe).color;
      probe.remove();
      const n = (c.match(/-?[0-9.]+(e-?[0-9]+)?/g) || []).map(Number);
      if (n.length < 3) return '';
      return hexOf(n.slice(0, 3).map((x) => Math.max(0, Math.min(255, /^color\(/.test(c) ? x * 255 : x))));
    }
    const pageVar = o.page || '--paper';
    const textVar = o.text || '--ink';
    const inkVars = [].concat(o.ink || []);
    const autoVars = [].concat(
      ...F.map((f) => [].concat((f.auto && f.auto.color) || [], (f.auto && f.auto.alpha) || [], f.ink || []))
    );
    const themeAttr = () =>
      o.attr || (SP && SP.themeAttr()) || (doc.hasAttribute('data-theme') ? 'data-theme' : 'data-theme-name');
    const darkDevice = matchMedia('(prefers-color-scheme: dark)');
    function lookNow() {
      const cs = getComputedStyle(doc);
      const solid = (n) => {
        const v = readVar(cs, n);
        return HEXA.test(v) ? v.slice(0, 7) : '';
      };
      const scheme = cs.colorScheme;
      const page = solid(pageVar) || (scheme.includes('dark') && !scheme.includes('light') ? '#000000' : '#ffffff');
      const dark =
        scheme.includes('dark') && scheme.includes('light')
          ? darkDevice.matches
          : scheme.includes('dark') ||
            (scheme === 'normal' && TE.contrast(page, '#ffffff') > TE.contrast(page, '#000000'));
      const ink = solid(textVar) || (dark ? '#ffffff' : '#000000');
      // inkVars[0]: the text on the colours when it is not the theme's own; the others stand on them too
      const own = inkVars.length ? solid(inkVars[0]) : '';
      const vars = {};
      autoVars.forEach((n) => (vars[n] = readVar(cs, n)));
      return {
        theme: doc.getAttribute(themeAttr()) || '',
        dark,
        page,
        ink,
        own,
        inks: [own || ink].concat(inkVars.slice(1).map(solid).filter(Boolean)),
        vars,
      };
    }
    function themeName(id) {
      if (!id) return '';
      if (o.themeName) return ht(o.themeName(id));
      const n = id[0].toUpperCase() + id.slice(1);
      return SP && SP.text ? SP.text(n) : n;
    }

    // ---- on the page: the variables in a style element of its own. !important: the theme's stored edit may hold the same names as inline
    // variables (the theme editor keeps the tool's colours with it), and a tool's rules for its dark themes are more exact than :root
    let sheet = null;
    let look = null;
    let shown = null;
    let told = '';
    const onOf = (p) => {
      const r = p.light.map((c, i) => i).filter((i) => !(p.off || []).includes(i));
      return r.length >= minOn ? r : p.light.map((c, i) => i);
    };
    function draw(p) {
      const s = shownOf(p, F, look);
      const v = s.colors.map((c, i) => cssVar(i) + ':' + c.hex);
      F.forEach((f) => {
        v.push(...cssOf(f, s.values[f.key], look));
      });
      if (!sheet || !sheet.isConnected) {
        sheet = document.createElement('style');
        sheet.id = o.styleId || 'te-palette';
        document.head.appendChild(sheet);
      }
      const css = ':root{' + v.map((x) => x + '!important').join(';') + '}';
      if (sheet.textContent !== css) sheet.textContent = css;
      F.filter((f) => f.bodyClass && document.body).forEach((f) =>
        f.options.forEach((x) =>
          document.body.classList.toggle(f.bodyClass + (x[2] || x[0]), x[0] === s.values[f.key].value)
        )
      );
      return s;
    }
    function apply() {
      look = lookNow();
      mark = marks();
      const p = Object.assign({ id: cur }, full(byId(cur), FACTORY));
      const s = draw(p);
      const values = {};
      F.forEach((f) => {
        const x = s.values[f.key];
        values[f.key] = f.type === 'color' ? x.color : x.value;
      });
      shown = {
        id: cur,
        theme: look.theme,
        dark: look.dark,
        colors: s.colors.map((c) => c.hex),
        on: onOf(p),
        values,
        adapted: s.colors.map((c, i) => (c.hex !== c.chosen ? i : -1)).filter((i) => i >= 0),
      };
      shown.detail = s;
      const sig = JSON.stringify(shown);
      if (sig !== told) {
        told = sig;
        if (o.onChange)
          try {
            o.onChange(shown);
          } catch (e) {
            console.error(e);
          }
      }
      views.forEach((v) => v.sync());
    }

    // ---- when to draw again: the theme (its attribute, the reader's edit of it in the inline style, the print module's light theme), the
    // device's appearance, the language, another tab. Attributes of <html> change while the page scrolls too: only a changed colour counts
    let mark = '';
    const marks = () =>
      [doc.getAttribute(themeAttr()), doc.className, doc.getAttribute('data-appearance'), doc.style.colorScheme]
        .concat([pageVar, textVar].concat(inkVars, autoVars).map((n) => doc.style.getPropertyValue(n)))
        .join('|');
    const again = () => {
      if (marks() !== mark) apply();
    };
    const watch = new MutationObserver(again);
    watch.observe(doc, { attributes: true });
    darkDevice.addEventListener('change', apply);
    const offLang = PC.onLang(() => views.forEach((v) => v.sync()));
    const onStorage = () => {
      if (store.get(choiceKey) === choiceWas) return;
      choose();
      apply();
    };
    addEventListener('storage', onStorage);
    if (o.choiceKey) PC.pageKeys.add(choiceKey);
    const offClear = PC.onClear(() => {
      if (store.get(choiceKey) !== choiceWas) onStorage();
    });
    if (!document.body && F.some((f) => f.bodyClass))
      addEventListener('DOMContentLoaded', () => apply(), { once: true });

    // ---- changes
    function select(id) {
      if (!byId(id)) return false;
      keepChoice(id);
      apply();
      return true;
    }
    // a change goes into the selected palette (every page that uses it); File Colors and Original stay: it goes into a copy
    function edit(fn) {
      let p = byId(cur);
      if (!p) return null;
      if (p.locked) {
        const x = copy(p);
        ALL.push(x);
        keepChoice(x.id);
        PC.notify(mt('{a} stays as it is: the change went into “{b}”.', { a: p.name, b: x.name }), { lang: PC.lang() });
        p = x;
      }
      fn(p);
      mend([p], () => {});
      save();
      apply();
      return p.id;
    }
    function duplicate() {
      const p = byId(cur);
      const x = copy(p);
      const i = ALL.findIndex((y) => y.id === p.id);
      ALL.splice(i < 0 ? 0 : i + 1, 0, x); // right after it; of a locked one: first of the reader's
      save();
      select(x.id);
      return x.id;
    }
    function rename(id, name) {
      const p = mine().find((x) => x.id === id);
      name = String(name).trim().slice(0, 60);
      if (!p || !name) return false;
      if (all().some((x) => x.id !== id && x.name === name)) return false;
      p.name = name;
      save();
      apply();
      return true;
    }
    function remove(id) {
      const i = all().findIndex((x) => x.id === id);
      const p = byId(id);
      if (!p || p.locked) return false;
      ALL = ALL.filter((x) => x.id !== id);
      save();
      const rest = all();
      if (id === cur) keepChoice(rest[Math.min(i, rest.length - 1)].id);
      apply();
      return true;
    }
    function reset() {
      store.remove(choiceKey);
      if (lastKey) store.remove(lastKey);
      choose();
      apply();
    }

    // ---------------------------------------------------------------- interface: the list and the editor, in any element
    let views = [];
    const LANGS = { en: 'en', tr: 'tr', de: 'de' };
    const num = (r, d) =>
      (Math.floor(r * 10 ** d) / 10 ** d).toLocaleString(LANGS[PC.lang()] || 'en', { maximumFractionDigits: d });
    const ICON = {
      plus: '<path d="M8 3v10M3 8h10"/>',
      minus: '<path d="M3 8h10"/>',
      more: '<circle cx="3.5" cy="8" r="1"/><circle cx="8" cy="8" r="1"/><circle cx="12.5" cy="8" r="1"/>',
      lock: '<rect x="3.5" y="7" width="9" height="6.5" rx="1.2"/><path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2"/>',
    };
    const icon = (n) =>
      '<svg class="tp-ic" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">' +
      ICON[n] +
      '</svg>';
    function h(tag, attrs, ...kids) {
      const e = document.createElement(tag);
      Object.keys(attrs || {}).forEach((k) => {
        const v = attrs[k];
        if (v == null || v === false) return;
        if (k === 'html') e.innerHTML = v;
        else if (k.slice(0, 2) === 'on') e.addEventListener(k.slice(2), v);
        else e.setAttribute(k, v === true ? '' : v);
      });
      e.append(...kids.filter((x) => x != null));
      return e;
    }
    const put = (e, k, v) => {
      if (e[k] !== v) e[k] = v;
    };
    const attr = (e, k, v) => {
      if (v == null) e.removeAttribute(k);
      else if (e.getAttribute(k) !== String(v)) e.setAttribute(k, v);
    };
    let uid = 0;

    // One drawn copy. build() makes it (again when the language changes), sync() brings it up to date in place: a row or a colour field is
    // never replaced under the pointer, and a colour picker that is open stays open
    // from: what an earlier copy was doing when its element went away (the settings panel draws its rows anew in another language)
    function view(el, from) {
      const V = { el, was: false };
      let later = (from && from.ren) || null; // a name being typed, taken up again once the list stands on the page
      const U = 'tp' + ++uid;
      let lang = '';
      let k = (from && from.k) || null; // the colours shown in the editor: 'light' or 'dark', null: those of the theme shown
      let darkWas = from ? from.dark : null;
      let ren = null; // {id, input, end}
      let at = {};
      const rows = new Map();
      const slotName = (i) => (names ? ht(names[i].name) : mt('Color {n}', { n: i + 1 }));
      const mode = () => k || (look.dark ? 'dark' : 'light');

      function build() {
        const keep = lang ? V.state() : from || {};
        later = keep.ren || later;
        if (ren) ren.end(false, true);
        lang = PC.lang();
        rows.clear();
        el.textContent = '';
        el.classList.add('tp-palettes');
        at = {};
        at.list = h('div', {
          class: 'tp-list',
          role: 'radiogroup',
          'aria-labelledby': U + '-l',
          title:
            o.edit === false
              ? null
              : o.tip
                ? ht(o.tip)
                : mt('Saves a change to the selected palette at once; it applies to every page that uses this palette'),
          onclick: (e) => {
            const r = e.target.closest('.tp-row');
            if (r && !e.target.closest('input') && r.dataset.id !== cur) select(r.dataset.id);
          },
          onkeydown: listKey,
        });
        el.append(h('span', { class: 'tp-h', id: U + '-l' }, mt('Color Palettes')), at.list);
        if (o.edit === false) return;
        at.add = h('button', {
          type: 'button',
          class: 'tp-b pc-hit',
          'data-act': 'add',
          html: icon('plus'),
          'aria-label': mt('Add palette'),
          title: mt('Adds a copy of the selected palette: change only what you want'),
          onclick: addCopy,
        });
        at.del = h('button', {
          type: 'button',
          class: 'tp-b pc-hit',
          'data-act': 'remove',
          html: icon('minus'),
          'aria-label': mt('Remove palette'),
          title: mt('Removes the selected palette after asking'),
          onclick: ask,
        });
        at.menu = h(
          'div',
          { class: 'tp-menu', id: U + '-m', role: 'menu', 'aria-label': mt('More'), hidden: true, onkeydown: menuKey },
          h(
            'button',
            {
              type: 'button',
              role: 'menuitem',
              tabindex: '-1',
              'data-act': 'duplicate',
              onclick: () => {
                menu(false);
                addCopy();
              },
            },
            mt('Duplicate Palette')
          ),
          (at.rename = h(
            'button',
            {
              type: 'button',
              role: 'menuitem',
              tabindex: '-1',
              'data-act': 'rename',
              onclick: () => {
                menu(false);
                startRename();
              },
            },
            mt('Rename…')
          ))
        );
        at.dots = h('button', {
          type: 'button',
          class: 'tp-b pc-hit',
          'data-act': 'more',
          html: icon('more'),
          'aria-label': mt('More'),
          'aria-haspopup': 'menu',
          'aria-expanded': 'false',
          'aria-controls': U + '-m',
          title: mt('Duplicates or renames the selected palette'),
          onclick: () => menu(at.menu.hidden),
        });
        el.append(h('div', { class: 'tp-bar' }, at.add, at.del, at.dots, at.menu));
        const seg = (v, t) => h('button', { type: 'button', role: 'radio', 'data-k': v, onclick: () => show(v) }, t);
        at.mode = h(
          'div',
          { class: 'spm-seg spm-seg3 tp-seg', role: 'radiogroup', 'aria-label': mt('Palette'), onkeydown: segKey },
          seg('light', mt('Light Appearance')),
          seg('dark', mt('Dark Appearance'))
        );
        at.grid = h('div', {
          class: names ? 'tp-grid tp-named' : 'tp-grid',
          title: mt(
            'Changes the order when you drag a number ({k} on a color); a switched-off color keeps its place and is skipped',
            { k: PC.MAC ? '⌥ ← →' : 'Alt+← →' }
          ),
        });
        at.slots = FACTORY.light.map((c, i) => slot(i));
        at.grid.append(...at.slots.map((s) => s.box));
        at.notes = h('ul', { class: 'tp-notes' });
        const more = h('div', { class: 'tp-in' }, at.mode, at.grid, at.notes);
        at.fields = F.length ? fieldsBox() : [];
        if (F.length) more.append(at.fbox);
        at.more = h(
          'details',
          { class: 'tp-more' },
          h(
            'summary',
            {
              title: o.editTip
                ? ht(o.editTip)
                : mt('Changes the colors of the selected palette; a change is saved in it at once'),
            },
            mt('Edit Colors')
          ),
          more
        );
        at.more.open = !!keep.open;
        el.append(at.more);
        if (later)
          setTimeout(() => {
            const x = later;
            later = null;
            if (x && el.isConnected) startRename(x.id, x.v);
          }, 0);
      }

      // ---- the list
      function row(id) {
        const r = h('div', { class: 'tp-row', role: 'radio', 'data-id': id });
        r.append(
          h('span', { class: 'tp-dot', 'aria-hidden': 'true' }),
          h('span', { class: 'tp-name' }),
          h('span', { class: 'tp-sub' }),
          h('span', { class: 'tp-lock', html: icon('lock') }),
          h('span', { class: 'tp-sw', 'aria-hidden': 'true' })
        );
        return r;
      }
      function syncList() {
        const list = all();
        const ids = new Set(list.map((p) => p.id));
        rows.forEach((r, id) => {
          if (ids.has(id)) return;
          if (ren && ren.id === id) ren.end(false, true);
          r.remove();
          rows.delete(id);
        });
        let before = null;
        list.forEach((p) => {
          let r = rows.get(p.id);
          if (!r) rows.set(p.id, (r = row(p.id)));
          const place = before ? before.nextSibling : at.list.firstChild;
          if (place !== r) {
            const f = r.contains(document.activeElement) ? document.activeElement : null;
            at.list.insertBefore(r, place);
            if (f) f.focus();
          }
          before = r;
          const on = p.id === cur;
          attr(r, 'aria-checked', on);
          attr(r, 'tabindex', on ? 0 : -1);
          attr(r, 'aria-label', p.name + (p.sub ? ' (' + p.sub + ')' : '') + (p.locked ? ', ' + mt('Locked') : ''));
          attr(
            r,
            'title',
            p.locked && o.edit !== false
              ? mt('Keeps File Colors and Original unchanged: a change to them goes into a copy')
              : null
          );
          const [, name, sub, lock, sw] = r.children;
          if (!ren || ren.id !== p.id) put(name, 'textContent', p.name);
          put(sub, 'textContent', p.sub || '');
          sub.hidden = !p.sub;
          lock.hidden = !p.locked || o.edit === false;
          const q = full(p, FACTORY)[look.dark ? 'dark' : 'light'];
          const cs = onOf(p)
            .slice(0, 6)
            .map((i) => readable(q[i], look.inks).hex);
          if (sw.dataset.c !== cs.join()) {
            sw.dataset.c = cs.join();
            sw.replaceChildren(...cs.map((c) => h('i', { style: 'background:' + c })));
          }
        });
        if (o.edit === false) return;
        const lk = !!byId(cur).locked;
        at.del.disabled = lk;
        at.rename.disabled = lk;
      }
      const focusRow = () => {
        const r = at.list.querySelector('[aria-checked="true"]');
        if (r) r.focus();
      };
      function listKey(e) {
        if (e.target.tagName === 'INPUT') return;
        const r = e.target.closest('.tp-row');
        if (!r || e.altKey || e.ctrlKey || e.metaKey) return;
        const ids = all().map((p) => p.id);
        const i = ids.indexOf(r.dataset.id);
        const to = {
          ArrowDown: i + 1,
          ArrowRight: i + 1,
          ArrowUp: i - 1,
          ArrowLeft: i - 1,
          Home: 0,
          End: ids.length - 1,
        }[e.key];
        if (to != null) select(ids[(to + ids.length) % ids.length]);
        else if (e.key === ' ') select(r.dataset.id);
        else if (e.key === 'Enter' && o.edit !== false) {
          select(r.dataset.id);
          e.preventDefault();
          e.stopPropagation();
          startRename();
          return;
        } else return;
        e.preventDefault();
        e.stopPropagation(); // the settings panel has arrow keys for its own rows
        focusRow();
      }

      // ---- rename in the row (Finder): Return keeps the name, Esc goes back, leaving the field keeps it; a name another palette has is refused
      function startRename(id, text) {
        id = id || cur;
        const p = byId(id);
        const r = rows.get(id);
        if (!p || p.locked || !r || ren) return;
        const name = r.querySelector('.tp-name');
        const input = h('input', {
          type: 'text',
          class: 'tp-ren',
          maxlength: '60',
          'aria-label': mt('Palette name'),
          spellcheck: 'false',
        });
        input.value = text == null ? p.name : text;
        name.replaceChildren(input);
        const esc = (e) => {
          if (e.key !== 'Escape' || e.target !== input) return;
          e.preventDefault();
          e.stopImmediatePropagation(); // before the settings panel, which closes on Esc
          end(false);
        };
        const end = (ok, silent, stay) => {
          if (!ren) return;
          const v = input.value.trim();
          if (ok && v && v !== p.name && all().some((x) => x.id !== id && x.name === v)) {
            PC.notify(mt('A color palette with that name already exists.'), { lang: PC.lang() });
            if (stay) {
              input.focus();
              input.select();
              return;
            }
            ok = false;
          }
          const had = document.activeElement === input;
          ren = null;
          removeEventListener('keydown', esc, true);
          const now = byId(id);
          name.textContent = now ? now.name : '';
          if (ok && v && now && v !== now.name) rename(id, v);
          if (had && !silent) focusRow();
        };
        ren = { id, input, end };
        addEventListener('keydown', esc, true);
        input.addEventListener('keydown', (e) => {
          e.stopPropagation();
          if (e.key === 'Enter' && !e.isComposing) {
            e.preventDefault();
            end(true, false, true);
          }
        });
        input.addEventListener('blur', () => end(true, true));
        input.focus();
        input.select();
      }
      function addCopy() {
        const id = duplicate();
        startRename(id);
      }
      function ask() {
        const p = byId(cur);
        if (!p || p.locked) return;
        PC.dialog({
          title: mt('Remove color palette “{n}”?', { n: p.name }),
          html: '<p>' + PC.esc(mt('Removing a color palette is permanent.')) + '</p>',
          lang: PC.lang(),
          buttons: [
            ['cancel', mt('Cancel')],
            ['remove', mt('Remove Palette'), 'pc-danger'],
          ],
          onClose: (v) => {
            if (v !== 'remove') return;
            remove(p.id);
            focusRow();
          },
        });
      }

      // ---- ⋯ (menu button, WAI-ARIA APG)
      const items = () => [...at.menu.querySelectorAll('button:not(:disabled)')];
      // once for the life of the list: it also takes away the click that closed the menu
      const offDismiss =
        o.edit !== false &&
        PC.lightDismiss(
          () => at.menu,
          () => menu(false),
          { inside: () => [at.dots], eat: true }
        );
      const menuEsc = (e) => {
        if (e.key !== 'Escape') return;
        e.preventDefault();
        e.stopImmediatePropagation(); // Esc closes the menu, not the settings panel around it
        menu(false);
        at.dots.focus();
      };
      function menu(open) {
        at.menu.hidden = !open;
        attr(at.dots, 'aria-expanded', open);
        removeEventListener('keydown', menuEsc, true);
        if (!open) return;
        addEventListener('keydown', menuEsc, true);
        items()[0].focus();
      }
      function menuKey(e) {
        const a = items();
        const i = a.indexOf(document.activeElement);
        const to = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: a.length - 1 }[e.key];
        if (e.key === 'Tab') menu(false);
        if (to == null) return;
        e.preventDefault();
        e.stopPropagation();
        a[(to + a.length) % a.length].focus();
      }

      // ---- the numbered colours
      function show(v) {
        k = v;
        V.sync();
      }
      function segKey(e) {
        if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return;
        e.preventDefault();
        e.stopPropagation();
        show(mode() === 'dark' ? 'light' : 'dark');
        at.mode.querySelector('[aria-checked="true"]').focus();
      }
      function slot(i) {
        const no = h(
          'b',
          { 'aria-hidden': names ? null : 'true', id: U + '-n' + i },
          names ? slotName(i) : String(i + 1)
        );
        const input = h('input', { type: 'color', class: 'tp-col', 'aria-label': slotName(i) });
        const sw = h('button', { type: 'button', class: 'tp-on pc-hit', role: 'switch', 'aria-label': slotName(i) });
        const box = h('span', { class: 'tp-slot', draggable: 'true' }, no, input, sw);
        if (minOn >= N) sw.hidden = true;
        input.addEventListener('input', () => edit((p) => (p[mode()][i] = input.value)));
        input.addEventListener('change', () => say(at.slots[i].note));
        input.addEventListener('keydown', (e) => {
          if (!e.altKey || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
          e.preventDefault();
          e.stopPropagation();
          move(i, i + (e.key === 'ArrowLeft' ? -1 : 1), true);
        });
        sw.addEventListener('click', () => {
          const off = offOf(byId(cur).off);
          if (!off.includes(i) && N - off.length <= minOn) {
            PC.notify(mt('At least {n} colors stay on, so that neighbors can be told apart.', { n: minOn }), {
              lang: PC.lang(),
            });
            return;
          }
          edit((p) => (p.off = off.includes(i) ? off.filter((x) => x !== i) : offOf(off.concat(i))));
        });
        box.addEventListener('dragstart', (e) => e.dataTransfer.setData('text/plain', String(i)));
        box.addEventListener('dragover', (e) => {
          e.preventDefault();
          box.classList.add('tp-drop');
        });
        box.addEventListener('dragleave', () => box.classList.remove('tp-drop'));
        box.addEventListener('drop', (e) => {
          e.preventDefault();
          box.classList.remove('tp-drop');
          const a = parseInt(e.dataTransfer.getData('text/plain'), 10);
          if (!isNaN(a)) move(a, i);
        });
        return { box, input, sw, note: '' };
      }
      function move(a, b, focus) {
        if (b < 0 || b >= N || a < 0 || a >= N || a === b) return;
        const m = mode();
        edit((p) => p[m].splice(b, 0, p[m].splice(a, 1)[0]));
        if (focus) at.slots[b].input.focus();
      }
      const say = (t) => {
        if (t) PC.say(t, { lang: PC.lang() });
      };
      // "Shown as #7cadde in Ivory: text on the chosen color would be hard to read (1.9:1)."
      function adapted(hex, ratio, what) {
        const th = themeName(look.theme);
        const s =
          what === 'text'
            ? th
              ? 'Shown as {c} in {theme}: the chosen color would be hard to read there ({r}:1).'
              : 'Shown as {c}: the chosen color would be hard to read there ({r}:1).'
            : th
              ? 'Shown as {c} in {theme}: text on the chosen color would be hard to read ({r}:1).'
              : 'Shown as {c}: text on the chosen color would be hard to read ({r}:1).';
        return mt(s, { c: hex, theme: th, r: num(ratio, 1) });
      }
      function syncSlots(p) {
        const m = mode();
        const live = m === (look.dark ? 'dark' : 'light');
        at.mode.querySelectorAll('button').forEach((b) => {
          attr(b, 'aria-checked', b.dataset.k === m);
          attr(b, 'tabindex', b.dataset.k === m ? 0 : -1);
        });
        const notes = [];
        at.slots.forEach((s, i) => {
          const c = p[m][i];
          const off = p.off.includes(i);
          put(s.input, 'value', c);
          attr(s.sw, 'aria-checked', !off);
          put(s.sw, 'textContent', mt(off ? 'Off' : 'On'));
          s.box.classList.toggle('tp-off', off);
          const x = live && !off ? shown.detail.colors[i] : null;
          const bad = x && x.hex !== x.chosen;
          s.note = bad ? adapted(x.hex, x.ratio) : '';
          s.box.classList.toggle('tp-adapted', !!bad);
          if (bad) s.box.style.setProperty('--tp-shown', x.hex);
          attr(s.input, 'aria-describedby', bad ? U + '-a' + i : null);
          if (bad) notes.push([i, x.hex, slotName(i) + ': ' + s.note]);
        });
        const key = JSON.stringify(notes);
        if (at.notes.dataset.k !== key) {
          at.notes.dataset.k = key;
          at.notes.replaceChildren(
            ...notes.map((n) => h('li', { id: U + '-a' + n[0] }, h('i', { style: 'background:' + n[1] }), n[2]))
          );
        }
        at.notes.hidden = !notes.length;
      }

      // ---- the other values
      function fieldsBox() {
        at.fbox = h(
          'div',
          { class: 'tp-fields', role: 'group', 'aria-label': ht(spec.title) || null },
          spec.title ? h('span', { class: 'tp-h' }, ht(spec.title)) : null
        );
        return F.map((f) => {
          const id = U + '-f-' + f.key;
          const x = { f, note: '' };
          const line = (label, ...kids) =>
            h('div', { class: 'tp-line', title: f.tip ? ht(f.tip) : null }, label, ...kids);
          const lab = (t, to) => h('label', { for: to }, t);
          x.note = h('p', { class: 'tp-note', id: id + '-n', hidden: true });
          if (f.type === 'color') {
            x.input = h('input', {
              type: 'color',
              class: 'tp-col',
              id,
              'aria-describedby': id + '-n',
              oninput: () =>
                edit(
                  (p) => (p[f.key] = x.input.value + (f.alpha ? shown.detail.values[f.key].color.slice(7) || 'ff' : ''))
                ),
              onchange: () => say(x.note.textContent),
            });
            at.fbox.append(line(lab(ht(f.label), id), x.input));
            if (f.alpha) {
              x.op = h('input', {
                type: 'range',
                id: id + '-o',
                min: '10',
                max: '100',
                step: '5',
                'aria-label': ht(f.alphaLabel) || null,
                oninput: () =>
                  edit(
                    (p) =>
                      (p[f.key] =
                        (p[f.key] === 'auto' ? shown.detail.values[f.key].color : p[f.key]).slice(0, 7) +
                        Math.round(x.op.value * 2.55)
                          .toString(16)
                          .padStart(2, '0'))
                  ),
              });
              x.out = h('output', { for: id + '-o' });
              at.fbox.append(line(lab(mt('Opacity'), id + '-o'), h('span', { class: 'tp-rng' }, x.op, x.out)));
            }
          } else if (f.type === 'select') {
            x.sel = h(
              'select',
              { id, onchange: () => edit((p) => (p[f.key] = f.options[x.sel.selectedIndex][0])) },
              ...f.options.map((q, i) => h('option', { value: i }, ht(q[1])))
            );
            at.fbox.append(line(lab(ht(f.label), id), x.sel));
          } else {
            x.sel = h(
              'select',
              {
                id,
                onchange: () =>
                  edit((p) => (p[f.key] = x.sel.selectedIndex ? shown.detail.values[f.key].value : 'auto')),
              },
              h('option', { value: 'auto' }, mt('Automatic')),
              h('option', { value: 'custom' }, mt('Custom'))
            );
            x.input = h('input', {
              type: 'color',
              class: 'tp-col',
              'aria-label': ht(f.customLabel) || ht(f.label),
              'aria-describedby': id + '-n',
              oninput: () => edit((p) => (p[f.key] = x.input.value)),
              onchange: () => say(x.note.textContent),
            });
            at.fbox.append(line(lab(ht(f.label), id), h('span', { class: 'tp-two' }, x.input, x.sel)));
          }
          at.fbox.append(x.note);
          return x;
        });
      }
      function syncFields(p) {
        at.fields.forEach((x) => {
          const f = x.f;
          const s = shown.detail.values[f.key];
          let note = '';
          if (f.type === 'color') {
            const c = p[f.key] === 'auto' ? autoColor(f, look) : p[f.key];
            put(x.input, 'value', c.slice(0, 7).toLowerCase());
            if (x.op) {
              const v = String(Math.round(parseInt(c.slice(7, 9) || 'ff', 16) / 2.55));
              if (document.activeElement !== x.op || Math.abs(x.op.value - v) >= 5) x.op.value = v;
              put(x.out, 'textContent', lang === 'tr' ? '%' + v : lang === 'de' ? v + ' %' : v + '%');
            }
            if (s.ratio) note = adapted(s.color.slice(0, 7), s.ratio);
          } else if (f.type === 'select') {
            x.sel.selectedIndex = f.options.findIndex((q) => q[0] === p[f.key]);
          } else {
            const own = p[f.key] !== 'auto';
            x.sel.selectedIndex = own ? 1 : 0;
            x.input.hidden = !own;
            if (own) {
              put(x.input, 'value', p[f.key].toLowerCase());
              const other = s.texts.find((t) => t !== s.chosen);
              if (other) note = adapted(other, s.ratio, 'text');
            }
          }
          put(x.note, 'textContent', note);
          x.note.hidden = !note;
        });
      }

      V.sync = function () {
        if (el.isConnected) V.was = true;
        if (darkWas !== look.dark) k = null; // the other appearance is on the page now: its colours are the ones to change
        darkWas = look.dark;
        if (lang !== PC.lang()) build();
        syncList();
        if (o.edit === false) return;
        const p = full(byId(cur), FACTORY);
        syncSlots(p);
        syncFields(p);
      };
      V.state = () => ({
        open: !!(at.more && at.more.open),
        k,
        dark: darkWas,
        ren: ren ? { id: ren.id, v: ren.input.value } : later,
      });
      V.destroy = () => {
        if (at.menu && !at.menu.hidden) menu(false);
        if (ren) ren.end(false, true);
        if (offDismiss) offDismiss();
        el.textContent = '';
        el.classList.remove('tp-palettes');
      };
      return V;
    }
    function mount(el) {
      let from = null;
      views = views.filter((v) => {
        if (v.el !== el && (v.el.isConnected || !v.was)) return true;
        from = v.state(); // a panel drawn anew left its old element behind: the new copy goes on where it was
        v.destroy();
        return false;
      });
      const v = view(el, from);
      views.push(v);
      v.sync();
      return api;
    }

    const api = {
      current: () => {
        const p = byId(cur);
        return Object.assign({ id: p.id, name: p.name, locked: !!p.locked }, full(p, FACTORY));
      },
      shown: () => shown,
      list: () =>
        all().map((p) => ({ id: p.id, name: p.name, sub: p.sub || '', locked: !!p.locked, selected: p.id === cur })),
      slot: (n) => shown.on[((n % shown.on.length) + shown.on.length) % shown.on.length],
      select,
      edit,
      duplicate,
      rename,
      remove,
      reset,
      mount,
      refresh: apply,
      choiceKeys: () => [choiceKey].concat(lastKey || []),
      destroy: () => {
        watch.disconnect();
        darkDevice.removeEventListener('change', apply);
        removeEventListener('storage', onStorage);
        offLang();
        offClear();
        views.forEach((v) => v.destroy());
        views = [];
        if (sheet) sheet.remove();
      },
    };
    apply();
    return api;
  }

  Object.assign(palettes, { TEXT, shownOf, cssOf, over });
  Object.assign(TE, { palettes, nearest, textOn });
})(typeof window !== 'undefined' ? window : this);
