// about.js - what the module says about itself

// The ⓘ topics of the Words tab (ui-template.md 10.8): [name, text] in the order of the rows; the host's ⓘ box shows them
// (Bilingual Reader: the ⓘ in the Settings title bar), or wm.infoHTML() for a host that has none
wm.info = function () {
  var t = [
    [
      'Show meaning',
      T(
        '[[Hover]]: rest the pointer on a marked word (dotted underline; bold where it stands first in a section); [[Hover with ⌥]]: only while Option is held; [[Double-Click]]: only on a double-click. On a phone: double-tap.'
      ),
    ],
    [
      'Word box position',
      T('[[Auto]]: under or above the whole sentence, so the sentence stays readable.') +
        ' ' +
        T(
          "[[Right of the Word]]: in the free space right of the text (of its column when two languages stand side by side), at the word's line; without that space as Auto."
        ),
    ],
    [
      'Show meanings of selected words in the text',
      T('Switched off, a kind is neither marked nor listed; the file keeps it.'),
    ],
    [
      'Words per 1000 words',
      T(
        'Takes more or fewer words from the ones the file prepared, at once; more than those needs the file made again.'
      ),
    ],
  ];
  if (wm.textLangs().length > 1)
    t.push(['Show meanings for texts in', T('The text languages whose words are marked and listed.')]);
  t.push([
    'Explanation language',
    T(
      "The language of the meanings, of a term's equivalent and of the example's translation; chosen when the file is made."
    ),
  ]);
  // the scope sentence only on request (infoScope): a host whose ⓘ box starts with its own scope sentence leaves it off
  return {
    title: 'Words',
    topics: t,
    note: cfg.infoScope ? T('Settings on this tab apply to every page opened in this browser.') : '',
  };
};
wm.infoHTML = function () {
  var i = wm.info(),
    b = function (s) {
      return esc(s).replace(/\[\[(.+?)\]\]/g, function (m, x) {
        return '<b>' + x + '</b>';
      });
    };
  return (
    (i.note ? '<p>' + esc(i.note) + '</p>' : '') +
    i.topics
      .map(function (x) {
        return '<p><b>' + esc(T(x[0])) + '</b> — ' + b(x[1]) + '</p>';
      })
      .join('')
  );
};
