// What every other file uses: the page element (root), its languages (LANGS, LNAME, LOCALE, RTL, langName), the page core (PC), byId, icon, the device
// (IOS, COARSE, hasTTS), notices and questions (note, ask). Uses only the page core and, when called, T and UIL (display-language.js).

const root = document.documentElement;
// The page's languages in menu order; the original text first (build_reader: [source language] + the translations that exist)
const LANGS = (root.dataset.langs || 'en de tr').split(' ');
// a language without its own colour takes one of the six its file does not use (--g-<lang> then works everywhere)
{
  const six = ['en', 'de', 'tr', 'es', 'nl', 'ar'],
    free = six.filter((l) => !LANGS.some((x) => x.slice(0, 2) === l));
  LANGS.forEach((l) => {
    const k = l.slice(0, 2);
    if (!six.includes(k) && free.length) root.style.setProperty('--g-' + k, 'var(--g-' + free.shift() + ')');
  });
}
// One-language file: two-language controls are hidden, the key hint shows only keys that work
if (LANGS.length < 2) document.body.classList.add('one-lang');
const KEY_OF = __KEY_OF__;
const LNAME = __LNAME__;
const LOCALE = __LOCALE__,
  RTL = new Set(__RTL__);
// a language named inside a sentence: in the interface language (Intl.DisplayNames); the buttons keep the language's own name
function langName(l) {
  try {
    return new Intl.DisplayNames([UIL], { type: 'language' }).of(l) || l;
  } catch (e) {
    return LNAME[l] || l;
  }
}

// The shared page modules (sayfa-cekirdegi and the modules beside it, inlined in <head>): notices, dialogs, the single-key registry,
// one panel at a time and the display language are the page core's (PageCore)
const PC = window.PageCore;
const byId = (id) => document.getElementById(id),
  hasTTS = 'speechSynthesis' in window;
const icon = (n) => '<svg class="ic" aria-hidden="true"><use href="#i-' + n + '"/></svg>';
// iPad/iPhone (also with the iPadOS desktop identity)
const IOS =
  /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Mac/.test(navigator.platform));
const COARSE = matchMedia('(pointer: coarse)').matches;
let lastPtr = 0;
addEventListener(
  'pointerdown',
  () => {
    lastPtr = Date.now();
  },
  true
);
addEventListener(
  'keydown',
  () => {
    lastPtr = 0;
  },
  true
);
const pblur = (el) => {
  if (lastPtr && Date.now() - lastPtr < 10000) el.blur();
};

// ▶ ↺ ✓ in a notice are drawn with the page's icons (ÖNERİ-264); a screen reader reads the word instead
const NICON = { '▶': ['play', 'Play'], '↺': ['repeat', 'Repeat'], '✓': ['check', 'Done'] };
function iconText(el, t) {
  el.textContent = '';
  String(t)
    .split(/([▶↺✓])/)
    .forEach((x) => {
      const i = NICON[x];
      if (!i) {
        if (x) el.append(x);
        return;
      }
      el.insertAdjacentHTML(
        'beforeend',
        '<svg class="ic ni" aria-hidden="true"><use href="#i-' +
          i[0] +
          '"/></svg><span class="sr">' +
          T(i[1]) +
          '</span>'
      );
    });
}
// Notices (ui-template.md 10.10) are the page core's: 4 s + 0.4 s a word, at most 10 s; Settings > General > Notices; stay: until ✕
// a destructive command asks first in the page core's dialog: the count in the question, the action's name on its button (ui-template §10.11)
function ask(title, label, run, body) {
  PC.dialog({
    title,
    html: body ? '<p>' + PC.esc(body) + '</p>' : '',
    lang: UIL,
    buttons: [
      ['cancel', T('Cancel')],
      ['ok', label, 'pc-danger'],
    ],
    onClose: (v) => {
      if (v === 'ok') run();
    },
  });
}
function note(t, stay, o) {
  const n = PC.notify(String(t), Object.assign({ stay: !!stay }, o || {}));
  const x = n && n.el && n.el.querySelector('.pc-nt');
  if (x && /[▶↺✓]/.test(t)) iconText(x, t);
  return n;
}
