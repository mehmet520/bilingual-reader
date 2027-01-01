// range-parts.js - what a part has to do with the range

function here(E, r) {
  return r.slice(1).some(function (e) {
    return within(E, e);
  });
} // a row of a part: [row, place, further places …]
function within(E, e) {
  return (
    !!e &&
    E.some(function (x) {
      return x.contains(e);
    })
  );
}
var words = {};
TEXT.forEach(function (r) {
  words[r[0]] = 1;
});
function lt(x) {
  return typeof x === 'string' && words[x] ? mt(x) : ht(x);
} // the module's own names: This Section, Whole Page, This Text, All Texts
// a section that is nothing but these elements: beside them only headings, introducing paragraphs and what never prints
function only(sec, els) {
  return (
    els.indexOf(sec) >= 0 ||
    (els.some(function (e) {
      return sec.contains(e);
    }) &&
      Array.prototype.every.call(sec.children, function (c) {
        return (
          /^(H[1-6]|P|SCRIPT|STYLE|TEMPLATE)$/.test(c.tagName) ||
          c.matches('.noprint, .pager, [data-rv]') || // [data-rv]: the reading module's rows at a section's end
          els.some(function (e) {
            return c.contains(e) || e.contains(c);
          })
        );
      }))
  );
}
// the part is the range itself (the reader stands in the section AI Answers): it prints whole, whatever its checkbox says
function isRange(E, els) {
  return (
    !!els.length &&
    E.some(function (x) {
      return only(x, els);
    })
  );
}
// the range is a piece of the part (one sub-section of Solutions): that piece prints, whatever the checkbox says, the rest of the part goes
function isPiece(E, els) {
  return E.some(function (x) {
    return els.some(function (e) {
      return e !== x && e.contains(x);
    });
  });
}
