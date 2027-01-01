// ask-html.js - the Ask AI window as it is drawn

// The Ask AI window: the place, the ready questions (one writes its text
// into the question box and sends nothing; pressed again it is taken back), the question, the answer styles (one at a time; Show Text opens the chosen one's text, to be changed for this question), Save for the AI · Ask <service> (▾ the other services) · Copy · Cancel; Enter does the action it was opened
// for, Esc cancels. A modal <dialog>: the page behind it is inert.
var ICONS = { up: 'M8 13V3.5M4 7.5l4-4 4 4', down: 'M8 3v9.5M4 8.5l4 4 4-4', open: 'M6 3.5 10.5 8 6 12.5' };
function icon(n) {
  return (
    '<svg class="aib-ic" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="' +
    ICONS[n] +
    '"/></svg>'
  );
}
var dlg = document.createElement('dialog');
dlg.className = 'aib-dlg';
dlg.setAttribute('aria-labelledby', uid + '-h');
function dlgHtml() {
  var svc = service(),
    st = styles();
  return (
    '<div class="aib-in"><h2 id="' +
    uid +
    '-h">' +
    escH(T('Ask AI about this place')) +
    '</h2><p class="aib-where" id="' +
    uid +
    '-w"></p>' +
    questionRow() +
    '<textarea rows="3" aria-labelledby="' +
    uid +
    '-h ' +
    uid +
    '-w"></textarea>' +
    '<p class="aib-only" role="status" hidden></p>' +
    (st.length
      ? '<div class="aib-styles pc-hits" role="group" aria-labelledby="' +
        uid +
        '-sl" title="' +
        escH(
          T(
            'Adds this answer style to your question; press it again to remove it. Without a question the AI explains the marked place in this style.'
          )
        ) +
        '"><span class="aib-lbl" id="' +
        uid +
        '-sl">' +
        escH(P().style) +
        '</span>' +
        st
          .map(function (p, i) {
            return (
              '<button type="button" class="aib-chip pc-hit" aria-pressed="false" data-i="' +
              i +
              '" title="' +
              escH(
                T('Adds to your question: “{p}” Without a question the AI explains the marked place this way.', {
                  p: styleTip(p),
                })
              ) +
              '">' +
              escH(styleName(p)) +
              '</button>'
            );
          })
          .join('') +
        '<span class="aib-tg" hidden><button type="button" class="aib-tb pc-hit" aria-expanded="false" aria-controls="' +
        uid +
        '-tx">' +
        icon('open') +
        '<span></span></button><span class="aib-tc" id="' +
        uid +
        '-tc"></span></span></div>' +
        // the text the chosen style tells the AI, to be changed for this question
        '<div class="aib-tx" id="' +
        uid +
        '-tx" hidden><textarea class="aib-tt" rows="3"></textarea><div class="aib-tf"><span role="status"></span><button type="button" class="aib-btn pc-hit aib-tr">↺ ' +
        escH(T('Restore Original')) +
        '</button></div></div>'
      : '') +
    '<div class="aib-row pc-hits"><button type="button" class="aib-btn pc-hit aib-no">' +
    escH(T('Cancel')) +
    '</button>' +
    '<button type="button" class="aib-btn pc-hit" data-act="copy" title="' +
    escH(T('Copies the question with its place to the clipboard only')) +
    '">' +
    escH(T('Copy')) +
    '</button>' +
    '<button type="button" class="aib-btn pc-hit" data-act="save" title="' +
    escH(T('Saves the question with its place for the AI: ai-question.md in the chosen folder, and the clipboard')) +
    '">' +
    escH(T('Save for the AI')) +
    '</button>' +
    '<span class="aib-split"><button type="button" class="aib-btn pc-hit" data-act="send" title="' +
    escH(
      svc.fills === 'copy'
        ? T('Copies the question with its place and opens {name}', { name: svc.name })
        : T('Puts the question with its place into {name} in a new tab', { name: svc.name })
    ) +
    '">' +
    escH(T('Ask {name}', { name: svc.name })) +
    '</button>' +
    '<button type="button" class="aib-btn pc-hit aib-more" aria-haspopup="menu" aria-expanded="false" aria-label="' +
    escH(T('Other AI services')) +
    '" title="' +
    escH(T('Asks another AI service once; Settings > AI chooses the usual one')) +
    '">▾</button></span>' +
    '</div>' +
    '<div class="aib-menu" role="menu" hidden>' +
    services()
      .filter(function (s) {
        return s.id !== svc.id;
      })
      .map(function (s) {
        return (
          '<button type="button" role="menuitem" tabindex="-1" data-svc="' +
          escH(s.id) +
          '">' +
          escH(s.name) +
          '</button>'
        );
      })
      .join('') +
    '</div></div>'
  );
}
function questionRow() {
  var qs = cur ? shown('questions', cur) : [],
    why = qs.length ? recommended(qs, cur) : {},
    all = [];
  if (!qs.length) return '';
  qs.forEach(function (q) {
    if (why[q.id] && all.indexOf(why[q.id]) < 0) all.push(why[q.id]);
  });
  return (
    '<div class="aib-qs pc-hits" role="group" aria-labelledby="' +
    uid +
    '-ql"><span class="aib-lbl" id="' +
    uid +
    '-ql">' +
    escH(P().ready) +
    '</span>' +
    qs
      .map(function (q) {
        return (
          '<button type="button" class="aib-q pc-hit' +
          (why[q.id] ? ' aib-suits" aria-describedby="' + uid + '-y' + all.indexOf(why[q.id]) : '') +
          '" aria-pressed="false" data-q="' +
          escH(q.id) +
          '" title="' +
          escH((why[q.id] ? why[q.id] + '. ' : '') + T('Writes into the question box: “{p}”', { p: q.text })) +
          '">' +
          escH(q.name) +
          '</button>'
        );
      })
      .join('') +
    // what the mark means, in sight: by touch there is no tooltip
    all
      .map(function (w, i) {
        return '<span class="aib-why" id="' + uid + '-y' + i + '">' + escH(w) + '</span>';
      })
      .join('') +
    '</div>'
  );
}
