// lock-screen.js - title, picture and buttons of the lock screen
// Each line here answers something measured on an iPhone (recorded-sound.js): change nothing without trying it there

function audMeta(x) {
  const ms = navigator.mediaSession;
  if (!ms || !window.MediaMetadata) return;
  const s = secOf(x.b),
    t = (s && s.title) || document.title;
  if (!ms.metadata || ms.metadata.title !== t)
    ms.metadata = new MediaMetadata({
      title: t,
      artist: document.title,
      album: langName(x.lang),
      artwork: cfg.artwork ? [].concat(cfg.artwork) : [],
    });
}
if (navigator.mediaSession && recorded) {
  const h = (k, f) => {
    try {
      navigator.mediaSession.setActionHandler(k, f);
    } catch (e) {}
  };
  h('play', () => {
    if (S.st !== 'play') resume();
  });
  h('pause', () => pause());
  h('stop', () => close());
  h('nexttrack', () => nav(1));
  h('previoustrack', () => nav(-1));
}
