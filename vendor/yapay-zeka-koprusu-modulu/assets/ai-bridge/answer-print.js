// answer-print.js - an answer as plain content for paper

// The answers in print. On the screen an answer opens in a sandboxed frame with the answer file's own styles and scripts; a frame does
// not break over printed pages. For print each card of the list carries its answer as plain content in a shadow root (its styles and
// ids stay inside), cleaned of scripts and everything that acts. The formulas are drawn by the answer file's own KaTeX in a hidden sandboxed
// frame once and go into the card as MathML, which the browser prints itself
var ACTS =
  'script,style[data-katex],iframe,frame,object,embed,link,meta,base,form,input,button,select,textarea,template,noscript,animate,set,animateTransform,animateMotion,video,audio';
function cleanAnswer(html) {
  var d = new DOMParser().parseFromString('<body>' + html, 'text/html');
  [].forEach.call(d.querySelectorAll('.katex'), function (k) {
    var m = k.querySelector('math');
    if (!m) return;
    [].forEach.call(m.querySelectorAll('annotation'), function (a) {
      a.remove();
    });
    if (k.closest('.katex-display')) m.setAttribute('display', 'block');
    k.replaceWith(m);
  });
  [].forEach.call(d.querySelectorAll(ACTS), function (e) {
    e.remove();
  });
  [].forEach.call(d.querySelectorAll('*'), function (e) {
    [].slice.call(e.attributes).forEach(function (a) {
      if (
        /^on/i.test(a.name) ||
        a.name === 'srcdoc' ||
        (/^(xlink:)?href$|^src$|^action$|^formaction$/i.test(a.name) &&
          /^\s*(javascript|data:text|vbscript)/i.test(a.value.replace(/[\s\u0000-\u001f]/g, '')))
      )
        e.removeAttribute(a.name);
    });
    if (e.localName === 'details') e.setAttribute('open', '');
  });
  return d.body;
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
    '<style>:host{' +
    String(o.vars || '')
      .replace(/[<>]/g, '')
      .replace(/color-scheme:[^;}]*;?/, '') +
    ';color-scheme:light}' +
    PRINTCSS +
    '<\/style>' +
    (o.md != null ? '<pre>' + escH(o.md) + '<\/pre>' : '');
  // the cleaned elements themselves, never their text again: read a second time, by a page that runs scripts, a text can come out as other elements (Gemini 45)
  if (o.md == null) for (var b = cleanAnswer(h); b.firstChild;) r.appendChild(b.firstChild);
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
  var head = newAnswerFile('html').replace(/<body>[\s\S]*$/, ''),
    f = document.createElement('iframe');
  f.setAttribute('sandbox', 'allow-scripts');
  f.setAttribute('aria-hidden', 'true');
  f.tabIndex = -1;
  f.className = 'aib-draw';
  f.srcdoc =
    head +
    '<body>' +
    ids
      .map(function (id) {
        return (
          '<article class="ai-answer" data-id="' +
          escH(id) +
          '">' +
          src[id].replace(/<script[\s\S]*?<\/script>/gi, '') +
          '<\/article>'
        );
      })
      .join('') +
    '<script>addEventListener("load",function(){setTimeout(function(){parent.postMessage({aibDrawn:[].map.call(document.querySelectorAll("article"),function(a){return [a.dataset.id,a.innerHTML]})},"*")},60)})<\/script><\/body><\/html>';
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
