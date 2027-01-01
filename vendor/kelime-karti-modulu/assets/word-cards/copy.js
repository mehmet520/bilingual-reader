// copy.js - the words as text for an AI chat; what a notice says

// the picked items as text for an AI chat that writes the cards in the Kelime Kartı format
wc.copyText = function (title) {
  return [
    'Word cards — ' +
      (title || document.title) +
      ' (write a card for each word in the word-list format of the dil-koclugu skill, kelime-listesi-bicimi.md)',
    '',
  ]
    .concat(
      items.map(function (c) {
        return (
          '- ' +
          (c.l || c.w) +
          ' (' +
          c.lang +
          (c.k === 'term' ? ', term' : '') +
          ') — ' +
          c.s +
          (c.t ? ' — ' + c.t : '')
        );
      })
    )
    .join('\n');
};
// without the host's after / afterMany the page core's notice says what happened
var tell = function (t) {
  if (PC && PC.notify) PC.notify(t);
};
