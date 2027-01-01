// document.js - the words as a part of the page's document in a folder and of its backup

// WC.part() -> the picked words as the part "words" of the page's document in a folder and of its backup (klasordeki-belge-modulu, doc.part): one unit a word
// and its language, its value the item
wc.part = function () {
  var sound = function (u, v) {
    var x = v && typeof v === 'object' && !Array.isArray(v) ? mend([Object.assign({}, v)], function () {})[0] : null;
    return x && idOf(x) === u ? x : undefined;
  };
  var to = function (l) {
    return function (s, o) {
      return cfg.t || !PC ? T(s, o) : PC.T(TEXT, s, o, l || PC.lang());
    };
  };
  return {
    id: 'words',
    title: function (l) {
      return to(l)('Word Cards');
    },
    named: function (n, l) {
      return to(l)(n === 1 ? '1 word picked for Word Cards' : '{n} words picked for Word Cards', { n: n });
    },
    units: function () {
      var out = {};
      items.forEach(function (x) {
        out[idOf(x)] = Object.assign({}, x);
      });
      return out;
    },
    sound: sound,
    // the word picked in two places: this page's sentence, with what only the other item has
    join: function (u, mine, theirs) {
      return Object.assign({}, theirs, mine);
    },
    label: function (u) {
      var x = items.find(function (a) {
        return idOf(a) === u;
      });
      return x ? x.w : u.split('|')[0];
    },
    show: function (x) {
      return x ? x.w + (x.s ? ': ' + x.s : '') : '';
    },
    md: function () {
      return items
        .map(function (x) {
          return '- ' + x.w + (x.lang ? ' (' + x.lang + ')' : '') + (x.s ? ': ' + x.s : '');
        })
        .join('\n');
    },
    apply: function (changes) {
      Object.keys(changes).forEach(function (u) {
        var i = items.findIndex(function (a) {
            return idOf(a) === u;
          }),
          x = changes[u] === null ? null : sound(u, changes[u]);
        if (x === undefined) return;
        if (x === null) {
          if (i >= 0) items.splice(i, 1);
        } else if (i >= 0) items[i] = x;
        else items.push(x);
      });
      rec.save();
      changed(false);
    },
  };
};
