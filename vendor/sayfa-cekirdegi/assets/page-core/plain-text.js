// plain-text.js - the text of a place as the reader sees it

// x: an element, a text node, a fragment or a Range (a formula it touches is taken whole). o: {tex, shown: only what is shown on the
// screen, skip: a selector of parts left out, figures: a word: a figure, drawing or picture as "[Figure: caption]" (else its caption alone),
// as: {selector: text => text} for parts written otherwise, formula: (line, TeX, element) => the text a formula stands as}. Blocks (by their tag, or drawn as one by the page's CSS) and <br> end a line, a block behind a text
// starts one too (a list inside a list item), a table cell ends with a space; flat: on one line. A Range that lies wholly inside a part left out is read: the reader marked it
var NOTEXT = 'script,style,noscript,template,svg,canvas',
  LINES =
    /^(?:address|article|aside|blockquote|dd|div|dl|dt|figcaption|figure|h[1-6]|hr|li|ol|p|pre|section|summary|table|tr|ul)$/;
// an element the page's CSS draws as a line of its own (a label <span> or <b> set as a block above its text): it ends a line too, as in innerText
function blockBox(n) {
  var d = getComputedStyle(n).display;
  return !!d && !/^(?:inline|contents|none|ruby|table-cell)/.test(d);
}
// whether what this node says begins with a block (the block itself, or an inline element around one): then it starts a line of its own
function startsBlock(n) {
  while (n && n.nodeType === 1) {
    if (LINES.test(n.localName)) return true;
    n = n.firstElementChild === n.firstChild ? n.firstChild : null;
  }
  return false;
}
function flatText(s) {
  return String(s == null ? '' : s)
    .replace(/\s+/g, ' ')
    .trim();
}
function plainText(x, o) {
  if (x == null) return '';
  if (typeof x === 'string') return x;
  o = o || {};
  var R = typeof Range !== 'undefined' && x instanceof Range ? wholeFormulas(x) : null,
    root = R ? R.commonAncestorContainer : x,
    as = Object.keys(o.as || {});
  var up = root.nodeType === 1 ? root : root.parentElement,
    k = up && up.closest ? up.closest('.katex, math') : null;
  if (k) root = k.closest('.katex') || k;
  var inside = function (n) {
    var t = '';
    for (var i = n.firstChild; i; i = i.nextSibling) {
      var s = walk(i);
      if (s && startsBlock(i) && /\S[^\n]*$/.test(t) && s[0] !== '\n') t += '\n';
      t += s;
    }
    return t;
  };
  function walk(n) {
    if (R && !R.intersectsNode(n)) return '';
    if (n.nodeType === 3) {
      var v = n.nodeValue;
      if (R && n === R.endContainer) v = v.slice(0, R.endOffset);
      if (R && n === R.startContainer) v = v.slice(R.startOffset);
      return v;
    }
    if (n.nodeType !== 1) return n.nodeType === 11 ? inside(n) : '';
    if (o.skip && n !== root && n.matches(o.skip)) return '';
    if (o.shown) {
      var c = getComputedStyle(n);
      if (c.display === 'none' || c.visibility === 'hidden') return '';
    }
    if (o.figures && n.matches('figure,svg,canvas,img')) {
      var cap = n.localName === 'figure' ? n.querySelector('figcaption') : null,
        t = cap ? flatText(inside(cap)) : n.getAttribute('alt') || '',
        w = '[' + o.figures + (t ? ': ' + t : '') + ']';
      return n.localName === 'figure' ? '\n' + w + '\n' : ' ' + w + ' ';
    }
    if (n.matches(NOTEXT)) return '';
    if (n.localName === 'br') return '\n';
    if (n.localName === 'math' || n.classList.contains('katex')) return formulaText(n, o.tex, o.formula);
    var s = inside(n),
      own = false;
    as.forEach(function (q) {
      if (n.matches(q)) {
        s = o.as[q](s, n);
        own = true;
      }
    });
    if (!own && n !== root && s && !LINES.test(n.localName) && (n.previousSibling || n.nextSibling) && blockBox(n))
      return '\n' + s + '\n';
    return s + (n !== root && LINES.test(n.localName) ? '\n' : n.localName === 'td' || n.localName === 'th' ? ' ' : '');
  }
  var out = walk(root);
  return o.flat ? flatText(out) : out;
}
// the page's own parts of its text, said once for every module: textRules({skip: a selector of what is no text (a result mark, an answer
// button), as: {selector: text => text} for parts written otherwise (a label "Looking for" with its colon)}). readText(x, o) is plainText with these rules and
// without buttons, fields and the notes' icons: the text of a place for the AI, a note, a word's sentence
var RULES = { skip: '', as: {} },
  NOREAD = 'button,select,textarea,input,output,.pnt-layer';
function textRules(o) {
  if (o) RULES = { skip: o.skip || '', as: o.as || {} };
  return RULES;
}
function readText(x, o) {
  o = o || {};
  return plainText(
    x,
    Object.assign({}, o, {
      skip: [NOREAD, RULES.skip, o.skip].filter(Boolean).join(','),
      as: Object.assign({}, RULES.as, o.as || {}),
    })
  );
}
// a range with the formulas it starts or ends in taken whole (as KaTeX's copy-tex extension does)
function wholeFormulas(range) {
  var r = range.cloneRange(),
    of = function (n) {
      var e = n.nodeType === 1 ? n : n.parentElement;
      return e ? e.closest('.katex') || e.closest('math') : null;
    },
    a = of(r.startContainer),
    z = of(r.endContainer);
  if (a) r.setStartBefore(a);
  if (z) r.setEndAfter(z);
  return r;
}
// the text nodes of a part of the page as the reader sees it, in order: for a module that looks a text up in the page and marks it (Find,
// the sticky notes). Not the page's furniture (menus, panels, dialogs, fields, drawings) nor o.skip; of a formula only its drawn part.
// o.base replaces the furniture list; o.accept(node) → false leaves a node out. header and aside are furniture at the edge of the page;
// inside its main text they are read (HTML: an aside there is content beside the paragraph, a hint box, a note)
var FURNITURE =
  'script, style, noscript, template, textarea, input, select, button, svg, nav, :is(header, aside):not(main *), dialog, [role=dialog], [role=menu], [role=search], ' +
  '.spm-panel, .pc-ns, .pc-pop, .cpm-panel, .cpm-chip, .fnd-bar';
function textNodes(root, o) {
  o = o || {};
  var skip = (o.base || FURNITURE) + (o.skip ? ', ' + o.skip : ''),
    memo = new Map(),
    out = [];
  var ok = function (e) {
    var v = memo.get(e);
    if (v !== undefined) return v;
    var k = e.closest('.katex, math');
    v = k ? !!e.closest('.katex-html') && !k.closest(skip) : !e.closest(skip);
    memo.set(e, v);
    return v;
  };
  var w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT),
    t;
  while ((t = w.nextNode()))
    if (t.parentElement && t.nodeValue && ok(t.parentElement) && (!o.accept || o.accept(t))) out.push(t);
  return out;
}
