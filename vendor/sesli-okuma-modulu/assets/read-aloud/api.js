// api.js - RA

const view = (x) =>
  x && { text: x.text, lang: x.lang, range: x.range, el: x.b, sentence: x.el || null, n: x.n, section: secOf(x.b) };
const api = {
  version: VERSION,
  VERSION,
  read,
  start,
  pause,
  resume,
  toggle,
  other,
  open,
  close,
  refresh,
  stop: close,
  press,
  next: (w) => nav(1, w),
  prev: (w) => nav(-1, w),
  goTo,
  again,
  back: () => backTo(),
  hold: () => clearTimeout(clickT), // a click that still waits for a double-click does not read
  readSelection: () => {
    const r = selection();
    if (!r) {
      note(mt('Mark some text first.'));
      return false;
    }
    return readRange(r);
  },
  rate: (r) => {
    if (r != null) setRate(r);
    return rateOf(langNow());
  },
  sleep: (v) => setSleep(v),
  element: () => B,
  isOpen: () => !B.hidden,
  items: (b) => itemsOf(b).map(view),
  voices: (l) => voicesOf(two(l)),
  voice: (l) => voiceFor(two(l)),
  text: (s, v) => mt(s, v),
  // what there is to record: {language: [the texts said, in the page's order, each once]}; blocks(block), langs: which ones (hidden ones too). langs are the languages
  // the page shows its text in (cfg.textLang), not the block's own: an Arabic paragraph in the Turkish text belongs to "tr" and comes under "ar"
  script: (o) => {
    const out = {},
      shown = (b) => two((cfg.textLang && cfg.textLang(b)) || langOf(b));
    allBlocks()
      .filter((b) => allowed(b) && (!o || ((!o.blocks || o.blocks(b)) && (!o.langs || o.langs.includes(shown(b))))))
      .forEach((b) =>
        itemsOf(b).forEach((x) => {
          const A = (out[x.lang] = out[x.lang] || new Set());
          A.add(x.text);
        })
      );
    Object.keys(out).forEach((l) => {
      out[l] = [...out[l]];
    });
    return out;
  },
  state: () => {
    const x = cur(),
      q = S.st !== 'idle' ? progress() : null;
    return {
      status: { play: 'playing', pause: 'paused', idle: 'idle' }[S.st],
      unit: view(x),
      index: q ? q.i : -1,
      count: q ? q.n : 0,
      left: q ? q.left : null,
      rate: rateOf(langNow()),
      follow: S.follow,
      recorded: !!clip(x),
      other: !!(S.src && S.src.alt),
      repeat: S.src ? S.src.rep : 0,
      sleep: SLEEP.mode,
    };
  },
  on: (n, f) => {
    (hooks[n] = hooks[n] || []).push(f);
    return () => {
      hooks[n] = hooks[n].filter((g) => g !== f);
    };
  },
};
