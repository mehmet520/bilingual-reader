// read-aloud-math.js - a formula in words, for the read-aloud module (sesli-okuma-modulu): ReadAloudMath.say(element, lang) -> "x eins Quadrat", "a durch b" from the
// MathML that stands beside KaTeX's drawing (or a page's own <math>). The words of each language are read-aloud-math.json. A formula with something the table
// does not know (an integral, a sum, a limit, a matrix) gives null and is never read in part: the caller says "formula" or the tool's own words (data-say).
var ReadAloudMath = (function () {
  'use strict';
  const WORDS = {};
  const INVISIBLE = /[\u2061-\u2064\u200b\u00a0\s]/g;
  const MARKS = {
    '→': 'vec',
    '⃗': 'vec',
    '^': 'hat',
    ˆ: 'hat',
    '‾': 'bar',
    '¯': 'bar',
    ˉ: 'bar',
    '―': 'bar',
    '˙': 'dot',
    '.': 'dot',
    '¨': 'ddot',
    '~': 'tilde',
    '˜': 'tilde',
    '∼': 'tilde',
  };
  const OPEN = '([{',
    CLOSE = ')]}',
    BARS = '|∣';
  const fill = (t, v) => t.replace(/\{(\w)\}/g, (m, k) => v[k]);
  class Unknown extends Error {}

  function say(el, lang) {
    const L = WORDS[String(lang || '').slice(0, 2)];
    if (!L) return null;
    const math = el.localName === 'math' ? el : el.querySelector('math');
    if (!math) return null;
    try {
      return tidy(walk(math, L).t) || null;
    } catch (e) {
      if (e instanceof Unknown) return null;
      throw e;
    }
  }
  const tidy = (t) =>
    t
      .replace(/\s+/g, ' ')
      .replace(/ ?,(?: ?,)*/g, ',')
      .replace(/^[, ]+|[, ]+$/g, '');

  // a node in words: {t: the words, atom: one letter, number or group that needs no marks around it, raw: the sign or letter itself, fn: a function's name}
  function walk(n, L) {
    const kids = [...n.children],
      raw = n.textContent.replace(INVISIBLE, '');
    switch (n.localName) {
      case 'math':
      case 'mrow':
      case 'mstyle':
      case 'mpadded':
      case 'menclose':
        return row(kids, L);
      case 'semantics':
        return walk(kids[0], L);
      case 'annotation':
      case 'annotation-xml':
      case 'mspace':
      case 'mphantom':
        return { t: '' };
      case 'mtext':
        return { t: n.textContent.replace(/\u00a0/g, ' ').trim(), atom: true };
      case 'mn':
        return { t: L.decimal ? raw.replace('.', L.decimal) : raw, atom: true, num: true };
      case 'mi':
        return letter(raw, L);
      case 'mo':
        return sign(raw, L);
      case 'mfrac': {
        const a = walk(kids[0], L),
          b = walk(kids[1], L);
        if (n.getAttribute('linethickness') === '0px') throw new Unknown();
        return a.atom && b.atom
          ? { t: fill(L.fraction, { a: a.t, b: b.t }), fraction: true }
          : { t: ', ' + fill(L.fractionLong, { a: a.t, b: b.t }) + ', ', atom: true };
      }
      case 'msqrt': {
        const x = row(kids, L);
        return x.atom
          ? { t: fill(L.root, { x: x.t }), atom: true }
          : { t: ', ' + fill(L.rootLong, { x: x.t }) + ', ', atom: true };
      }
      case 'mroot': {
        const x = walk(kids[0], L),
          k = walk(kids[1], L);
        if (!x.atom) throw new Unknown();
        return { t: fill(L.nthRoot, { n: k.t, x: x.t }), atom: true };
      }
      case 'msub': {
        const x = walk(kids[0], L);
        big(x);
        return { t: x.t + ' ' + index(kids[1], L), atom: true, fn: x.fn, letter: x.letter };
      }
      case 'msup': {
        const x = walk(kids[0], L);
        if (x.raw && (CLOSE + BARS).includes(x.raw)) return { t: '', raw: x.raw, after: kids[1] }; // KaTeX hangs the exponent of "(1 + x)²" on the closing parenthesis
        big(x);
        return power(x, kids[1], L);
      }
      case 'msubsup': {
        const x = walk(kids[0], L);
        big(x);
        return power({ t: x.t + ' ' + index(kids[1], L), atom: true, fn: x.fn }, kids[2], L);
      }
      case 'mover': {
        const m = MARKS[kids[1].textContent.replace(INVISIBLE, '')];
        if (!m) throw new Unknown();
        const x = walk(kids[0], L);
        return { t: fill(L[m], { x: x.t }), atom: true, letter: true };
      }
      default:
        throw new Unknown(); // mtable, munder, munderover …
    }
  }
  function big(x) {
    if (x.op) throw new Unknown();
  }
  const index = (n, L) => {
    const x = walk(n, L);
    return x.raw === '∥' || x.raw === '⊥' ? x.t.split(' ')[0] : x.t;
  };
  function power(x, n, L) {
    const raw = n.textContent.replace(INVISIBLE, '');
    if (/^[′']+$/.test(raw))
      return { t: x.t + (' ' + L.signs['′']).repeat(raw.length), atom: true, fn: x.fn, letter: x.letter };
    if (raw === '∘') return { t: x.t + ' ' + L.signs['°'], atom: true };
    const e = walk(n, L);
    if (!x.atom && !x.fn) x = { t: ', ' + x.t + ', ' };
    if (raw === '2') return { t: fill(L.square, { x: x.t }), atom: true, fn: x.fn };
    if (raw === '3') return { t: fill(L.cube, { x: x.t }), atom: true, fn: x.fn };
    return { t: fill(L.power, { x: x.t, n: e.t }), atom: !!e.atom, fn: x.fn };
  }
  function letter(raw, L) {
    if (!raw) return { t: '' };
    if (L.functions[raw]) return { t: L.functions[raw], fn: true };
    if (L.signs[raw] || BARS.includes(raw)) return sign(raw, L); // KaTeX writes ∞, ∂, ∇, ℏ as letters
    if (raw === 'lim' || raw === 'sup' || raw === 'inf' || raw === 'det') throw new Unknown();
    if (raw.length > 1 && !/^[\p{L}\p{N}]+$/u.test(raw)) throw new Unknown();
    const g = WORDS.greek[raw.toLowerCase()];
    if (g && raw.length === 1) return { t: L.greek[g] || g, atom: true, letter: true };
    return { t: raw, atom: true, letter: raw.length === 1 };
  }
  function sign(raw, L) {
    if (!raw) return { t: '' };
    if (L.functions[raw]) return { t: L.functions[raw], fn: true };
    if (/^[,;]$/.test(raw)) return { t: ',', raw };
    if (raw === '.') return { t: '', raw };
    if ((OPEN + CLOSE + BARS).includes(raw)) return { t: '', raw };
    if (/^['′]+$/.test(raw)) return { t: (L.signs['′'] + ' ').repeat(raw.length).trim(), raw };
    if (!L.signs[raw]) throw new Unknown(); // ∫ ∑ ∏ ∮ and every sign without words
    return { t: L.signs[raw], raw };
  }
  // a row: numbers with a decimal comma stay one number; "f (x)" is "f of x"; other parentheses are said; | x | is the absolute value
  const row = (nodes, L) =>
    group(
      nodes.map((n) => walk(n, L)).filter((x) => x.t || x.raw),
      L
    ); // group is called again for what stands between parentheses or bars
  function group(X, L) {
    const out = [];
    const tail = (x) => {
      if (x.after) {
        const g = out.pop();
        out.push(power(Object.assign(g, { atom: true }), x.after, L));
      }
    };
    for (let i = 0; i < X.length; i++) {
      const x = X[i],
        last = out[out.length - 1];
      if (x.num && last && last.num && X[i - 1] === last.src) {
        last.t += x.t;
        last.src = x;
        continue;
      }
      if (x.raw === ',' && last && last.num && X[i + 1] && X[i + 1].num && !(X[i + 2] && X[i + 2].raw === ',')) {
        last.t += ',' + X[i + 1].t;
        i++;
        last.src = X[i];
        continue;
      }
      if (x.raw && OPEN.includes(x.raw) && x.raw.length === 1) {
        let d = 1,
          j = i + 1;
        for (; j < X.length; j++) {
          if (X[j].raw && OPEN.includes(X[j].raw)) d++;
          if (X[j].raw && CLOSE.includes(X[j].raw) && --d === 0) break;
        }
        if (j >= X.length) throw new Unknown();
        const inner = group(X.slice(i + 1, j), L),
          call =
            last &&
            (last.fn || last.letter) &&
            j - i <= 4 &&
            !X.slice(i + 1, j).some((y) => y.raw && /[+−·⋅=<>-]/.test(y.raw));
        if (call || (last && last.fn)) {
          last.t = fill(L.of, { f: last.t, x: inner.atom ? inner.t : ', ' + inner.t + ', ' });
          last.fn = last.letter = false;
          last.atom = true;
        } else if (inner.atom) out.push({ t: inner.t, atom: true });
        else out.push({ t: L.open + ', ' + inner.t + ', ' + L.close, atom: false, group: true });
        tail(X[j]);
        i = j;
        continue;
      }
      if (x.raw && BARS.includes(x.raw)) {
        const j = X.findIndex((y, k) => k > i && y.raw && BARS.includes(y.raw));
        if (j < 0) throw new Unknown();
        const inner = group(X.slice(i + 1, j), L);
        out.push({ t: fill(L.abs, { x: inner.atom ? inner.t : ', ' + inner.t + ', ' }), atom: true });
        tail(X[j]);
        i = j;
        continue;
      }
      if (x.raw && CLOSE.includes(x.raw)) throw new Unknown();
      out.push(Object.assign({}, x, { src: x }));
    }
    return join(out, L);
  }
  const join = (X) =>
    X.length === 1
      ? { t: X[0].t, atom: X[0].atom, num: X[0].num, fn: X[0].fn, letter: X[0].letter, raw: X[0].raw }
      : {
          t: X.map((x) => x.t)
            .filter(Boolean)
            .join(' '),
        };
  const name = (lang) => {
    const L = WORDS[String(lang || '').slice(0, 2)];
    return L ? L.formula : WORDS.en ? WORDS.en.formula : '';
  };
  return { say, name, WORDS };
})();
window.ReadAloudMath = ReadAloudMath;
