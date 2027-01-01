// document-merge.js - the rules by which a page and its file in a folder become one (klasordeki-belge-modulu): no page, no folder.
// A part of a document is a set of units {name: value}; a unit is the smallest thing that must not get lost on its own: an answer, a note, a quiz question.
// For each unit three states are compared: what stands on the page (mine), what stands in the file (file) and what stood in the file when this copy of the
// page last read or wrote it (base: a hash). Changed on one side: that side counts. Changed on both: nothing is thrown away (README.md, "The rules").
// A time does not prove that somebody knew a change. So every unit has a version {copy of the page: time of its last change}: a version that has every entry
// of another one, as late or later, knew it. That is how a file which a cloud folder set back to an older state is told from a change made elsewhere.
// One global: DocumentMerge; needs PageCore (laid). Tested without a browser (tests/test_rules.mjs).
var DocumentMerge = (function () {
  'use strict';
  var KEEP = 365 * 864e5; // the name of a deleted unit is kept for a year: a browser that did not open the page for longer may bring it back
  var PAST = 10; // so many earlier texts of a unit are remembered, for files written without versions

  function obj(x) {
    return x && typeof x === 'object' && !Array.isArray(x) ? x : {};
  }
  function unitNames() {
    var all = {};
    [].forEach.call(arguments, (m) => Object.keys(obj(m)).forEach((k) => (all['.' + k] = k)));
    return Object.values(all).filter((k) => k !== '__proto__');
  }
  function hash(s) {
    var h = 5381;
    s = String(s);
    for (var i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
    return h.toString(36) + '-' + s.length;
  }
  // a value as a text that is the same for the same content: the order of an object's keys does not count
  function canon(v) {
    if (typeof v === 'string') return v;
    return JSON.stringify(v, (k, x) => {
      if (!x || typeof x !== 'object' || Array.isArray(x)) return x;
      var o = {};
      Object.keys(x)
        .sort()
        .forEach((n) => (o[n] = x[n]));
      return o;
    });
  }
  const print = (v) => hash(canon(v));
  // the hash above is short, and in the files of every version: two texts may have the same one ("Aa" and "B@"). What this browser remembers of a value has
  // the first half of a SHA-256 beside it (s); what an earlier version remembered has none, and is then known by the short one alone
  const K = [];
  const START = [];
  for (let n = 2; K.length < 64; n++) {
    let prime = true;
    for (let i = 2; i * i <= n; i++) if (n % i === 0) prime = false;
    if (!prime) continue;
    const part = (x) => ((x - Math.floor(x)) * 4294967296) | 0;
    if (START.length < 8) START.push(part(Math.sqrt(n)));
    K.push(part(Math.cbrt(n)));
  }
  function digest(text) {
    const length = text.length * 2; // two bytes for each character, as JavaScript has them
    const size = ((length + 72) >> 6) << 6;
    const view = new DataView(new ArrayBuffer(size));
    for (let i = 0; i < text.length; i++) view.setUint16(i * 2, text.charCodeAt(i));
    view.setUint8(length, 128);
    view.setUint32(size - 8, Math.floor(length / 536870912));
    view.setUint32(size - 4, (length << 3) >>> 0);
    const H = START.slice();
    const w = new Int32Array(64);
    const turn = (x, n) => (x >>> n) | (x << (32 - n));
    for (let at = 0; at < size; at += 64) {
      for (let i = 0; i < 64; i++) {
        if (i < 16) w[i] = view.getInt32(at + i * 4);
        else {
          const p = w[i - 15];
          const q = w[i - 2];
          w[i] =
            w[i - 16] + w[i - 7] + (turn(p, 7) ^ turn(p, 18) ^ (p >>> 3)) + (turn(q, 17) ^ turn(q, 19) ^ (q >>> 10));
        }
      }
      let [a, b1, c, d, e, f, g, h] = H;
      for (let i = 0; i < 64; i++) {
        const t = (h + (turn(e, 6) ^ turn(e, 11) ^ turn(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) | 0;
        const u = (turn(a, 2) ^ turn(a, 13) ^ turn(a, 22)) + ((a & b1) ^ (a & c) ^ (b1 & c));
        [h, g, f, e, d, c, b1, a] = [g, f, e, (d + t) | 0, c, b1, a, (t + u) | 0];
      }
      [a, b1, c, d, e, f, g, h].forEach((x, i) => (H[i] = (H[i] + x) | 0));
    }
    return H.slice(0, 4)
      .map((x) => (x >>> 0).toString(16).padStart(8, '0'))
      .join('');
  }
  // mark(value) -> {h, s}, what is remembered of it; is(mark, value); alike(mark, mark); id: the two in one text
  function mark(v) {
    const t = canon(v);
    return { h: hash(t), s: digest(t) };
  }
  const is = (m, v) => !!m && m.h === print(v) && (!m.s || m.s === digest(canon(v)));
  const alike = (a, b) => !!a && !!b && a.h === b.h && (!a.s || !b.s || a.s === b.s);
  const id = (m) => m.h + (m.s ? ' ' + m.s : '');
  const same = (a, b) => PageCore.laid.alike(a, b);

  // ---- what the copies of a page know of each other's changes (used by the notes module too; its README.md, section 6).
  // covers(a, b): a knows every change b has; join: both versions' changes; touch: changed now, by this copy
  function covers(a, b) {
    return Object.keys(b).every((k) => (a[k] || 0) >= b[k]);
  }
  function join(a, b) {
    var v = Object.assign({}, a || {});
    Object.keys(b || {}).forEach((k) => (v[k] = Math.max(v[k] || 0, +b[k] || 0)));
    return v;
  }
  function touch(n, me, now) {
    var v = join(n.v);
    v[me] = Math.max(now || Date.now(), (v[me] || 0) + 1);
    n.v = v;
  }
  // which of two different texts of one unit is the later one: 'mine', 'theirs', or 'both' (changed apart from each other: both are kept)
  function later(n, f) {
    if (n.v && f.v) {
      var a = covers(n.v, f.v);
      var b = covers(f.v, n.v);
      return a === b ? 'both' : a ? 'mine' : 'theirs';
    }
    return n.v && n.was === f.h ? 'mine' : f.v && f.was === n.h ? 'theirs' : 'both';
  }
  // the deletion g {at, v, h, w} knew the unit n {v, h, at}: only then it holds for it. By the version; a unit without one by its text (h: the text the
  // file had last, w: an earlier one or a list of them); a name with a time alone by the time. a: when the same text was written again, {copy: time}
  function knew(g, n) {
    var text = g.h === n.h || [].concat(g.w || []).includes(n.h);
    if (g.v && n.a && !covers(g.v, n.a)) return false; // the same text, written again since
    if (g.v && n.v) return covers(g.v, n.v) || (text && !covers(n.v, g.v));
    if (g.v || g.h) return text;
    var t = n.v ? Math.max.apply(null, Object.values(n.v)) : n.at;
    return t != null && t <= g.at;
  }
  // the names of deleted units {name: time} with what the deletion knew {name: {v, h, w}} -> {name: {at, v, h, w}}: wrong values and old names left out
  function names(del, seen, now) {
    var out = {};
    var from = (now || Date.now()) - KEEP;
    del = obj(del);
    seen = obj(seen);
    Object.keys(del).forEach((id) => {
      if (typeof del[id] !== 'number' || !(del[id] > from) || id === '__proto__') return;
      var s = obj(seen[id]);
      var g = (out[id] = { at: del[id] });
      if (obj(s.v) === s.v) g.v = join(s.v);
      if (typeof s.h === 'string') g.h = s.h;
      if (typeof s.w === 'string') g.w = s.w;
      else if (Array.isArray(s.w)) g.w = s.w.filter((x) => typeof x === 'string').slice(-PAST);
    });
    return out;
  }
  function joinNames(a, b) {
    if (!a || !b) return a || b;
    var l = a.at > b.at ? a : b;
    var o = l === a ? b : a;
    var g = { at: l.at };
    var h = l.h || o.h;
    var w = l.w || o.w;
    if (a.v || b.v) g.v = join(a.v, b.v);
    if (h) g.h = h;
    if (w) g.w = w;
    return g;
  }

  // merge(o) -> what becomes of one part of a document. o:
  //   mine, file    {unit: value}: on the page, in the file
  //   base          {unit: {h, s, t, v, w, a}}: the file as this copy last knew it (h, s: mark of the value, t: of its text, v: version, w: earlier texts, a: below,
  //                 got: when this browser learnt of a)
  //   versions      {unit: {v, h, a}}: the file's versions (a: when the value was written again, the same as before, {copy: time}); one whose h is not the value's hash was left behind by a writer that does not know versions
  //   deleted       {unit: {at, v, h, w}}: the file's deleted units; known: those this copy has seen already
  //   since, saved  when this copy last knew the file; when the file was written
  //   behind        the page was just opened and nothing was written on it: a text this copy replaced in the file before may be what a full browser storage kept
  //   fresh         {unit: when, or true}: written here again, or brought back (a backup, Undo), though it is what stood in the file: it counts as a change
  //   when          {unit: when}: since when it stands on the page again, for one that had been gone
  //   me, now       this copy's name in the versions, the time
  //   part          the part's own rules, each may be missing: has(u), busy(u), sound(u, value), join(u, mine, theirs), second, newer(mine, theirs),
  //                 and for values that carry a version of their own: kind(u, value) -> {v, h, was, at}, stamp(u, value, v) -> the value with version v,
  //                 text(value) -> the text that version is of
  // -> {units, versions, deleted: for the file; base: for the next time; take: {unit: value, or null for a deletion} for the page; second: {unit: value}
  //     to stand beside the page's own; clash: [{unit, mine, theirs, quiet}]; stays: units deleted elsewhere but changed here; held: units the reader is
  //     writing in now; broken: unsound units of the file; copyFile, copyPage: the file (the page) as it was has a text that will stand nowhere else}
  // Which side counts is the page core's rule for two open copies (PageCore.laid), asked with the units' hashes. What a file needs beyond it is said before
  // that, in the three hashes: a missing unit is no deletion, a deletion holds only for what it knew, a file may be older than what this copy last saw
  function merge(o) {
    const P = o.part || {};
    const full = (v) => (obj(v) === v && Object.keys(v).length ? v : null);
    const touched = (v) => {
      const n = { v: v };
      touch(n, o.me, o.now);
      return n.v;
    };
    const out = {
      units: {},
      versions: {},
      deleted: {},
      base: {},
      take: {},
      second: {},
      clash: [],
      stays: [],
      held: [],
    };
    Object.assign(out, { broken: [], copyFile: false, copyPage: false });
    const rows = {};
    const H = { mine: {}, was: {}, theirs: {} }; // the hashes laid() compares

    for (const u of unitNames(o.mine, o.file, o.base, o.deleted, o.known)) {
      let known = obj(o.known)[u];
      if (known && !(known.at > (o.now || Date.now()) - KEEP)) known = undefined; // its year is over
      const version = obj(obj(o.versions)[u]);
      let b = typeof obj(obj(o.base)[u]).h === 'string' ? o.base[u] : null;
      const M = obj(o.mine)[u];
      let F = obj(o.file)[u];
      let D = obj(o.deleted)[u];
      // a value as the rules see it: v its version or null, h the hash of its text
      const kind = (value, v) =>
        P.kind ? Object.assign({ v: null }, P.kind(u, value)) : { v: full(v), h: print(value) };
      const inFile = () => {
        const mine = version.h === print(F);
        return Object.assign({ a: P.kind || !mine ? null : full(version.a) }, kind(F, mine ? version.v : null));
      };

      // a deletion this copy knows, which a writer of an earlier version left out of the file: it holds while the file's unit is the one it knew
      if (!D && known && (F === undefined || knew(known, inFile()))) {
        D = known;
        F = undefined;
      }
      if (F !== undefined) D = undefined;
      const r = { u: u, M: M, F: F, D: D, b: b, known: known, version: version, past: (b && b.w) || [] };
      // no place for it on this page (another version of the page): it stays in the file as it is
      if (M === undefined && P.has && !P.has(u)) {
        leave(r);
        continue;
      }
      if (F !== undefined) {
        r.f = inFile();
        r.sure = !!r.f.v; // the file says itself which version this is
        if (P.sound && P.sound(u, F) === undefined) {
          out.broken.push(u);
          if (M === undefined) {
            leave(r);
            continue;
          }
          out.copyFile = true;
          F = r.F = r.f = undefined;
        } else if (P.sound) F = r.F = P.sound(u, F);
      }
      const mh = M === undefined ? undefined : id(mark(M));
      const fh = F === undefined ? undefined : id(mark(F));
      // which value this copy remembers: of an earlier version's memory the one with that short hash. When the page's and the file's both have it, nobody
      // knows which one it was: as at a first meeting, both stay
      let bh = b ? id(b) : undefined;
      if (b && !b.s) {
        const fits = [...new Set([mh, fh])].filter((x) => x && x.split(' ')[0] === b.h);
        if (fits.length === 1) bh = fits[0];
        else if (fits.length) b = r.b = bh = null;
      }
      r.bh = bh;
      if (M !== undefined) {
        r.m = kind(M, b && b.v);
        // a version says that the value was written: by the reader here, or the same one again. What merely stands in both is no writing
        r.anew = !!obj(o.fresh)[u];
        if (!P.kind && b && bh === mh) r.m.a = full(b.a);
        if (!P.kind && (r.anew || !(b && bh === mh)) && !(fh === mh && r.f.v && !r.anew)) r.m.v = touched(r.m.v);
      }
      // changed without the module: '~' stands for whoever did, its time is the file's. A text this copy has never seen is a change whatever time the file says
      if (r.f && !r.f.v && b && b.v && fh !== bh) {
        const last = b.v['~'] || 0;
        const at = Math.max(o.saved || 0, 1);
        r.f.v = join(b.v, { '~': at > last || r.past.includes(r.f.h) ? at : last + 1 });
      }

      let was = b ? bh : undefined;
      let theirs = fh;
      if (F !== undefined && b) {
        // the file went back to a state this copy has seen (a note's version is its text's: with the same one something beside the text changed)
        const old = b.v && r.f.v && covers(b.v, r.f.v) && !(P.kind && covers(r.f.v, b.v));
        const unseen = r.sure && b.v ? !covers(r.f.v, b.v) : r.past.includes(r.f.h); // a file put over this copy's own by somebody who never saw it
        const behind = o.behind && M !== undefined && fh === was && mh !== was && r.past.includes(r.m.h);
        // two copies met in the same moment and each kept its own text: one version, two texts, both in dated copies. The same one gives way everywhere
        const even = old && !P.kind && mh === was && fh > was && covers(r.f.v, b.v);
        if (behind) was = undefined;
        else if (old && !even) theirs = was;
        else if (M !== undefined && unseen && fh !== was) was = undefined;
        // the value is the one this copy knew, but it was written again there, or here: then it is no old one
        else if (M === undefined ? fh === was && b.v && r.f.a && !covers(b.v, r.f.a) : r.anew && fh !== was)
          was = undefined;
      } else if (F === undefined && M !== undefined) {
        r.again = !!D && ((known && known.at >= D.at) || r.anew); // written again here after the deletion
        r.anew = r.anew || r.again;
        r.gone = !!D && !r.again && knew(D, { v: r.m.v, h: r.m.h, a: r.m.a, at: b && bh === mh ? o.since : r.m.at });
        was = r.gone ? mh : undefined;
      }
      if (mh !== undefined) H.mine[u] = mh;
      if (was !== undefined) H.was[u] = was;
      if (theirs !== undefined) H.theirs[u] = theirs;
      Object.assign(r, { mh: mh, fh: fh });
      rows['.' + u] = r;
    }

    // as it is in the file
    function leave(r) {
      if (r.F !== undefined) {
        out.units[r.u] = r.F;
        if (full(r.version)) out.versions[r.u] = r.version;
      } else if (r.D) out.deleted[r.u] = r.D;
      if (r.b) out.base[r.u] = r.b;
    }
    // the reader is writing in it: the page and the file keep their own for now
    function held(r) {
      if (r.M === undefined || !P.busy || !P.busy(r.u)) return false;
      out.held.push(r.u);
      leave(r);
      return true;
    }
    // what the file gets for a unit, what this copy remembers of it, and what the page gets when it is not what stands there
    function put(r, value, v, earlier) {
      if (P.stamp && v) value = P.stamp(r.u, value, v);
      const m = mark(value);
      const h = m.h;
      const here = id(m);
      const k = P.kind ? P.kind(r.u, value) : { h: h };
      const t = k.h;
      const e = { h: h, s: m.s };
      if (t !== h) e.t = t;
      if (v) e.v = v;
      // the earlier texts a deletion will have known beside the last one: of a note the one before its first version
      const w = P.kind ? [k.was] : r.past.concat(earlier || []);
      const texts = [...new Set(w)].filter((x) => x && x !== t).slice(-PAST);
      if (texts.length) e.w = texts;
      out.units[r.u] = value;
      out.base[r.u] = e;
      if (v && !P.kind) {
        out.versions[r.u] = { v: v, h: h };
        // when this very value was written again after it had been there: who has not seen that cannot have deleted it
        let a = join(r.mh === here && r.m ? r.m.a : null, r.fh === here && r.f ? r.f.a : null);
        if (r.anew && r.mh === here) {
          // when the reader wrote it, not when it went into the file: another tab may have shown it and taken it away in between
          const told = obj(o.fresh)[r.u];
          const at = told > 1 ? told : obj(o.when)[r.u];
          a = join(a, {
            [o.me]: at > 1 ? Math.min(v[o.me], Math.max(at, (obj(r.b && r.b.v)[o.me] || 0) + 1)) : v[o.me],
          });
        }
        if (Object.keys(a).length) {
          out.versions[r.u].a = e.a = a;
          e.got = r.b && r.bh === here && same(obj(r.b.a), a) ? r.b.got : o.now;
        }
      }
      if (here !== r.mh) out.take[r.u] = value;
    }
    const mine = (r) => {
      const inBoth = r.f && r.f.v && (r.m.v || r.mh === r.fh); // the same value in both has the file's version, also when this copy meets it for the first time
      put(r, r.M, inBoth ? join(r.m.v, r.f.v) : r.m.v, r.f ? r.f.h : []);
    };
    const theirs = (r) => {
      if (held(r)) return;
      const both = r.m && r.m.v && r.f.v && r.b && r.bh === r.mh;
      put(r, r.F, both ? join(r.m.v, r.f.v) : r.f.v, r.m ? r.m.h : []);
    };

    // changed on both sides, or the first meeting of this copy and the file: -> 'mine', 'theirs' or 'both'
    function which(r) {
      if (r.M === undefined) return 'theirs'; // deleted here, changed there
      if (P.kind && r.m.h === r.f.h && (!P.text || P.text(r.M) === P.text(r.F)))
        return (r.f.at || 0) > (r.m.at || 0) ? 'theirs' : 'mine'; // one text, something beside it differs (a note's colour)
      if (P.kind) return later(r.m, r.f);
      if (r.b || P.join || !P.newer) return 'both';
      const w = P.newer(r.M, r.F);
      if (w === 'mine') out.copyFile = true;
      if (w === 'theirs') out.copyPage = true;
      return w;
    }
    const apart = {};
    const R = PageCore.laid(H.mine, H.was, H.theirs, (u, m, w, t) => {
      const c = which(rows['.' + u]);
      if (c === 'both') apart['.' + u] = true;
      return c === 'theirs' ? t : m;
    });

    for (const r of Object.values(rows)) {
      const u = r.u;
      const here = Object.prototype.hasOwnProperty.call(R, u) ? R[u] : undefined;
      if (apart['.' + u]) {
        // the page's text knows the other one from now on; nobody changed it, so it gets no new time
        const v = join(r.m.v, r.f.v);
        if (P.join) {
          const J = P.join(u, r.M, r.F);
          if (same(J, r.F)) theirs(r);
          else if (same(J, r.M) || !held(r)) put(r, J, touched(v), [r.f.h, r.m.h]);
          continue;
        }
        if (P.second) out.second[u] = r.F;
        else {
          out.copyFile = true;
          out.clash.push({ unit: u, mine: r.M, theirs: r.F });
        }
        put(r, r.M, v, r.f.h);
      } else if (here === undefined) {
        if (r.M !== undefined) {
          // deleted elsewhere
          if (held(r)) continue;
          out.take[u] = null;
          out.deleted[u] = r.D;
        } else if (r.b && (r.F !== undefined || !r.D)) {
          // deleted here: named with the text the file had last, not with the last letter that was left
          const g = { at: o.now, v: touched(r.b.v), h: r.b.t || r.b.h };
          if (r.past.length) g.w = r.past;
          out.deleted[u] = joinNames(r.known, g);
        } else if (r.D) out.deleted[u] = r.D;
      } else if (here !== r.mh) {
        if (r.M === undefined) {
          // new there, or changed there and deleted here: it stays, and knows from now on what was deleted here (that does not come back from a third copy)
          if (r.b) r.f.v = join(r.b.v, r.f.v);
          else if (r.known && r.f.v) r.f.v = join(r.f.v, r.known.v);
        } else if (!r.sure && r.b && !P.kind && !P.join && !(P.busy && P.busy(u))) {
          // a page of an earlier version does not say what it knew: its text counts, the page's own goes into the list of Compare…, without a notice
          out.clash.push({ unit: u, mine: r.F, theirs: r.M, quiet: true });
        }
        theirs(r);
      } else if (r.D && !r.gone) {
        if (!r.again) out.stays.push(u);
        put(r, r.M, touched(join(r.m.v, r.D.v)));
      } else mine(r);
    }
    return out;
  }

  // What one open copy of the page has seen of the file: own, and stored, what the browser's storage says, written by whichever open copy was last at the
  // file ({base, known} of one part). Another tab's memory counts here only where this page agrees with it: a unit this page never showed would else look
  // deleted here, and an older text newer than the file's. saw(unit, its entry in stored) -> true: this page has shown that value, also when it came from
  // another tab, before the reader took it away: it is deleted, though the other tab was the one that wrote it into the file
  function seen(own, stored, mine, saw) {
    const out = { base: {}, known: {} };
    unitNames(own.base, stored.base).forEach((u) => {
      const s = obj(stored.base)[u];
      const o = obj(own.base)[u];
      const M = obj(mine)[u];
      const agreed = M === undefined ? !s || (!!saw && saw(u, s)) : !!s && is(s, M);
      if (agreed ? s : o) out.base[u] = agreed ? s : o;
    });
    unitNames(own.known, stored.known).forEach((u) => {
      const k = (obj(mine)[u] === undefined && obj(stored.known)[u]) || obj(own.known)[u];
      if (k) out.known[u] = k;
    });
    return out;
  }

  // the units of the page that are not in the file yet: changed, new and deleted ones
  function waiting(mine, base, part) {
    var P = part || {};
    return unitNames(mine, base).filter((u) => {
      if (obj(mine)[u] === undefined) return !P.has || P.has(u);
      return !is(obj(base)[u], mine[u]);
    });
  }

  var version = { covers, join, touch, later, knew, names, joinNames, KEEP };
  return { merge, seen, waiting, hash, print, mark, is, alike, canon, same, unitNames, obj, version };
})();
