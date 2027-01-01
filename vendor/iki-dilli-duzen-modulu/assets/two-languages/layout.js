// layout.js - one text laid out: what is moved, and back

function pick(g, first, not) {
  return [first].concat(cfg.fallback || [], languages).filter(function (x) {
    return x && x !== not && g.parts[x];
  })[0];
}
function mark(g, el, cls) {
  if (cls) el.classList.add(cls);
  g.marked.push(el);
}
// everything back to where the page has it
function reset(g) {
  for (var i = g.moved.length - 1; i >= 0; i--) {
    var m = g.moved[i];
    if (m[1].parentNode) m[1].replaceWith(m[0]);
  }
  g.marked.forEach(function (el) {
    el.classList.remove.apply(el.classList, CLASSES);
    VARS.forEach(function (v) {
      el.style.removeProperty(v);
    });
    ROWS.delete(el);
    bare(el, 'style');
    bare(el, 'class');
    el.removeAttribute('data-tl-label');
    ['lang', 'dir'].forEach(function (k) {
      if (el.hasAttribute('data-tl-' + k)) {
        el.removeAttribute(k);
        el.removeAttribute('data-tl-' + k);
      }
    });
  });
  g.moved = [];
  g.marked = [];
  if (g.box) g.box.replaceWith.apply(g.box, slice(g.box.childNodes));
  g.box = null;
}
// el goes to another place (to: 'after', 'append' or 'prepend' of the element at); a comment keeps the old one
function move(g, el, to, at, cls, lang) {
  var hold = document.createComment('tl');
  el.replaceWith(hold);
  g.moved.push([el, hold]);
  at[to](el);
  mark(g, el, cls);
  if (!el.hasAttribute('lang')) {
    el.lang = lang;
    el.setAttribute('data-tl-lang', '');
  }
  var dir = RTL.test(el.lang) ? 'rtl' : 'ltr';
  if (!el.hasAttribute('dir') && getDir(el.parentElement) !== dir) {
    el.dir = dir;
    el.setAttribute('data-tl-dir', '');
  }
}

// one text: first what is read from the page (plan), then what is written (apply), so that a long page is laid out once
function plan(g) {
  g.main = pick(g, state.main);
  g.second = (state.second && pick(g, state.second, g.main)) || '';
  var v = g.parts[g.main];
  g.inline = !!g.second && inlinePart(v);
  g.how = !g.second ? '' : shown;
  // rows, list items and words cannot stand in two columns of their own
  if (g.how === 'side' && g.sib && (g.inline || /^(?:LI|TR|TD|TH|DT|DD)$/.test(v.tagName))) g.how = 'paragraph';
  g.grid = g.how === 'side' ? gridOf(g) : null;
}
function apply(g) {
  var a = g.parts[g.main],
    b = g.second && g.parts[g.second],
    pairs = pairsOf(g, g.main, g.second);
  g.langs.forEach(function (l) {
    g.parts[l].dataset.tl = l === g.main ? 'main' : l === g.second && g.how === 'side' ? 'second' : 'off';
  });
  if (g.how === 'side') sideBySide(g, a, b);
  else if (g.how && g.inline) {
    move(g, b, 'after', a, 'tl-in', g.second);
    b.dataset.tl = 'second';
  } else if (g.how) {
    pairs.forEach(function (p, i) {
      under(g, p, pairs[i - 1], a);
    });
    // the first line of the second language says which language it is
    if (g.moved.length && cfg.label !== false)
      g.moved
        .map(function (m) {
          return m[0];
        })
        .sort(inOrder)[0]
        .setAttribute('data-tl-label', g.second.slice(0, 2).toUpperCase());
  }
  number(g, pairs);
}
// the second language's paragraph under the first's, or its sentences under the sentences
function under(g, p, before, box) {
  var A = p.a,
    B = p.b;
  p.at = A.length ? A[A.length - 1].el : before ? before.at : null;
  if (!B.length) return;
  if (A.length === 1 && B.length === 1) {
    var x = A[0].el,
      y = B[0].el;
    if (ONCE.test(x.tagName) && x.tagName === y.tagName && same(x, y)) return;
    if (x.tagName === 'TABLE' && y.tagName === 'TABLE' && x.rows.length === y.rows.length) {
      var rows = B[0].rows;
      return A[0].rows.forEach(function (r, i) {
        if (same(r, rows[i])) return;
        move(g, rows[i], 'after', r, 'tl-under', B[0].lang);
        ROWS.set(rows[i], B[0]);
      });
    }
  }
  var S = g.how === 'sentence' && A.length ? sentenceElements(p) : [];
  if (S.length) {
    A.forEach(function (u) {
      mark(g, u.el, 'tl-sent');
    });
    var at = null;
    S.forEach(function (s) {
      if (s[0].length) at = s[0][s[0].length - 1];
      s[1].forEach(function (e) {
        move(g, e, 'after', at, 'tl-sub', SPAN.get(e).u.lang);
        at = e;
      });
    });
    return;
  }
  // after the last paragraph it belongs to; one without a counterpart after the one before it
  B.forEach(function (u) {
    var inside = p.at && p.at.tagName === 'LI' && u.el.tagName !== 'LI';
    move(g, u.el, !p.at ? 'prepend' : inside ? 'append' : 'after', p.at || box, 'tl-under', u.lang);
    if (!inside) p.at = u.el;
    if (u.el === g.parts[g.second]) u.el.dataset.tl = 'second';
  });
}
function same(x, y) {
  var key = function (e) {
    return e.tagName === 'IMG' ? e.src : flat(e.textContent) + slice(e.querySelectorAll('img')).map(key);
  };
  return key(x) === key(y);
}
// what belongs together has the same number: data-g on the sentences, and the host's onPair (a palette gives a pair its colour)
function number(g, pairs) {
  var want = wantSentences || g.how === 'sentence';
  [g.main, g.second].forEach(function (l) {
    (g.units[l] || []).forEach(function (u) {
      (u.spans || []).forEach(function (e) {
        delete e.dataset.g;
      });
    });
  });
  pairs.forEach(function (p) {
    var all = p.a.concat(p.b),
      n = /^\d+$/.test(all[0].key) ? +all[0].key : p.n,
      S = [];
    if (want && g.second) S = sentenceElements(p);
    else if (want)
      p.a.forEach(function (u) {
        wrap(u).forEach(function (e) {
          S.push([[e], []]);
        });
      });
    // a paragraph whose sentences have no counterparts is cut too: the page acts on its sentences (reading aloud)
    if (wantSentences) all.forEach(cut);
    S.forEach(function (s, i) {
      var both = s[0].concat(s[1]);
      both.forEach(function (e) {
        e.dataset.g = i;
      });
      if (cfg.onPair) cfg.onPair(both, n + i, 'sentence');
    });
    if (S.length)
      all.forEach(function (u) {
        mark(g, u.el, 'tl-split');
      });
    if (cfg.onPair) cfg.onPair(all.map(elOf), n, 'paragraph', S.length > 0);
  });
}
function cut(u) {
  wrap(u);
}
