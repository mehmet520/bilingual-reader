// Two languages on screen: the main language (setLang) and the second one (setSide) beside it, under each paragraph or under each sentence (setLay, sideOf),
// sentence groups that belong together (alignS, data-g), blocks of equal height (align), the line copies .ilc and the block an element stands in (blockOf), the language buttons and keys.
// Uses: sentences.js, colors.js (cSet), reading-place.js. Gives TTSH: read-aloud.js follows a change of the column.

// buildinfo "layout" (side, paragraph, sentence: the names of the two-languages module): what this file opens with. The reader's choice then belongs to this file alone
const LAYOUTS = { side: 'sbs', paragraph: 'p', sentence: 's' },
  OPENS =
    LAYOUTS[
      (() => {
        try {
          return JSON.parse(document.getElementById('buildinfo').textContent).layout;
        } catch (e) {
          return '';
        }
      })()
    ];
const wide = () => matchMedia('(min-width: 700px)').matches; // side by side from 700 px
const langLetters = (second) =>
    LANGS.map(
      (l, i) =>
        PC.keys.shown((second ? 'reader.side.' : 'reader.lang.') + l) ||
        (second ? '' : PC.keys.shown('reader.lang' + (i + 1)))
    )
      .filter(Boolean)
      .join(' · '),
  langOptions = () => LANGS.map((l) => [l, LNAME[l] || l]);
setRow('appearance:view', {
  key: 'layout',
  id: 'lay',
  type: 'select',
  scope: OPENS ? 'page' : undefined,
  default: OPENS || 'sbs',
  options: () => [
    ['sbs', wide() ? 'Side by Side' : 'Side by side — wide screens', null, !wide()],
    ['p', 'Under Each Paragraph'],
    ['s', 'Under Each Sentence'],
  ],
  display: () => effLay(),
  label: 'Layout',
  showIf: twoOn,
  tip: "Chooses where the second language goes; below 700 px side by side becomes 'under each paragraph' (key V)",
});
setRow('languages:reader', {
  key: 'lang',
  id: 'lang',
  type: 'select',
  scope: 'page',
  default: LANGS[0],
  options: langOptions,
  label: () => T(LANGS.length > 1 ? 'Main language' : 'Language'),
  tip: () =>
    T(
      'Chooses the language of the left column of all texts. Its key ({k}) changes it; ⇧ + the key changes the second language.',
      { k: langLetters(false) }
    ),
});
setRow('languages:reader', {
  key: 'two',
  id: 'two',
  type: 'switch',
  scope: 'page',
  default: true,
  label: 'Two languages',
  showIf: () => LANGS.length > 1,
  tip: 'Shows a second language next to or under the text; V changes where it goes',
});
setRow('languages:reader', {
  key: 'side',
  id: 'side',
  type: 'select',
  scope: 'page',
  default: () => defSide(),
  options: langOptions,
  label: 'Second language',
  showIf: twoOn,
  tip: () =>
    T(
      'Chooses the language shown in the right column of all texts, or under each paragraph on narrow screens. Keys: {k}; choosing the main language swaps the two.',
      { k: langLetters(true) }
    ),
});
SET.migrate({
  [OPENS ? FK('lay') : 'lay']: was.val('layout'),
  [FK('lang')]: was.val('lang'),
  [FK('side')]: (raw) => (raw ? { side: raw, two: true } : { two: false }),
});
RESETKEYS.push(/^reading-page@.*[.](lang|two|side|layout)$/);
// H-09: on a narrow screen the Layout list shows the layout in use, Side by Side is for wide screens only: the panel is drawn again when the width crosses that
{
  let w = wide();
  addEventListener('resize', () => {
    if (wide() !== w) {
      w = wide();
      SET.refresh();
    }
  });
}

