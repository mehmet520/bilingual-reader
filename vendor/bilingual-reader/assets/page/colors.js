// Coloring: the 12 sentence and paragraph colours (cSet, cRecolor, setCol), the colour palettes (the record PALREC, File Colors and Original, palSel, eff),
// the palette list and Edit Colors in Settings, the look of the read-aloud highlight (spText).
// Uses: storage.js, settings.js, sentences.js (coloring by sentence), read-highlight.js (drawn again after a change), ThemeEditor.contrast.

setRow('appearance:color', {
  key: 'coloring',
  id: 'col',
  type: 'segmented',
  default: 'p',
  options: [
    ['', 'Off'],
    ['p', 'Paragraphs'],
    ['s', 'Sentences'],
  ],
  label: 'Coloring',
  tip: 'Colors the same paragraph or sentence alike in every language (pastel background)',
});
SET.migrate({ col: was.val('coloring') });
RESETKEYS.push(FK('palette'), 'lastPalette', /^f:.*:palette$/);

// Default: colours by paragraph, read-aloud on; the user's choice (off included) is saved and wins
let col = SET.get('coloring');
// Colours that are off (ÖNERİ-273: the 12 colours each have an on/off switch; an off colour stays in its place and is skipped):
// the n-th paragraph or sentence gets the n-th colour that is on. data-cn keeps the number, data-c the colour; cRecolor after a change.
// The state comes from the selected palette.
// Color palettes (ÖNERİ-290, like the profiles of macOS Terminal): a palette is the 12 sentence and paragraph colours of the light
// and the dark themes (with their on/off state) and the read-aloud highlight. The list: File Colors (the colours the file was built
// with in the app; locked; only when they differ from Original), Original (the page's own colours; locked) and this browser's
// palettes (localStorage "palettes", shared by every reading file). A browser without palettes takes the file's embedded ones
// (#palettes: the app's palettes) once. Each file remembers its palette (FK palette); a file without a choice opens with File
// Colors when it has them (ÖNERİ-246), else with the palette chosen last in this browser ("lastPalette"). A change to a locked
// palette goes into a copy. Older data become palettes once: the browser's Set as Default (myColors) and this file's change (FK colors).
const PK = ['light', 'dark', 'off', 'fill', 'frame', 'width', 'style', 'text', 'anim'];
const pjs = (id) => {
    try {
      return JSON.parse(document.getElementById(id).textContent);
    } catch (e) {
      return null;
    }
  },
  jg = (k) => {
    try {
      return JSON.parse(localStorage.getItem(k) || 'null');
    } catch (e) {
      return null;
    }
  };
const CD = pjs('colorDefaults'),
  CF = pjs('colorFactory') || CD;
