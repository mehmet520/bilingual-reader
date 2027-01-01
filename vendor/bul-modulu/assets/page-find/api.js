// api.js - what the host may ask for (README.md)

var api = {
  open: doOpen,
  close: close,
  isOpen: function () {
    return open;
  },
  search: function (q) {
    doOpen();
    input.value = q;
    run(String(q).trim());
    return api;
  },
  next: function () {
    go(1);
    return api;
  },
  prev: function () {
    go(-1);
    return api;
  },
  count: function (id) {
    return counts[id] || 0;
  },
  counts: function () {
    return counts;
  },
  hits: function () {
    return hits.length;
  },
  current: function () {
    return hi;
  },
  query: function () {
    return lastQ;
  },
  currentRange: function () {
    return hi >= 0 ? rangeOf(hits[hi]) : null;
  },
  invalidate: invalidate,
  relabel: relabel,
  lang: lang,
  text: mt,
  lastMs: 0,
  highlightApi: HL,
};
