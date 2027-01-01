// answer-frame.js - the page an answer opens in

// The frame of an answer: the module's own answer page (the template's styles and its formulas) around the clean copy of the answers (clean-answer.js). Only the
// scripts put in here run (each has the frame's nonce); nothing is fetched, except KaTeX from its own address when the template has it from there
// (head(katex=False)). WebKit and Chromium both hold a frame to the policy in its own <meta>
var FRAME = null; // {css, scripts: [{src} or {text}], from: the address KaTeX comes from, or ''}
function frameParts() {
  if (FRAME) return FRAME;
  var d = new DOMParser().parseFromString(newAnswerFile('html'), 'text/html'),
    from = '';
  FRAME = { css: '', links: [], scripts: [] };
  [].forEach.call(d.querySelectorAll('style, link[rel="stylesheet"], script'), function (e) {
    var at = e.getAttribute('href') || e.getAttribute('src');
    if (at) from = at.replace(/[^/]*$/, '').replace(/contrib\/$/, '');
    if (e.localName === 'style') FRAME.css += '\n' + e.textContent;
    else if (e.localName === 'link') FRAME.links.push(at);
    else FRAME.scripts.push(at ? { src: at } : { text: e.textContent });
  });
  if (from)
    FRAME.scripts.push({
      text: "addEventListener('DOMContentLoaded',function(){if(window.renderMathInElement)renderMathInElement(document.body,{delimiters:[{left:'$$',right:'$$',display:true},{left:'$',right:'$',display:false}],throwOnError:false})})",
    });
  FRAME.from = from;
  return FRAME;
}
// body: clean HTML; o: {css: the answer file's own styles, clean; lang; script: one more of ours; plain: no formulas (an answer in Markdown)}
function answerPage(body, o) {
  var parts = o.plain ? { css: PLAINCSS, links: [], scripts: [], from: '' } : frameParts(),
    nonce = [].map
      .call(crypto.getRandomValues(new Uint8Array(16)), function (b) {
        return b.toString(16).padStart(2, '0');
      })
      .join(''),
    from = parts.from ? ' ' + parts.from : '',
    run = function (s) {
      return s.src
        ? '<script nonce="' + nonce + '" defer src="' + escH(s.src) + '"><\/script>'
        : '<script nonce="' + nonce + '">' + s.text.replace(/<\/(script)/gi, '<\\/$1') + '<\/script>';
    };
  return (
    '<!DOCTYPE html>\n<html lang="' +
    escH(o.lang || lang()) +
    '"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'nonce-' +
    nonce +
    "'; style-src 'unsafe-inline'" +
    from +
    '; img-src data:; font-src data:' +
    from +
    '; base-uri \'none\'; form-action \'none\'"><meta name="viewport" content="width=device-width, initial-scale=1"><title>' +
    escH(T('AI Answers')) +
    '<\/title>' +
    parts.links
      .map(function (u) {
        return '<link rel="stylesheet" href="' + escH(u) + '">';
      })
      .join('') +
    '<style>' +
    parts.css +
    '<\/style><style>' +
    (o.css || '') +
    '<\/style>' +
    parts.scripts.map(run).join('') +
    '<\/head><body>' +
    body +
    (o.script ? run({ text: o.script }) : '') +
    '<\/body><\/html>'
  );
}
var PLAINCSS =
  'body{font:16px/1.55 -apple-system,system-ui,sans-serif;margin:16px;color-scheme:light dark}pre{white-space:pre-wrap;font:inherit}hr{border:0;border-top:1px solid #8888}';
