// file-text.js - the text of the file, with its readable part

// the readable text: a heading, then each part's own
function head() {
  const l = lang();
  if (cfg.heading) return call(cfg.heading, l);
  const top = '# ' + title() + ' – ' + call(cfg.what || cfg.name, l);
  return top + '\n\n' + T('Saved') + ': ' + new Date().toLocaleString(l);
}
function readable(data) {
  const l = lang();
  const L = [head(), ''];
  parts.forEach((p) => {
    const body = String((p.md && p.md(l)) || '').trimEnd();
    if (!body.trim()) return;
    if (!cfg.plainParts) L.push('## ' + call(p.title, l), '');
    L.push(body, '');
  });
  // units of another version of the page: it has no place for them, the file keeps them
  const rest = Object.keys(data.parts).flatMap((id) =>
    Object.entries(data.parts[id])
      .filter(([u, x]) => typeof x === 'string' && P(id) && P(id).has && !P(id).has(u))
      .map(([u, x]) => '### ' + u + '\n\n' + x + '\n')
  );
  if (rest.length) L.push('## ' + T('Kept from another version of this page'), '', ...rest);
  return L.join('\n').trimEnd();
}
function compose(data, now, id) {
  const text = FORMAT.plain || FORMAT.marked ? '' : readable(data);
  const D = Object.assign(
    { id: ID || id, path: PAGE, title: title(), saved: now, md: text ? DF.readableHash(text) : null },
    data
  );
  return FORMAT.write(D, FORMAT.marked ? context() : text);
}
