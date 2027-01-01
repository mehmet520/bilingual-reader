// The top bar: the file name in at most two lines, the bar that hides while reading (hdrHide, hold), the progress line, the position under the name
// (showPosition) and the place saved for the next opening (onScroll). Uses: reading-place.js, two-languages.js (laid out again when the window changes), single-page.js (SP, TEXTS).

setRow('appearance:view', {
  key: 'toolbar',
  id: 'pin',
  type: 'switch',
  default: false,
  label: 'Always show toolbar',
  tip: 'Stops the toolbar from hiding while you scroll down (H)',
});
SET.migrate({ pin: was.off('toolbar') });
setKey(
  'h',
  () => {
    hdrHide(!document.body.classList.contains('hdr-hidden'), true);
    note(T(document.body.classList.contains('hdr-hidden') ? 'Toolbar: hidden' : 'Toolbar: shown'));
  },
  'toolbar',
  'Always show toolbar'
);

// The file name is not shortened: first one line at the interface size (--ui-fs, 13 px), if it does not fit two lines 13 -> 12 px
// (9 pt), if it still does not fit as many lines as needed at 12 px; with several lines the bar's top/bottom padding shrinks.
function fitTitle() {
  const t = document.querySelector('header strong'),
    h = t.closest('header');
  const lines = () => Math.round(t.getBoundingClientRect().height / (parseFloat(getComputedStyle(t).fontSize) * 1.2));
  const fits = (px, n) => {
    t.style.fontSize = px + 'px';
    t.style.whiteSpace = n === 1 ? 'nowrap' : 'normal';
    return n === 1 ? t.scrollWidth <= t.clientWidth : lines() <= n;
  };
  const f = parseFloat(getComputedStyle(root).getPropertyValue('--ui-fs')) || 13;
  let ok = fits(f, 1);
  if (!ok) ok = [f, 12].some((px) => fits(px, 2));
  if (!ok) fits(12, 99);
  h.classList.toggle('multi', t.style.whiteSpace !== 'nowrap' && lines() > 1);
}
fitTitle();
const hh = () => root.style.setProperty('--hh', document.querySelector('header').offsetHeight + 'px');
hh();
addEventListener('resize', () => {
  if (resizing) return;
  resizing = true;
  requestAnimationFrame(() => {
    resizing = false;
    keep(lastAn && lastAn.el.isConnected ? lastAn : null, () => {
      fitTitle();
      hh();
      layoutBody();
      document.querySelectorAll('article').forEach(sideOf);
    });
  });
});
let curText = null,
  saveT,
  ticking = false,
  lastY = scrollY;

// The top bar hides while reading: hidden when scrolling down, visible when scrolling up or when the mouse reaches the top edge; 📌 pins it, H key
let pinned = SET.get('toolbar');
// Jumping from the contents or with N/P does not hide the bar: the text comes right under the bar, no space stays above it
let holdBar = 0;
const hold = () => {
  holdBar = Date.now() + 800;
  quiet();
  hdrHide(false);
};
document.querySelector('header').addEventListener('click', quiet, true);
document.querySelector('header').addEventListener('change', quiet, true);
function hdrHide(h, manual) {
  if (h && !manual && (pinned || Date.now() < holdBar)) return;
  document.body.classList.toggle('hdr-hidden', h);
}
SET.on('toolbar', (on) => {
  pinned = on;
  if (on) hdrHide(false);
});
addEventListener(
  'mousemove',
  (e) => {
    if (e.clientY < 24) hdrHide(false);
  },
  { passive: true }
);
document.querySelector('header').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (b && e.detail) b.blur();
});
// If an element in the hidden bar gets focus (Tab) the bar shows at once; otherwise the browser scrolled the page to show the element
document.querySelector('header').addEventListener('focusin', () => {
  const h = document.querySelector('header');
  if (!document.body.classList.contains('hdr-hidden')) return;
  h.style.transition = 'none';
  hdrHide(false, true);
  void h.offsetHeight;
  requestAnimationFrame(() => (h.style.transition = ''));
});
function onScroll() {
  if (location.hash && !SP.on) {
    const h = document.getElementById(PC.safeDecode(location.hash.slice(1)));
    if (h) {
      const r = h.getBoundingClientRect();
      if (r.bottom < 0 || r.top > innerHeight)
        try {
          history.replaceState(history.state, '', location.pathname + location.search);
        } catch (e) {}
    }
  }
  ticking = false;
  const dy = scrollY - lastY;
  lastY = scrollY;
  const busy = (!!FIND && FIND.isOpen()) || (!!PRN && PRN.isOpen()) || SET.isOpen() || Date.now() < quietUntil;
  if (!busy) {
    if (dy > 6 && scrollY > 200) hdrHide(true);
    else if (dy < -6) hdrHide(false);
  }
  const max = document.documentElement.scrollHeight - innerHeight - innerHeight;
  document.getElementById('prog').style.width = Math.min(100, Math.max(0, (scrollY / Math.max(1, max)) * 100)) + '%';
  const an = topAnchor();
  if (an) lastAn = an;
  if (!an || !an.a) return;
  if (an.a.id !== curText) {
    curText = an.a.id;
    if (CP) CP.marks();
  }
  clearTimeout(saveT);
  saveT = setTimeout(() => store.set(FK('pos'), JSON.stringify({ a: an.a.id, p: an.p })), 400);
}
addEventListener(
  'scroll',
  () => {
    if (!ticking) {
      ticking = true;
      requestAnimationFrame(onScroll);
    }
  },
  { passive: true }
);

// ÖNERİ-256/300: the position under the file name: "2 / 5 · 38 %" (Single Page: "2 / 5"); the bar at the top is a progressbar for screen readers
let posT = 0;
function showPosition() {
  posT = 0;
  const max = document.documentElement.scrollHeight - innerHeight - innerHeight,
    pc = Math.round(Math.min(100, Math.max(0, (scrollY / Math.max(1, max)) * 100)));
  const a = SP.on ? SP.cur : textAt(),
    i = TEXTS.indexOf(a),
    h = byId('hpos'),
    P = [];
  if (TEXTS.length > 1 && i >= 0) P.push(i + 1 + ' / ' + TEXTS.length);
  if (!SP.on || !P.length) P.push(pc + ' %');
  const txt = P.join(' · ');
  if (h.textContent !== txt) h.textContent = txt;
  const g = byId('prog');
  g.setAttribute('aria-valuenow', pc);
  g.setAttribute('aria-valuetext', txt);
}
addEventListener(
  'scroll',
  () => {
    if (!posT) posT = requestAnimationFrame(showPosition);
  },
  { passive: true }
);
addEventListener('resize', () => {
  if (!posT) posT = requestAnimationFrame(showPosition);
});
