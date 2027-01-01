// markdown.js - Markdown and the formatted view, both ways

// Markdown ↔ the formatted view (a small Markdown: ## headings, - lists, 1. numbered lists, - [ ] to-dos, > quotes, **bold**,
// *italic*, ~~strike~~, `code`; a code span keeps its stars as they are, Gemini 18). Emphasis needs flanking delimiters (CommonMark: a
// star with a space on both sides is a star, "5 * 3"; Claude M5); a star typed as text is kept as "\*"
var STAR = '\u0001';
function inline(s) {
  return String(s)
    .split(/(`[^`]+`)/)
    .map(function (part) {
      if (/^`[^`]+`$/.test(part)) return '<code>' + esc(part.slice(1, -1)) + '</code>';
      return esc(part.replace(/\\\*/g, STAR))
        .replace(/(^|[^\w*])\*\*(?=\S)(.+?)(?<=\S)\*\*(?![\w*])/g, '$1<b>$2</b>')
        .replace(/(^|[^\w*])\*(?=[^\s*])(.+?)(?<=[^\s*])\*(?![\w*])/g, '$1<i>$2</i>')
        .replace(/(^|[^\w~])~~(?=\S)(.+?)(?<=\S)~~(?![\w~])/g, '$1<s>$2</s>')
        .replace(new RegExp(STAR, 'g'), '*');
    })
    .join('');
}
// the checkbox of a checklist item: a real checkbox for a screen reader (APG Checkbox; Claude M14), not part of the text
function boxHtml(on, label) {
  return (
    '<span class="psc-box pc-hit" contenteditable="false" role="checkbox" tabindex="-1" aria-checked="' +
    !!on +
    '" aria-label="' +
    esc(label || 'Done') +
    '"></span>'
  );
}
// paragraphs (ÖNERİ-526 f): a blank line between two blocks, each further blank line an empty paragraph; a line break inside a paragraph
// (⇧ Enter) ends its line with "\" (CommonMark's hard line break). A text line without it is a paragraph of its own (the pad's older
// notes had one paragraph a line); quote lines ("> ") follow each other, each a line of the quote
var HARD = /(\\| {2,})$/;
function toHtml(md, boxLabel) {
  var out = [],
    list = null,
    para = null,
    blank = 0,
    glue = false;
  var close = function () {
    if (list) {
      out.push(list === 'ol' ? '</ol>' : '</ul>');
      list = null;
    }
  };
  var endPara = function () {
    if (para) {
      out.push(
        '<p>' +
          para
            .map(function (x) {
              return x || '';
            })
            .join('<br>') +
          (para[para.length - 1] ? '' : '<br>') +
          '</p>'
      );
      para = null;
    }
    glue = false;
  };
  var gap = function () {
    for (var i = 1; i < blank; i++) out.push('<p><br></p>');
    blank = 0;
  };
  String(md || '')
    .split('\n')
    .forEach(function (l) {
      var m,
        kind = null;
      if (!l.trim()) {
        endPara();
        blank++;
        return;
      }
      if ((m = l.match(/^\s*[-*] \[( |x|X)\]\s?(.*)/))) {
        kind = 'ck';
      } else if ((m = l.match(/^\s*[-*]\s+(.*)/))) {
        kind = 'ul';
      } else if ((m = l.match(/^\s*\d+[.)]\s+(.*)/))) {
        kind = 'ol';
      }
      if (kind) {
        endPara();
        if (list !== kind || blank > 1) close();
        gap();
        if (!list) {
          out.push(kind === 'ol' ? '<ol>' : kind === 'ck' ? '<ul class="psc-ck">' : '<ul>');
          list = kind;
        }
        out.push(
          kind === 'ck'
            ? '<li data-checked="' +
                (m[1] === ' ' ? 'false' : 'true') +
                '">' +
                boxHtml(m[1] !== ' ', boxLabel) +
                (inline(m[2]) || '<br>') +
                '</li>'
            : '<li>' + (inline(m[1]) || '<br>') + '</li>'
        );
        return;
      }
      close();
      if ((m = l.match(/^(#{1,3})\s+(.*)/))) {
        endPara();
        gap();
        out.push('<h4>' + inline(m[2]) + '</h4>');
        return;
      }
      if ((m = l.match(/^>\s?(.*)/))) {
        endPara();
        gap();
        out.push('<blockquote>' + (inline(m[1].replace(HARD, '')) || '<br>') + '</blockquote>');
        return;
      }
      var t = inline(l.replace(HARD, ''));
      if (para && glue && !blank) para.push(t);
      else {
        endPara();
        gap();
        para = [t];
      }
      glue = HARD.test(l);
    });
  endPara();
  close();
  return out.join('') || '<p><br></p>';
}
// a marker around text: the white space at its ends goes outside ("Hello **bold**", not "Hello** bold**"; Claude L11)
function wrap(c, mk) {
  var a = c.match(/^\s*/)[0],
    z = c.match(/\s*$/)[0],
    core = c.slice(a.length, c.length - z.length);
  return core ? a + mk + core + mk + z : c;
}
function inlineMd(el) {
  var s = '';
  el.childNodes.forEach(function (n) {
    if (n.nodeType === 3) {
      s += n.nodeValue.replace(/\u00a0/g, ' ').replace(/\*/g, '\\*');
      return;
    }
    if (n.nodeType !== 1 || n.classList.contains('psc-box')) return;
    var t = n.tagName;
    if (t === 'BR') {
      s += '\n';
      return;
    } // ⇧ Enter's line break stays a line (Gemini 18)
    if (t === 'CODE') {
      s += '`' + n.textContent + '`';
      return;
    }
    var c = inlineMd(n);
    if (t === 'B' || t === 'STRONG' || (t === 'SPAN' && /bold|[6-9]00/.test(n.style.fontWeight))) s += wrap(c, '**');
    else if (t === 'I' || t === 'EM') s += wrap(c, '*');
    else if (t === 'S' || t === 'STRIKE' || t === 'DEL') s += wrap(c, '~~');
    else s += c;
  });
  return s;
}
var BLOCKS = 'p, div, ul, ol, blockquote, h1, h2, h3, h4, h5, h6';
// the editor's blocks in order: {k: 'li' (with its list g), 'q' (a quote line), 'p', 'e' (an empty paragraph), 'h', t: its Markdown}
function blocks(nodes, B) {
  var run = null,
    para = function (el) {
      var ls = inlineMd(el)
        .replace(/\n+$/, '')
        .split('\n')
        .map(function (x) {
          return x.replace(/\s+$/, '');
        });
      B.push(
        ls.join('')
          ? {
              k: 'p',
              t: ls
                .map(function (x, i) {
                  return i < ls.length - 1 ? x + '\\' : x;
                })
                .join('\n'),
            }
          : { k: 'e' }
      );
    };
  var flush = function () {
    if (run) {
      para(run);
      run = null;
    }
  };
  Array.prototype.forEach.call(nodes, function (n) {
    if (n.nodeType === 3) {
      if (n.nodeValue.trim()) {
        run = run || document.createElement('p');
        run.appendChild(n.cloneNode());
      }
      return;
    }
    if (n.nodeType !== 1) return;
    var t = n.tagName;
    if (t === 'UL' || t === 'OL') {
      flush();
      var ck = n.classList.contains('psc-ck'),
        k = 0;
      n.querySelectorAll(':scope > li').forEach(function (li) {
        k++;
        var tx = inlineMd(li).trim().replace(/\n/g, ' ');
        B.push({
          k: 'li',
          g: n,
          t: ck
            ? '- [' + (li.dataset.checked === 'true' ? 'x' : ' ') + '] ' + tx
            : t === 'OL'
              ? k + '. ' + tx
              : '- ' + tx,
        });
      });
    } else if (/^H[1-6]$/.test(t)) {
      flush();
      B.push({ k: 'h', t: '## ' + inlineMd(n).trim() });
    } else if (t === 'BLOCKQUOTE') {
      flush();
      inlineMd(n)
        .replace(/\n+$/, '')
        .split('\n')
        .forEach(function (x) {
          B.push({ k: 'q', t: ('> ' + x.trim()).replace(/\s+$/, '') });
        });
    } else if ((t === 'DIV' || t === 'P') && n.querySelector(BLOCKS)) {
      flush();
      blocks(n.childNodes, B);
    } // a pasted wrapper, a list inside a paragraph (Claude H4)
    else if (t === 'P' || t === 'DIV') {
      flush();
      para(n);
    } else {
      run = run || document.createElement('p');
      run.appendChild(n.cloneNode(true));
    }
  });
  flush();
}
function toMd(ed) {
  var B = [],
    out = '',
    prev = null,
    extra = 0;
  blocks(ed.childNodes, B);
  B.forEach(function (b) {
    if (b.k === 'e') {
      if (prev) extra++;
      return;
    }
    if (prev)
      out +=
        !extra && ((b.k === 'li' && prev.k === 'li' && b.g === prev.g) || (b.k === 'q' && prev.k === 'q'))
          ? '\n'
          : '\n\n' + new Array(extra + 1).join('\n');
    out += b.t;
    prev = b;
    extra = 0;
  });
  return out;
}
