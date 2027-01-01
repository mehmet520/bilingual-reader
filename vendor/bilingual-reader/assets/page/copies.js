// Copies of this file: the document as it came (ORIG, and PRISTINE without the recorded audio), taken before the page changes anything,
// and saving a copy through the folder choice module. Must stay the first file.
// Gives: ORIG (flags.js, edit-text.js), saveCopy. Uses: T and note (only when a copy is saved).

// Silent copy: in a file with recorded audio "Save copy without audio" in the PDF box downloads the file strip_audio.py
// would make. The running page changes its DOM (sentence spans, classes, the "Other files" script a reader page adds)
// and a file:// page cannot fetch itself; so first, before anything changes, the document is copied and the audio blocks
// are removed from the copy at once (the audio is not held twice in memory). This script is the file's last element: everything after it was added later.
// The output has the same DOM as strip_audio.py's (not byte for byte: the browser rewrites, e.g. <rect/> → <rect></rect>).
const PRISTINE = (() => {
  if (!document.getElementById('audmap')) return null;
  const c = document.documentElement.cloneNode(true);
  c.querySelectorAll('script#audmap[type="application/json"],script[type="text/plain"][id^="aud-"]').forEach((e) =>
    e.remove()
  );
  const bi = c.querySelector('script#buildinfo');
  if (bi)
    try {
      const d = JSON.parse(bi.textContent);
      Object.assign(d, { audio: 'none', audio_langs: [], voices: {} });
      bi.textContent = JSON.stringify(d).replace(/<\//g, '<\\/');
    } catch (e) {} // the copy says it has no recorded audio
  return c;
})();
function noAudioHtml() {
  const d = document.doctype;
  return (d ? '<!doctype ' + d.name + '>\n' : '') + PRISTINE.outerHTML;
}
// The whole document as it came, recorded audio included, for Save Copy with Flags… (the browsers share the text of the
// cloned script blocks, the audio is not copied in memory)
const ORIG = document.documentElement.cloneNode(true);

// Name: file name + -no-audio.html (?f=<name> on a reader page). iPad/iPhone: share sheet (Web Share, "Save to Files" asks for the place);
// <a download> is not reliable in a home screen web app. Everywhere else, and without sharing: saveCopy.
function noAudioName() {
  const f =
    new URLSearchParams(location.search).get('f') || PC.safeDecode(location.pathname.split('/').pop()) || 'reader.html';
  return f.replace(/\.html?$/i, '') + '-no-audio.html';
}
// A copy of this file: the folder choice module's window asks where, keeps a file of the same name and says what it wrote
function saveCopy(name, html) {
  FolderChoice.save(
    {
      key: 'copy@' + PAGE,
      title: () => T('Where should the copy be saved?'),
      file: name,
      lang: () => UIL,
      type: 'text/html',
    },
    html
  )
    .then((r) => {
      if (r)
        note(
          r.where === 'folder'
            ? T('Saved in {folder}: {n}', { folder: r.folder, n: r.name })
            : T('Saved in Downloads: {n}', { n: r.name })
        );
    })
    .catch((e) => note(T('Not saved: {e}', { e: (e && e.message) || e }), true));
}
if (PRISTINE) {
  const b = document.getElementById('mNoAud');
  b.hidden = false;
  b.addEventListener('click', () => {
    const n = noAudioName(),
      h = noAudioHtml();
    if (IOS && navigator.canShare) {
      const f = new File([h], n, { type: 'text/html' });
      if (navigator.canShare({ files: [f] })) {
        navigator.share({ files: [f] }).catch((e) => {
          if (e.name !== 'AbortError') saveCopy(n, h);
        });
        return;
      }
    }
    saveCopy(n, h);
  });
}
