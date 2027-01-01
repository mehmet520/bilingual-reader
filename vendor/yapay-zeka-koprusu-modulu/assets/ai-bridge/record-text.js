// record-text.js - one record as text

function pad(n) {
  return (n < 10 ? '0' : '') + n;
}
function stamp(d) {
  var off = -d.getTimezoneOffset();
  return (
    d.getFullYear() +
    '-' +
    pad(d.getMonth() + 1) +
    '-' +
    pad(d.getDate()) +
    'T' +
    pad(d.getHours()) +
    ':' +
    pad(d.getMinutes()) +
    ':' +
    pad(d.getSeconds()) +
    (off >= 0 ? '+' : '-') +
    pad(Math.floor(Math.abs(off) / 60)) +
    ':' +
    pad(Math.abs(off) % 60)
  );
}
// time and a random part: unique across browsers, computers and cleared storage (261227-103455-k3q8)
function newId(d) {
  return (
    String(d.getFullYear()).slice(2) +
    pad(d.getMonth() + 1) +
    pad(d.getDate()) +
    '-' +
    pad(d.getHours()) +
    pad(d.getMinutes()) +
    pad(d.getSeconds()) +
    '-' +
    (Math.random().toString(36) + '0000').slice(2, 6)
  );
}
var y = function (v) {
  return JSON.stringify(String(v == null ? '' : v));
};
function yv(v) {
  return typeof v === 'number' && isFinite(v) ? String(v) : typeof v === 'boolean' ? String(v) : y(v);
}
function fence(t) {
  var f = '```';
  while (t.indexOf(f) >= 0) f += '`';
  return f + 'text\n' + t + '\n' + f;
}
// cuts at a code point (never between the halves of an emoji) and marks the cut with " …"
function cut(t, n) {
  if (t.length <= n) return t;
  var out = '',
    a = Array.from(t);
  for (var k = 0; k < a.length && out.length + a[k].length <= n - 2; k++) out += a[k];
  return out + ' …';
}
function wellFormed(t) {
  return t.toWellFormed
    ? t.toWellFormed()
    : t.replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, '\uFFFD');
}
// one record (no preamble) from its parts; the Python twin is scripts/ai_bridge/record.py build_record (the tests compare them)
// r: {type, id, kind, asked, tool, page, page_file, place, anchor, link, ui_language, answer_language, question_source, answer_mode,
//     answer_file, extra: {k: v}, question, style, quote, context, context_label, sections: [{label, text, fence}], labels: {q, style, ctx, chatq}};
//     question_id and question_name only with question_source ready (a question of the row Ready questions, its text unchanged)
function buildRecord(r) {
  var L = r.labels,
    head = [
      '---',
      'type: ' + (r.type || 'ai-question'),
      'id: ' + r.id,
      'kind: ' + (r.kind || 'question'),
      'asked: ' + r.asked,
      'tool: ' + y(r.tool),
      'page: ' + y(r.page),
      'page_file: ' + y(r.page_file),
      'place: ' + y(r.place),
      'anchor: ' + y(r.anchor),
      'link: ' + y(r.link),
      'ui_language: ' + r.ui_language,
      'answer_language: ' + r.answer_language,
      'question_source: ' + r.question_source,
    ].concat(r.question_id ? ['question_id: ' + y(r.question_id), 'question_name: ' + y(r.question_name)] : [], [
      'answer_mode: ' + r.answer_mode,
      'answer_file: ' + y(r.answer_file),
    ]);
  var ex = r.extra || {},
    keys = Object.keys(ex).filter(function (k) {
      return /^[a-z][a-z0-9_]*$/.test(k) && ex[k] != null;
    });
  if (keys.length) {
    head.push('extra:');
    keys.forEach(function (k) {
      head.push('  ' + k + ': ' + yv(ex[k]));
    });
  }
  head.push('---');
  var q = r.question || '',
    style = r.style || '',
    body = [''];
  body.push('**' + L.q + ':** ' + (q || (style ? '' : L.chatq)).trim());
  if (style) body.push('**' + L.style + ':** ' + style);
  var qt = r.quote || '';
  if (qt.replace(/^[^:]{0,40}:\s*$/, '').trim().length >= 3) body.push('', '> ' + qt.replace(/\n/g, '\n> ')); // not a bare label ("Calculation:")
  if (r.context)
    body.push('', '**' + L.ctx + '**' + (r.context_label ? ' (' + r.context_label + ')' : '') + ':', fence(r.context));
  (r.sections || []).forEach(function (s) {
    if (!s || !s.label || !String(s.text || '').trim()) return;
    if (s.fence) body.push('', '**' + s.label + ':**', fence(String(s.text)));
    else body.push('', '**' + s.label + ':** ' + String(s.text).replace(/\s*\n\s*/g, ' '));
  });
  return (
    head.join('\n') +
    '\n' +
    body
      .join('\n')
      .replace(/\*\*[^*\n]+:\*\* \n/g, '')
      .replace(/<!-- next entry -->/g, '&lt;!-- next entry -->') +
    '\n'
  );
}
