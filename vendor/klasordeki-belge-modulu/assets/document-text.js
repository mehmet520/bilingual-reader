// document-text.js - a text of the page in a file a person may edit (klasordeki-belge-modulu): how it stands there, how it is read back, and when two texts
// count as the same although an editor or a formatter went over the file
//   DocumentText.exact(text): line ends, the spaces before them and blank lines around it do not count; .simple(text): a formatter's changes neither;
//   .print(text): the hash in the mark of a unit (.formerPrint: as versions up to 1.5 wrote it); .encode(text, markdown), .decode(text, markdown): into the
//   file and back, without loss; .comment(line), .level(line), .code(lines): what a line is, for both directions
// One global: DocumentText; needs DocumentMerge (its hash); no page, no folder
var DocumentText = (function () {
  'use strict';
  // ---- a text as the file can hold it: line ends and the spaces before them, blank lines at its start and end do not count
  const exact = (text) =>
    String(text == null ? '' : text)
      .normalize('NFC')
      .replace(/\r\n?/g, '\n')
      .split('\n')
      .map((l) => l.trimEnd())
      .join('\n')
      .replace(/^\n+|\n+$/g, '');
  // ---- what a line of the file can be, one definition for the writer (encode) and the reader (document-marks/lines.js): a line of the page's own begins
  // with <!-- in its first column, a heading with # there. The same signs further in are text
  const comment = (l) => l.startsWith('<!--');
  const level = (l) => (l.match(/^(#{1,6})\s/) || ['', ''])[1].length;
  // the fenced code of a text: [{from, to, closed}], lines; one that is never closed goes to the end
  function fences(L) {
    const out = [];
    for (let i = 0; i < L.length; i++) {
      const m = L[i].match(/^\s*(?:(`{3,})[^`]*|(~{3,}).*)$/);
      if (!m) continue;
      const sign = m[1] || m[2];
      const end = new RegExp('^\\s*' + sign[0] + '{' + sign.length + ',}\\s*$');
      let j = i + 1;
      while (j < L.length && !end.test(L[j])) j++;
      out.push({ from: i, to: Math.min(j, L.length - 1), closed: j < L.length });
      if (j < L.length) i = j;
    }
    return out;
  }
  // which lines are code; open: also those of a fence that is never closed
  function code(L, open) {
    const out = [];
    fences(L).forEach((f) => {
      if (f.closed || open) for (let i = f.from; i <= f.to; i++) out[i] = true;
    });
    return out;
  }

  // ---- as a text is compared: what an editor or a formatter (Prettier) changes by itself does not count either: several blank lines, the sign of a list, _ for *
  // around a word, a \ before a star or a line that means nothing else. In code every sign counts, and so does a \ that keeps a star from being emphasis
  const LIST = /^(\s*)([-*+]|\d{1,9}[.)])(?=\s)/;
  const RULE = /^\s*([*_-])(?:\s*\1){2,}\s*$/;
  function simple(text) {
    const L = exact(text).split('\n');
    const isCode = code(L, true);
    const out = [];
    let run = []; // the lines of one paragraph: emphasis does not go beyond it
    let list = false;
    let before = ''; // what the line above was: '' blank or none, 'code' by its indent, 'text'
    const close = () => {
      if (run.length) out.push(...emphasis(run.join('\n')).split('\n'));
      run = [];
    };
    L.forEach((l, i) => {
      if (isCode[i]) {
        close();
        out.push(l);
        before = 'text';
        return;
      }
      if (!l.trim()) {
        close();
        if (out[out.length - 1] !== '' || isCode[i - 1]) out.push('');
        before = before === 'code' ? 'code' : '';
        return;
      }
      const item = l.match(LIST);
      if (before !== 'text' && !item && !/^\s/.test(l)) list = false;
      if (before !== 'text' && !list && /^( {4}|\t)/.test(l)) {
        close();
        out.push(l);
        before = 'code';
        return;
      }
      before = 'text';
      if (RULE.test(l)) {
        close();
        out.push(l);
      } else if (item) {
        close();
        list = true;
        run = [l.replace(/^(\s*)[*+](?=\s)/, '$1-')];
      } else if (level(l)) {
        close();
        run = [l];
        close();
      } else run.push(l);
    });
    close();
    return out.join('\n');
  }
  // one paragraph: emphasis with its signs as stars (CommonMark's rules), a star or a line that could be emphasis but is none with a \
  function emphasis(s) {
    const word = (c) => (!c || /\s/.test(c) ? 0 : /[\p{P}\p{S}]/u.test(c) ? 1 : 2); // 0 space, 1 punctuation, 2 letter
    const nodes = [];
    const text = (t) => nodes.push({ text: t });
    const sign = (c, n, a, b, kept) => {
      const left = word(b) === 2 || (word(b) === 1 && word(a) < 2);
      const right = word(a) === 2 || (word(a) === 1 && word(b) < 2);
      const opens = left && (c === '*' || !right || word(a) === 1);
      const closes = right && (c === '*' || !left || word(b) === 1);
      if (kept) text((opens || closes ? '\\' + c : c).repeat(n));
      else
        nodes.push({ c: c, n: n, all: n, opens: opens, closes: closes, could: opens || closes, ends: '', begins: '' });
    };
    const last = (i) => (i > 0 ? [...s.slice(Math.max(0, i - 2), i)].pop() : '');
    const first = (i) => (i < s.length ? String.fromCodePoint(s.codePointAt(i)) : '');
    for (let i = 0; i < s.length;) {
      const rest = s.slice(i);
      let m = rest.match(/^(?:\\\*)+|^(?:\\_)+/);
      if (m) {
        sign(m[0][1], m[0].length / 2, last(i), first(i + m[0].length), true);
        i += m[0].length;
        continue;
      }
      if ((m = rest.match(/^\*+|^_+/))) {
        sign(m[0][0], m[0].length, last(i), first(i + m[0].length));
        i += m[0].length;
        continue;
      }
      // as it is: a sign behind a \, `code`, <an address or a tag>, $a formula$
      m =
        rest.match(/^\\[!-/:-@[-`{-~]/) ||
        rest.match(/^(`+)(?!`)[^]*?[^`]\1(?!`)/) ||
        rest.match(/^`+|^<[a-z/!?][^<>\n]*>/i) ||
        rest.match(/^\$\$[^]+?\$\$|^\$(?=[^\s$])[^$\n]*[^\s\\$]\$(?!\d)|^\$(?=[^\s$])[^\s$]\$(?!\d)/) ||
        rest.match(/^[^\\*_`<$]+|^[^]/);
      text(m[0]);
      i += m[0].length;
    }
    // every sign that can end emphasis looks back for the nearest one that can begin it
    for (let j = 0; j < nodes.length; j++) {
      const e = nodes[j];
      if (!e.closes) continue;
      for (let k = j - 1; k >= 0 && e.n; k--) {
        const b = nodes[k];
        if (!b.opens || b.c !== e.c || !b.n) continue;
        if ((b.closes || e.opens) && (b.all + e.all) % 3 === 0 && (b.all % 3 || e.all % 3)) continue;
        const n = b.n > 1 && e.n > 1 ? 2 : 1;
        b.begins = '*'.repeat(n) + b.begins;
        e.ends += '*'.repeat(n);
        b.n -= n;
        e.n -= n;
        for (let x = k + 1; x < j; x++) if (nodes[x].c) nodes[x].opens = false; // (what lay between is none any more)
        if (b.n) k++;
      }
    }
    return nodes.map((x) => (x.c ? x.ends + (x.could ? '\\' + x.c : x.c).repeat(x.n) + x.begins : x.text)).join('');
  }
  const print = (text) => window.DocumentMerge.hash(simple(text));
  // the hash as versions up to 1.5 wrote it into the marks: it did not see a changed sign in code
  const formerPrint = (text) =>
    window.DocumentMerge.hash(
      exact(text)
        .replace(/\n{3,}/g, '\n\n')
        .replace(/\\([*_])/g, '$1')
        .replace(/^(\s*)[*+](?=\s)/gm, '$1-')
        .replace(
          /(^|[^\p{L}\p{N}])_+(?=\S)|(\S)_+(?![\p{L}\p{N}])/gmu,
          (m, a, b) => (a || '') + (b || '') + '*'.repeat(m.replace(/[^_]/g, '').length)
        )
    );

  // ---- a text in the file: a heading of level 1 to 3 would begin another unit, a comment could be a mark. In a Markdown text the three levels stand as
  // 5, 4 and 6 (the page's own headings are of level 2), anything else gets a "\" in front of it
  const DEEP = { 1: 5, 2: 4, 3: 6 };
  const UP = { 5: 1, 4: 2, 6: 3 };
  const risky = (l, md) => {
    const t = l.replace(/^\\+/, '');
    const n = level(t);
    return comment(t) || (md ? n > 3 : n > 0 && n < 4);
  };
  function encode(text, md) {
    return exact(text)
      .split('\n')
      .map((l) => {
        if (risky(l, md)) return '\\' + l;
        const h = md && l.match(/^(#{1,3})(\s.*)$/);
        return h ? '#'.repeat(DEEP[h[1].length]) + h[2] : l;
      })
      .join('\n');
  }
  function decode(text, md) {
    return exact(text)
      .split('\n')
      .map((l) => {
        if (l[0] === '\\' && risky(l.slice(1), md)) return l.slice(1);
        const h = md && l.match(/^(#{4,6})(\s.*)$/);
        return h ? '#'.repeat(UP[h[1].length]) + h[2] : l;
      })
      .join('\n');
  }

  return { exact, simple, print, formerPrint, encode, decode, comment, level, code };
})();
