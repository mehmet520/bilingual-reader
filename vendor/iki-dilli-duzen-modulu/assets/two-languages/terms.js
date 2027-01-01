// terms.js - a term's other language in brackets

function inlineTerms(o) {
  if (typeof o === 'string') o = { select: o };
  var front = o.front || '.t',
    bracket = o.bracket || '.g';
  // the term of the interface language stands first (first: 'text': always the text's; on paper too). The two elements change places, each with its
  // text, language and marks; only the class of the front one stays in front
  function order(print) {
    if (!o.select) return;
    document.querySelectorAll(o.select).forEach(function (tp) {
      var t = tp.querySelector(':scope > ' + front),
        b = tp.querySelector(':scope > ' + bracket + ' > [lang]');
      if (!t || !b) return;
      if (!tp.dataset.tlFront) tp.dataset.tlFront = t.lang;
      var want = mt.lang(),
        w = !print && o.first !== 'text' && (t.lang === want || b.lang === want) ? want : tp.dataset.tlFront;
      if (t.lang === w || b.lang !== w) return;
      var hold = document.createComment(''),
        c = t.className;
      t.replaceWith(hold);
      b.replaceWith(t);
      hold.replaceWith(b);
      t.className = b.className;
      b.className = c;
    });
  }
  function dress() {
    document.querySelectorAll((o.select ? o.select + ' > ' : '') + bracket).forEach(function (b) {
      b.classList.add('tl-br');
    });
    order(printing);
  }
  dress();
  return {
    order: order,
    dress: dress,
    any: function () {
      return !!document.querySelector('.tl-br');
    },
  };
}
function setTerms(on, quiet) {
  if (!!on === (html.dataset.tlTerms !== 'off')) return;
  change(
    function () {
      if (on) delete html.dataset.tlTerms;
      else html.dataset.tlTerms = 'off';
    },
    { flash: false }
  );
  if (quiet) return;
  if (SP) {
    self = true;
    SP.set(ROW.terms, !!on);
    self = false;
  } else keep({ terms: !!on });
  if (cfg.notices !== false) PC.notify(mt(on ? 'Terms in the other language: on' : 'Terms in the other language: off'));
}