const pvals = (o) => {
  const r = {};
  PK.forEach((k) => {
    if (o && o[k] !== undefined) r[k] = Array.isArray(o[k]) ? [...o[k]] : o[k];
  });
  return r;
};
// o over base: the 12 light and dark colours position by position (an older value may hold fewer), the other keys whole
const pmerge = (base, o) => {
  const r = Object.assign(pvals(base), pvals(o));
  ['light', 'dark'].forEach((k) => {
    const a = [...(base[k] || [])];
    (Array.isArray(o && o[k]) ? o[k] : []).slice(0, 12).forEach((c, i) => {
      if (typeof c === 'string' && /^#[0-9a-fA-F]{6}$/.test(c)) a[i] = c;
    });
    r[k] = a;
  });
  return r;
};
const psame = (a, b) =>
  PK.every(
    (k) =>
      JSON.stringify(a && a[k] !== undefined ? a[k] : null) === JSON.stringify(b && b[k] !== undefined ? b[k] : null)
  );
const OWN = !!CD && !!CF && !psame(CD, CF);
const palNewId = () => 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const palOk = (x) =>
  !!x &&
  typeof x.id === 'string' &&
  !!x.id &&
  x.id !== 'file' &&
  x.id !== 'original' &&
  typeof x.name === 'string' &&
  Array.isArray(x.light) &&
  x.light.length === 12 &&
  Array.isArray(x.dark) &&
  x.dark.length === 12;
let PALS = [];
// every reading file and tab changes the same palettes: laid together palette by palette, in one palette value by value
function laidPals(was, theirs) {
  const by = (a) => Object.fromEntries((a || []).map((p) => [p.id, p])),
    R = laid(by(PALS), by(was), by(theirs), (k, m, w, t) => (m && t ? laid(m, w || {}, t) : undefined)),
    ids = theirs.map((p) => p.id).filter((id) => R[id]);
  PALS.forEach((p, i) => {
    if (!R[p.id] || ids.includes(p.id)) return;
    const j = i ? ids.indexOf(PALS[i - 1].id) : -1;
    ids.splice(!i ? 0 : j < 0 ? ids.length : j + 1, 0, p.id);
  });
  PALS = ids.map((id) => R[id]);
} // a new one stands after the one it stood after
const PALREC = kept('palettes', {
  what: () => T('color palettes'),
  valid: Array.isArray,
  mend: mendList(palOk),
  value: () => PALS,
  merge: (t, w) => laidPals(w, t),
  clear: (w) => laidPals(w, []),
  changed: () => palApply(),
});
function palWrite(quiet) {
  return PALREC.save(quiet);
}
function palAll() {
  const r = [];
  if (OWN) r.push(Object.assign({ id: 'file', name: T('File Colors'), locked: true }, pvals(CD)));
  if (CF) r.push(Object.assign({ id: 'original', name: T('Original'), locked: true }, pvals(CF)));
  return r.concat(PALS);
}
const palById = (id) => palAll().find((p) => p.id === id) || null;
// a name no other palette has: "Pastel copy", "Pastel copy 2" … (Finder); a copy of "Pastel copy" is "Pastel copy 2" too
function palUniq(n, skip) {
  const used = new Set(
    palAll()
      .filter((p) => p.id !== skip)
      .map((p) => p.name)
  );
  if (!used.has(n)) return n;
  let k = 2;
  while (used.has(n + ' ' + k)) k++;
  return n + ' ' + k;
}
function palCopyName(n) {
  const suf = T('{n} copy', { n: '' }),
    b = n.replace(/ [0-9]+$/, '');
  return palUniq(b.endsWith(suf) && b.length > suf.length ? b : n + suf);
}
// Nothing chosen yet: Pastel when the app embedded it (the app's default palette), else Original
function palSel() {
  const s = store.get(FK('palette'));
  if (s && palById(s)) return s;
  if (OWN) return 'file';
  const l = store.get('lastPalette');
  return l && l !== 'file' && palById(l) ? l : palById('pastel') ? 'pastel' : 'original';
}
const eff = () => Object.assign(pvals(CF), pvals(palById(palSel())));
// the app palette the file's colours come from (its name under File Colors)
function palSrc() {
  const e = (pjs('palettes') || []).find(
    (p) => p && Array.isArray(p.light) && psame(Object.assign(pvals(CF), pvals(p)), CD)
  );
  return e && e.name ? String(e.name) : '';
}
function palInit() {
  if (!CD) return;
  let p = PALREC.load();
  const none = !p;
  const emb = (pjs('palettes') || [])
    .filter((x) => x && Array.isArray(x.light))
    .map((x) => Object.assign({ id: String(x.id || palNewId()), name: String(x.name || '') }, pmerge(CF, x)))
    .filter(palOk);
  if ((p === null || (!p.length && !store.get('palettesIn'))) && emb.length) {
    p = emb;
    store.set('palettesIn', '1');
  }
  PALS = p || [];
  let ch = false;
  const add = (v, name) => {
    let x = PALS.find((y) => psame(y, v));
    if (!x) {
      x = Object.assign({ id: palNewId(), name: palUniq(name) }, v);
      PALS.push(x);
    }
    ch = true;
    return x;
  };
  const my = jg('myColors');
  if (my && typeof my === 'object' && Object.keys(my).length) {
    const x = add(pmerge(CF, my), T('My Default Colors'));
    if (!store.get('lastPalette')) store.set('lastPalette', x.id);
  }
  const fc = jg(FK('colors'));
  if (fc && typeof fc === 'object' && Object.keys(fc).length) {
    const t = (document.querySelector('header strong') || {}).textContent || document.title;
    const x = add(pmerge(CD, fc), T('Colors of “{t}”', { t: t.trim().slice(0, 40) }));
    if (!store.get(FK('palette'))) store.set(FK('palette'), x.id);
  }
  if ((ch || (none && PALS.length)) && !palWrite(true)) return;
  store.remove('myColors');
  store.remove(FK('colors'));
}
palInit();
function cOff() {
  const o = CD ? eff().off : null;
  return Array.isArray(o) ? o : [];
}
let CON = null;
const cOn = () =>
  CON ||
  (CON = ((o) => {
    const r = [...Array(12).keys()].filter((i) => !o.includes(i));
    return r.length >= 2 ? r : [...Array(12).keys()];
  })(cOff()));
function cSet(e, n) {
  e.dataset.cn = n;
  const o = cOn();
  e.dataset.c = o[((n % o.length) + o.length) % o.length];
}
function cRecolor() {
  CON = null;
  document.querySelectorAll('[data-cn]').forEach((e) => {
    const o = cOn(),
      n = +e.dataset.cn;
    e.dataset.c = o[n % o.length];
  });
}
function setCol(v) {
  const fresh = v === 's' && ensureSentences();
  col = v;
  const b = document.body.classList;
  keep(topAnchor(), () => {
    b.toggle('col-p', v === 'p');
    b.toggle('col-s', v === 's');
    if (fresh) document.querySelectorAll('article').forEach(sideOf);
  });
  SET.set('coloring', v);
}
SET.on('coloring', (v) => {
  if (v !== col) setCol(v);
});

// Light dismiss (ui-template.md §10.8): the palette menu in ⚙ Settings > Appearance closes on a press that starts and ends outside it
// and that click does nothing else (the page core's light dismiss, as the shared modules' panels, ⋯ More and the word box)
PC.lightDismiss(
  () => byId('palMenu'),
  () => {
    byId('palMenu').hidden = true;
    byId('palMore').setAttribute('aria-expanded', 'false');
  },
  { inside: () => [byId('palMore')], eat: true }
);

// Colours of this file: ⚙ Settings > Appearance: the palette list (radio rows; + copies the selected palette, − removes it after
// asking, ⋯ Duplicate Palette and Rename…) and Edit Colors… (the selected palette's sentence colours of the light and dark themes,
// each on or off, and the highlight of the sentence being read). Changes are saved at once (Apple HIG: no Save button); a change
// to File Colors or Original goes into a copy, which becomes this file's palette. fill / frame "auto": the theme's own highlight.
const jget = jg;
const DKT = PC.THEMES.dark;
function colCss(c) {
  const pal = (a) => a.map((x, i) => '--c' + i + ':' + x).join(';'),
    ds = ':root:is(' + DKT.map((t) => '[data-theme="' + t + '"]').join(',') + ')';
  let v = pal(c.light) + ';--spw:' + c.width + 'px;--sps:' + c.style;
  v +=
    c.fill !== 'auto'
      ? ';--spf:' + c.fill + ';--spf2:color-mix(in srgb,' + c.fill + ' 55%,transparent)'
      : ';--spf:initial;--spf2:initial';
  v += c.frame !== 'auto' ? ';--spb:' + c.frame : ';--spb:initial';
  return (
    ':root{' +
    v +
    '}@media (prefers-color-scheme:dark){:root:not([data-theme]){' +
    pal(c.dark) +
    '}}' +
    ds +
    '{' +
    pal(c.dark) +
    '}'
  );
}
// Text on the highlight: a chosen colour, or Auto: the theme's text colour when it reaches 7:1 on the fill (laid over the page
// background), else black or white, whichever is higher. Computed again on every theme and colour change.
const hexRgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)),
  ctr = (a, b) => ThemeEditor.contrast(hex2(a), hex2(b)),
  hex2 = (a) => '#' + a.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
