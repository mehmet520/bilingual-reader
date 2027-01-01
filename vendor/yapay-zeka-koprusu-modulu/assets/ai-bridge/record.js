// record.js - the record of a place and a question

// record(x, question, style, kind) -> the record text (no preamble); fixed {id, asked} only for tests
// q: a text or a ready question; one the AI has to answer in the chat (chatOnly) has no answer file, whatever the setting says
function modeOf(q) {
  return asked(q).chatOnly ? 'chat' : mode();
}
function record(x, q0, style, kind, fixed) {
  var Q = asked(q0),
    q = Q.text,
    p = placeInfo(x),
    pi = pageInfo(),
    m = modeOf(q0),
    d0 = new Date(),
    L = P(),
    ctx = String(p.context || '');
  if (ctx.length > 6000) ctx = ctx.slice(0, 6000) + ' …';
  var r = {
    type: cfg.recordType || 'ai-question',
    id: (fixed && fixed.id) || newId(d0),
    kind: kind || 'question',
    asked: (fixed && fixed.asked) || stamp(d0),
    tool: cfg.tool || '',
    page: pi.title,
    page_file: pi.file,
    place: p.place,
    anchor: p.anchor,
    link: p.link,
    ui_language: lang(),
    answer_language: answerLang(),
    question_source: q ? (Q.id ? 'ready' : 'typed') : style ? 'preset' : 'chat',
    question_id: q && Q.id ? Q.id : '',
    question_name: q && Q.id ? Q.name || '' : '',
    answer_mode: m,
    answer_file: m === 'chat' ? '' : '../output/' + answerName(m),
    extra: p.extra,
    question: q,
    style: style,
    quote: quoteOf(x),
    context: ctx,
    context_label: p.context_label,
    sections: p.sections,
    labels: { q: L.q, style: L.style, ctx: L.ctx, chatq: L.chatq },
  };
  B.lastFields = r;
  return buildRecord(r);
}
B.record = record;
function preamble(x) {
  var L = P(),
    out =
      L.preamble.join('\n').replace('{def}', function () {
        return defText(x);
      }) + '\n';
  var ex = cfg.preambleExtra ? cfg.preambleExtra(lang()) : null;
  if (ex && !Array.isArray(ex)) ex = ex[lang()] || ex.en;
  ex = noteLines(x).concat(ex || []);
  if (ex.length) out += '\n' + L.tool + '\n' + ex.join('\n') + '\n';
  return out;
}
B.preamble = preamble;
