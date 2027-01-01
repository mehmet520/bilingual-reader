// copy.js - the words as text for an AI chat; what a notice says

// the picked items with the request for their cards, for any AI chat: it says by itself what is wanted. The form is the one the Kelime Kartı app and `word_cards add` read
// (the labels and kinds of scripts/word_cards/cards.py), so that the answer can be used
wc.copyText = function (title) {
  var page = title || document.title,
    langs = onlyOnce('lang'),
    into = onlyOnce('tl'), // the reader's language: that of the translations, else the display language
    line = function (label, text) {
      return '- **' + label + ':** ' + text;
    },
    ask = function (s) {
      return '<' + T(s) + '>';
    };
  return [
    T('Please write a flash card for each word in the list at the end of this message.'),
    T(
      'I save your answer as a file whose name ends in .md and open it in the app Kelime Kartı (https://mehmet520.github.io/kelime-karti/). So answer only with the cards, in one code block, in exactly this form:'
    ),
    '',
    '```markdown',
    '# ' + (langs.length ? langName(langs[0]) + ' — ' : '') + page,
    '',
    '### ' + ask('the word in its dictionary form, a noun with its article'),
    line('Anlam', ask('its meaning in this sentence, short')),
    line('Cümle içinde kullanımı', '*' + ask('the sentence from the list') + '*'),
    '  *' + ask('the translation of that sentence') + '*',
    line('Kısa açıklama', ask('a short note: plural, style, typical use')),
    line('Eş anlamlı', ask('synonyms, separated by ;')),
    line('Zıt anlamlı', ask('opposites, separated by ;')),
    line('Çeldirici Anlam', ask('three wrong meanings that are easy to confuse, separated by ;')),
    line('Çeldirici Kelime', ask('three other words of the same language that are easy to confuse, separated by ;')),
    line(
      'Test',
      ask(
        'kind | question | right answer | wrong answers, separated by ; | why the one is right and the others are wrong'
      ).replace(/ \| /g, '> | <')
    ),
    '```',
    '',
    T(
      'Replace everything in angle brackets, the brackets too. Write meanings, translations, notes, questions and explanations in this language: {m}. Keep the labels in bold as they are; the app knows them by these Turkish names.',
      { m: langName(into.length === 1 ? into[0] : shown()) }
    ),
    T(
      'Write two to five lines “Test” for each card, of at least two kinds, and at least one with wrong answers to choose from. Where the answer is to be typed, leave the part for the wrong answers empty. Leave out the lines “Eş anlamlı” and “Zıt anlamlı” where there is nothing to write.'
    ),
    T(
      'The kinds of test, written exactly like this: Eş anlamlı (synonym), Zıt anlamlı (opposite), Boşluk (a gap in a full sentence, at most one for each card), Artikel (article), Çoğul (plural), Edat / kalıp (the preposition that belongs to it), Karışan kelimeler (words that are often confused); for a technical term also Tanım (what it means) and Karşılık (its name in another language).'
    ),
  ]
    .concat(
      langs.length > 1
        ? T(
            'The words are of different languages: write a code block for each language, because the app reads one language in a file.'
          )
        : [],
      '',
      T('The words, from the page “{t}”:', { t: page }),
      items.map(function (c) {
        var is = [c.lang ? langName(c.lang) : '', c.k === 'term' ? T('technical term') : ''].filter(Boolean).join(', ');
        return '- ' + (c.l || c.w) + (is ? ' (' + is + ')' : '') + (c.s ? ' — ' + c.s : '') + (c.t ? ' — ' + c.t : '');
      }),
      '',
      T('(For an agent with the skills kelime-karti-modulu and dil-koclugu: python3 -m word_cards add)')
    )
    .join('\n');
};
// what the items have in this field, each once
function onlyOnce(f) {
  return items
    .map(function (c) {
      return c[f];
    })
    .filter(function (x, i, all) {
      return x && all.indexOf(x) === i;
    });
}
function shown() {
  return PC && PC.lang ? PC.lang() : 'en';
}
function langName(l) {
  try {
    return new Intl.DisplayNames([shown()], { type: 'language' }).of(l) || l;
  } catch (e) {
    return l;
  }
}
// without the host's after / afterMany the page core's notice says what happened
var tell = function (t) {
  if (PC && PC.notify) PC.notify(t);
};