function cssRgb(s) {
  s = s.trim();
  if (s[0] === '#') return hexRgb(s.length === 4 ? '#' + [...s.slice(1)].map((x) => x + x).join('') : s);
  const m = s.match(/[0-9.]+/g);
  return m ? m.slice(0, 3).map(Number) : [255, 255, 255];
}
const cv = (k) => getComputedStyle(root).getPropertyValue(k);
// the fill as #rrggbbaa: a chosen one, or the theme's (--hl at --spfa)
function fillHex(c) {
  if (c.fill !== 'auto') return c.fill;
  return (
    hex2(cssRgb(cv('--hl'))) +
    Math.round((parseFloat(cv('--spfa')) || 30) * 2.55)
      .toString(16)
      .padStart(2, '0')
  );
}
function autoText(fill, k) {
  const fc = cv('--fgc').trim(),
    bg = cssRgb(cv('--bg')),
    fg = cssRgb(fc || cv('--fg')),
    f = hexRgb(fill),
    a = (fill.length > 7 ? parseInt(fill.slice(7, 9), 16) / 255 : 1) * k;
  const m = bg.map((v, i) => Math.round(f[i] * a + v * (1 - a)));
  if (ctr(fg, m) >= 7) return 'var(--fgc,var(--fg))';
  return ctr([0, 0, 0], m) >= ctr([255, 255, 255], m) ? '#000000' : '#ffffff';
}
// highlight animation: true (and older files) fade in, false none, else the name (pulse, sweep, wipe, glow)
function animMode(v) {
  return v === false ? 'none' : ['pulse', 'sweep', 'wipe', 'glow', 'none', 'fade'].includes(v) ? v : 'fade';
}
function spText() {
  if (!CD) return;
  const c = eff(),
    r = root.style;
  const am = animMode(c.anim);
  ['fade', 'pulse', 'sweep', 'wipe', 'glow', 'none'].forEach((k) =>
    document.body.classList.toggle('hla-' + k, k === am)
  );
  if (c.text && c.text !== 'auto') {
    r.setProperty('--spt', c.text);
    r.setProperty('--spt2', c.text);
  } else {
    const f = fillHex(c);
    r.setProperty('--spt', autoText(f, 1));
    r.setProperty('--spt2', autoText(f, 0.55));
  }
}
// the file's own colours are in the page's CSS (#reader-colors); any other palette is written over them
function colApply() {
  let s = byId('userColors');
  if (!s) {
    s = document.createElement('style');
    s.id = 'userColors';
    document.head.appendChild(s);
  }
  const id = palSel();
  s.textContent = CD && id !== 'file' && (OWN || id !== 'original') ? '@layer base{' + colCss(eff()) + '}' : '';
  spText();
}
function palApply() {
  colApply();
  cRecolor();
  if (hlBox.length) hlDraw();
  palShow();
  hiShow();
  palList();
}
function palSelect(id) {
  if (!palById(id)) return;
  store.set(FK('palette'), id);
  if (id !== 'file') store.set('lastPalette', id);
  palApply();
}
// a change goes into the selected palette (every file using it); File Colors and Original stay: the change goes into a copy first
function palEdit(f, redraw) {
  let p = palById(palSel());
  if (!p) return;
  if (p.locked) {
    const x = Object.assign({ id: palNewId(), name: palCopyName(p.name) }, pvals(CF), pvals(p));
    PALS.push(x);
    store.set(FK('palette'), x.id);
    store.set('lastPalette', x.id);
    note(T('{a} stays as it is: the change went into “{b}”.', { a: p.name, b: x.name }));
    p = x;
  }
  f(p);
  palWrite();
  colApply();
  cRecolor();
  if (hlBox.length) hlDraw();
  palList();
  if (redraw) palShow();
}
const isDark = () => getComputedStyle(root).colorScheme.includes('dark'),
  sws = byId('sws');
