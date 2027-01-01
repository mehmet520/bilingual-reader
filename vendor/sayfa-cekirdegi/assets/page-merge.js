// page-merge.js - a kept value changed in two open copies of a page (sayfa-cekirdegi skill): the two are laid together member by member, so that
// what was changed or removed on either side stays so. PageCore.record calls a module's merge(theirs, was) before every write; such a merge
// needs:
//   PageCore.laid(mine, was, theirs, both)        -> three records {key: value} laid together
//   PageCore.laid.list(mine, was, theirs, o)      -> the same for a list of {id, …}, in its order (o.id: the name of the id, o.both)
//   PageCore.laid.set(mine, was, theirs)          -> for a list of plain texts (read marks)
//   PageCore.laid.alike(a, b)                     -> whether two JSON values are the same, whatever the order of their keys
//   PageCore.mendList(ok), PageCore.mendRec(ok)   -> record's mend: the members ok(x) refuses are taken out
//   PageCore.kept(key, o)                         -> PageCore.record with the notices every module needs: a full storage, a damaged value
// was: the value as this copy last read or wrote it. API: the skill's README.md
(function () {
  'use strict';
  const PC = window.PageCore;
  if (PC.laid) return; // a second copy of the core on the page

  function alike(a, b) {
    if (a === b) return true;
    if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
    if (Array.isArray(a) !== Array.isArray(b) || (Array.isArray(a) && a.length !== b.length)) return false;
    // a member that is undefined is none (JSON leaves it out)
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) if (!alike(a[k], b[k])) return false;
    return true;
  }

  // Changed here since was: mine stays (a removal too), else theirs. both(key, mine, was, theirs): changed on both sides and not alike; what it
  // returns is taken, without it (or undefined) mine. An absent member is undefined
  function laid(mine, was, theirs, both) {
    const own = (o, k) => (o && Object.prototype.hasOwnProperty.call(o, k) ? o[k] : undefined);
    const out = {};
    for (const k of new Set([theirs, was, mine].flatMap((o) => Object.keys(o || {})))) {
      const m = own(mine, k);
      const w = own(was, k);
      const t = own(theirs, k);
      let v = alike(m, w) ? t : m;
      if (both && !alike(m, w) && !alike(t, w) && !alike(m, t)) {
        const b = both(k, m, w, t);
        if (b !== undefined) v = b;
      }
      // not out[k] = v: "__proto__" in a damaged storage is a member like any other
      if (v !== undefined)
        Object.defineProperty(out, k, { value: v, enumerable: true, writable: true, configurable: true });
    }
    return out;
  }

  // The order is theirs, unless only this copy changed it; a member the other order does not have stands behind the one it stood behind
  laid.list = function (mine, was, theirs, o) {
    const id = (o && o.id) || 'id';
    const ids = (a) => (a || []).map((x) => String(x[id]));
    const by = (a) => Object.fromEntries((a || []).map((x) => [String(x[id]), x]));
    const R = laid(by(mine), by(was), by(theirs), o && o.both);
    const M = ids(mine);
    const W = ids(was);
    const T = ids(theirs);
    const common = (a) => a.filter((k) => M.includes(k) && W.includes(k) && T.includes(k));
    const movedHere = !alike(common(M), common(W)) && alike(common(T), common(W));
    const first = movedHere ? M : T;
    const second = movedHere ? T : M;
    const has = (k) => Object.prototype.hasOwnProperty.call(R, k);
    const order = [...new Set(first)].filter(has);
    second.forEach((k, i) => {
      if (!has(k) || order.includes(k)) return;
      let at = -1;
      for (let p = i - 1; p >= 0 && at < 0; p--) at = order.indexOf(second[p]);
      order.splice(at + 1, 0, k);
    });
    return order.map((k) => R[k]);
  };

  laid.set = function (mine, was, theirs) {
    const by = (a) => Object.fromEntries((a || []).map((k) => [k, 1]));
    const R = laid(by(mine), by(was), by(theirs));
    return [...new Set([...(theirs || []), ...(mine || [])])].filter((k) => R[k] === 1);
  };
  laid.alike = alike;

  const mendList = (ok) => (v, lost) => v.filter((x) => ok(x) || (lost(), false));
  const mendRec = (ok) => (v, lost) => {
    for (const k of Object.keys(v)) {
      if (ok(v[k], k)) continue;
      delete v[k];
      lost();
    }
    return v;
  };

  // kept(key, o) -> {load(), save(quiet), keys(), key}: PageCore.record (all its options in o) that says itself what the reader has to know.
  // o.what() is the name of what is kept ("text corrections"); o.copy: {label, run}: a button that saves it another way. save(true): the
  // page's own writing at its opening, which says nothing when it fails. Several damaged values are named in one notice
  const told = {}; // key -> the notice that stands
  const damaged = new Set();
  function kept(key, o) {
    const T = (s, v) => PC.T(PC.TEXT, s, v);
    const name = () => (typeof o.what === 'function' ? o.what() : o.what || key);
    function notKept() {
      if (told[key] && told[key].el.isConnected) return;
      told[key] = PC.notify(
        T(
          'Not kept in this browser (its storage is full or blocked): {what}. The change stays until this page is closed.',
          {
            what: name(),
          }
        ),
        { stay: true, action: o.copy && { label: o.copy.label, run: o.copy.run } }
      );
    }
    function sayDamaged() {
      if (!damaged.size) return;
      const what = [...new Set([...damaged].map((f) => f()))].join(', ');
      damaged.clear();
      PC.notify(T('Some of what this browser had kept could not be read; it was kept aside: {what}.', { what: what }), {
        stay: true,
      });
    }
    const rec = PC.record(
      key,
      Object.assign({}, o, {
        unreadable: (v) => {
          damaged.add(name);
          if (o.unreadable) o.unreadable(v);
          setTimeout(sayDamaged, 0);
        },
      })
    );
    return {
      key: rec.key,
      keys: rec.keys,
      load: rec.load,
      save: (quiet) => {
        const ok = rec.save();
        if (!ok && !quiet) notKept();
        if (ok && told[key]) {
          told[key].close('saved'); // kept after all
          delete told[key];
        }
        return ok;
      },
    };
  }

  Object.assign(PC, { laid: laid, mendList: mendList, mendRec: mendRec, kept: kept });
})();
