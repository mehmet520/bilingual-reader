// answer-print.js - an answer as plain content for paper

// The answers in print. On the screen an answer opens in a sandboxed frame; a frame does not break over printed pages. For print each card of the list carries its answer
// as plain content in a shadow root (its styles and ids stay inside), the clean copy without what moves. The formulas are drawn by the answer page's KaTeX in a hidden
// sandboxed frame once and go into the card as MathML, which the browser prints itself
function forPaper(html) {
  var b = cleanAnswer(html);
  [].forEach.call(b.querySelectorAll('.katex'), function (k) {
    var m = k.querySelector('math');
    if (!m) return;
    [].forEach.call(m.querySelectorAll('annotation'), function (a) {
      a.remove();
    });
    if (k.closest('.katex-display')) m.setAttribute('display', 'block');
    k.replaceWith(m);
  });
  [].forEach.call(b.querySelectorAll('animate,animateMotion,animateTransform,set'), function (e) {
    e.remove();
  });
  [].forEach.call(b.querySelectorAll('details'), function (e) {
    e.setAttribute('open', '');
  });
  return b;
}
var PRINTCSS =
  'style+h2,.q,.where{display:none}pre{white-space:pre-wrap;font:inherit;margin:0}p,ul,ol,table{margin:.4em 0}h2,h3,h4{font-size:1.05em;margin:.7em 0 .3em}svg,img{max-width:100%;height:auto;break-inside:avoid}svg text{fill:currentColor;font-family:inherit}table{border-collapse:collapse}td,th{border:1px solid #6b6b70;padding:3px 7px}math[display=block]{margin:.5em 0}summary{font-weight:700}';
function fillAnswer(el, id) {
  var o = ONE[id];
  if (!o) {
    el.remove();
    return;
  }
  var r = el.shadowRoot || el.attachShadow({ mode: 'open' }),
    h = DRAWN[id] && DRAWN[id].src === o.html ? DRAWN[id].html : o.html;
  r.innerHTML =
    '<style>' +
    cleanSheet(':host{' + String(o.vars || '').replace(/color-scheme:[^;}]*;?/, '') + ';color-scheme:light}') +
    PRINTCSS +
    '<\/style>' +
    (o.md != null ? '<pre>' + escH(o.md) + '<\/pre>' : '');
  // the cleaned elements themselves, never their text again: read a second time, by a page that runs scripts, a text can come out as other elements (Gemini 45)
  if (o.md == null) for (var b = forPaper(h); b.firstChild;) r.appendChild(b.firstChild);
}
function drawAnswers() {
  // only answers with formulas not drawn yet
  var ids = Object.keys(ONE).filter(function (id) {
    var o = ONE[id];
    return o.html && /\$/.test(o.html) && !(DRAWN[id] && DRAWN[id].src === o.html) && answered[id] === 'shown';
  });
  if (!ids.length || drawF) return;
  var src = {};
  ids.forEach(function (id) {
    src[id] = ONE[id].html;
  });
  var f = document.createElement('iframe');
  f.setAttribute('sandbox', 'allow-scripts');
  f.setAttribute('aria-hidden', 'true');
  f.tabIndex = -1;
  f.className = 'aib-draw';
  f.srcdoc = answerPage(
    ids
      .map(function (id) {
        return (
          '<article class="ai-answer" data-id="' + escH(id) + '">' + cleanAnswer(src[id]).innerHTML + '<\/article>'
        );
      })
      .join(''),
    {
      script:
        'addEventListener("load",function(){setTimeout(function(){parent.postMessage({aibDrawn:[].map.call(document.querySelectorAll("body > article"),function(a){return [a.dataset.id,a.innerHTML]})},"*")},60)})',
    }
  );
  var end = function () {
    removeEventListener('message', got);
    clearTimeout(t);
    f.remove();
    drawF = null;
  };
  var got = function (e) {
    if (e.source !== f.contentWindow || !e.data || !Array.isArray(e.data.aibDrawn)) return;
    e.data.aibDrawn.forEach(function (x) {
      if (src[x[0]] != null) DRAWN[x[0]] = { src: src[x[0]], html: String(x[1]) };
    });
    end();
    renderLists();
  };
  addEventListener('message', got);
  var t = setTimeout(end, 20000);
  drawF = f;
  document.body.appendChild(f);
}
