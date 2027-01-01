// box-html.js - the word box as HTML

// The word popover's markup: the host's buttons (actions: [{id, label}]) at its foot; u: a prefix of the one id it needs (its name)
function boxHTML(actions, T, u) {
  T =
    T ||
    function (s) {
      return s;
    };
  u = u || 'wm' + Math.random().toString(36).slice(2, 7);
  return (
    '<div class="wpop" aria-labelledby="' +
    u +
    '-w"><button class="wx wpop-close" type="button" aria-label="' +
    esc(T('Close')) +
    '">×</button><p class="wph"><b id="' +
    u +
    '-w" class="whw wpop-w"></b></p><div class="wpin"><p class="wmn wpop-m"></p><p class="wle wpop-o" hidden></p>' +
    '<p class="wpop-s"></p><p class="wpop-t"></p><div class="wex wpop-x" hidden></div>' +
    ((actions || []).length
      ? '<div class="lv">' +
        actions
          .map(function (a) {
            return (
              '<button id="' +
              esc(a.id) +
              '" data-act="' +
              esc(a.id) +
              '" type="button">' +
              esc(T(a.label)) +
              '</button>'
            );
          })
          .join('') +
        '</div>'
      : '') +
    '</div></div>'
  );
}