// Default second language: Turkish; German when the language being read is Turkish; if that language is not on the page,
// the first language other than the one being read
function defSide() {
  const c = root.dataset.lang,
    w = c === 'tr' ? 'de' : 'tr';
  return w !== c && LANGS.includes(w) ? w : LANGS.find((l) => l !== c) || '';
}
function show(a, v) {
  const bs = a.querySelectorAll('.tabs button');
  if (!bs.length) return;
  const has = (x) => [...bs].some((b) => b.dataset.v === x);
  const pick = has(v) ? v : has('en') ? 'en' : bs[0].dataset.v;
  bs.forEach((b) => {
    b.setAttribute('aria-checked', b.dataset.v === pick);
    b.tabIndex = b.dataset.v === pick ? 0 : -1;
  });
  a.querySelectorAll('.v').forEach((d) => d.classList.toggle('on', d.dataset.v === pick));
  sideOf(a);
}
// Side by side: the second language on the right; blocks with the same number get the same height, lines stay aligned
// Layout: side by side (sbs), under each paragraph (p), under each sentence (s). Below 700 px p instead of side by side.
let lay = SET.get('layout');
const effLay = () => (lay === 'sbs' && !wide() ? 'p' : lay);
// TTSH: read-aloud's hook for a language change; read-aloud.js defines it
let TTSH = null;
function sideOf(a) {
  const rh = TTSH && TTSH.role(a),
    g = root.dataset.side || '',
    e = effLay();
  let side = null,
    sec = null;
  // The right column's language: the second language in the menu; another one if it equals the left column's
  const cur = a.querySelector('.v.on')?.dataset.v,
    has = (v) => !!a.querySelector(':scope>.v[data-v="' + v + '"]');
  const s = g ? [g, ...LANGS].find((v) => v && v !== cur && has(v)) || '' : '';
  a.querySelectorAll('.ilc').forEach((x) => x.remove());
  a.classList.remove('il', 'il-s');
  a.querySelectorAll('.sm').forEach((x) => x.classList.remove('sm'));
  a.querySelectorAll('.v').forEach((d) => {
    const isSec = !!s && !d.classList.contains('on') && d.dataset.v === s;
    if (isSec) sec = d;
    const on = isSec && e === 'sbs';
    d.classList.toggle('side', on);
    if (on) side = d;
  });
  a.classList.toggle('sbs', !!side);
  const on = a.querySelector('.v.on');
  {
    const k2 = [...a.querySelectorAll('.tabs2 button')];
    k2.forEach((b) => {
      const on = !!sec && b.dataset.v === sec.dataset.v;
      b.setAttribute('aria-checked', on);
      b.tabIndex = on ? 0 : -1;
    });
    if (k2.length && !k2.some((b) => b.tabIndex === 0)) k2[0].tabIndex = 0;
  }
  // sm: this paragraph's sentences match those in the other language one to one (every split paragraph when one language shows)
  // If the sentence counts differ (the translation split a sentence in two) sentences are grouped by length (alignS);
  // a group has the same colour in the left and right language and shows together in the under-each-other mode.
  on?.querySelectorAll('p[data-p],li[data-p]').forEach((x) => {
    const p = +x.dataset.p,
      L = sp(x);
    if (!sec) {
      L.forEach((t, i) => {
        t.dataset.g = i;
        cSet(t, p + i);
      });
      if (L.length) x.classList.add('sm');
      return;
    }
    const o = sec.querySelector('[data-p="' + x.dataset.p + '"]'),
      Rr = o ? sp(o) : [];
    if (!L.length || !Rr.length) return;
    const gs =
      L.length === Rr.length
        ? L.map(() => [1, 1])
        : alignS(
            L.map((t) => t.textContent.length),
            Rr.map((t) => t.textContent.length)
          );
    let i = 0,
      j = 0;
    gs.forEach(([da, db], g) => {
      L.slice(i, i + da)
        .concat(Rr.slice(j, j + db))
        .forEach((t) => {
          t.dataset.g = g;
          cSet(t, p + g);
        });
      i += da;
      j += db;
    });
    x.classList.add('sm');
    o.classList.add('sm');
  });
  if (sec && !side && on) {
    a.classList.add('il');
    if (e === 's') a.classList.add('il-s');
    on.querySelectorAll('[data-p]').forEach((x) => {
      const o = sec.querySelector('[data-p="' + x.dataset.p + '"]');
      if (!o || (x.tagName === 'PRE' && o.textContent === x.textContent)) return;
      if (e === 's' && x.classList.contains('sm')) {
        const L = sp(x),
          Rr = sp(o);
        for (let g = 0; g <= +L[L.length - 1].dataset.g; g++) {
          const last = L.filter((t) => +t.dataset.g === g).pop();
          if (!last) continue;
          const k = document.createElement('span');
          k.className = 's ilc';
          k.dataset.g = g;
          cSet(k, +last.dataset.cn);
          k.dataset.ilp = x.dataset.p;
          k.dataset.ilv = sec.dataset.v;
          k.lang = sec.lang;
          Rr.filter((t) => +t.dataset.g === g).forEach((t) =>
            t.childNodes.forEach((n) => k.appendChild(n.cloneNode(true)))
          );
          last.after(k);
        }
      } else x.after(ilc(o, x.dataset.p, sec));
    });
  }
  align(a);
  if (rh) TTSH.move(a, rh);
  labelSide(a);
}
// under each other, the first line of the second language in a text says which language it is (TR)
function labelSide(a) {
  a.querySelectorAll('.ilc[data-lab]').forEach((x) => x.removeAttribute('data-lab'));
  const f = a.querySelector('.v.on .ilc');
  if (f) f.dataset.lab = (f.lang || '').toUpperCase();
}
// Sentence alignment (like the Gale-Church method, simplified): matches left and right sentence lengths in groups of 1-1, 1-2, 2-1, 1-3, 3-1, 2-2
// and picks the path with the smallest proportional length difference. Result [[left count, right count], ...].
function alignS(a, b) {
  const n = a.length,
    m = b.length,
    sum = (x) => x.reduce((u, v) => u + v, 0),
    ra = sum(b) / Math.max(1, sum(a));
  const D = [...Array(n + 1)].map(() => Array(m + 1).fill(Infinity)),
    P = [...Array(n + 1)].map(() => Array(m + 1).fill(null));
  D[0][0] = 0;
  for (let i = 0; i <= n; i++)
    for (let j = 0; j <= m; j++) {
      if (D[i][j] === Infinity) continue;
      for (const [di, dj] of [
        [1, 1],
        [1, 2],
        [2, 1],
        [1, 3],
        [3, 1],
        [2, 2],
      ]) {
        const I = i + di,
          J = j + dj;
        if (I > n || J > m) continue;
        const la = sum(a.slice(i, I)) * ra,
          lb = sum(b.slice(j, J)),
          c = D[i][j] + Math.abs(la - lb) / (la + lb + 1) + (di === 1 && dj === 1 ? 0 : 0.15);
        if (c < D[I][J]) {
          D[I][J] = c;
          P[I][J] = [i, j];
        }
      }
    }
  if (D[n][m] === Infinity) return [[n, m]];
  const g = [];
  let i = n,
    j = m;
  while (i || j) {
    const [pi, pj] = P[i][j];
    g.unshift([i - pi, j - pj]);
    i = pi;
    j = pj;
  }
  return g;
}
function ilc(o, p, sec) {
  const k = o.cloneNode(true);
  k.removeAttribute('data-p');
  k.style.minHeight = '';
  k.classList.remove('flash');
  k.classList.add('ilc');
  k.dataset.ilp = p;
  k.dataset.ilv = sec.dataset.v;
  k.lang = o.getAttribute('lang') || sec.lang;
  return k;
}
// The paragraph an element stands in, the one answer for word meanings, flags, Edit Text and Ask AI: b the nearest block, a line copy of the second language (.ilc)
// as well as a paragraph of a column; a its text, p its number, v the language of the column it comes from (not the one chosen in the menu: a text's own
// tab can show another one), ic the copy or null
function blockOf(el) {
  const b = el && el.closest ? el.closest('.ilc,[data-p]') : null,
    a = b && b.closest('article');
  if (!a) return null;
  const ic = b.closest('.ilc'),
    p = b.classList.contains('ilc') ? b.dataset.ilp : b.dataset.p;
  return p == null ? null : { b, a, p, ic, v: (ic ? ic.dataset.ilv : b.closest('.v')?.dataset.v) || '' };
}
function layoutBody() {
  const v = root.dataset.side || '',
    e = effLay(),
    b = document.body.classList;
  if (v && e === 's') ensureSentences();
  b.toggle('sbs', !!v && e === 'sbs');
  b.toggle('il', !!v && e !== 'sbs');
  if (CP) CP.fit();
} // two columns need more room than one: the contents beside the text go or come back
function setLay(v) {
  keep(topAnchor(), () => {
    lay = v;
    layoutBody();
    document.querySelectorAll('article').forEach(sideOf);
  });
  SET.set('layout', v);
}
SET.on('layout', (v) => {
  if (v !== lay) setLay(v);
});
function baseOf(v) {
  const p = v.querySelector('p[data-p]');
  if (!p) return NaN;
  const s = document.createElement('span');
  s.style.cssText = 'display:inline-block;width:0;height:0';
  p.prepend(s);
  const b = s.getBoundingClientRect().bottom - p.getBoundingClientRect().top;
  s.remove();
  return b;
}
function align(a) {
  a.querySelectorAll('.v [data-p]').forEach((e) => (e.style.minHeight = ''));
  a.querySelectorAll('.v .ln').forEach((p) => {
    p.classList.remove('ln');
    p.querySelectorAll(':scope>.s').forEach((s) => (s.style.minHeight = ''));
  });
  a.querySelectorAll('.v').forEach((v) => v.style.removeProperty('--bt'));
  if (!a.classList.contains('sbs')) return;
  const on = a.querySelector('.v.on'),
    sd = a.querySelector('.v.side');
  // The Arabic font has a large ascent: with the boxes aligned the Arabic line's baseline was 7.5 px lower.
  // The other column's paragraphs get half this difference as top padding: the boxes (colour, highlight) stay aligned, the text lines up.
  // Shifting the Arabic (position:relative) shifted its box too and broke the alignment. Half the difference was chosen by eye:
  // at 0 the Arabic sat lower, at the full difference (7 px) the tops of the letters stood above the Turkish.
  const ar = [on, sd].find((v) => RTL.has(v.lang)),
    ot = ar && (ar === on ? sd : on);
  if (ar && ot && !RTL.has(ot.lang)) {
    const d = (baseOf(ar) - baseOf(ot)) / 2;
    if (isFinite(d) && d > 0) ot.style.setProperty('--bt', d.toFixed(1) + 'px');
  }
  const pairs = [];
  on.querySelectorAll('[data-p]').forEach((e) => {
    const o = sd.querySelector('[data-p="' + e.dataset.p + '"]');
    if (o) pairs.push([e, o, Math.max(e.getBoundingClientRect().height, o.getBoundingClientRect().height)]);
  });
  // Fractional height: offsetHeight rounds to an integer, over 13 paragraphs 3 px of drift added up
  // Line alignment: in a paragraph with the same number of lines in both languages each line has the height of its counterpart; the paragraph (colour box) stays one
  if (a.querySelector('.v [data-p] br')) ensureSentences();
  const lp = [];
  on.querySelectorAll('[data-p]').forEach((e) => {
    const o = sd.querySelector('[data-p="' + e.dataset.p + '"]');
    if (!o || !e.querySelector(':scope>.s>br') || !o.querySelector(':scope>.s>br')) return;
    let A = [...e.querySelectorAll(':scope>.s')],
      B = [...o.querySelectorAll(':scope>.s')];
    // A trailing italic-only line (source or status note, e.g. "Narrated from the Prophet.") may exist in one language only: it is not counted in matching
    const note = (x) => {
      const t = x.textContent.trim();
      return (
        !!t &&
        [...x.querySelectorAll('em,i')]
          .map((m) => m.textContent)
          .join('')
          .trim() === t
      );
    };
    if (A.length === B.length + 1 && note(A[A.length - 1])) A = A.slice(0, -1);
    else if (B.length === A.length + 1 && note(B[B.length - 1])) B = B.slice(0, -1);
    if (A.length && A.length === B.length) {
      e.classList.add('ln');
      o.classList.add('ln');
      lp.push([A, B]);
    }
  });
  if (lp.length) {
    const hs = lp.map(([A, B]) =>
      A.map((x, i) => Math.max(x.getBoundingClientRect().height, B[i].getBoundingClientRect().height))
    );
    lp.forEach(([A, B], k) =>
      A.forEach((x, i) => {
        x.style.minHeight = B[i].style.minHeight = hs[k][i] + 'px';
      })
    );
    pairs.forEach((x) => {
      x[2] = Math.max(x[0].getBoundingClientRect().height, x[1].getBoundingClientRect().height);
    });
  }
  pairs.forEach(([e, o, h]) => {
    e.style.minHeight = o.style.minHeight = h + 'px';
  });
  try {
    if (hlBox.length) requestAnimationFrame(hlDraw);
  } catch (e) {}
}
// The language being read and the second language are saved per file; init: the default at opening is not saved (so it does not count as the user's choice)
function setSide(v, init) {
  (init ? (f) => keep(null, f) : langKeep)(() => {
    root.dataset.side = v;
    layoutBody();
    document.querySelectorAll('article').forEach(sideOf);
  });
  if (!init) {
    if (v) SET.set('side', v);
    SET.set('two', !!v);
  }
  document.body.classList.toggle('two', !!v);
}
// the panel's rows: choosing the main language as the second one swaps the two (otherwise both columns would show the same language)
SET.on('side', (v) => {
  const R = root.dataset.side || '';
  if (!R || v === R) return;
  if (v === root.dataset.lang) setLang(R);
  else setSide(v);
});
SET.on('two', (on) => {
  if (on === !!root.dataset.side) return;
  const v = SET.get('side');
  setSide(!on ? '' : v && v !== root.dataset.lang ? v : defSide());
});
// The language changes in all texts together.
// If the new language is the second language they swap: the left column gets the new language, the right column the old one.
function setLang(v, init) {
  const old = root.dataset.lang,
    sd = root.dataset.side || '',
    swap = !!sd && v === sd && !!old && old !== v;
  (init ? (f) => keep(null, f) : langKeep)(() => {
    if (swap) root.dataset.side = old;
    document.querySelectorAll('article').forEach((a) => show(a, v));
    root.dataset.lang = v;
    findAgain();
  });
  if (!init) {
    SET.set('lang', v);
    if (root.dataset.side) SET.set('side', root.dataset.side);
  }
}
SET.on('lang', (v) => {
  if (v !== root.dataset.lang) setLang(v);
});