let palK = null;
function palMove(k, a, b, focus) {
  const q = [...eff()[k]];
  if (b < 0 || b >= q.length || a === b) return;
  const x = q.splice(a, 1)[0];
  q.splice(b, 0, x);
  palEdit((v) => {
    v[k] = q;
  }, true);
  if (focus) sws.children[b].querySelector('input').focus();
}
// the colours shown: the light or the dark ones (switch); at first the ones of the theme shown
function palShow() {
  if (!sws || !CD) return;
  const k = palK || (isDark() ? 'dark' : 'light');
  byId('palmode')
    .querySelectorAll('button')
    .forEach((b) => b.setAttribute('aria-checked', String(b.dataset.k === k)));
  sws.textContent = '';
  eff()[k].forEach((x, i) => {
    const s = document.createElement('span');
    s.className = 'sw';
    s.draggable = true;
    const b = document.createElement('b');
    b.textContent = i + 1;
    const inp = document.createElement('input');
    inp.type = 'color';
    inp.value = x;
    inp.setAttribute('aria-label', T('Color {n}', { n: i + 1 }));
    // ÖNERİ-273: each colour on or off; an off colour stays in its place, faded and marked Off, and is skipped; at least two stay on
    const off = (eff().off || []).includes(i),
      t = document.createElement('button');
    t.type = 'button';
    t.className = 'swon';
    t.setAttribute('role', 'switch');
    t.setAttribute('aria-checked', String(!off));
    t.setAttribute('aria-label', T('Color {n}', { n: i + 1 }));
    t.textContent = T(off ? 'Off' : 'On');
    s.classList.toggle('off', off);
    s.append(b, inp, t);
    t.addEventListener('click', () => {
      const o = [...(eff().off || [])];
      if (off) o.splice(o.indexOf(i), 1);
      else {
        if (12 - o.length <= 2) {
          note(T('At least two colors stay on: neighbouring paragraphs need two colors to be told apart.'));
          return;
        }
        o.push(i);
        o.sort((a, b) => a - b);
      }
      palEdit((v) => {
        v.off = o;
      }, true);
      sws.children[i].querySelector('.swon').focus();
    });
    inp.addEventListener('input', () => {
      const q = [...eff()[k]];
      q[i] = inp.value;
      palEdit((v) => {
        v[k] = q;
      });
    });
    inp.addEventListener('keydown', (e) => {
      if (e.altKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
        e.preventDefault();
        palMove(k, i, i + (e.key === 'ArrowLeft' ? -1 : 1), true);
      }
    });
    s.addEventListener('dragstart', (e) => e.dataTransfer.setData('text/plain', String(i)));
    s.addEventListener('dragover', (e) => {
      e.preventDefault();
      s.classList.add('drop');
    });
    s.addEventListener('dragleave', () => s.classList.remove('drop'));
    s.addEventListener('drop', (e) => {
      e.preventDefault();
      s.classList.remove('drop');
      const a = +e.dataTransfer.getData('text/plain');
      if (!isNaN(a)) palMove(k, a, i);
    });
    sws.appendChild(s);
  });
}
function hiShow() {
  if (!CD || !byId('hiFill')) return;
  const c = eff(),
    f = fillHex(c);
  byId('hiFill').value = f.slice(0, 7);
  byId('hiOp').value = Math.round(parseInt(f.slice(7, 9) || 'ff', 16) / 2.55);
  if (byId('hiOpV')) byId('hiOpV').textContent = byId('hiOp').value + ' %';
  byId('hiFrame').value = c.frame === 'auto' ? hex2(cssRgb(cv('--hlmark') || cv('--hl'))) : c.frame;
  byId('hiW').value = String(c.width);
  byId('hiS').value = c.style;
  byId('hiAn').value = animMode(c.anim);
  byId('hiT').value = c.text && c.text !== 'auto' ? 'custom' : 'auto';
  byId('hiTc').value = c.text && c.text !== 'auto' ? c.text : '#000000';
  byId('hiTc').hidden = byId('hiT').value === 'auto';
}
const hiOn = {
  hiFill: (v) => {
    v.fill =
      byId('hiFill').value +
      Math.round(byId('hiOp').value * 2.55)
        .toString(16)
        .padStart(2, '0');
  },
  hiOp: (v) => hiOn.hiFill(v),
  hiFrame: (v) => {
    v.frame = byId('hiFrame').value;
  },
  hiW: (v) => {
    v.width = +byId('hiW').value;
  },
  hiS: (v) => {
    v.style = byId('hiS').value;
  },
  hiT: (v) => {
    v.text = byId('hiT').value === 'auto' ? 'auto' : byId('hiTc').value;
  },
  hiAn: (v) => {
    const x = byId('hiAn').value;
    v.anim = x === 'fade' ? true : x === 'none' ? false : x;
  },
  hiTc: (v) => {
    v.text = byId('hiTc').value;
  },
};
// the list: one radio row per palette (name, a lock on File Colors and Original, the first colours of the theme shown)
function palList() {
  const L = byId('palList');
  if (!L || !CD || L.querySelector('.pren')) return; // a name being typed stays (another tab changed the palettes); its end draws the list
  const had = L.contains(document.activeElement) && !document.activeElement.matches('input'),
    sel = palSel(),
    k = isDark() ? 'dark' : 'light';
  L.textContent = '';
  palAll().forEach((p) => {
    const r = document.createElement('div');
    r.className = 'prow';
    r.setAttribute('role', 'radio');
    r.setAttribute('aria-checked', String(p.id === sel));
    r.tabIndex = p.id === sel ? 0 : -1;
    r.dataset.id = p.id;
    const d = document.createElement('span');
    d.className = 'prd';
    d.setAttribute('aria-hidden', 'true');
    const nm = document.createElement('span');
    nm.className = 'pnm';
    nm.textContent = p.name;
    r.append(d, nm);
    const src = p.id === 'file' ? palSrc() : '';
    if (src) {
      const x = document.createElement('span');
      x.className = 'psub';
      x.textContent = src;
      r.append(x);
    }
    if (p.locked) {
      const l = document.createElement('span');
      l.className = 'plk';
      l.innerHTML = '<svg class="ic" aria-hidden="true"><use href="#i-lock"/></svg>';
      r.append(l);
      r.title = T('Keeps File Colors and Original unchanged: a change to them goes into a copy');
    }
    r.setAttribute('aria-label', p.name + (src ? ' (' + src + ')' : '') + (p.locked ? ', ' + T('Locked') : ''));
    const sw = document.createElement('span');
    sw.className = 'psw';
    sw.setAttribute('aria-hidden', 'true');
    (p[k] || [])
      .filter((c, i) => !(p.off || []).includes(i))
      .slice(0, 6)
      .forEach((c) => {
        const b = document.createElement('i');
        b.style.background = c;
        sw.append(b);
      });
    r.append(sw);
    L.append(r);
  });
  const lk = palById(sel).locked;
  byId('palDel').disabled = lk;
  byId('palRen').disabled = lk;
  if (had) {
    const c = L.querySelector('[aria-checked="true"]');
    if (c) c.focus();
  }
}
// Rename in place (Finder): Return keeps the name, Esc goes back; a name another palette has is refused
function palRename() {
  const id = palSel(),
    p = palById(id);
  if (!p || p.locked) return;
  const r = byId('palList').querySelector('.prow[aria-checked="true"]');
  if (!r) return;
  const nm = r.querySelector('.pnm'),
    inp = document.createElement('input');
  inp.type = 'text';
  inp.className = 'pren';
  inp.value = p.name;
  inp.maxLength = 60;
  inp.setAttribute('aria-label', T('Palette name'));
  nm.replaceWith(inp);
  inp.focus();
  inp.select();
  let done = false;
  const end = (ok, stay) => {
    if (done) return;
    const v = inp.value.trim();
    if (ok && v && v !== p.name) {
      if (palAll().some((x) => x.id !== id && x.name === v)) {
        note(T('A color palette with that name already exists.'));
        if (stay) {
          inp.focus();
          inp.select();
          return;
        }
      } else {
        const q = palById(id);
        if (q) {
          q.name = v;
          palWrite();
        }
      }
    }
    done = true;
    inp.classList.remove('pren');
    palList();
    const c = byId('palList').querySelector('[aria-checked="true"]');
    if (c) c.focus();
  };
  inp.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Enter') {
      e.preventDefault();
      end(true, true);
    }
  });
  // Esc ends the renaming only: taken before the settings module's own Esc (it closes the panel, listening on the document)
  const esc = (e) => {
    if (done) {
      removeEventListener('keydown', esc, true);
      return;
    }
    if (e.key === 'Escape' && e.target === inp) {
      e.preventDefault();
      e.stopImmediatePropagation();
      removeEventListener('keydown', esc, true);
      end(false);
    }
  };
  addEventListener('keydown', esc, true);
  inp.addEventListener('blur', () => end(true, false));
  ['click', 'pointerdown'].forEach((t) => inp.addEventListener(t, (e) => e.stopPropagation()));
}
// + and Duplicate Palette: a copy of the selected palette right after it, selected, its name ready to change
function palDup() {
  const p = palById(palSel());
  if (!p) return;
  const x = Object.assign({ id: palNewId(), name: palCopyName(p.name) }, pvals(CF), pvals(p));
  const i = PALS.findIndex((y) => y.id === p.id);
  PALS.splice(i < 0 ? 0 : i + 1, 0, x);
  palWrite();
  palSelect(x.id);
  palRename();
}
// − asks first (Apple's Colors panel); the next palette in the list is selected
function palRemove() {
  const id = palSel(),
    p = palById(id);
  if (!p || p.locked) return;
  ask(
    T('Remove color palette “{n}”?', { n: p.name }),
    T('Remove Palette'),
    () => {
      const i = palAll().findIndex((x) => x.id === id);
      PALS = PALS.filter((x) => x.id !== id);
      palWrite();
      const rest = palAll();
      palSelect(rest[Math.min(i, rest.length - 1)].id);
      const c = byId('palList').querySelector('[aria-checked="true"]');
      if (c) c.focus();
    },
    T('Removing a color palette is permanent.')
  );
}
if (CD) {
  const pm = byId('palMenu'),
    pb = byId('palMore');
  const menu = (o) => {
    pm.hidden = !o;
    pb.setAttribute('aria-expanded', String(o));
    if (o) (pm.querySelector('button:not(:disabled)') || pm).focus();
  };
  colApply();
  palShow();
  hiShow();
  palList();
  Object.keys(hiOn).forEach((id) =>
    byId(id).addEventListener(['hiW', 'hiS', 'hiT', 'hiAn'].includes(id) ? 'change' : 'input', () => {
      byId('hiTc').hidden = byId('hiT').value === 'auto';
      palEdit(hiOn[id]);
    })
  );
  byId('palmode')
    .querySelectorAll('button')
    .forEach((b) =>
      b.addEventListener('click', () => {
        palK = b.dataset.k;
        palShow();
      })
    );
  byId('palList').addEventListener('click', (e) => {
    const r = e.target.closest('.prow');
    if (r && !e.target.closest('input') && r.dataset.id !== palSel()) palSelect(r.dataset.id);
  });
  byId('palList').addEventListener('keydown', (e) => {
    const r = e.target.closest('.prow');
    if (!r) return;
    if (e.key === ' ') {
      e.preventDefault();
      palSelect(r.dataset.id);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      palRename();
    }
  });
  byId('palAdd').addEventListener('click', palDup);
  byId('palDel').addEventListener('click', palRemove);
  pb.addEventListener('click', () => menu(pm.hidden));
  byId('palDup').addEventListener('click', () => {
    menu(false);
    palDup();
  });
  byId('palRen').addEventListener('click', () => {
    menu(false);
    palRename();
  });
  pm.addEventListener('keydown', (e) => {
    const it = [...pm.querySelectorAll('button:not(:disabled)')],
      i = it.indexOf(document.activeElement);
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      (it[(i + (e.key === 'ArrowDown' ? 1 : -1) + it.length) % it.length] || pm).focus();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      menu(false);
      pb.focus();
    } else if (e.key === 'Tab') menu(false);
  });
  RELANG.push(palList);
  RESET.push(palApply);
  SET.on('theme', () => {
    palShow();
    spText();
    hiShow();
    palList();
  });
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    palShow();
    spText();
    hiShow();
    palList();
  });
}
// H-28: the opacity slider shows its value
{
  const o = byId('hiOp'),
    v = byId('hiOpV');
  if (o && v) {
    const s = () => (v.textContent = o.value + ' %');
    o.addEventListener('input', s);
    s();
  }
}
