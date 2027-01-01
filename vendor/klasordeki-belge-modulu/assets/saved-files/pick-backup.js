// pick-backup.js - the file the reader picks

// the file the reader picks: a backup, or a file of this page's documents
function pick() {
  const i = document.createElement('input');
  i.type = 'file';
  i.accept = '.json,.md,.txt,application/json,text/markdown,text/plain';
  i.hidden = true;
  i.addEventListener('change', async () => {
    const f = i.files[0];
    i.remove();
    if (!f) return;
    let t;
    try {
      t = await f.text();
    } catch (e) {
      const why = (e && e.message) || String(e);
      PC.notify(T('{name} could not be read ({why}). Nothing on this page was changed.', { name: f.name, why: why }), {
        stay: true,
        lang: lang(),
        action: { label: T('Choose File…'), run: pick },
      });
      return;
    }
    question(backup.read(t), f.name);
  });
  i.addEventListener('cancel', () => i.remove());
  document.body.appendChild(i);
  i.click();
}
