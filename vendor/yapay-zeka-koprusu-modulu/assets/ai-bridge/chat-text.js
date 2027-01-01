// chat-text.js - the message for a chat

// the message for a chat: a short intro, the question, where, the quote and the context; at most max characters (the context is
// cut first, then the quote); a question longer than 2,000 characters is cut (the whole record goes to the clipboard)
function chatText(x, question, style, max) {
  max = max || 6000;
  question = asked(question).text;
  var p = placeInfo(x),
    pi = pageInfo(),
    L = P(),
    ul = lang(),
    ctx = String(p.context || '').replace(/\s*\n\s*/g, ' ¶ ');
  var where = cut(pi.title + (p.place ? ' › ' + p.place : '') + (p.chat ? ' · ' + p.chat : ''), 400);
  var qq = question || (style ? '' : defText(x)),
    cutQ = qq.length > MAXQ;
  var q = (qq ? L.q + ': ' + cut(qq, MAXQ) : '') + (style ? (qq ? '\n' : '') + L.style + ': ' + style : ''),
    quote = quoteOf(x).replace(/\s+/g, ' ');
  if (quote.replace(/^[^:]{0,40}:\s*$/, '').trim().length < 3) quote = '';
  var ex = noteLines(x)
    .concat(cfg.chatExtra ? cfg.chatExtra(lang()) || [] : [])
    .join(' ');
  var intro = L.chatintro + (ex ? ' ' + ex : '') + L.ansin.replace('{l}', langName(answerLang(), ul));
  var secs = (p.sections || [])
    .filter(function (s) {
      return s && s.label && String(s.text || '').trim() && s.chat !== false;
    })
    .map(function (s) {
      return s.label + ': ' + cut(String(s.text).replace(/\s+/g, ' '), 600);
    });
  var make = function (qt, cx) {
    return [intro, '', q, '', where]
      .concat(qt ? ['', '> ' + qt] : [])
      .concat(cx ? ['', L.ctx + ': ' + cx] : [])
      .concat(secs.length ? [''].concat(secs) : [])
      .join('\n');
  };
  var room = max - make('', '').length - 12;
  if (quote.length > room) {
    quote = cut(quote, Math.max(0, room));
    ctx = '';
  } else {
    room -= quote.length;
    if (quote && ctx.indexOf(quote) >= 0 && ctx.length > room) {
      var i = ctx.indexOf(quote),
        s0 = Math.max(0, i - Math.floor((room - quote.length) / 2));
      ctx = cut((s0 ? '… ' : '') + ctx.slice(s0), room);
    } else if (ctx.length > room) ctx = room > 20 ? cut(ctx, room) : '';
  }
  return { text: wellFormed(cut(make(quote, ctx), max)), cut: cutQ };
}
B.chatText = chatText;
