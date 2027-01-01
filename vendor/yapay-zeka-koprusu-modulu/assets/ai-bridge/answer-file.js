// answer-file.js - a new answer file

// a file that is not there reads as empty; any other reading error stops the write that needed it (the list is never replaced by
// a list read as empty; Codex 18)
function readIn(d, name) {
  return FC.read(d, name).then(function (f) {
    return f ? f.text : '';
  });
}
function sub(n, make) {
  return F.dir.getDirectoryHandle(n, { create: !!make });
}
function newAnswerFile(m) {
  var t = pageInfo().title,
    ul = lang(),
    h = T('AI answers'),
    lead = T('Answers of an AI to questions asked on the page “{t}”. The newest is at the end.', { t: t });
  if (m === 'md')
    return (
      '# ' +
      t +
      ' – ' +
      h +
      '\n' +
      pageMark('md') +
      '\n\n' +
      lead +
      '\n\n_' +
      T(
        'For the AI: append each answer at the end: first a line <!-- ai-answer id="ID" anchor="ANCHOR" asked="ASKED" --> with the values id, anchor and asked of the question record, then a heading ## with the place, the question as a quote (>), then the answer; formulas $…$; never change earlier answers.'
      ) +
      '_\n'
    );
  return (
    AiBridge.TEMPLATE ||
    '<!DOCTYPE html>\n<html lang="{{LANG}}"><head><meta charset="utf-8"><title>{{TITLE}}<\/title><\/head><body><main><h1>{{HEADING}}<\/h1><p class="lead">{{LEAD}}<\/p>\n' +
      END +
      '\n<\/main><\/body><\/html>\n'
  )
    .replace('{{KATEX}}', function () {
      return '<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.css"><script defer src="https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.js"><\/script><script defer src="https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/contrib/auto-render.min.js" onload="renderMathInElement(document.body,{delimiters:[{left:\'$$\',right:\'$$\',display:true},{left:\'$\',right:\'$\',display:false}],throwOnError:false})"><\/script>';
    })
    .replace('{{LANG}}', function () {
      return ul;
    })
    .replace('{{TITLE}}', function () {
      return escH(t + ' – ' + h);
    })
    .replace('{{HEADING}}', function () {
      return escH(t + ' – ' + h);
    })
    .replace('{{LEAD}}', function () {
      return escH(lead);
    }); // a function: "$&" or "$$" in a title stays as it is (Gemini 25)
}
// the page's name goes into the file's head: another page with the same title then leaves this file alone
var newAnswerText = function (m) {
  var t = newAnswerFile(m);
  return m === 'md'
    ? t
    : t.replace(/<title>/, function (x) {
        return pageMark('html') + '\n' + x;
      });
};
B.newAnswerFile = newAnswerText;
