// save-backup.js - Back Up This Page…

async function back() {
  try {
    const r = await backup.save();
    if (r)
      PC.notify(
        r.where === 'folder'
          ? T('Backup saved in {folder}: {name}', { folder: r.folder, name: r.name })
          : T('Backup saved in Downloads: {name}', { name: r.name }),
        { lang: lang() }
      );
    redraw();
    return r;
  } catch (e) {
    PC.notify(T('The backup could not be saved: {why}', { why: (e && e.message) || String(e) }), {
      stay: true,
      lang: lang(),
    });
    return null;
  }
}
