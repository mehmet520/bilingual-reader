// The texts of the file (TEXTS, titleOf, textOf) and View > Single Page: one text at a time (SP, showText, setView), the pager, next and previous
// text (goText, jump), the swipe. Uses: reading-place.js, two-languages.js (align), top-bar.js (hold).

// View: Seamless all texts on one page; Single page one text at a time (article; elements without text
// hidden). Changing text: ← → buttons and keys, contents, N / P; read aloud moves on to the next text when one ends (spFollow).
// Only in a file with several texts. The mode and the text being read are per file. Hidden on screen only (@media screen);
// what prints is Print…'s range (printSections).
const TEXTS = [...document.querySelectorAll('main article:not(.empty)')],
  SP = { on: false, cur: null };
function mkPager() {
  const d = document.createElement('div');
  d.className = 'pager';
  d.innerHTML =
    '<button type="button" data-d="-1">' +
    T('← Previous Text') +
    '</button><span class="pgn"></span><button type="button" data-d="1">' +
    T('Next Text →') +
    '</button>';
  d.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (b) goText(+b.dataset.d);
  });
  return d;
}
const pgTop = mkPager(),
  pgBot = mkPager();
const lessonOf = (a) => {
  let n = a.previousElementSibling;
  while (n && n.tagName === 'ARTICLE') n = n.previousElementSibling;
  return n && n.matches('h2.lesson') ? n : null;
};
const titleOf = (a) => PC.plainText(a.querySelector(':scope>:is(h2,h3)'), { flat: true, skip: '.src' });
// The element's text: itself or the article in it; for a section or an element without text the next text
function textOf(n) {
  const a = n.closest?.('article');
  if (a && TEXTS.includes(a)) return a;
  return TEXTS.find((t) => n.compareDocumentPosition(t) & Node.DOCUMENT_POSITION_FOLLOWING) || null;
}
function textAt() {
  const an = topAnchor();
  return (an && textOf(an.el)) || SP.cur || TEXTS[0];
}
function spMark() {
  const a = SP.cur,
    sec = a && a.closest('section.module'),
    les = a && lessonOf(a);
  document
    .querySelectorAll('main section.module,main article,main h2.lesson')
    .forEach((e) => e.classList.toggle('sp-off', SP.on && e !== a && e !== sec && e !== les));
  document.body.classList.toggle('single', SP.on);
  if (!SP.on || !a) return;
  const i = TEXTS.indexOf(a);
  a.appendChild(pgBot);
  [pgTop, pgBot].forEach((p) => {
    const [b0, b1] = p.querySelectorAll('button');
    p.querySelector('.pgn').textContent = T('Text {i} / {n}', { i: i + 1, n: TEXTS.length });
    b0.disabled = i <= 0;
    b1.disabled = i >= TEXTS.length - 1;
    b0.title = i > 0 ? titleOf(TEXTS[i - 1]) : '';
    b1.title = i < TEXTS.length - 1 ? titleOf(TEXTS[i + 1]) : '';
  });
}
// Go to a text: top = to the top of the page (module and lesson title visible); user = a manual move (read aloud pauses if it is running,
// ▶ reads from the start of the new text)
function showText(a, top, user) {
  if (!a || !TEXTS.includes(a)) return;
  quiet();
  if (user && a !== SP.cur && TS.st === 'play') pauseSpeak();
  SP.cur = a;
  store.set(FK('spText'), a.id);
  if (!SP.on) return;
  quiet();
  spMark();
  align(a);
  if (top) {
    hold();
    scrollTo(0, 0);
  }
  onScroll();
  if (!showText.pop)
    try {
      history[user ? 'pushState' : 'replaceState']({ sp: a.id }, '', location.pathname + location.search + '#' + a.id);
    } catch (e) {}
}
addEventListener('popstate', (e) => {
  const a = e.state && e.state.sp && document.getElementById(e.state.sp);
  if (!SP.on || !a) return;
  showText.pop = true;
  try {
    showText(a, true, false);
  } finally {
    showText.pop = false;
  }
});
function goText(d) {
  const i = TEXTS.indexOf(SP.cur) + d;
  if (i >= 0 && i < TEXTS.length) showText(TEXTS[i], true, true);
}
function spFollow(el) {
  if (!SP.on) return;
  const a = el.closest('article');
  if (a && a !== SP.cur && TEXTS.includes(a)) {
    showText(a, true);
    TS.follow = true;
  }
}
// When the mode changes the paragraph on the reading line stays in place; when switching to Single page with the line on a spot without text, the start of the text
function setView(v, init) {
  const on = v === 'single' && TEXTS.length > 1;
  let an = init ? null : topAnchor();
  if (on && !init) {
    SP.cur = textAt();
    if (!an || textOf(an.el) !== SP.cur || an.a !== SP.cur) an = null;
  }
  keep(an, () => {
    SP.on = on;
    if (on) store.set(FK('spText'), SP.cur.id);
    spMark();
    if (on) align(SP.cur);
    else document.querySelectorAll('article.sbs').forEach(align);
  });
  if (on && SP.cur)
    try {
      history.replaceState({ sp: SP.cur.id }, '', location.pathname + location.search + '#' + SP.cur.id);
    } catch (e) {}
  if (on && !init && !an) scrollTo(0, 0);
  if (!init) SET.set('view', on ? 'single' : 'seamless');
}
SET.on('view', (v) => {
  if ((v === 'single') !== SP.on) setView(v);
});
// Contents and in-page links: the target's text is shown first, then the browser scrolls to it
addEventListener('hashchange', () => {
  if (!SP.on) return;
  const t = document.getElementById(PC.safeDecode(location.hash.slice(1))),
    a = t && textOf(t);
  if (a && a !== SP.cur) {
    showText(a, false, true);
    t.scrollIntoView();
  }
});

