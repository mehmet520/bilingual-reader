// The display language (en, tr, de): the dictionary (#ui18n), T(text, values), the page's own texts turned from one language into another in place
// (retranslate, setUIL). RELANG: what makes its texts again after a change. Uses: PC. Gives T and RELANG to every file; settings.js starts it.

// Display language: menus, buttons, tooltips and messages in en / tr / de. The dictionary is embedded at build time from ui_text.json (#ui18n),
// keyed by the English text. Fixed texts are translated once at start (not the text content .v, headings and contents names),
// changing texts through T(). The choice is per device and shared by all files; default the browser's language (tr, de; else en). A change
// applies at once, without reloading: a reload of a file that was moved or renamed since it was opened shows "File not found"
// (11.12.2026). The first untouched copy (PRISTINE) is taken before translating; the silent copy opens in its own language too.
const I18N = (() => {
  try {
    return JSON.parse(document.getElementById('ui18n').textContent);
  } catch (e) {
    return {};
  }
})();
let UIL = 'en',
  SHOWN = 'en',
  LANG_READY = false; // UIL: the display language; SHOWN: the one the page's own texts stand in (setUIL puts them into UIL)
PC.onLang((l) => {
  UIL = l;
}); // before any module asks to be told: a module draws its open window again at once and reads T and UIL then
function T(s, o) {
  let r = (UIL !== 'en' && I18N[s] && I18N[s][UIL]) || s;
  if (o) r = r.replace(/\{(\w+)\}/g, (m, k) => (k in o ? o[k] : m));
  return PC.said(r, (l, v) => T(s, v), o); // a notice or dialog still open when the language changes
}
// On a Mac, iPhone or iPad the modifier is written ⌥ (Option-click), elsewhere Alt+ (H-52)
const MACK = PC.MAC ? (s) => s.replace(/Alt\+(?=[←→])/g, '⌥').replace(/Alt\+/g, '⌥-') : (s) => s;
// Reverse dictionary of a language: its text -> the English key; texts with {placeholders} as patterns
const I18R = {};
function i18nRev(l) {
  if (I18R[l]) return I18R[l];
  const ex = {},
    tp = [];
  const esc = (x) => x.replace(/[.*+?^$()|[\]\\]/g, '\\$&');
  for (const k in I18N) {
    const v = l === 'en' ? k : I18N[k] && I18N[k][l];
    if (!v) continue;
    ex[v] = k;
    ex[MACK(v)] = k;
    if (/\{\w+\}/.test(v)) {
      const ns = [];
      const src =
        '^' +
        v
          .split(/\{(\w+)\}/)
          .map((x, i) => (i % 2 ? (ns.push(x), '([\\s\\S]+?)') : esc(x)))
          .join('') +
        '$';
      tp.push([new RegExp(src), k, ns]);
    }
  }
  return (I18R[l] = { ex, tp });
}
// One text from language a to language b; null when it is not an interface text
// Two English texts can share a translation (Auto, Automatic: Automatisch); the English key of a text written here is kept
// with its node and attribute (TK) and used again while the text is unchanged
const TK = new WeakMap();
function trText(x, a, b, tpl, node, att) {
  const k = x.trim();
  if (!k) return null;
  const to = (en) => (b === 'en' ? en : (I18N[en] && I18N[en][b]) || en);
  const put = (en, g) => {
    let v = to(en);
    if (g)
      Object.keys(g).forEach((n) => {
        v = v.split('{' + n + '}').join(g[n]);
      });
    v = MACK(v);
    const r = x.replace(k, v);
    if (node) {
      const m = TK.get(node) || {};
      m[att] = { w: r, en, g };
      TK.set(node, m);
    }
    return r === x ? null : r;
  };
  const kept = node && TK.get(node)?.[att];
  if (kept && kept.w === x) return put(kept.en, kept.g);
  const R = i18nRev(a),
    e = R.ex[k];
  if (e != null) return put(e);
  if (tpl)
    for (const [re, en, ns] of R.tp) {
      const m = k.match(re);
      if (!m) continue;
      const g = {};
      ns.forEach((n, i) => {
        g[n] = m[i + 1];
      });
      return put(en, g);
    }
  return null;
}
// Every interface text of the page from language a to b (not the texts themselves, their headings and the contents names)
function retranslate(a, b, tpl) {
  if (a === b) return;
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
    acceptNode: (n) =>
      n.nodeType === 1 &&
      (n.classList.contains('v') ||
        n.classList.contains('cpm-panel') ||
        n.classList.contains('pc-ns') ||
        n.getAttribute('translate') === 'no' ||
        n.tagName === 'SCRIPT' ||
        n.tagName === 'STYLE' ||
        (n.tagName === 'H3' && !n.hasAttribute('data-ui')) ||
        (n.tagName === 'STRONG' && n.parentElement.tagName === 'HEADER'))
        ? NodeFilter.FILTER_REJECT
        : NodeFilter.FILTER_ACCEPT,
  });
  let n;
  while ((n = w.nextNode())) {
    if (n.nodeType === 3) {
      if (n.parentElement.tagName === 'A' && n.parentElement.closest('nav')) continue;
      const v = trText(n.nodeValue, a, b, tpl, n, '#');
      if (v != null) n.nodeValue = v;
    } else
      for (const t of ['title', 'aria-label', 'placeholder', 'aria-valuetext']) {
        const x = n.getAttribute(t);
        if (x) {
          const v = trText(x, a, b, tpl, n, t);
          if (v != null) n.setAttribute(t, v);
        }
      }
  }
  document.querySelectorAll('h3 .tag,h3 a.src').forEach((e) => {
    if (e.title) {
      const v = trText(e.title, a, b, tpl);
      if (v != null) e.title = v;
    }
    const v = e.classList.contains('tag') && trText(e.textContent, a, b, tpl);
    if (v) e.textContent = v;
  });
}
// Display language changed in ⚙ Settings > General: the page changes language in place; texts made by the page itself
// (key list, tooltips with a language name, counters) are made again (RELANG: every file adds its own)
const RELANG = [];
// Display language (Settings > Languages, the settings module's row): the page changes language in place (setUIL from SET's onLang)
function setUIL(l) {
  const a = SHOWN;
  if (l === a) return;
  retranslate(a, l, true);
  SHOWN = UIL = l;
  RELANG.forEach((f) => {
    try {
      f();
    } catch (e) {}
  });
}