// The same rule for every key: without ⇧ the main language, with ⇧ the second language. The language already in its place:
// while reading, back to the paragraph being read (refocus); the note says what is shown.
function langKey(v, second) {
  const L = root.dataset.lang,
    R = root.dataset.side || '';
  if (!second) {
    if (v === L) {
      refocus();
      note(T('Main language: {l}', { l: langName(v) }));
      return;
    }
    setLang(v);
  } else {
    if (v === R) {
      refocus();
      note(T('Second language: {l}', { l: langName(v) }));
      return;
    }
    if (v === L && R) setLang(R);
    else if (v !== L) setSide(v);
    else {
      note(T('{l} is the main language already.', { l: langName(v) }));
      return;
    }
  }
  const nl = root.dataset.lang,
    ns = root.dataset.side || '';
  note(
    T('Main language: {l}', { l: langName(nl) }) + (ns ? ' | ' + T('Second language: {l}', { l: langName(ns) }) : '')
  );
}
function sayLay() {
  const v = root.dataset.side;
  note(
    !v
      ? T('Second language: off')
      : T('{l}: {how}', {
          l: langName(v),
          how: T(
            effLay() === 'sbs' ? 'Side by Side' : effLay() === 's' ? 'Under Each Sentence' : 'Under Each Paragraph'
          ),
        })
  );
}
// V: the second language's layout in turn, side by side → under each paragraph → under each sentence (a narrow screen has no side by
// side); without a second language shown, V shows the last one in the layout chosen; the note names the new layout
function cycleLay() {
  if (!(root.dataset.side || '')) {
    SET.set('two', true);
    sayLay();
    return;
  }
  const order = wide() ? ['sbs', 'p', 's'] : ['p', 's'],
    i = order.indexOf(effLay());
  setLay(order[(i + 1) % order.length]);
  sayLay();
}