// N / P: the next or previous text relative to the text whose title is right under the top bar. Measured from the reading line,
// after a short previous text (a quiz line) the line fell on the same text again and P stood still.
// Single page: N the next text; P inside a text goes to its start, at its start to the previous text (its start)
function sayText() {
  const a = SP.on ? SP.cur : null;
  if (a) note(T('Text {i} / {n}', { i: TEXTS.indexOf(a) + 1, n: TEXTS.length }) + ': ' + titleOf(a));
}
function jump(d) {
  if (SP.on) {
    if (d < 0 && SP.cur.getBoundingClientRect().top < document.querySelector('header').offsetHeight - 26) {
      hold();
      scrollTo(0, 0);
      return;
    }
    goText(d);
    return;
  }
  const arts = [...document.querySelectorAll('article')].filter((a) => !a.classList.contains('hidden'));
  // Measuring line: where scrollIntoView brings the text (scroll-margin: top bar height - 12); the same with the top bar hidden
  const L = document.querySelector('header').offsetHeight - 12;
  const top = (a) => a.getBoundingClientRect().top - L;
  let t;
  if (d > 0) {
    t = arts.find((a) => top(a) > 14);
  } else {
    let i = -1;
    arts.forEach((a, k) => {
      if (top(a) <= 14) i = k;
    });
    if (i < 0) return;
    t = top(arts[i]) < -14 ? arts[i] : arts[i - 1];
  }
  if (t) {
    hold();
    t.scrollIntoView({ block: 'start' });
  }
}

// ÖNERİ-269: Single Page: a clear horizontal swipe (more than 60 px across, less than 30 px up or down, no text selected) changes the text
{
  let x0 = null,
    y0 = 0;
  const m = document.querySelector('main');
  m.addEventListener(
    'touchstart',
    (e) => {
      x0 = e.touches.length === 1 ? e.touches[0].clientX : null;
      y0 = e.touches.length === 1 ? e.touches[0].clientY : 0;
    },
    { passive: true }
  );
  m.addEventListener(
    'touchend',
    (e) => {
      if (x0 == null || !SP.on) return;
      const t = e.changedTouches[0],
        dx = t.clientX - x0,
        dy = t.clientY - y0;
      x0 = null;
      if (Math.abs(dx) > 60 && Math.abs(dy) < 30 && !String(getSelection()).trim()) {
        const rtl = getComputedStyle(SP.cur).direction === 'rtl';
        goText(dx < 0 !== rtl ? 1 : -1);
        sayText();
      }
    },
    { passive: true }
  );
}
RESETKEYS.push(/^reading-page@.*[.]view$/);
// called at the end (modules.js): on a page with one text these two stand last in Keyboard Shortcuts, after the keys of the modules
function textKeys() {
  setKey(
    'n',
    () => {
      jump(1);
      sayText();
    },
    'next',
    'Next text'
  );
  setKey(
    'p',
    () => {
      jump(-1);
      sayText();
    },
    'previous',
    'Previous text'
  );
}
