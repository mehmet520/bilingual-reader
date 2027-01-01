// page-former.js - PageCore.former: a record that an earlier version of a tool kept under another key, taken over once and left where it is. A page of that version lives on in the same browser, in a
// tab that is still open, as another file or as a copy that is opened again, and would stand empty without it.
//   var f = PageCore.former('readMarks', {by: 'my-tool@/a/page.html', page: true});   null: there is none, or this state of it was taken before
//   f.text   what stands there; f.was: with whole, what stood there when it was taken last
//   gone: true   a record that was taken and is gone or empty now is told too, with text '': for a key that both versions go on using
//   f.took()   this state is taken: call it when the new record has been kept (a full storage: not called, so it is read again at the next opening)
// by: whose it becomes, a tool's key or, for a record of one page, the tool's key with the page. whole: keep the text itself instead of its hash, for a list that goes on growing (was).
// page: true, or a function of the text that says whether the record is this page's: Clear This File's Browser Data… then removes it too, else it came back. store: as for PageCore.record
(function (PC) {
  'use strict';
  if (PC.former) return; // a second copy of the core on the page
  const local = {
    get: (k) => localStorage.getItem(k),
    set: (k, v) => localStorage.setItem(k, v),
    remove: (k) => localStorage.removeItem(k),
  };
  const named = new Set();
  function hash(t) {
    let h = 2166136261;
    for (let i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 16777619) >>> 0;
    return h.toString(36) + '-' + t.length;
  }
  PC.former = function (key, o) {
    const S = o.store || local;
    const mark = 'taken:' + o.by + ':' + key;
    const get = (k) => {
      try {
        return S.get(k) || null;
      } catch (e) {
        return null;
      }
    };
    if (o.page && !named.has(mark)) {
      named.add(mark);
      PC.pageKeys.add(() => {
        const t = get(key);
        return t !== null && (o.page === true || o.page(t)) ? [key, mark] : get(mark) !== null ? mark : null;
      });
    }
    const text = get(key);
    const was = get(mark);
    const now = text === null || o.whole ? text : hash(text);
    if (was === now || (text === null && !o.gone)) return null;
    return {
      text: text || '',
      was: o.whole ? was : null,
      took() {
        try {
          if (now === null && S.remove) S.remove(mark);
          else S.set(mark, now || '');
        } catch (e) {}
      },
    };
  };
})(PageCore);
