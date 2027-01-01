// word-box.js - Add to Word Cards in the word box and in the lists of Words and Terms

// The item of the word opened in the box: the occurrence the reader opened, not the first word with the same letters. The word
// meanings module gives what the box shows (cur.info: the word, its language, its sentence and the sentence's translation from
// the opened place; cur.entry; cur.key, the word's segment); a host gives pick() only for what the box does not show
wc.pickOpened = function (WM, cur) {
  if (!cur || !cur.word) return null;
  var i = cur.info || {},
    e = cur.entry || null,
    lang = String(i.wordLang || '').slice(0, 2);
  var row = e && cur.key && WM && WM.rowItem ? WM.rowItem({ k: cur.key, e: e }) : null; // the segment's language and sentence, when the box has none
  var it = { w: cur.word, lang: lang || (row ? row.lang : ''), s: clean(i.sentence) || (row ? row.s : '') };
  if (i.translation) {
    it.t = clean(i.translation);
    if (i.translationLang) it.tl = String(i.translationLang).slice(0, 2);
  }
  if (e) {
    if (e.l) it.l = e.l;
    if (e.k === 'term') it.k = 'term';
    if (e.x) it.x = clean(e.x);
    var m = WM && WM.meaningText ? WM.meaningText(e, it.lang) : '';
    if (m) it.m = clean(m);
  } else if (i.plain) {
    var pm = Array.isArray(i.plain)
      ? i.plain
          .map(function (p) {
            return clean(p[0]);
          })
          .filter(Boolean)
          .join(' · ')
      : clean(i.plain);
    if (pm) it.m = pm;
  }
  return it;
};
// The word box's Add to Word Cards through the word meanings module's hook: pick() gives the item of the word in the box
// (the host knows its sentence and translation), after(item, added) tells the reader
wc.attach = function (WM, o) {
  o = o || {};
  if (!WM || !WM.addAction) return wc;
  var pick = function (cur) {
    return o.pick ? o.pick(cur) : wc.pickOpened(WM, cur);
  };
  // the box closes after the button (as Add Meaning), the notice says what happened
  var after =
    o.after ||
    function (it, ok) {
      if (WM.close) WM.close();
      tell(ok ? T('Added to Word Cards: {w}', { w: it.w }) : T('Already in Word Cards: {w}', { w: it.w }));
    };
  var afterMany =
    o.afterMany ||
    (o.after
      ? null
      : function (added, already) {
          tell(
            T('Added to Word Cards: {n}', { n: added.length }) +
              (already.length ? ' · ' + T('{n} already in Word Cards', { n: already.length }) : '')
          );
        });
  // the labels in the page's language: translated here and again when the display language changes (the word meanings module keeps
  // the objects and reads their labels when it draws)
  var one = {
    id: o.id || 'wadd',
    label: T('Add to Word Cards'),
    title: T('Adds this word with its sentence to Word Cards'),
    onClick: function (cur) {
      var it = pick(cur);
      if (!it) return;
      var ok = wc.add(it);
      after(it, ok);
    },
    // only for a word with a meaning (a card needs one; a word without gets the word meanings module's Add Meaning)
    when: function (cur) {
      return WM.hasMeaning ? WM.hasMeaning(cur) : true;
    },
    // a word already picked: the button says so and is off (as Add Meaning → Meaning Requested)
    state: function (cur) {
      var it = cur && cur.word ? pick(cur) : null;
      return it && wc.has(it.w, it.lang) ? { disabled: true, label: T('In Word Cards') } : null;
    },
  };
  WM.addAction(one);
  // the selected rows of Words and Terms at once (ui-template 10.5 "Seçilebilir liste"): "Add 12 to Word Cards" at the list's top;
  // pickRow(row) gives the item of a list row (default: the word meanings module's rowItem), afterMany(added, already) tells the reader
  var many = {
    id: (o.id || 'wadd') + '-many',
    kinds: ['word', 'term'],
    empty: T('Add Selected to Word Cards'),
    label: T('Add {n} to Word Cards'),
    title: T('Adds the chosen words with their sentences to Word Cards; one already there is skipped'),
    item: function (row) {
      return o.pickRow ? o.pickRow(row) : WM.rowItem(row);
    },
    run: function (items) {
      var added = [],
        already = [];
      items.forEach(function (it) {
        if (!it || !it.w) return;
        (wc.add(it) ? added : already).push(it);
      });
      if (afterMany) afterMany(added, already);
      else
        added.forEach(function (it) {
          after(it, true);
        });
    },
  };
  if (WM.addListAction) WM.addListAction(many);
  // o.rowButton: + at the right of each row of Words and Terms too: this one word (ui-template §10.5)
  var row = {
    id: (o.id || 'wadd') + '-row',
    kinds: ['word', 'term'],
    text: '+',
    label: T('Add to Word Cards'),
    title: T('Adds this word with its sentence to Word Cards'),
    item: many.item,
    run: function (it) {
      if (it && it.w) after(it, wc.add(it));
    },
  };
  if (o.rowButton && WM.addRowAction) WM.addRowAction(row);
  if (PC && PC.onLang && !cfg.t)
    PC.onLang(function () {
      row.label = T('Add to Word Cards');
      row.title = T('Adds this word with its sentence to Word Cards');
      one.label = T('Add to Word Cards');
      one.title = T('Adds this word with its sentence to Word Cards');
      many.empty = T('Add Selected to Word Cards');
      many.label = T('Add {n} to Word Cards');
      many.title = T('Adds the chosen words with their sentences to Word Cards; one already there is skipped');
      var b = document.getElementById(one.id);
      if (b) {
        b.textContent = one.label;
        b.title = one.title;
      }
    });
  return wc;
};
