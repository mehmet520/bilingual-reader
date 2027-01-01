// marked.js - what is asked about: the marked text and its kind

// what is asked about: the marked text in the root (not in a field), else the host's current place (cfg.current), else nothing
// the text of a place (an element or a Range), the page core's plainText: only what is shown, without buttons, fields and the notes' marks, a
// figure as "[Figure: caption]". The host's own parts: the page core's textRules (for every module), or cfg.text = {skip, as} for the bridge alone; o.tex: formulas as $TeX$
var OWN = cfg.text || {},
  NOPART = '[data-ai-skip]' + (OWN.skip ? ',' + OWN.skip : '');
function textOf(x, o) {
  var t = PageCore.readText(x, Object.assign({ shown: true, skip: NOPART, as: OWN.as, figures: T('Figure') }, o || {}));
  return t
    .replace(/[ \t\u00a0]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{2,}/g, '\n')
    .trim();
}
B.textOf = textOf;
function flat(s) {
  return s.replace(/\s+/g, ' ').trim();
}
function target() {
  var sel = window.getSelection(),
    r = rootEl(),
    t = sel && !sel.isCollapsed && sel.rangeCount ? flat(textOf(sel.getRangeAt(0))) : '',
    el = null,
    rg = null; // a formula once (the page core's plainText)
  if (t) {
    rg = sel.getRangeAt(0);
    var n = rg.startContainer;
    el =
      n &&
      (n.nodeType === 1
        ? n.childNodes[rg.startOffset] && n.childNodes[rg.startOffset].nodeType === 1
          ? n.childNodes[rg.startOffset]
          : n
        : n.parentElement);
    if (!el || !r.contains(el) || el.closest('textarea,input,select,[contenteditable="true"],.aib-dlg,.aib-bar')) {
      el = null;
      t = '';
      rg = null;
    }
  }
  if (!el && cfg.current) {
    var c = cfg.current();
    if (c) return withKind(c.nodeType ? { text: '', el: c, range: null } : c);
  }
  if (!el) return null;
  return withKind({ text: t, el: el, range: rg ? rg.cloneRange() : null });
}
B.target = target;
// x.kind, what is marked: 'word', 'phrase' (a few words of a sentence), 'sentence' (a whole one, most of it or more than 8 words) or 'paragraph'
// (several sentences, or nothing marked: the block at the reading line). The tool's when(x), name(x), text(x) read it; a tool may set its own
function withKind(x) {
  if (x && !x.kind) {
    try {
      x.kind = kindOf(x);
    } catch (e) {
      x.kind = x.text ? 'sentence' : 'paragraph';
    }
  }
  return x;
}
function words(t, l) {
  // how many
  if (!window.Intl || !Intl.Segmenter)
    return t.split(/[^\p{L}\p{N}'’-]+/u).filter(function (p) {
      return /[\p{L}\p{N}]/u.test(p);
    }).length;
  var g;
  try {
    g = new Intl.Segmenter(l, { granularity: 'word' });
  } catch (e) {
    g = new Intl.Segmenter('en', { granularity: 'word' });
  }
  return Array.from(g.segment(t)).filter(function (p) {
    return p.isWordLike;
  }).length;
}
function sentences(t, l) {
  return PageCore.sentences.cut(t, l).filter(function (p) {
    return /[\p{L}\p{N}]/u.test(p);
  });
}
function kindOf(x) {
  var t = flat(x.text || '');
  if (!t) return 'paragraph';
  var le = x.el && x.el.closest && x.el.closest('[lang]'),
    l = (le && le.lang) || lang(),
    n = words(t, l);
  if (n <= 1) return 'word';
  if (sentences(t, l).length > 1) return 'paragraph';
  if (n > 8 || (n > 2 && /[.!?…]["'”“’»)\]]*$/.test(t))) return 'sentence';
  var bl = x.el && x.el.closest && x.el.closest('p,li,dd,dt,blockquote,td,th,figcaption'),
    whole = bl
      ? sentences(flat(textOf(bl)), l).filter(function (s) {
          return s.indexOf(t) >= 0;
        })[0]
      : '';
  var m = whole ? words(whole, l) : 0;
  return m > 2 && n / m >= 0.7 ? 'sentence' : 'phrase';
}
// a menu click may clear the selection: the host calls capture() when its menu opens, ask() then takes it (one minute)
var CAP = null;
B.capture = function () {
  var x = target(),
    now = Date.now();
  if (x && (x.text || !CAP || now - CAP.t > 1000)) CAP = { x: x, t: now };
};
function captured() {
  var c = CAP;
  CAP = null;
  return c && Date.now() - c.t < 60000 ? c.x : target();
}
