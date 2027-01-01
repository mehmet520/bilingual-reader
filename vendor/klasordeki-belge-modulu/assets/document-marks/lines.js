// lines.js - the lines of the file: units, and what has no mark

// the marks of the file, by their lines. One inside ``` is an example somebody wrote there. What is inside is not sure where a text above leaves its ``` open, so
// the marks nobody can doubt come first: those the last line names and the file has once, and the page's under a heading. Code ends at each of them
function marksOf(L, known) {
  const id = (m) => m[1] + ' ' + (m[2] || '') + '/' + (m[3] || '') + (m[1] === 'other' ? ' ' + (m[5] || '') : '');
  const named = (m) => m[1] !== 'page' && known(unname(m[2] || ''), m[3] && unname(m[3]));
  const M = L.map((l) => l.match(MARK));
  const times = {};
  M.forEach((m) => m && (times[id(m)] = (times[id(m)] || 0) + 1));
  const sure = M.map((m, i) => !!m && (named(m) ? times[id(m)] === 1 : m[1] === 'page' && level(L[i - 1] || '') === 2));
  const isCode = codeBetween(L, sure);
  const out = M.map((m, i) => (m && (sure[i] || !isCode[i]) ? m : null));
  const has = new Set(out.filter((m) => m).map(id));
  M.forEach((m, i) => {
    if (!m || has.has(id(m)) || !named(m)) return;
    out[i] = m;
    has.add(id(m));
  });
  return out;
}
// the lines that are code, each stretch between two marks by itself: a fence that is left open does not reach over a mark
function codeBetween(L, marks) {
  const out = [];
  for (let i = 0, j; i < L.length; i = j) {
    for (j = i + 1; j < L.length && !marks[j]; j++);
    code(L.slice(i, j)).forEach((x, k) => x && (out[i + k] = true));
  }
  return out;
}
// the lines of the file: units (from the heading above their mark to the next one) and everything that has no mark
// known(part, unit): whether the last line names it
function segments(L, c, known, former) {
  const partOf = (t) => (c.parts.find((p) => LANGS.some((l) => exact(call(p.title, l)) === t)) || {}).id;
  const units = [];
  const loose = [];
  const titles = {};
  let part = '';
  let cur = null;
  let after = '';
  let page = false;
  const open = (x) => {
    cur = x;
  };
  const marks = marksOf(L, known);
  const isCode = codeBetween(L, marks);
  const headingOf = (i) => {
    // the heading above a mark: the line above it, also one whose # are gone; over a blank line only a heading
    let j = i - 1;
    while (j > 0 && j > i - 3 && blank(L[j])) j--;
    return j >= 0 && !blank(L[j]) && !marks[j] && !comment(L[j]) && (level(L[j]) || j === i - 1) ? j : -1;
  };
  const heads = new Map(); // line of a heading -> the mark under it
  L.forEach((_, i) => {
    if (marks[i]) heads.set(headingOf(i), i);
  });
  heads.delete(-1);
  for (let i = 0; i < L.length; i++) {
    const l = L[i];
    if (heads.has(i)) continue; // comes with its mark
    const m = marks[i];
    if (m) {
      const h = headingOf(i);
      const title = h < 0 ? '' : bare(L[h]);
      if (m[1] === 'page') {
        page = true;
        after = h >= 0 && level(L[h]) ? 'group/' + title : '';
        open(null);
        continue;
      }
      if (m[1] === 'part') {
        part = unname(m[2] || '');
        titles[part] = title;
        after = part + '/';
        open(null);
        continue;
      }
      const x = {
        word: m[1],
        part: unname(m[2] || ''),
        unit: unname(m[3] || ''),
        h: m[4] || null,
        at: +m[5] || 0,
        title: title,
        lines: [],
      };
      units.push(x);
      part = x.part;
      after = x.part + '/' + x.unit;
      open(x);
      continue;
    }
    if (!isCode[i] && (GUIDE.test(l) || LAST.test(l))) continue; // (a last line that cannot be read any more is no text)
    const n = isCode[i] ? 0 : level(l);
    if (n === 1 && i === L.findIndex((x) => !blank(x))) continue; // the title of the file
    const t = bare(l);
    // (a text of an earlier form has headings of level 2 itself)
    if (n >= 1 && n <= 3 && !(former && n < 3 && !partOf(t))) {
      const known = n === 2 && partOf(t);
      if (known) {
        part = known;
        after = part + '/';
        open(null);
      } else {
        const x = { part: part, title: t, lines: [], after: after };
        loose.push(x);
        open(x);
      }
      continue;
    }
    if (!cur) {
      if (blank(l)) continue;
      const x = { part: part, title: '', lines: [], after: after };
      loose.push(x);
      open(x);
    }
    cur.lines.push(l);
  }
  return { units: units, loose: loose, titles: titles, page: page };
}
