// sent.js - what is sent, and the same as text for an AI

function payload() {
  const page = cfg.pageInfo ? cfg.pageInfo() : {};
  const out = {
    v: 1,
    page_id: cfg.id || (document.querySelector('meta[name="page-id"]') || {}).content || '',
    page: page.title || cfg.title || document.title,
    page_file: page.file || PC.pagePath().split('/').pop(),
    tool: cfg.tool || '',
    lang: document.documentElement.lang || '',
    written: new Date().toISOString(),
    items: [],
  };
  for (const x of listed()) {
    if (declined(x) || isLater(x)) continue;
    const s = state[x.id];
    const y = Object.assign({}, x, { state: s.state });
    if (s.el && s.state === 'waiting') y.key = String(keyOf(s.el)); // where its text stands now
    if (x.kind === 'edit') y.changes = CT.changes(x.old, x.new);
    else if (x.sentence != null || x.quote) y.quote = quoteOf(x);
    out.items.push(y);
  }
  return out;
}
function markdown() {
  const p = payload();
  const L = [`# Corrections: ${p.page}`, '', `File: ${p.page_file}${p.page_id ? ` (${p.page_id})` : ''}`, ''];
  L.push(
    'Check each one before you apply it: the reader may be wrong. Change only the words named, in the source the page is made from.',
    ''
  );
  p.items.forEach((x, i) => {
    L.push(
      `## ${i + 1}. ${x.kind === 'edit' ? 'Correction' : 'Flag'}${x.place ? ' · ' + x.place : ''}`,
      '',
      `- id: ${x.id} · text: ${x.key}${x.lang ? ` · language: ${x.lang}` : ''}`
    );
    if (x.state !== 'waiting') L.push('- the text has changed since');
    L.push(`- now: ${x.old}`);
    if (x.kind === 'edit') L.push(`- should be: ${x.new || '(deleted)'}`);
    else if (x.quote && x.quote !== x.old) L.push(`- flagged words: ${x.quote}`);
    if (x.reason) L.push(`- reason: ${x.reason}`);
    if (x.note) L.push(`- note: ${x.note.replace(/\s*\n\s*/g, ' ')}`);
    for (const [k, v] of Object.entries(x.extra || {})) L.push(`- ${k}: ${isText(v) ? v : JSON.stringify(v)}`);
    L.push('');
  });
  return L.join('\n');
}

const output = () => ({
  sub: 'ai',
  suffix: '_corrections.json',
  text: () => JSON.stringify(payload(), null, 1) + '\n',
  empty: () => !Object.keys(items).length, // no file is made for nothing
});
