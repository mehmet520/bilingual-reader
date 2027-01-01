// page-take-over.js - PageCore.takeOver: what this browser keeps for another page, copied to this one at its first opening. A file that is made again gets a name of its own beside
// the old one, and every key has the page's path in it: the new file would stand empty. Called before the modules are made, which then find the keys as their own, as if the new
// file stood in the old one's place. The other page's keys stay as they are.
//   PageCore.takeOver({page, from, write, leave, change}) -> {page: its name, keys: [the keys written]}, {full: true} (no room: nothing is taken), or null (nothing to take, or this page
//   has something of its own already)
// page: this page's name in the keys, or a list of the forms it has. from(name): asked for every page this browser keeps something for, by its name ("/a/x.html", decoded, NFC):
// a number when this one goes on with it, the smallest first; else null. write(before, name): this page's name for a key where the other one's stands behind `before` ("f:", "study@";
// default: page). leave: keys that are not taken (a pattern), such as a running timer. change(key, text) -> the text for this page (default: as it is)
//   PageCore.pageHash(name) -> a short number of a page's name: a file can tell which one it was made from without having its path inside
(function (PC) {
  'use strict';
  if (PC.takeOver) return; // a second copy of the core on the page
  // "study@/a/x.html.notes", "f:/a/x.html:pos", "taken:study@/a/x.html:f:/a/x.html:pos", "study@/reader.html?f=x.html.notes", "ai:http://localhost/x.html"
  const NAME = /([@:](?:https?:\/\/[^/]+)?)(\/[^]*?\.html?(?:\?f=[^]*?\.html?)?)(?=[.:]|$)/gi;
  const COPY = /\.unreadable\d?$/;
  const list = () => {
    const out = [];
    try {
      for (let i = 0; i < localStorage.length; i++) out.push(localStorage.key(i));
    } catch (e) {
      // no storage: nothing is kept
    }
    return out;
  };
  const get = (k) => {
    try {
      return localStorage.getItem(k);
    } catch (e) {
      return null;
    }
  };
  function put(k, t) {
    try {
      localStorage.setItem(k, t);
    } catch (e) {
      // full: read back below
    }
    return get(k) === t;
  }

  PC.pageHash = (name) => {
    let h = 2166136261;
    const t = PC.safeDecode(name);
    for (let i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 16777619) >>> 0;
    return h.toString(36);
  };

  PC.takeOver = function (o) {
    const own = [].concat(o.page || PC.pagePath());
    const mine = own.map(PC.safeDecode);
    const pages = new Map(); // name -> the keys it stands in
    for (const k of list())
      for (const m of k.matchAll(NAME)) {
        const name = PC.safeDecode(m[2]);
        if (!pages.has(name)) pages.set(name, new Set());
        pages.get(name).add(k);
      }
    if (mine.some((n) => pages.has(n))) return null;
    const ranks = [...pages.keys()].map((n) => [n, o.from(n)]).filter((x) => typeof x[1] === 'number');
    const best = Math.min(...ranks.map((x) => x[1]));
    const names = ranks.filter((x) => x[1] === best).map((x) => x[0]);
    const done = [];
    for (const name of names) {
      // a key with the name in its form of today comes before the same one in an older form
      const keys = [...pages.get(name)].sort((a, b) => a.includes('%') - b.includes('%') || (a < b ? -1 : 1));
      for (const k of keys) {
        if (COPY.test(k) || (o.leave && o.leave.test(k))) continue;
        const to = k.replace(NAME, (all, sign, raw, i) =>
          PC.safeDecode(raw) === name ? sign + (o.write ? o.write(k.slice(0, i) + sign, name) : own[0]) : all
        );
        if (to === k || get(to) !== null) continue;
        const t = get(k);
        if (put(to, o.change ? o.change(k, t) : t)) {
          done.push(to);
          continue;
        }
        for (const x of done.concat(to)) localStorage.removeItem(x);
        return { full: true };
      }
    }
    return done.length ? { page: names[0], keys: done } : null;
  };
})(PageCore);
