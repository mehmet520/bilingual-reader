// together.js - what the documents of one folder say and ask together: one notice, one question

function together(place) {
  if (PLACES.has(place)) return PLACES.get(place);
  const G = { docs: [], shown: {}, asking: null, news: [], timer: 0 };
  const lang = () => (G.docs[0] ? G.docs[0].lang() : PC.lang());
  const T = (s, v) => PC.T(TEXT, s, v, lang());
  G.say = (kind, text, o) => {
    if (G.shown[kind] && G.shown[kind].el.isConnected) return G.shown[kind];
    return (G.shown[kind] = PC.notify(text, Object.assign({ lang: lang() }, o)));
  };
  G.unsay = (...kinds) =>
    kinds.forEach((k) => {
      if (G.shown[k]) G.shown[k].close('done');
      delete G.shown[k];
    });
  G.paused = () =>
    G.say(
      'paused',
      T('Saving into “{f}” is paused. What you write stays in this browser until you resume.', { f: place.name() }),
      {
        stay: true,
        action: { label: T('Resume Saving…'), run: () => place.resume() },
      }
    );
  G.missing = () =>
    G.say(
      'missing',
      T('The folder “{f}” is no longer there. What you write stays in this browser.', { f: place.name() }),
      {
        stay: true,
        action: { label: T('Choose Folder…'), run: () => place.choose() },
      }
    );
  G.failed = (doc) =>
    G.say('failed', T('The last change could not be saved in “{f}”. It stays in this browser.', { f: place.name() }), {
      stay: true,
      action: { label: T('Try Again'), run: () => doc.sync() },
    });
  // what came from the file, of all documents, in one sentence
  G.came = (texts) => {
    G.news.push(...texts);
    clearTimeout(G.timer);
    G.timer = setTimeout(() => {
      const list = [...new Set(G.news.splice(0))].join(', ');
      PC.notify(T('Changed elsewhere and now on this page: {list}', { list: list }), { lang: lang() });
    }, 400);
  };
  // the folder was chosen just now, this page is empty and the folder has something of it: asked once, for all documents. A page that has something of its
  // own goes on with it: the two are laid together
  G.question = () => {
    if (!G.asking)
      G.asking = (async () => {
        await wait(60);
        const open = G.docs.filter((d) => d._asks());
        const found = [];
        const started = G.docs.some((d) => !d._empty());
        for (const d of started ? [] : open) {
          const f = await d._peek();
          if (f) found.push([d, f]);
        }
        const empty = found.length > 0 && (await ask(found)) === 'empty';
        for (const d of open) d._answered(empty && found.some((x) => x[0] === d));
      })().finally(() => (G.asking = null));
    return G.asking;
  };
  function ask(found) {
    const when = Math.max(...found.map((x) => x[1].saved || 0));
    const date = when ? new Date(when).toLocaleString(lang(), { dateStyle: 'medium', timeStyle: 'short' }) : '';
    const list = found.flatMap((x) => x[1].list).map((x) => '<li>' + PC.esc(x) + '</li>');
    return new Promise((done) => {
      const d = PC.dialog({
        title: T('The folder “{f}” already has files of this page', { f: place.name() }),
        lang: lang(),
        kind: 'typed', // a click beside it is no answer
        html:
          '<ul class="pc-list">' +
          list.join('') +
          '</ul>' +
          (date ? '<p>' + PC.esc(T('Last saved: {date}', { date: date })) + '</p>' : '') +
          '<p class="pc-hint">' +
          PC.esc(
            T(
              'Start Empty keeps the old files in the folder under a dated name. Other browsers that use this folder start empty too.'
            )
          ) +
          '</p>',
        buttons: [
          ['empty', T('Start Empty')],
          ['load', T('Load Them'), 'fd-primary'],
        ],
        onClose: (v) => done(v === 'empty' ? 'empty' : 'load'),
      });
      d.querySelector('.fd-primary').focus(); // the one that loses nothing
    });
  }
  place.on((why, info) => {
    if (why === 'chosen' || why === 'resumed' || why === 'back' || why === 'left' || why === 'downloads')
      G.unsay('paused', 'missing', 'failed');
    G.docs.forEach((d) => d._folder(why, info));
  });
  PLACES.set(place, G);
  return G;
}
