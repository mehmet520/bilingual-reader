// formula-text.js - a formula as one line of text

// the text of a place, each formula once. A KaTeX formula stands in the page twice (its MathML with the TeX for a screen reader,
// and the drawn glyphs) and the drawn glyphs of a fraction come denominator first: textContent, a selection's text and innerText give it
// two or three times over. plainText reads it from its MathML as one line: 0 < b < a, (a−b)/(d−a), e^x (the linear form of Unicode Technical
// Note 28); {tex: true}: $…$ (a displayed one $$…$$) with the source TeX, as KaTeX's own copy-tex extension copies it
// accents: over one letter a combining mark (ẑ, x̄), else the name ASCIIMath gives it (hat(vec z)); an arrow always by its name (vec b): its
// combining mark U+20D7 is an empty box in the interface fonts (measured: San Francisco, Avenir Next, Helvetica, Georgia, Charter)
var ACCENT = {
  '^': ['hat', '\u0302'],
  '¯': ['bar', '\u0304'],
  ˉ: ['bar', '\u0304'],
  '~': ['tilde', '\u0303'],
  '˙': ['dot', '\u0307'],
  '¨': ['ddot', '\u0308'],
  '\u20d7': ['vec'],
  '→': ['vec'],
};
// a relation stands between spaces, as it is drawn (0 < b < a), except in an index or a power (x_(n=1))
var REL = '=<>≤≥≠≈≡≢∼≃≅≪≫∝→←↔⇒⇐⇔↦∈∉∋⊂⊃⊆⊇⟂∥≔≕≐',
  RELX = new RegExp('^[' + REL + ']$'),
  RELS = new RegExp(' ([' + REL + ']) ', 'g');
function mathLine(m) {
  var kids = function (e) {
      return [].slice.call(e.children);
    },
    all = function (e) {
      return kids(e).map(f).join('');
    };
  var one = function (s) {
    return !s || /^(?:[\d.,]+|[\p{L}∞∂∇]\p{M}*[′″]*)$/u.test(s) ? s : '(' + s + ')';
  }; // a number or one letter needs no brackets
  var tight = function (s) {
    return s.replace(RELS, '$1').trim();
  };
  var up = function (b, s) {
      s = tight(s);
      return !s ? b : /^[′″‴*†]+$/.test(s) ? b + s : end(b) + '^' + one(s) + '\ue001';
    },
    lo = function (b, s) {
      s = tight(s);
      return !s || /^[⏟⏞]$/.test(s) ? b : end(b) + '_' + one(s) + '\ue001';
    };
  var end = function (b) {
    return b.replace(/\ue001$/, '');
  };
  function f(e) {
    if (!e) return ''; // a part an unfinished formula does not have (<mfrac> with one child)
    var k = kids(e),
      n = e.localName;
    switch (n) {
      case 'annotation':
      case 'annotation-xml':
      case 'mphantom':
        return '';
      case 'mi':
      case 'mn':
      case 'mo':
      case 'mtext':
      case 'ms': {
        var x = e.textContent.replace(/\u2061/g, '\ue001').replace(/[\u200b\u2062-\u2064]/g, '');
        return n === 'mo' && RELX.test(x) ? ' ' + x + ' ' : x;
      }
      case 'mspace':
        return parseFloat(e.getAttribute('width')) >= 1 ? ' ' : '';
      case 'mfrac':
        return '\ue000' + one(f(k[0])) + '/' + one(f(k[1])) + '\ue002';
      case 'msup':
        return up(f(k[0]), f(k[1]));
      case 'msub':
        return lo(f(k[0]), f(k[1]));
      case 'msubsup':
      case 'munderover':
        return up(lo(f(k[0]), f(k[1])), f(k[2]));
      case 'munder':
        return lo(f(k[0]), f(k[1]));
      case 'mover': {
        var o = f(k[1]).trim(),
          b = f(k[0]),
          a = ACCENT[o];
        if (e.getAttribute('accent') !== 'true') return up(b, o);
        return !a
          ? one(b) + o
          : a[1] && /^\p{L}$/u.test(b)
            ? b + a[1]
            : '\ue000' + a[0] + (/^\p{L}$/u.test(b) ? ' ' + b : '(' + b + ')') + '\ue001';
      }
      case 'msqrt':
        return '√' + one(all(e));
      case 'mroot':
        return one(f(k[1])) + '√' + one(f(k[0]));
      case 'mtable':
        return k
          .map(function (row) {
            return kids(row).map(f).join(' ').trim();
          })
          .join('; ');
      default:
        return k.length ? all(e) : '';
    }
  }
  // \ue000 … \ue001 around a name, a fraction (its end \ue002), an index: a space where a letter or a number touches it (q vec E, a/d q)
  return f(m)
    .replace(/([\p{L}\p{M}\p{N})′″])[\ue001\ue002]?\ue000/gu, '$1 ')
    .replace(/\ue001(?=[\p{L}\p{N}])|\ue002(?=[\p{L}\p{N}(])/gu, ' ')
    .replace(/[\ue000-\ue002]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}
function formulaText(el, tex, fn) {
  // el: .katex or a <math> of its own; fn(line, TeX, el): the caller's own form of it
  var html = el.querySelector('.katex-html'),
    m = el.localName === 'math' ? el : el.querySelector('math'),
    out,
    t = null;
  if (tex || fn) {
    var a = el.querySelector('annotation[encoding="application/x-tex"]');
    t = el.getAttribute('data-tex');
    if (t == null && a) t = a.textContent;
  }
  if (tex && t != null) {
    var d = el.closest('.katex-display') || (m && m.getAttribute('display') === 'block');
    out = d ? '\n$$' + t.trim() + '$$\n' : '$' + t.trim() + '$';
  }
  if (out == null) out = m ? mathLine(m) : html ? html.textContent.replace(/\u200b/g, '') : el.textContent;
  if (fn) out = fn(out, t, el);
  // punctuation the page set right behind the formula, into its drawn part (so that no line breaks before it): what the drawn part's end has
  // more than the MathML ("…)." after a formula in brackets); the end of a drawn fraction is its numerator, so the marks are counted
  if (m && html) {
    var sem = m.querySelector('semantics'),
      src = ((sem && sem.firstElementChild) || m).textContent,
      dr = html.textContent.replace(/\u200b/g, ''),
      run = (/[.,;:!?…)\]“”"»]+$/.exec(dr) || [''])[0],
      more = '';
    var cnt = function (t, c) {
      return t.split(c).length - 1;
    };
    for (var q = run.length - 1; q >= 0 && cnt(more, run[q]) < cnt(dr, run[q]) - cnt(src, run[q]); q--)
      more = run[q] + more;
    if (more) out = out.replace(/\n$/, '') + more + (/\n$/.test(out) ? '\n' : '');
  }
  return out;
}
