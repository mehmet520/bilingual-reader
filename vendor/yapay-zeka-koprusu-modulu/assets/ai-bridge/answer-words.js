// answer-words.js - a word of an answer looked up

// a double-click (a double tap) on a word of an answer: the frame is sandboxed, so a small script in it says which word, its paragraph and where; the page opens
// its word box there (B.onWord(f): the word meanings module). f({word, lang, text, key: '~ai:<id>', el: the frame, line})
var wordHooks = [];
B.onWord = function (f) {
  if (wordHooks.indexOf(f) < 0) wordHooks.push(f);
  return B;
};
var WORDJS =
  'document.addEventListener("dblclick",function(){var s=getSelection(),t=String(s).trim();if(!/^\\S*\\p{L}\\S*$/u.test(t)||!s.rangeCount)return;var r=s.getRangeAt(0),b=r.getBoundingClientRect(),n=r.startContainer,e=n.nodeType===1?n:n.parentElement;if(!e||!e.closest("article")||e.closest("math,.katex,code,pre code,button,a"))return;' +
  'var p=e.closest("p,li,td,th,dd,dt,figcaption,blockquote,h1,h2,h3,h4,pre")||e,a=e.closest("article"),c=p.cloneNode(true);[].forEach.call(c.querySelectorAll(".katex-html,script,style"),function(x){x.remove()});' +
  'parent.postMessage({aibWord:{word:t,html:c.outerHTML.slice(0,60000),lang:(e.closest("[lang]")||document.documentElement).lang||"",id:a&&a.dataset.id||"",r:[b.left,b.top,b.right,b.bottom]}},"*")})';
window.addEventListener('message', function (e) {
  var q = e.data && e.data.aibWord;
  if (!q || !wordHooks.length || !Array.isArray(q.r)) return;
  var f = [].filter.call(document.querySelectorAll('iframe[sandbox]'), function (x) {
    return x.contentWindow === e.source;
  })[0];
  if (!f) return;
  var b = f.getBoundingClientRect(),
    n = function (v) {
      return +v || 0;
    };
  wordHooks.forEach(function (h) {
    h({
      word: String(q.word).slice(0, 80),
      text: PageCore.plainText(new DOMParser().parseFromString(String(q.html || ''), 'text/html').body, {
        flat: true,
      }).slice(0, 6000),
      lang: String(q.lang).slice(0, 8),
      key: '~ai:' + String(q.id).slice(0, 60),
      el: f,
      line: {
        left: b.left + n(q.r[0]),
        top: b.top + n(q.r[1]),
        right: b.left + n(q.r[2]),
        bottom: b.top + n(q.r[3]),
      },
    });
  });
});
