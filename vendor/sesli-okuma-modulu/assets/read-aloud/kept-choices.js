// kept-choices.js - voice and speed in the browser

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v),
  empty = (o) => (Object.keys(o).length ? o : null),
  store = cfg.store || undefined;
const full = () =>
  note(mt('Your choice could not be kept in this browser (its storage is full or blocked).'), { stay: true });
const keep = (key, o) => PC.record(key, Object.assign({ store, valid: isObj, failed: full }, o));
const mendBy = (ok) => (v, lost) => {
  Object.keys(v).forEach((k) => {
    if (!ok(v[k])) {
      delete v[k];
      lost();
    }
  });
  return v;
};
const lay = (mine, was, theirs) => PC.laid(mine, was || {}, theirs || {});
const okChoice = (x) =>
  isObj(x) &&
  (x.voice == null || typeof x.voice === 'string') &&
  (x.rate == null || (typeof x.rate === 'number' && x.rate > 0 && isFinite(x.rate)));
const recV = keep('read-aloud.voices', {
  mend: mendBy(okChoice),
  value: () => empty(CHOICE),
  merge: (t, w) => {
    CHOICE = lay(CHOICE, w, t);
  },
  clear: (w) => {
    CHOICE = lay(CHOICE, w, {});
  },
  changed: () => {
    shareChoices();
    voicesDraw();
    ui();
  },
});
const recB = keep('read-aloud.broken', {
  mend: mendBy((x) => Array.isArray(x) && typeof x[1] === 'number' && typeof x[2] === 'string'),
  value: () => empty(BROKEN),
  merge: (t, w) => {
    BROKEN = lay(BROKEN, w, t);
  },
  clear: () => {
    BROKEN = {};
  },
  changed: () => voicesDraw(),
  failed: () => {},
});
const recR = keep((cfg.key || 'read-aloud') + '@' + page + '.recordedVoice', {
  page: true,
  mend: mendBy((x) => typeof x === 'string'),
  value: () => empty(RECCHOICE),
  merge: (t, w) => {
    RECCHOICE = lay(RECCHOICE, w, t);
  },
  clear: () => {
    RECCHOICE = {};
  },
  changed: () => voicesDraw(),
});
