// document-marks.js - a file of the folder document module that a person may edit (klasordeki-belge-modulu): every text stands in it once, in the readable
// part, and what is written there by hand comes onto the page. Under the heading of each unit (a note, an answer) stands a mark nobody sees in a preview,
// <!-- note scratch/u81kd3 9s2d1-85 -->: whose text it is and the hash of the text the page wrote. The last line of the file has the rest (the place, the
// colour, the versions, the deleted units), no text. A text whose hash is another one was changed by hand: its version gets the writer "file", and the rules
// of document-merge.js do the rest. A text without a mark is a new unit, when its part can make one of it, else it stays where it is.
//   DocumentMarks.format({name, v, word, old(text, context), head(data), body(data)}) -> {marked: true, read(text, context), write(D, context)} for DocumentFormats
//   context: {parts: the page's parts, each with file (README.md, "A part whose text stands in the file once"); lang; heading: the first lines;
//             mine: {part: {unit: value}}; same(part, unit): the page's value is the one it last had from the file; ours: the page knows this file as its own}
// Beside what every format gives, D has: hand {part: {unit: true}} changed or written by hand, gone {part: {unit: true}} taken out by hand, alike {part: {unit:
// true}} only formatted anew, others {part: [{unit, x, at}]} the other texts of a conflict, loose [{after, text}] texts that are no unit, stale: the marks have
// to be written anew. One global: DocumentMarks; needs DocumentMerge and DocumentText; no page, no folder
var DocumentMarks = (function () {
  'use strict';
  const DM = window.DocumentMerge;
  const V = DM.version;
  const { exact, simple, print, encode, decode } = window.DocumentText;
  const obj = DM.obj;
  const LANGS = ['en', 'tr', 'de'];
  const FILE = 'file'; // the writer a change by hand has in the versions
  const call = (x, ...a) => (typeof x === 'function' ? x(...a) : x);
  const put = (o, p, u, v) => ((o[p] = o[p] || {})[u] = v);

  // ---- marks. A name may have spaces and signs a comment cannot hold
  const name = (s) => encodeURIComponent(s).replace(/--/g, '-%2D').replace(/%20/g, '+');
  const unname = (s) => {
    try {
      return decodeURIComponent(s.replace(/\+/g, '%20'));
    } catch (e) {
      return s;
    }
  };
  const MARK =
    /^\s*<!--\s*(note|answer|unit|other|part|page)(?:\s+([^\s/]+)(?:\/(\S+))?)?(?:\s+([0-9a-z]+-\d+))?(?:\s+(\d+))?\s*-->\s*$/;
  const mark = (word, part, unit, h, at) =>
    '<!-- ' +
    [word, unit === undefined ? part && name(part) : name(part) + '/' + name(unit), h, at].filter((x) => x).join(' ') +
    ' -->';
  const GUIDE = /^\s*<!--.*"<!-- (note|answer|unit)".*-->\s*$/;
  const level = (l) => (l.match(/^(#{1,6})\s/) || ['', ''])[1].length;
  const bare = (l) => l.replace(/^\s*#+\s*|\s+#+\s*$/g, '').trim();
  const blank = (l) => !l.trim();

  // ---- the units of a part: its value without the text, and with it. file.text, file.title: the names of these members; no text: the value is the text
  const textOf = (p, x) =>
    p.file.text ? String(obj(x)[p.file.text] == null ? '' : x[p.file.text]) : String(x == null ? '' : x);
  function withText(p, x, text) {
    return p.file.text ? Object.assign({}, x, { [p.file.text]: text }) : text;
  }
  function restOf(p, x) {
    if (!p.file.text) return {};
    const r = Object.assign({}, x);
    delete r[p.file.text];
    delete r.h; // the hash of the text
    return r;
  }
  const canonical = (p, x) => (p.file ? withText(p, x, exact(textOf(p, x))) : x);
  const usual = (p, x) => LANGS.map((l) => exact(call(p.file.heading, null, x, l)));

  function format(o) {
    const lastLine = o.lastLine;
    const LAST = new RegExp('^\\s*<!-- ' + o.name + ' v\\d');

    // ================================================================ writing
    function write(D, c) {
      const L = [c.heading.trimEnd(), mark('page'), ''];
      L.push('<!-- ' + c.guide.replace('{mark}', '"<!-- ' + o.word + '"') + ' -->', '');
      const loose = (after) => (D.loose || []).filter((x) => x.after === after).forEach((x) => L.push(x.text, ''));
      const units = {};
      const kept = {}; // the units of parts that have no marked text, with everything in them
      const all = [...new Set([...c.parts.map((p) => p.id), ...Object.keys(D.parts)])];
      loose('');
      for (const id of all) {
        const p = c.parts.find((x) => x.id === id);
        const U = obj(D.parts[id]);
        const others = obj(D.others)[id] || [];
        if (!p || !p.file) {
          if (Object.keys(U).length) raw(id, U, L, units, kept);
          continue;
        }
        const names = p.file.sort ? p.file.sort(Object.keys(U)) : Object.keys(U);
        const more = (D.loose || []).some((x) => x.after === id + '/');
        if (!names.length && !more) continue;
        if (!p.file.plain) L.push('## ' + call(p.title, c.lang), mark('part', id), '');
        loose(id + '/');
        let group = '';
        for (const u of names) {
          const x = U[u];
          const g = p.file.group ? exact(p.file.group(u, x, c.lang)) : '';
          if (g && g !== group) {
            L.push('## ' + g, mark('page'), '');
            loose('group/' + g);
          }
          group = g || group;
          const text = exact(textOf(p, x));
          const md = !!p.file.markdown;
          const title = exact(call(p.file.heading, u, x, c.lang)).replace(/\n+/g, ' ');
          L.push('### ' + title, mark(o.word, id, u, print(text)), '');
          const lead = p.file.lead && p.file.lead(u, x, c.lang);
          if (lead)
            L.push(
              exact(lead)
                .split('\n')
                .map((l) => ('> ' + l).trimEnd())
                .join('\n'),
              ''
            );
          if (text) L.push(encode(text, md), '');
          others
            .filter((e) => e.unit === u)
            .forEach((e) => {
              const t = exact(textOf(p, e.x));
              L.push('#### ' + c.other(e.at), mark('other', id, u, print(t), e.at), '', encode(t, md), '');
            });
          loose(id + '/' + u);
          const v = obj(obj(D.versions)[id])[u];
          put(
            units,
            id,
            u,
            p.kind
              ? restOf(p, x)
              : Object.assign({}, p.file.text ? { x: restOf(p, x) } : {}, v && v.v ? { v: v.v } : {})
          );
        }
      }
      const head = o.head(D);
      head.units = units;
      if (Object.keys(kept).length) head.kept = kept;
      return L.join('\n').trimEnd() + '\n\n' + o.line(o.name + ' v' + o.v, o.names(head, D.deleted)) + '\n';
    }
    // a part this page does not have: as it stood in the file
    function raw(id, U, L, units, kept) {
      const first = Object.values(U)[0];
      if (!first || !first['~raw']) {
        kept[id] = U; // data of another kind, or from a file of an earlier form
        return;
      }
      L.push('## ' + (first['~part'] || id), mark('part', id), '');
      Object.keys(U).forEach((u) => {
        const r = U[u]['~raw'];
        L.push('### ' + r.title, mark(o.word, id, u, r.h), '', r.body, '');
        put(units, id, u, r.rest);
      });
    }

    // ================================================================ reading
    function read(text, c) {
      const l = lastLine(text, [o.name]);
      const data = l && l.v >= 3 ? l.data : null;
      if (l && l.v > o.v) return { newer: true };
      if (l && !data) return byOldText(o.old(text), l.readable, c);
      const S = segments((l ? l.readable : String(text)).split('\n'), c);
      if (!data && !S.units.length) {
        const old = o.old(text);
        if (old) return old;
        if (!c.ours) return null;
      }
      const D = Object.assign(data ? o.body(data) : { id: null, path: null, title: null, saved: 0 }, {
        marked: true,
        parts: {},
        versions: {},
        deleted: data ? o.named(data) : {},
        hand: {},
        gone: {},
        alike: {},
        others: {},
        loose: [],
        partial: !data,
        stale: !data,
      });
      const at = (D.saved || c.now || 0) + 1; // when the change by hand was made, the same for everyone who reads this file
      const block = data ? obj(data.units) : {};
      const entry = (p, u) => {
        const e = obj(obj(block[p.id])[u]);
        return p.kind ? { rest: e, v: e.v } : { rest: obj(e.x), v: e.v };
      };
      const seen = new Set();
      const orphans = S.loose;

      // one unit of the file: its value, its version
      function take(p, u, title, quote, body, h) {
        const known = !!obj(block[p.id])[u];
        const M = obj(c.mine[p.id])[u];
        const e = known ? entry(p, u) : { rest: M === undefined ? {} : restOf(p, M), v: null };
        let t = decode(body, !!p.file.markdown);
        let rest = Object.assign({}, e.rest);
        if (p.file.lead && quote !== null) {
          const was = p.file.quote ? rest[p.file.quote] : undefined;
          if (was === undefined && p.file.quote) rest[p.file.quote] = quote;
          else if (simple(quote) !== simple(was))
            t = exact(
              quote
                .split('\n')
                .map((q) => '> ' + q)
                .join('\n') +
                '\n\n' +
                t
            ); // the quotation is the page's: what was made of it stays as text
        }
        let changed = h === null || print(t) !== h;
        const key = p.file.title;
        if (
          key &&
          title &&
          title !== exact(call(p.file.heading, u, rest, c.lang)) &&
          !(!rest[key] && usual(p, rest).includes(title))
        ) {
          rest[key] = title;
          changed = true;
        }
        let x = withText(p, rest, t);
        let version = e.v;
        if (!known && M !== undefined) {
          // the last line is gone: what the page knows of the unit says whether the text is a later one
          const mv = p.kind ? obj(M).v : undefined;
          version = changed ? (c.same(p.id, u) && mv ? mv : { [FILE]: 0 }) : {};
        }
        if (changed) {
          if (p.file.fromHand) x = withText(p, rest, exact(p.file.fromHand(t)));
          version = V.join(version, { [FILE]: at });
          put(D.hand, p.id, u, true);
          D.stale = true;
        } else if (M !== undefined && textOf(p, x) !== exact(textOf(p, M)) && print(textOf(p, M)) === h) {
          x = withText(p, x, exact(textOf(p, M))); // only formatted anew
          put(D.alike, p.id, u, true);
        }
        if (p.stamp && version) x = p.stamp(u, x, version);
        put(D.parts, p.id, u, x);
        if (!p.kind && version) put(D.versions, p.id, u, { v: version, h: DM.print(x) });
        seen.add(p.id + '/' + u);
      }

      for (const s of S.units) {
        const p = c.parts.find((x) => x.id === s.part);
        const id = s.part + '/' + s.unit;
        if (!p || !p.file) {
          // a part this page does not have: kept as it is
          put(D.parts, s.part, s.unit, {
            '~part': S.titles[s.part],
            '~raw': { title: s.title, h: s.h, body: exact(s.lines.join('\n')), rest: obj(obj(block[s.part])[s.unit]) },
          });
          seen.add(id);
        } else if (s.word === 'other') {
          const t = decode(s.lines.join('\n'), !!p.file.markdown);
          (D.others[p.id] = D.others[p.id] || []).push({ unit: s.unit, x: withText(p, {}, t), at: s.at || 0 });
        } else if (seen.has(id)) orphans.push({ after: id, part: s.part, title: s.title, lines: s.lines });
        else {
          const q = lead(p, s.lines);
          take(p, s.unit, exact(s.title), q.quote, q.body, s.h);
        }
      }
      // parts of the last line that had no marked text
      const kept = data ? obj(data.kept) : {};
      Object.keys(kept).forEach((id) => {
        const p = c.parts.find((x) => x.id === id);
        Object.keys(obj(kept[id])).forEach((u) => {
          if (!seen.has(id + '/' + u)) put(D.parts, id, u, p ? canonical(p, kept[id][u]) : kept[id][u]);
          seen.add(id + '/' + u);
        });
        if (p && p.file) D.stale = true; // this page can write them readably
      });

      // units without their mark: the heading or the quotation says which one a text is
      const marked = S.units.length > 0;
      const missing = [];
      c.parts
        .filter((p) => p.file)
        .forEach((p) => {
          const from = data ? obj(block[p.id]) : obj(c.mine[p.id]);
          Object.keys(from).forEach((u) => {
            if (!seen.has(p.id + '/' + u))
              missing.push({ p: p, u: u, rest: data ? entry(p, u).rest : restOf(p, from[u]) });
          });
        });
      missing.forEach((m) => {
        const key = m.p.file.title;
        const fits = (s) => {
          const q = lead(m.p, s.lines);
          if (m.p.file.quote) return q.quote !== null && simple(q.quote) === simple(m.rest[m.p.file.quote]);
          return !!key && !!m.rest[key] && exact(s.title) === exact(m.rest[key]);
        };
        const i = orphans.findIndex(fits);
        if (i >= 0) {
          const s = orphans.splice(i, 1)[0];
          const q = lead(m.p, s.lines);
          take(m.p, m.u, exact(s.title), q.quote, q.body, null);
          m.found = true;
        }
      });
      // taken out by hand: only in a file that has its last line and other marks, else it is half a file or one written anew, and nothing is deleted
      if (data && marked)
        missing
          .filter((m) => !m.found && !obj(D.deleted[m.p.id])[m.u])
          .forEach((m) => {
            put(D.deleted, m.p.id, m.u, { at: at, v: V.join(entry(m.p, m.u).v, { [FILE]: at }) });
            put(D.gone, m.p.id, m.u, true);
            D.stale = true;
          });

      // what has no mark: a new unit, or kept where it stands
      orphans.forEach((s) => fresh(s, D, c, at));
      return D;
    }
    function fresh(s, D, c, at) {
      const body = exact(s.lines.join('\n'));
      const title = exact(s.title);
      if (!body && !title) return;
      const able = c.parts.filter((p) => p.file && p.file.fresh);
      for (const p of able.sort((a, b) => (b.id === s.part) - (a.id === s.part))) {
        const q = p.file.lead ? lead(p, s.lines) : { quote: null, body: body };
        let u = 'f' + DM.hash(title + '\n' + body).replace(/\W/g, ''); // everyone who reads the file gives it the same name
        while (obj(D.parts[p.id])[u] !== undefined) u += 'b';
        const plain = decode(q.body, !!p.file.markdown);
        const written = p.file.fromHand ? exact(p.file.fromHand(plain)) : plain;
        const x = p.file.fresh({ title: title, text: written, quote: q.quote, part: s.part, unit: u, at: at });
        if (x === null || x === undefined) continue;
        const v = { [FILE]: at };
        const value = canonical(p, x);
        put(D.parts, p.id, u, p.stamp ? p.stamp(u, value, v) : value);
        if (!p.kind) put(D.versions, p.id, u, { v: v, h: DM.print(value) });
        put(D.hand, p.id, u, true);
        D.stale = true;
        return;
      }
      D.loose.push({ after: s.after, text: (title ? '### ' + title + '\n\n' : '') + body });
    }
    // the quotation at the start of a unit's text (the last line of it is a date in italics) and the text after it
    function lead(p, lines) {
      const L = lines.slice();
      while (L.length && blank(L[0])) L.shift();
      if (!p.file.lead || !L.length || L[0][0] !== '>') return { quote: null, body: exact(L.join('\n')) };
      const q = [];
      while (L.length && L[0][0] === '>') q.push(L.shift().replace(/^>\s?/, ''));
      while (q.length && blank(q[q.length - 1])) q.pop();
      if (q.length > 1 && /^([*_])[^*_].*\1$/.test(q[q.length - 1].trim()) && blank(q[q.length - 2])) q.pop();
      return { quote: exact(q.join('\n')), body: exact(L.join('\n')) };
    }

    // the lines of the file: units (from the heading above their mark to the next one) and everything that has no mark
    function segments(L, c, former) {
      const partOf = (t) => (c.parts.find((p) => LANGS.some((l) => exact(call(p.title, l)) === t)) || {}).id;
      const units = [];
      const loose = [];
      const titles = {};
      let part = '';
      let cur = null;
      let fence = '';
      let after = '';
      const open = (x) => {
        cur = x;
        fence = '';
      };
      const headingOf = (i) => {
        // the heading above a mark: the line above it, also one whose # are gone; over a blank line only a heading
        let j = i - 1;
        while (j > 0 && j > i - 3 && blank(L[j])) j--;
        return j >= 0 && !blank(L[j]) && !MARK.test(L[j]) && !/^\s*<!--/.test(L[j]) && (level(L[j]) || j === i - 1)
          ? j
          : -1;
      };
      const heads = new Map(); // line of a heading -> the mark under it
      L.forEach((l, i) => {
        const m = l.match(MARK);
        if (m) heads.set(headingOf(i), i);
      });
      heads.delete(-1);
      for (let i = 0; i < L.length; i++) {
        const l = L[i];
        if (heads.has(i)) continue; // comes with its mark
        const m = l.match(MARK);
        if (m) {
          const h = headingOf(i);
          const title = h < 0 ? '' : bare(L[h]);
          if (m[1] === 'page') {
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
        if (GUIDE.test(l) || LAST.test(l)) continue; // (a last line that cannot be read any more is no text)
        const f = l.match(/^\s*(```+|~~~+)/);
        if (f && !fence) fence = f[1];
        else if (f && fence && f[1].startsWith(fence)) fence = '';
        const n = fence ? 0 : level(l);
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
      return { units: units, loose: loose, titles: titles };
    }

    // ---- a file of an earlier form, which has every text twice: the readable one counts where it is another one. readable: without its last line
    function byOldText(D, readable, c) {
      if (!D || D.newer || !D.parts) return D;
      const at = Math.max(D.saved || 0, 1) + 1;
      Object.assign(D, { marked: true, hand: {}, gone: {}, alike: {}, others: {}, loose: [], stale: true });
      const md = D.md;
      D.md = null;
      if (md && md === o.readableHash(readable)) return D; // as the page wrote it
      const sections = segments(
        readable.split('\n').filter((l) => !/^<sub>.*<\/sub>\s*$/.test(l) && !o.oldTop.test(l)),
        c,
        true
      ).loose;
      const is = (p, u, x) => (s) => {
        if (!p.file.quote) return exact(s.title) === exact(call(p.file.heading, u, x, c.lang));
        const q = lead(p, s.lines);
        return q.quote !== null && simple(q.quote) === simple(x[p.file.quote]);
      };
      // first those whose text is as it was (two notes may stand at one place), then the others
      for (const same of [true, false])
        c.parts
          .filter((p) => p.file && D.parts[p.id])
          .forEach((p) =>
            Object.keys(D.parts[p.id]).forEach((u) => {
              const x = D.parts[p.id][u];
              const mine = is(p, u, x);
              if (!same && D.alike[p.id] && D.alike[p.id][u]) return;
              const i = sections.findIndex(
                (s) => mine(s) && (!same || simple(lead(p, s.lines).body) === simple(textOf(p, x)))
              );
              if (i < 0) return;
              const s = sections.splice(i, 1)[0];
              if (same) return put(D.alike, p.id, u, true);
              const v = V.join(p.kind ? x.v : undefined, { [FILE]: at });
              const t = lead(p, s.lines).body;
              const y = withText(p, x, p.file.fromHand ? exact(p.file.fromHand(t)) : t);
              D.parts[p.id][u] = p.stamp ? p.stamp(u, y, v) : y;
              if (!p.kind) put(D.versions, p.id, u, { v: v, h: DM.print(y) });
              put(D.hand, p.id, u, true);
            })
          );
      D.alike = {};
      sections.forEach((s) => fresh(s, D, c, at));
      return D;
    }

    return { marked: true, read: read, write: write, name: o.name };
  }

  return { format, canonical, textOf, withText, FILE };
})();