// The language buttons above a text change the language of all texts too: the left buttons the left column, the right buttons (tabs2) the second language;
// choosing the left column's language on the right swaps the two. Position and flash follow the langKeep rule (even if the language does not change).
document.addEventListener('click', (e) => {
  const b = e.target.closest('.tabs button');
  if (!b) return;
  quiet();
  const v = b.dataset.v,
    L = root.dataset.lang,
    R = root.dataset.side || '';
  if (b.closest('.tabs2')) {
    if (v === R) {
      refocus();
      return;
    }
    if (v === L) {
      if (R) setLang(R);
    } else setSide(v);
  } else {
    if (v === L) {
      refocus();
      return;
    }
    setLang(v);
  }
});
// Language buttons of the right column: a copy of the buttons at the start of the article, visible only side by side
// The tooltip says which button changes which column (left: main language, all texts; right: second language)
document.querySelectorAll('article>.tabs').forEach((t) => {
  const k = t.cloneNode(true);
  k.classList.add('tabs2');
  t.after(k);
});
function tabTitles() {
  document.querySelectorAll('article>.tabs:not(.tabs2)').forEach((t) => {
    const k = t.nextElementSibling;
    k.setAttribute('aria-label', T('Right column language (all texts)'));
    t.setAttribute('aria-label', T('Left column language (all texts)'));
    t.querySelectorAll('button').forEach(
      (b) => (b.title = T('Shows all texts in {l} in the left column (main language)', { l: langName(b.dataset.v) }))
    );
    k.querySelectorAll('button').forEach(
      (b) =>
        (b.title = T('Shows {l} in the right column of all texts (key {k})', {
          l: langName(b.dataset.v),
          k: KEY_OF[b.dataset.v] || '',
        }))
    );
  });
}
tabTitles();
RELANG.push(tabTitles);
// H-16, ÖNERİ-254: ⇄ names the language reading moves to: the main language while the second one is read, else the second
function otherLang() {
  const x = ttsCur(),
    e = x && x.el,
    s = e && (e.closest('.v.side') || e.closest('.ilc'));
  return s ? root.dataset.lang : root.dataset.side || '';
}
// ÖNERİ-254: "All texts" next to the language buttons (they change every text); every change of language says so in a note
document.querySelectorAll('article>.tabs,article>.tabs2').forEach((t) => {
  const x = document.createElement('span');
  x.className = 'tall';
  x.textContent = T('All texts');
  t.append(x);
});
RELANG.push(() =>
  document.querySelectorAll('.tall').forEach((x) => {
    x.textContent = T('All texts');
  })
);
function sayLangs() {
  const nl = root.dataset.lang,
    ns = root.dataset.side || '';
  note(
    T('Main language: {l}', { l: langName(nl) }) + (ns ? ' | ' + T('Second language: {l}', { l: langName(ns) }) : '')
  );
}
document.addEventListener('click', (e) => {
  if (e.target.closest('.tabs button,.tabs2 button')) setTimeout(sayLangs, 0);
});
['lang', 'side'].forEach((k) =>
  SET.on(k, (v, key, info) => {
    if (info.source === 'user') setTimeout(sayLangs, 0);
  })
);

// the letter of a language or its number makes it the main language of all texts, ⇧ + the letter the second one (⇧ + the number: keys.js); V the layout
const KEYS = { t: 'tr', d: 'de', e: 'en', l: 'nl', b: 'ar' };
if (LANGS.includes('es')) KEYS.i = 'es';
LANGS.forEach((l, i) => (KEYS[i + 1] = l));
if (LANGS.length > 1) {
  Object.keys(KEYS).forEach((k) => {
    const v = KEYS[k],
      main = () => T('Main language: {l}', { l: langName(v) });
    if (!LANGS.includes(v)) return;
    if (/^\d$/.test(k)) {
      setKey(k, () => langKey(v, false), 'lang' + k, main);
      return;
    }
    setKey(k, () => langKey(v, false), 'lang.' + v, main);
    setKey(
      k.toUpperCase(),
      () => langKey(v, true),
      'side.' + v,
      () => T('Second language: {l}', { l: langName(v) })
    );
  });
  setKey('v', cycleLay, 'layout', 'Layout');
}
