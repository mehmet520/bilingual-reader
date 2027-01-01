// read-aloud.js - reading a page aloud (sesli-okuma-modulu skill): the text from a place on, a marked text, one sentence, or whatever the tool gives (a word, a card,
// a question); sentence by sentence, the sentence and the word marked and followed, a player bar at the bottom while it reads; two languages in turn; speed, voice,
// repeat, a pause between sentences, a sleep timer. A page with recorded audio plays the recording (also with the screen locked), every other text the browser's voice
// (Web Speech). Sentences are the page core's (PageCore.sentences), formulas are said in words (read-aloud-math.js). The page's text is never changed: the marks are
// CSS Custom Highlights. Settings rows by the settings module when the page has it. One global: ReadAloud. No network of its own; an online voice sends the text it
// reads to that voice's service. API and behaviour: README.md.
var ReadAloud = (function () {
  'use strict';
  const VERSION = '1.1.0';
  const PC = window.PageCore,
    TEXT = [],
    VOICES = {},
    ALL = [], // every instance of the page (scripts/audio_texts.mjs asks the first one what there is to record)
    OWNER = 'sesli-okuma-modulu';
  const BLOCKS = 'p, li, h1, h2, h3, h4, h5, h6, dt, dd, td, th, figcaption, blockquote, summary';
  // never read: code, drawings, what a screen reader does not say either
  const SILENT = 'pre, code.block, .katex-mathml, [aria-hidden="true"]:not(.katex-html), rt, rp';
  const NUMS = /[\u2460-\u2473\u24EA-\u24FF\u2776-\u2793]/; // circled numbers are marks, not text
  const ICON = {
    play: '<path d="M5 3.2v9.6l8-4.8z" fill="currentColor"/>',
    pause: '<path d="M5.5 3.5v9M10.5 3.5v9" stroke-width="2.4"/>',
    prev: '<path d="M12 3.5v9L5.5 8zM4 3.5v9"/>',
    next: '<path d="M4 3.5v9L10.5 8zM12 3.5v9"/>',
    swap: '<path d="M3 5.5h9l-2.5-2.5M13 10.5H4l2.5 2.5"/>',
    repeat: '<path d="M3 7V6a2 2 0 0 1 2-2h7l-2-2M13 9v1a2 2 0 0 1-2 2H4l2 2"/>',
    gear: '<circle cx="8" cy="8" r="2.2"/><path d="M8 1.8v2M8 12.2v2M1.8 8h2M12.2 8h2M3.6 3.6 5 5M11 11l1.4 1.4M12.4 3.6 11 5M5 11l-1.4 1.4"/>',
    close: '<path d="M4 4l8 8M12 4l-8 8"/>',
    speaker: '<path d="M2.5 6v4h2.6L9 13V3L5.1 6zM11 5.6a3.4 3.4 0 0 1 0 4.8M12.8 3.8a6 6 0 0 1 0 8.4"/>',
  };
  // (the settings button looks like the settings module's own)
  const svg = (n) =>
    n === 'gear' && window.SettingsPanel && SettingsPanel.icon
      ? SettingsPanel.icon('gear')
      : '<svg class="ra-ic" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">' +
        ICON[n] +
        '</svg>';
  const sayable = (t) => /[\p{L}\p{N}]/u.test(t);
  const mmss = (t) => {
    t = Math.round(t);
    return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0');
  };
  const two = (l) =>
    String(l || '')
      .slice(0, 2)
      .toLowerCase();
  const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const hasTTS = 'speechSynthesis' in window;
  const hidden = () => document.visibilityState !== 'visible';
  const elementOf = (n) => (n.nodeType === 1 ? n : n.parentElement);
  const rangeOf = (e) => {
    const r = document.createRange();
    r.selectNodeContents(e);
    return r;
  };

  function create(cfg) {
    cfg = cfg || {};
    const mt = PC.texts(TEXT, Object.assign({}, cfg, { lang: null })), // (cfg.lang: the language of a text, not of the interface)
      SP = cfg.settings || null,
      hooks = {},
      page = cfg.page || PC.pagePath();
    const el0 = (x) => (typeof x === 'string' ? document.querySelector(x) : x || null);
    const scope = () => el0(cfg.scope) || document.querySelector('main') || document.body;
    const selBlocks = cfg.blocks || BLOCKS;
    const emit = (n, d) =>
      (hooks[n] || []).slice().forEach((f) => {
        try {
          f(d || {}, api);
        } catch (e) {
          console.error(e);
        }
      });
    const note = (t, o) => PC.notify(t, o);
    const DEF = Object.assign(
      {
        readAloud: true,
        continuous: true,
        bothLanguages: false,
        toDocumentEnd: false,
        pause: false,
        pauseLength: 1,
        repeat: false,
        repeatTimes: 1,
        repeatWhat: 'each',
        wordMark: true,
      },
      cfg.defaults || {}
    );
    const has = (k) => !!(SP && SP.storageKey && SP.storageKey(k));
    const get = (k) => {
      if (has(k)) {
        const v = SP.get(k);
        if (v != null) return v;
      }
      return DEF[k];
    };

    // ================================================================ what is read: the blocks of the page, their sentences, the words said for them
    const skip = [SILENT, cfg.skip].filter(Boolean).join(', ');
    const openAll = cfg.hidden === 'open';
    // the block a place in the page belongs to, and the elements its text stands in now (cfg.parts: a layout may put the sentences of a block elsewhere)
    const blockOf = (n) => (cfg.blockOf ? cfg.blockOf(elementOf(n)) || null : elementOf(n).closest(selBlocks));
    const partsOf = (b) => (cfg.parts && cfg.parts(b)) || [b];
    const shown = (b) =>
      b.isConnected &&
      partsOf(b).some((e) => e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden');
    const closed = (b) => {
      const d = b.closest('details:not([open])');
      return (
        !!d && !(b.localName === 'summary' && b.parentElement === d && !d.parentElement.closest('details:not([open])'))
      );
    };
    const allowed = (b) => !b.closest(skip) && !b.closest(PC.FURNITURE);
    // a block the page hides only because another section is shown (cfg.away): read when reading goes on there; cfg.reveal shows its section
    const away = (b) => !!cfg.away && !!cfg.away(b);
    const readable = (b) =>
      allowed(b) && ((!closed(b) && (shown(b) || away(b))) || (openAll && !!b.closest('details, [hidden]')));
    const allBlocks = () => [...scope().querySelectorAll(selBlocks)];
    const langOf = (n) => {
      const e = elementOf(n);
      return two((cfg.lang && cfg.lang(e)) || (e.closest('[lang]') || document.documentElement).lang || 'en');
    };
    let UNITS = new WeakMap();
    // the items of a block: one a sentence, or several with one range where a sentence holds words of another language (each with its own voice). n: the sentence's place
    function itemsOf(b) {
      let U = UNITS.get(b);
      if (U) return U;
      U = [];
      // the tool's own sentences: an element each, wherever it stands
      const E = cfg.sentences && cfg.sentences(b);
      if (E && E.length) {
        E.forEach((el, n) => {
          const range = rangeOf(el);
          spoken(range, b, null, range).forEach((p) => U.push(Object.assign(p, { range, b, n, el })));
        });
        if (b.isConnected) UNITS.set(b, U);
        return U;
      }
      const own = (t) => blockOf(t) === b; // <li>Top<ul><li>Below: each is read once
      const SS = PC.sentences.of(b, { lang: langOf(b), skip, accept: own, long: cfg.long }),
        ends = rangeOf(b);
      SS.forEach((s, n) => {
        const all = s.range.cloneRange(); // an empty gap before the first or behind the last letter belongs to the sentence too
        if (!n) all.setStart(ends.startContainer, ends.startOffset);
        else all.setStart(SS[n - 1].range.endContainer, SS[n - 1].range.endOffset);
        if (n === SS.length - 1) all.setEnd(ends.endContainer, ends.endOffset);
        spoken(s.range, b, own, all).forEach((p) => U.push(Object.assign(p, { range: s.range, b, n })));
      });
      if (b.isConnected) UNITS.set(b, U);
      return U;
    }
    // what stands for an element when it is read: its own data-say (data-say-de), the tool's rule, a formula in words. null: its text
    const RULES = cfg.say || [],
      SAYS = [
        '[data-say]',
        ...['de', 'tr', 'en', 'es', 'nl', 'ar'].map((l) => '[data-say-' + l + ']'),
        ...RULES.map((r) => r.sel),
      ].join(', ');
    function words(e, lang) {
      let f = null;
      for (let n = e; n && n !== scope().parentElement; n = n.parentElement) {
        const own = n.getAttribute('data-say-' + lang) ?? n.getAttribute('data-say');
        if (own != null) return [n, own];
        const r = RULES.find((x) => n.matches(x.sel));
        if (r) {
          const v = typeof r.as === 'function' ? r.as(n, lang) : r.as && typeof r.as === 'object' ? r.as[lang] : r.as;
          if (v != null) return [n, String(v)];
        }
        if (n.matches('.katex, math')) f = n;
      }
      return f ? [f, formula(f, lang)] : null;
    }
    function formula(e, lang) {
      const how = typeof cfg.formula === 'function' ? cfg.formula(e, lang) : cfg.formula || 'words',
        M = window.ReadAloudMath;
      if (how === 'skip') return '';
      const t = how === 'words' ? M && M.say(e, lang) : how === 'name' ? null : how;
      return t || (M ? M.name(lang) : '');
    }
    // the text said for a range, in parts of one language each: [{text, lang, at: [[place in the text, node, offset] …]}]; at leads a spoken word back to its place
    function spoken(range, b, accept, all) {
      const P = [],
        R = PC.wholeFormulas(range),
        main = b ? langOf(b) : langOf(range.startContainer);
      let done = null;
      const add = (t, lang, node, off, glue) => {
        let p = P[P.length - 1],
          fresh = true;
        if (!p || p.lang !== lang) P.push((p = { text: '', lang, at: [] }));
        for (let i = 0; i < t.length; i++) {
          if (NUMS.test(t[i])) {
            fresh = true;
            continue;
          }
          if (/\s/.test(t[i])) {
            fresh = true;
            if (p.text && !p.text.endsWith(' ')) p.text += ' ';
            continue;
          }
          if (glue && !i && /[.,;:!?…)]/.test(t[i])) p.text = p.text.trimEnd(); // "x Quadrat.": no space before the mark behind a formula
          if (fresh) p.at.push([p.text.length, node, node.nodeType === 1 ? 0 : off + i]);
          fresh = false;
          p.text += t[i];
        }
      };
      let top = elementOf(R.commonAncestorContainer);
      if (top.closest('.katex, math')) top = (top.closest('.katex') || top.closest('math')).parentElement;
      // an element without text that has words of its own (a gap of an exercise) stands between the text nodes
      const mute = [...top.querySelectorAll(SAYS)].filter(
        (e) =>
          !e.textContent.trim() &&
          !e.closest(skip) &&
          (all || R).intersectsNode(e) &&
          (!b || !accept || blockOf(e) === b)
      );
      const nodes = PC.textNodes(top, { skip, accept })
        .filter((n) => R.intersectsNode(n))
        .concat(mute);
      if (mute.length) nodes.sort((x, y) => (x.compareDocumentPosition(y) & 4 ? -1 : 1));
      nodes.forEach((n) => {
        const own = elementOf(n).closest('[lang]'),
          lang = own && b && own !== b && (b.contains(own) || top.contains(own)) ? two(own.lang) : main,
          w = words(elementOf(n), lang);
        if (!w && n.nodeType === 1) return;
        if (w) {
          if (w[0] !== done) {
            done = w[0];
            if (w[1]) {
              add(' ', lang, n, 0);
              add(w[1], lang, w[0], 0);
              add(' ', lang, n, 0);
            }
          }
          return;
        }
        const glue = !!done;
        done = null;
        const a = n === R.startContainer ? R.startOffset : 0,
          z = n === R.endContainer ? R.endOffset : n.nodeValue.length;
        if (a < z) add(n.nodeValue.slice(a, z), lang, n, a, glue);
      });
      // marks between two languages go to neither; a part without a letter or digit is not said (no voice gives it a sound)
      P.forEach((p) => {
        const m = P.length > 1 ? p.text.match(/^[\s"“”„«»()[\]]+/) : null;
        if (m) {
          p.text = p.text.slice(m[0].length);
          p.at = p.at.map((x) => [x[0] - m[0].length, x[1], x[2]]);
        }
        p.text = (P.length > 1 ? p.text.replace(/[\s"“”„«»()[\]]+$/, '') : p.text).trimEnd();
      });
      return P.filter((p) => sayable(p.text));
    }
    const secOf = (b) => {
      const s = b && cfg.section ? cfg.section(b) : null;
      return s && s.nodeType ? { id: s.id, title: '', el: s } : s || null;
    };
    const secId = (b) => {
      const s = secOf(b);
      return s ? s.id : '';
    };
    // the next or previous block with something to read, in the order of the page (cfg.column(block, from): only those of its column)
    function blockStep(b, d) {
      const L = allBlocks();
      for (let i = L.indexOf(b) + d; i >= 0 && i < L.length; i += d)
        if ((!cfg.column || cfg.column(L[i], b)) && readable(L[i]) && itemsOf(L[i]).length) return L[i];
      return null;
    }

    // ================================================================ the queue. S.src: a place in the page {b: block, U: its items, k}, or a list {L: items, i}
    // lim: 's' only this sentence, 'b' this block; rep: how often the unit was read already; st: where it all began; alt: the other language's turn (P: its items, pi)
    const S = {
      st: 'idle',
      src: null,
      u: null,
      gen: 0,
      timer: 0,
      vt: 0,
      cx: 0,
      follow: true,
      was: true,
      wl: null,
      skip: new Set(),
      sel: null,
      selT: 0,
      boff: 0,
      bi: 0,
      ir: 0,
      kick: false,
      ended: null,
      lang: '',
    };
    const U = (s) => s.U || (s.U = itemsOf(s.b));
    function cur() {
      const s = S.src;
      if (!s) return null;
      if (s.alt) {
        const q = s.P[s.pi];
        if (q && (!q.b || q.b.isConnected)) return q;
        s.alt = 0;
        s.P = null;
      }
      if (s.L) return s.L[s.i] || null;
      return s.b.isConnected ? U(s)[Math.min(s.k, U(s).length - 1)] || null : null;
    }
    const list = (s) => (s.L ? [s.L, s.i] : [U(s), s.k]);
    const same = (x, y) => !!x && !!y && x.n === y.n && x.b === y.b;
    const lastPart = (s) => {
      const [A, i] = list(s);
      return !same(A[i], A[i + 1]);
    };
    const sentenceStart = (A, i) => {
      while (i > 0 && same(A[i - 1], A[i])) i--;
      return i;
    };
    // one item on; auto: reading goes on by itself (the limits hold), else the reader moves, a whole sentence
    function step(d, auto, s = S.src) {
      if (!s) return false;
      const [A, i0] = list(s);
      let i = i0 + d;
      if (!auto) {
        while (same(A[i], A[i0])) i += d;
        if (d < 0 && A[i]) i = sentenceStart(A, i);
      } else if (s.lim === 's' && lastPart(s)) return false;
      if (A[i]) {
        if (s.L) s.i = i;
        else s.k = i;
        return true;
      }
      if (s.L || (auto && s.lim === 'b')) return false;
      const b = blockStep(s.b, d);
      if (!b) return false;
      if (auto && cfg.stopAtSection && cfg.stopAtSection() && !get('toDocumentEnd') && secId(b) !== secId(s.b)) {
        s.end = 'section';
        return false;
      }
      s.b = b;
      s.U = null;
      s.k = d > 0 ? 0 : sentenceStart(itemsOf(b), itemsOf(b).length - 1);
      return true;
    }
    function stepBlock(d) {
      const s = S.src;
      if (s.L) return step(d);
      const b = blockStep(s.b, d);
      if (b) {
        s.b = b;
        s.U = null;
        s.k = 0;
      }
      return !!b;
    }
    const repN = () => (get('repeat') ? 1 + Math.max(1, Math.round(get('repeatTimes'))) : 1);
    const gapS = () => (get('pause') ? Math.max(0.3, +get('pauseLength') || 1) : 0);
    // what is repeated: a list (a marked text) as a whole; a click that reads only one sentence or block: that one
    const unit = (s) => {
      const w = get('repeatWhat');
      return s.L
        ? 'whole'
        : w === 'whole' && s.lim
          ? s.lim === 'b'
            ? 'block'
            : 'each'
          : w === 'block' || w === 'whole'
            ? w
            : 'each';
    };
    function unitEnd(s) {
      const u = unit(s),
        [A, i] = list(s);
      if (!lastPart(s)) return false;
      if (u === 'each') return true;
      return u === 'block' ? !A[i + 1] : !step(1, true, Object.assign({}, s));
    }
    function unitStart(s) {
      const u = unit(s);
      if (u === 'whole') {
        if (s.L) s.i = s.st.i;
        else {
          s.b = s.st.b;
          s.U = null;
          s.k = s.st.k;
        }
        return;
      }
      s.k = u === 'block' ? 0 : sentenceStart(U(s), s.k);
    }
    // the other language of a sentence: the tool's pair(range, block) says where it stands; two sentences with one counterpart are read before it
    function pairOf(x) {
      if (!cfg.pair || !x || !x.b || !x.range || (cfg.paired && !cfg.paired())) return null;
      let p = null;
      try {
        p = cfg.pair(x.range, x.b);
      } catch (e) {
        console.error(e);
      }
      if (p && p.nodeType) p = { el: p };
      return p && (p.range || p.el || p.text) ? p : null;
    }
    const samePair = (p, q) =>
      !!p &&
      !!q &&
      (p.range && q.range
        ? p.range.compareBoundaryPoints(0, q.range) === 0 && p.range.compareBoundaryPoints(2, q.range) === 0
        : p.el
          ? p.el === q.el
          : p.text === q.text);
    const crosses = (a, r) => a.compareBoundaryPoints(3, r) < 0 && a.compareBoundaryPoints(1, r) > 0; // a begins before r ends and ends after r begins
    function pairItems(p) {
      const r = p.range || (p.el ? rangeOf(p.el) : null);
      if (!r) return p.text ? [{ text: p.text, lang: two(p.lang), at: [], range: null, b: null, n: 0 }] : [];
      const e = elementOf(r.startContainer),
        b = blockOf(e) || p.el || e,
        own = p.sentences ? itemsOf(b).filter((x) => x.el && p.sentences.includes(x.el)) : [],
        A = own.length ? own : itemsOf(b).filter((x) => crosses(x.range, r));
      return A.length ? A : spoken(r, b).map((q) => Object.assign(q, { range: r, b, n: 0 }));
    }
    // where a counterpart stands: one range, or one for each of its sentences where others lie between them
    function pairRanges(p) {
      const r = p.range || (p.el ? rangeOf(p.el) : null),
        L = p.sentences || [];
      return !r ? [] : L.length > 1 && !r.intersectsNode(L[L.length - 1]) ? L.map(rangeOf) : [r];
    }
    const both = (s) => !!cfg.pair && !!get('bothLanguages') && !s.L;
    function advance(s) {
      if (s.alt) {
        if (s.pi < s.P.length - 1) {
          s.pi++;
          return true;
        }
        s.alt = 0;
        s.P = null;
      } else if (both(s) && lastPart(s)) {
        const p = pairOf(U(s)[s.k]),
          y = U(s)[s.k + 1];
        if (p && y && !s.lim && samePair(p, pairOf(y))) {
          s.k++;
          return true;
        }
        const P = p ? pairItems(p) : [];
        if (P.length) {
          s.alt = 1;
          s.P = P;
          s.pi = 0;
          return true;
        }
      }
      const end = unitEnd(s);
      if (end && s.rep < repN() - 1) {
        s.rep++;
        unitStart(s);
        if (both(s) && unit(s) === 'each') while (s.k > 0 && samePair(pairOf(U(s)[s.k]), pairOf(U(s)[s.k - 1]))) s.k--;
        return true;
      }
      if (!step(1, true)) return false;
      if (end && unit(s) !== 'whole') s.rep = 0;
      return true;
    }
    function adv() {
      if (S.st !== 'play') return;
      const s = S.src,
        x0 = cur();
      if (!s) {
        stop();
        return;
      }
      if (!advance(s)) {
        finish();
        return;
      }
      const x = cur();
      if (sleepDue(x0, x)) {
        halt();
        setState('pause');
        SLEEP.mode = 'off';
        SLEEP.until = 0;
        sleepDraw();
        mark(x);
        ui();
        note(mt('Sleep timer: reading paused.'), { stay: true });
        return;
      }
      if (x0 && x.b && x0.b && secId(x0.b) !== secId(x.b)) emit('section', { section: secOf(x.b) });
      // a part of the same sentence follows without a pause. The recording has a silence of its own around each sentence (pad): the pause gets shorter by it, so only
      // the setting decides what is heard. After a recording in another language its trailing silence is waited for: the decision fell at the end of the speech
      const c = clip(x),
        g = x0 && x0.range && x0.range === x.range ? 0 : gapS(),
        w = g - (c ? padSum(x.lang) : 0),
        sw = c && AU.last && AU.el && AU.lang && AU.lang !== x.lang ? padTail(AU.lang) : 0;
      if (w < 0.02 && sw < 0.02) {
        sayCur();
        return;
      }
      mark(x);
      ui();
      if (w < 0.02) {
        if (!(hidden() && audGap(sw))) later(sw);
        return;
      }
      if (c && AU.el && AU.lang === x.lang && hidden() && audGap(w)) return;
      later(c ? Math.max(0, g - (padSum(x.lang) - padTail(x.lang))) : g);
    }
    function later(sec) {
      clearTimeout(S.timer);
      S.timer = setTimeout(() => {
        if (S.st === 'play') sayCur();
      }, sec * 1000);
    }

    // ================================================================ the browser's voices. Quality: 2 high quality on the device (Premium, Enhanced, Siri), 1 online natural
    // (Edge "Online (Natural)", Google), 0 ordinary. Automatic: the system's voice when it is of high quality, a high-quality one of the device, an online one, any
    const AUD = (typeof cfg.audio === 'function' ? cfg.audio() : cfg.audio) || {};
    const NOVELTY = new Set(VOICES.novelty || []),
      LOC = Object.assign({}, VOICES.locales, cfg.locales);
    let CHOICE = {},
      BROKEN = {},
      FAILS = {},
      RECCHOICE = {},
      PLACE = null;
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
    const quality = (v) =>
      /premium|enhanced|siri|neural/i.test(v.name) && v.localService
        ? 2
        : !v.localService && /natural|neural|google/i.test(v.name)
          ? 1
          : 0;
    const tag = (v) => v.lang.replace('_', '-').toLowerCase();
    const fits = (v, l) =>
      (LOC[l] ? LOC[l].some((x) => x.toLowerCase() === tag(v)) : tag(v).slice(0, 2) === l) &&
      (v.localService !== false || quality(v) === 1) &&
      !NOVELTY.has(v.name) &&
      !/\([^()]*\(/.test(v.name);
    // a voice that failed twice is left out for seven days, or until the browser's next version
    const broken = (uri) => {
      const b = BROKEN[uri];
      return !!b && b[2] === navigator.userAgent && Date.now() - b[1] < 7 * 864e5;
    };
    const voicesOf = (l) =>
      hasTTS ? speechSynthesis.getVoices().filter((v) => fits(v, l) && !broken(v.voiceURI)) : [];
    const rank = (v, l) =>
      [2, 1, 0][quality(v)] * 4 +
      (cfg.prefer && !cfg.prefer(v, l) ? 2 : 0) +
      (LOC[l] && tag(v) !== LOC[l][0].toLowerCase() ? 1 : 0);
    const byRank = (vs, l) => vs.slice().sort((a, b) => rank(a, l) - rank(b, l) || a.name.localeCompare(b.name));
    function autoVoice(l, vs) {
      const by = (q) =>
          byRank(
            vs.filter((v) => quality(v) === q),
            l
          )[0],
        loc = vs.filter((v) => v.localService !== false);
      return (
        vs.find((v) => v.default && quality(v) === 2) ||
        by(2) ||
        (navigator.onLine !== false ? by(1) : null) ||
        loc.find((v) => v.default) ||
        byRank(loc, l)[0] ||
        vs[0] ||
        null
      );
    }
    const chosen = (l) => (AUD[l] ? RECCHOICE[l] || 'recorded' : (CHOICE[l] && CHOICE[l].voice) || '');
    const voiceFor = (l) => {
      const vs = voicesOf(l).filter((v) => !S.skip.has(v.voiceURI)),
        id = chosen(l);
      return vs.find((v) => v.voiceURI === id) || autoVoice(l, vs);
    };
    const rateOf = (l) => {
      const r = CHOICE[l] && CHOICE[l].rate;
      return r > 0 ? r : 1;
    };
    function langs() {
      const f = typeof cfg.languages === 'function' ? cfg.languages() : cfg.languages;
      if (f) return f.map(two);
      const s = new Set([langOf(scope()), ...Object.keys(AUD)]);
      scope()
        .querySelectorAll('[lang]')
        .forEach((e) => s.add(two(e.lang)));
      return [...s].filter(Boolean);
    }
    const langNow = () => {
      const x = cur();
      return x ? x.lang : S.lang || langs()[0];
    };
    function langName(l) {
      try {
        return new Intl.DisplayNames([mt.lang()], { type: 'language' }).of(l) || l;
      } catch (e) {
        return l;
      }
    }
    function short(v) {
      const n = v.name,
        m = n.match(/^Microsoft (\S+)(?: Online)?/);
      if (m) return m[1] + ' · Microsoft';
      if (/^Google /.test(n)) return n.replace(/^Google\s*/, '') + ' · Google';
      const b = n.replace(/\s*\((Enhanced|Premium|Siri)\)/i, '').replace(/\s*\(.*\)$/, '');
      return quality(v) === 2 ? b + ' · ' + mt('high quality') : b;
    }
    function noVoice(l) {
      if (!hasTTS) {
        note(mt('This browser cannot read aloud.'), { stay: true });
        return true;
      }
      if (!speechSynthesis.getVoices().length || voicesOf(l).length) return false;
      note(
        mt(
          'No {l} voice on this device. Add one in the system settings for speech or spoken content (Mac: System Settings > Accessibility > Read & Speak > System voice).',
          { l: langName(l) }
        ),
        { stay: true }
      );
      return true;
    }
    // the first failure: another voice reads for now; the second in a row: the voice leaves the list for a week
    function voiceFailed(v, why) {
      const u = v.voiceURI,
        l = langNow();
      FAILS[u] = (FAILS[u] || 0) + 1;
      S.skip.add(u);
      S.u = null;
      if (FAILS[u] >= 2) {
        delete FAILS[u];
        BROKEN[u] = [why, Date.now(), navigator.userAgent];
        recB.save();
        voicesDraw();
        note(mt('{v} does not work in this browser; it is out of the voice list for a week.', { v: short(v) }));
      } else note(mt('{v} did not work; another voice reads for now.', { v: short(v) }));
      emit('error', { why, voice: v.name });
      if (voicesOf(l).some((x) => !S.skip.has(x.voiceURI))) play();
      else trouble(mt('No working {l} voice in this browser.', { l: langName(l) }), why);
    }
    function trouble(text, why) {
      pause();
      S.skip.clear();
      note(text, { stay: true });
      emit('error', { why });
    }

    // ================================================================ saying one item. Each sentence is an utterance of its own: Chrome and Edge cut a long one at about 15 s.
    // Pause is cancel and remember (pause() ends the utterance on Android and hangs elsewhere); after a cancel a new one waits about 80 ms (Safari dropped its events)
    const cancel = () => {
      if (hasTTS) {
        speechSynthesis.cancel();
        S.cx = Date.now();
      }
    };
    function sayCur(from = 0) {
      clearTimeout(S.timer);
      const x = cur();
      if (!x) {
        stop();
        return;
      }
      S.lang = x.lang;
      mark(x);
      savePlace(false);
      emit('unit', { unit: x });
      if (!from && audSay(x)) return;
      if (!hasTTS) {
        pause();
        noVoice(x.lang);
        return;
      }
      const u = new SpeechSynthesisUtterance(from ? x.text.slice(from) : x.text),
        v = voiceFor(x.lang),
        g = ++S.gen;
      u.lang = v ? v.lang : (LOC[x.lang] || [x.lang])[0];
      if (v) u.voice = v;
      u.rate = rateOf(x.lang);
      S.boff = from;
      S.bi = 0;
      u.onboundary = (e) => {
        if (g !== S.gen || e.name === 'sentence') return;
        S.bi = e.charIndex;
        word(x, from + e.charIndex, e.charLength);
      };
      u.onstart = () => {
        if (g === S.gen) {
          clearTimeout(S.vt);
          S.kick = false;
        }
        if (v) delete FAILS[v.voiceURI];
      };
      u.onend = () => {
        if (g !== S.gen) return;
        clearTimeout(S.vt);
        S.u = null;
        S.ir = 0;
        savePlace(true);
        adv();
      };
      // our own cancels raise S.gen first. 'interrupted' here comes from the browser itself (Edge on the Mac cut the first utterance 2 ms after its start): twice again
      u.onerror = (e) => {
        if (g !== S.gen) return;
        clearTimeout(S.vt);
        S.u = null;
        if (e.error === 'interrupted' || e.error === 'canceled') {
          if (S.st !== 'play') return;
          if (++S.ir <= 2) {
            S.cx = Date.now();
            S.timer = setTimeout(() => {
              if (S.st === 'play') sayCur(S.boff);
            }, 150);
            return;
          }
          S.ir = 0;
          trouble(mt('The browser interrupted the reading. Press ▶ again.'), e.error);
          return;
        }
        if (v && (e.error === 'synthesis-failed' || e.error === 'voice-unavailable')) {
          voiceFailed(v, e.error);
          return;
        }
        trouble(
          e.error === 'not-allowed'
            ? mt('The browser starts reading only after a click. Press ▶ again.')
            : mt('Reading stopped ({e}).', { e: e.error }),
          e.error
        );
      };
      // a voice that does not start (an online one needs longer): once again after a cancel, then another voice; not judged while the page is hidden
      clearTimeout(S.vt);
      S.vt = setTimeout(
        () => {
          if (g !== S.gen || S.u !== u || S.st !== 'play' || hidden()) return;
          const dead = !speechSynthesis.speaking;
          S.u = null;
          S.gen++;
          cancel();
          if (!S.kick) {
            S.kick = true;
            S.timer = setTimeout(() => {
              if (S.st === 'play') sayCur();
            }, 120);
            return;
          }
          S.kick = false;
          if (v && dead) voiceFailed(v, 'did not start');
          else trouble(mt('The browser’s speech did not start. Press ▶ again.'), 'did not start');
        },
        v && v.localService === false ? (S.kick ? 6000 : 4000) : S.kick ? 3000 : 1500
      );
      S.u = u;
      if (speechSynthesis.paused) speechSynthesis.resume(); // an engine left paused (seen in Chrome without a pause() call)
      speechSynthesis.speak(u);
      ui();
    }

    // ================================================================ recorded audio: one file a language with a table {text: [start, end]}. It plays with the screen locked too,
    // play / pause / next / previous on the lock screen (Media Session). Only saying one item differs; what is not in the recording is read by the browser's voice.
    // Taken over from Bilingual Reader's reading page, where each line answers something measured on an iPhone: change nothing here without trying it there
    const AU = {
        el: null,
        lang: '',
        url: {},
        last: null,
        timer: 0,
        mt: 0,
        kt: 0,
        wt: 0,
        tap: null,
        self: new WeakSet(),
      },
      recorded = Object.keys(AUD).length > 0;
    const clip = (x) => (x && AUD[x.lang] && chosen(x.lang) === 'recorded' && AUD[x.lang].t[x.text]) || null;
    const padTail = (l) => {
        const p = AUD[l] && AUD[l].pad;
        return p ? +p[1] || 0 : 0;
      },
      padSum = (l) => {
        const p = AUD[l] && AUD[l].pad;
        return p ? (+p[0] || 0) + (+p[1] || 0) : 0;
      };
    function audUrl(l) {
      if (AU.url[l]) return AU.url[l];
      const a = AUD[l],
        b64 = typeof a.b64 === 'function' ? a.b64() : a.b64;
      if (!b64) return (AU.url[l] = a.src);
      const s = atob(b64.trim()),
        b = new Uint8Array(s.length);
      for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i);
      return (AU.url[l] = URL.createObjectURL(new Blob([b], { type: a.mime || 'audio/mp4' })));
    }
    const ours = () => !!S.u && !!(S.u.aud || S.u.gap);
    function audWire(a) {
      a.preload = 'auto';
      const me = () => a === AU.el;
      a.addEventListener('timeupdate', () => {
        if (me()) {
          audTick();
          audWord();
        }
      });
      a.addEventListener('ended', () => {
        if (me()) audTick();
      });
      // paused from outside (phone, headphones, lock screen): reading pauses too. Our own pause is flagged, its event comes later
      a.addEventListener('pause', () => {
        if (AU.self.has(a)) {
          AU.self.delete(a);
          return;
        }
        if (me() && a.paused && S.st === 'play' && ours()) pause();
      });
      a.addEventListener('play', () => {
        if (me() && S.st === 'pause' && ours()) {
          clearTimeout(AU.mt);
          a.muted = false;
          audGo();
        }
      });
      return a;
    }
    function audEl(l) {
      let a = AU.el;
      if (!a) a = AU.el = audWire(new Audio());
      // a new source drops a pending pause event: a flag left standing would swallow the next real one (a call, the headphones)
      if (AU.lang !== l) {
        AU.lang = l;
        AU.last = null;
        AU.self.delete(a);
        a.src = audUrl(l);
      }
      return a;
    }
    function audPause(a, mute) {
      if (!a || a.paused) return;
      AU.self.add(a);
      if (mute) a.muted = true;
      a.pause();
    }
    function audGo() {
      tapOff();
      setState('play');
      wake(true);
      if (S.u && S.u.x) audMeta(S.u.x);
      audArm();
      ui();
    }
    const ASess = navigator.audioSession,
      playback = () => {
        try {
          if (ASess && ASess.type !== 'playback') ASess.type = 'playback';
        } catch (e) {}
      };
    if (recorded) {
      playback();
      ['pointerdown', 'keydown'].forEach((t) => addEventListener(t, playback, { capture: true, once: true }));
    }
    // in a home screen app the audio ran on unheard after ⏸ ▶ on the lock screen: the session is set anew and the element made anew at the same place
    function audRenew() {
      const o = AU.el,
        t = o.currentTime,
        r = o.playbackRate,
        src = o.src,
        a = audWire(new Audio());
      try {
        if (ASess) {
          ASess.type = 'transient';
          ASess.type = 'playback';
        }
      } catch (e) {}
      a.src = src;
      a.currentTime = t;
      try {
        a.playbackRate = r;
      } catch (e) {}
      a.preservesPitch = true;
      AU.el = a;
      a.addEventListener(
        'loadedmetadata',
        () => {
          if (Math.abs(a.currentTime - t) > 0.2) a.currentTime = t;
        },
        { once: true }
      );
      try {
        o.pause();
        o.removeAttribute('src');
        o.load();
      } catch (e) {}
      return a;
    }
    // a seek while playing came late on iOS (the next sentence's first syllable was heard): muted until it is done, 0.8 s at most
    function audSeek(a, t) {
      if (!a.paused && Math.abs(a.currentTime - t) > 0.05) {
        a.muted = true;
        const un = () => {
          a.removeEventListener('seeked', un);
          clearTimeout(AU.mt);
          a.muted = false;
        };
        a.addEventListener('seeked', un);
        clearTimeout(AU.mt);
        AU.mt = setTimeout(un, 800);
      }
      a.currentTime = t;
    }
    // play() refused (no user gesture: a home screen shortcut, the lock screen): reading waits at its place and goes on with the next touch or key
    function tapOff() {
      if (AU.tap) {
        removeEventListener('pointerdown', AU.tap, true);
        removeEventListener('keydown', AU.tap, true);
        AU.tap = null;
      }
    }
    function audPlay(a, g) {
      const p = a.play();
      if (p && p.catch)
        p.catch((e) => {
          if (g !== S.gen || !S.u || e.name === 'AbortError') return;
          if (e.name === 'NotAllowedError' && ours()) {
            clearTimeout(AU.timer);
            setState('pause');
            ui();
            note(mt('Tap anywhere to go on reading.'));
            tapOff();
            AU.tap = (ev) => {
              tapOff();
              if ((ev.target && ev.target.closest && ev.target.closest('.ra-bar')) || ev.key === ' ') return;
              if (S.st === 'pause' && audSoft()) audResume();
            };
            addEventListener('pointerdown', AU.tap, true);
            addEventListener('keydown', AU.tap, true);
            return;
          }
          S.u = null;
          trouble(mt('Reading stopped ({e}).', { e: e.name }), e.name);
        });
    }
    function audSay(x) {
      const c = clip(x);
      if (!c) return false;
      const a = audEl(x.lang),
        g = ++S.gen,
        r = rateOf(x.lang);
      // only when it changes: iOS stops the sound for a moment at every assignment
      if (a.playbackRate !== r) {
        try {
          a.playbackRate = r;
        } catch (e) {
          a.playbackRate = Math.min(Math.max(r, 0.0625), 16);
        }
      }
      if (a.preservesPitch !== true) a.preservesPitch = true;
      if ('webkitPreservesPitch' in a && a.webkitPreservesPitch !== true) a.webkitPreservesPitch = true;
      // it follows right after the last one in the file: the sound flows on without a stop
      const flow = !a.paused && AU.last && AU.last[1] === c[0] && a.currentTime >= c[0] - 0.3;
      if (flow || a.paused) {
        clearTimeout(AU.mt);
        a.muted = false;
      }
      if (!flow) audSeek(a, c[0]);
      S.u = { aud: c, g, x };
      audMeta(x);
      audPlay(a, g);
      audArm();
      ui();
      clearTimeout(AU.kt);
      AU.kt = setTimeout(() => {
        if (g === S.gen && S.st === 'play' && S.u && S.u.aud && a.currentTime <= c[0] + 0.01) audPlay(a, g);
      }, 1200);
      return true;
    }
    // the sentence ends where its speech ends, before the recording's trailing silence: iOS plays about 0.2 s from its buffer after a stop
    const audEnd = (u) => (u.aud ? u.aud[1] - padTail(u.x.lang) : Math.min(u.end, u.sil[1] - 0.05));
    function audArm() {
      clearTimeout(AU.timer);
      const u = S.u,
        a = AU.el;
      if (ours() && a)
        AU.timer = setTimeout(audTick, Math.max(20, ((audEnd(u) - a.currentTime) / (a.playbackRate || 1)) * 1000));
    }
    function audTick() {
      const u = S.u,
        a = AU.el;
      if (!ours() || u.g !== S.gen || S.st !== 'play') return;
      if (a.currentTime < audEnd(u) - 0.02 && !a.ended) {
        audArm();
        return;
      }
      clearTimeout(AU.timer);
      if (u.gap) {
        // a wait longer than the silence goes back to its start
        if (u.end > u.sil[1] - 0.05) {
          u.end -= Math.max(0.05, a.currentTime - u.sil[0]);
          audSeek(a, u.sil[0]);
          if (a.paused || a.ended) audPlay(a, u.g);
          audArm();
          return;
        }
        S.u = null;
        sayCur();
        return;
      }
      S.u = null;
      AU.last = u.aud;
      savePlace(true);
      adv();
      if (!ours()) {
        audPause(a, true);
        AU.last = null;
      }
    }
    // a pause with the screen locked: the sound runs on in the silence at the file's end (sil); iOS freezes a page whose sound has stopped
    function audGap(w) {
      const a = AU.el,
        Z = AUD[AU.lang] && AUD[AU.lang].sil;
      if (!a || !Z) return false;
      const g = ++S.gen;
      S.u = { gap: true, g, sil: Z, end: Z[0] + w * (a.playbackRate || 1) };
      AU.last = null;
      audSeek(a, Z[0]);
      if (a.paused) audPlay(a, g);
      audArm();
      return true;
    }
    function audStop() {
      clearTimeout(AU.timer);
      AU.last = null;
      audPause(AU.el, true);
    }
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
    const audSoft = () =>
      S.st === 'pause' &&
      !!AU.el &&
      !!S.u &&
      (S.u.gap ? !!clip(cur()) : !!S.u.aud && S.u.x.text === (cur() || {}).text && clip(S.u.x) === S.u.aud);
    const homeApp = () => {
      try {
        return matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
      } catch (e) {
        return false;
      }
    };
    function audResume() {
      const u = S.u;
      clearTimeout(AU.mt);
      playback();
      const a = homeApp() ? audRenew() : AU.el,
        r = rateOf(u.x ? u.x.lang : AU.lang);
      a.muted = false;
      audPlay(a, u.g);
      if (a.playbackRate !== r)
        try {
          a.playbackRate = r;
        } catch (e) {}
      audGo();
    }
    // the word being heard: the recording's own table {text: [[seconds from the sentence's start, place in the text], …]}
    function audWord() {
      const u = S.u,
        W = u && u.aud && AUD[u.x.lang].w && AUD[u.x.lang].w[u.x.text];
      if (!W) return;
      const t = AU.el.currentTime - u.aud[0];
      let k = -1;
      W.forEach((w, i) => {
        if (w[0] <= t + 0.03) k = i;
      });
      // the next word comes by a timer: 'timeupdate' is there about four times a second, a word is often shorter
      clearTimeout(AU.wt);
      if (W[k + 1] && !AU.el.paused)
        AU.wt = setTimeout(audWord, Math.max(20, ((W[k + 1][0] - t) / (AU.el.playbackRate || 1)) * 1000));
      if (k >= 0 && u.w !== k) {
        u.w = k;
        word(u.x, W[k][1], 0);
      }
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

    // ================================================================ play, pause, stop, go
    function setState(st) {
      const was = S.st;
      S.st = st;
      if (was !== st) emit(st === 'play' ? 'start' : st === 'pause' ? 'pause' : 'stop', {});
    }
    const clearAll = () => {
      clearTimeout(S.timer);
      clearTimeout(S.vt);
      clearTimeout(AU.timer);
      clearTimeout(AU.kt);
      clearTimeout(AU.wt);
    };
    // another open page that starts to read makes this one pause: two voices at once help nobody
    const ID = Math.random().toString(36).slice(2),
      others = PC.tabs('read-aloud', (d) => {
        if (d && S.st === 'play') pause();
      });
    function play() {
      const x = cur(),
        c = clip(x);
      if (!x) return;
      if (!c && hasTTS && !S.u && (speechSynthesis.speaking || speechSynthesis.pending)) cancel(); // an engine that is stuck
      if (!c && noVoice(x.lang)) {
        if (S.st === 'play') pause();
        return;
      }
      open();
      setState('play');
      tapOff();
      wake(true);
      clearTimeout(S.timer);
      others.say({ from: ID });
      // a recording starts at once: iOS takes the first play() only inside the touch, and the first speak() too
      const wait = c ? 0 : S.u ? 80 : Math.max(0, 80 - (Date.now() - S.cx));
      if (S.u) {
        S.gen++;
        S.u = null;
        audStop();
        cancel();
      }
      if (wait) {
        mark(x);
        ui();
        later(wait / 1000);
      } else sayCur();
    }
    function halt() {
      tapOff();
      audStop();
      S.kick = false;
      S.gen++;
      if (hasTTS && S.u && !ours()) cancel();
      S.u = null;
      clearAll();
      wake(false);
    }
    function pause() {
      tapOff();
      if (S.st !== 'play') return;
      if (ours() && AU.el) {
        clearAll();
        setState('pause');
        audPause(AU.el);
        wake(false);
      } else {
        halt();
        setState('pause');
      }
      ui();
    }
    function resume() {
      if (S.st !== 'pause' || !cur()) {
        start();
        return;
      }
      S.follow = true;
      S.was = true;
      if (cur().range) follow(cur());
      if (audSoft()) audResume();
      else play();
    }
    function stop() {
      halt();
      S.skip.clear();
      setState('idle');
      S.src = null;
      mark(null);
      ui();
    }
    // the end of the text: the bar stays with Read Again
    function finish() {
      const s = S.src;
      halt();
      S.skip.clear();
      setState('idle');
      S.ended = s;
      S.src = null;
      mark(null);
      ui();
      emit('end', {});
      PC.say(mt(s.end ? 'End of the section' : 'End of the text'));
    }
    function toggle() {
      if (S.st === 'play') pause();
      else if (S.st === 'pause') resume();
      else start();
    }
    // the button and the key: a text marked since reading began is read, else start, pause, go on
    function press() {
      const r = live();
      if (r && !(S.src && S.src.from === String(r))) readRange(r);
      else toggle();
    }
    function moved() {
      mark(cur());
      savePlace(false);
      if (S.st === 'play') {
        play();
        return;
      }
      if (S.u) {
        S.gen++;
        S.u = null;
        audStop();
      }
      emit('unit', { unit: cur() });
      ui();
    }
    function nav(d, what) {
      const s = S.src;
      if (!s) return;
      s.alt = 0;
      s.P = null;
      s.lim = null;
      let ok;
      if (what === 'section' && !s.L) {
        const id = secId(s.b);
        let b = s.b;
        do b = blockStep(b, d);
        while (b && secId(b) === id);
        ok = !!b;
        if (b) {
          s.b = b;
          s.U = null;
          s.k = 0;
        }
      } else ok = what === 'block' ? stepBlock(d) : step(d);
      if (!ok) return;
      if (unit(s) !== 'whole') s.rep = 0;
      S.follow = true;
      moved();
    }
    // the other language goes on from the same sentence, and it is the first one from now on
    function other() {
      const s = S.src,
        x = cur();
      if (!s || !x) {
        note(mt('Nothing is being read.'));
        return;
      }
      const P = s.alt ? s.P.slice(s.pi) : pairItems(pairOf(x) || {});
      if (!P.length || !P[0].b) {
        note(mt('This sentence has no other language here.'));
        return;
      }
      const b = P[0].b,
        k = Math.max(0, itemsOf(b).indexOf(P[0]));
      S.src = { b, k, lim: s.lim, rep: s.rep, st: { b, k } };
      moved();
    }
    // the language ⇄ goes on in
    function otherLang(s, x) {
      if (s.alt) return U(s)[s.k].lang;
      const p = pairOf(x);
      return p ? two(p.lang) || pairItems(p)[0]?.lang || '' : '';
    }
    function begin(s) {
      halt();
      s.rep = 0;
      s.st = { b: s.b, k: s.k, i: s.i };
      S.src = s;
      S.ended = null;
      S.follow = true;
      play();
    }

    // ---- where reading starts: the sentence at a point, in an element, at the reading line (a third below the bar), the last place
    const topEdge = () => {
      const h = el0(cfg.bar) || document.querySelector('header');
      if (!h) return 0;
      const r = h.getBoundingClientRect(),
        p = getComputedStyle(h).position;
      return p === 'sticky' || p === 'fixed' ? Math.max(0, r.bottom) : 0;
    };
    const bottomEdge = () => innerHeight - (B.hidden ? 0 : B.offsetHeight);
    const rectOf = (x) => {
      const r = x && x.range ? x.range.getBoundingClientRect() : null;
      return r && r.height ? r : null;
    };
    const visible = (x) => {
      const r = rectOf(x);
      return !!r && r.bottom > topEdge() && r.top < bottomEdge();
    };
    function atLine() {
      const line = topEdge() + (bottomEdge() - topEdge()) / 3,
        L = allBlocks().filter((b) => (!cfg.starts || cfg.starts(b)) && readable(b) && shown(b)),
        ok = (b) => itemsOf(b).length > 0;
      const b = L.find((x) => x.getBoundingClientRect().bottom > line && ok(x)) || L.reverse().find(ok);
      if (!b) return null;
      const A = itemsOf(b),
        k = A.findIndex((x) => {
          const r = rectOf(x);
          return r && r.bottom > line;
        });
      return { b, k: sentenceStart(A, Math.max(0, k)) };
    }
    function atPoint(b, x, y) {
      const A = itemsOf(b),
        c = document.caretPositionFromPoint
          ? document.caretPositionFromPoint(x, y)
          : document.caretRangeFromPoint
            ? document.caretRangeFromPoint(x, y)
            : null,
        n = c && (c.offsetNode || c.startContainer);
      const on = (i) =>
        [...i.range.getClientRects()].some((r) => y >= r.top && y <= r.bottom && x >= r.left - 2 && x <= r.right + 2);
      const k =
        n && blockOf(n) === b ? A.findIndex((i) => on(i) && i.range.isPointInRange(n, c.offset ?? c.startOffset)) : -1;
      return k >= 0 ? k : A.findIndex(on);
    }
    function start() {
      const q = selection();
      if (q) {
        readRange(q);
        return;
      }
      const p = findPlace();
      let s = null;
      if (p && visible(itemsOf(p.b)[p.k])) {
        s = { b: p.b, k: p.k };
        if (p.done && !step(1, false, s)) s = null;
      }
      s = s || atLine();
      if (!s) {
        note(mt('There is nothing to read here.'));
        return;
      }
      s.lim = null;
      begin(s);
    }
    // the items of a range: the sentences it touches, cut at its ends
    function itemsIn(r) {
      const e = elementOf(r.commonAncestorContainer),
        one = blockOf(e),
        inside = one && !one.querySelector(selBlocks),
        Bs = inside ? [one] : allBlocks().filter((b) => r.intersectsNode(b) && readable(b)),
        out = [];
      const own = (b) => (t) => blockOf(t) === b;
      let n = 0;
      Bs.forEach((b) => {
        let last = null;
        itemsOf(b).forEach((x) => {
          if (x.range === last || !crosses(x.range, r)) return;
          last = x.range;
          const c = x.range.cloneRange();
          if (c.compareBoundaryPoints(0, r) < 0) c.setStart(r.startContainer, r.startOffset);
          if (c.compareBoundaryPoints(2, r) > 0) c.setEnd(r.endContainer, r.endOffset);
          const P = spoken(c, b, own(b));
          if (P.length) n++;
          P.forEach((p) => out.push(Object.assign(p, { range: c, b, n })));
        });
      });
      if (!Bs.length)
        PC.sentences.of(e, { lang: langOf(e) }).forEach((s, i) => {
          if (crosses(s.range, r))
            spoken(s.range, e).forEach((p) => out.push(Object.assign(p, { range: s.range, b: null, n: i })));
        });
      return out;
    }
    const live = () => {
      const s = getSelection();
      return s &&
        !s.isCollapsed &&
        s.rangeCount &&
        scope().contains(s.getRangeAt(0).commonAncestorContainer) &&
        String(s).trim()
        ? s.getRangeAt(0)
        : null;
    };
    const selection = () => live() || (S.sel && S.sel.startContainer.isConnected ? S.sel : null);
    function readList(L, from) {
      if (!L.length) {
        note(mt('There is nothing to read here.'));
        return false;
      }
      begin({ L, i: 0, k: 0, lim: null, from: from || '' });
      return true;
    }
    const readRange = (r) => readList(itemsIn(r.cloneRange()), String(r));
    const one = (t, l) => {
      t = String(t || '')
        .replace(/\s+/g, ' ')
        .trim();
      return sayable(t) ? [{ text: t, lang: two(l || langOf(scope())), at: [], range: null, b: null, n: 0 }] : [];
    };
    function read(x, o) {
      o = o || {};
      if (x == null) {
        start();
        return true;
      }
      if (typeof x === 'string') return readList(one(x, o.lang));
      if (Array.isArray(x))
        return readList(
          x.flatMap((i, n) =>
            one(i.text, i.lang || (i.el && langOf(i.el))).map((q) =>
              Object.assign(q, { n, range: i.range || (i.el ? rangeOf(i.el) : null) })
            )
          )
        );
      if (x instanceof Selection) return x.rangeCount ? readRange(x.getRangeAt(0)) : false;
      if (x instanceof Range) return readRange(x);
      // from an element inside a block: from its sentence on
      const home = o.on && !x.matches(selBlocks) ? blockOf(x) : null;
      if (home && readable(home)) {
        const k = itemsOf(home).findIndex((i) => crosses(i.range, rangeOf(x)));
        if (k >= 0) {
          begin({ b: home, k: sentenceStart(itemsOf(home), k), lim: null });
          return true;
        }
      }
      const b = o.on
        ? [x, ...x.querySelectorAll(selBlocks)].find(
            (e) => e.matches(selBlocks) && scope().contains(e) && readable(e) && itemsOf(e).length
          )
        : null;
      if (b) {
        begin({ b, k: 0, lim: null });
        return true;
      }
      return readList(itemsIn(rangeOf(x)));
    }

    // ================================================================ the marks: the sentence, its counterpart, the word. Custom Highlights, the page's text is not touched
    const HL =
      window.Highlight && window.CSS && CSS.highlights
        ? { 'ra-sentence': new Highlight(), 'ra-pair': new Highlight(), 'ra-word': new Highlight() }
        : null;
    if (HL) {
      Object.keys(HL).forEach((k, i) => {
        HL[k].priority = [1, 0, 2][i];
        CSS.highlights.set(k, HL[k]);
      });
    }
    const FR = cfg.mark === 'frame' && window.ReadAloudFrame ? ReadAloudFrame.create() : null; // the sentence as one framed shape; the colour of its text stays the highlight's
    if (FR) document.documentElement.classList.add('ra-framed');
    let boxed = null,
      lit = []; // the tool's own elements that are read (cfg.sentences)
    function mark(x) {
      const r = x && x.range && x.range.startContainer.isConnected ? x.range : null,
        s = S.src;
      let p = [],
        q = null;
      if (r && x.b && s && !s.L && cfg.pair) {
        q = s.alt ? U(s)[s.k] : pairOf(x);
        p = q ? pairRanges(q) : [];
      }
      lit.forEach((e) => e.classList.remove('ra-on'));
      lit = [r && x.el, ...((q && (q.sentences || [q.b && q.el])) || [])].filter(Boolean);
      lit.forEach((e) => e.classList.add('ra-on'));
      if (boxed) {
        boxed.classList.remove('ra-block');
        boxed = null;
      }
      if (HL) Object.keys(HL).forEach((k) => HL[k].clear());
      if (FR) {
        // the sentences beside one in its block: the frame begins and ends halfway to them
        const beside = (b, g) => {
          const A = b ? itemsOf(b) : [],
            own = (i) => crosses(i.range, g),
            f = A.findIndex(own),
            l = A.findLastIndex(own);
          return f < 0 ? {} : { before: (A[f - 1] || {}).range, after: (A[l + 1] || {}).range };
        };
        const host = (g) => elementOf(g.startContainer).closest(selBlocks);
        FR.draw(
          [].concat(
            r && x.b ? Object.assign({ b: host(r) || x.b, range: r }, beside(x.b, r)) : [],
            p
              .filter(host)
              .map((g) => Object.assign({ b: host(g), range: g, pair: true }, beside(blockOf(g.startContainer), g)))
          )
        );
      }
      if (typeof cfg.mark === 'function') cfg.mark(x, p[0] || null);
      else if (HL) {
        if (r) HL['ra-sentence'].add(r);
        p.forEach((g) => HL['ra-pair'].add(g));
      } else if (r && x.b) {
        boxed = x.b;
        boxed.classList.add('ra-block');
      }
      if (!r) return;
      if (openAll || (x.b && away(x.b))) reveal(r);
      if (S.follow) follow(x);
      else S.was = visible(x);
    }
    // the word at a place of the text said: back to where it stands in the page; a formula said in many words stays marked as a whole
    function word(x, i, len) {
      if (!HL || !get('wordMark') || !x.at.length) return;
      const t = x.text;
      while (i < t.length && /\s/.test(t[i])) i++;
      let z = len > 0 ? i + len : i + (t.slice(i).match(/^\S+/) || [''])[0].length;
      while (z > i && /[\s.,;:!?…)\]"“”»]/.test(t[z - 1])) z--;
      if (z <= i) return;
      const at = (k) => {
        let a = x.at[0];
        for (const q of x.at) {
          if (q[0] > k) break;
          a = q;
        }
        return [a[1], a[1].nodeType === 1 ? 0 : a[2] + (k - a[0])];
      };
      const A = at(i),
        Z = at(z - 1),
        r = document.createRange();
      try {
        if (A[0].nodeType === 1) r.setStartBefore(A[0]);
        else r.setStart(A[0], A[1]);
        if (Z[0].nodeType === 1) r.setEndAfter(Z[0]);
        else r.setEnd(Z[0], Math.min(Z[1] + 1, Z[0].nodeValue.length));
      } catch (e) {
        return;
      } // the text changed meanwhile
      HL['ra-word'].clear();
      HL['ra-word'].add(r);
      emit('word', { unit: x, range: r, text: t.slice(i, z) });
    }
    function reveal(r) {
      const e = elementOf(r.startContainer);
      for (let d = e.closest('details:not([open])'); d; d = d.parentElement.closest('details:not([open])'))
        d.open = true;
      if (cfg.reveal && !e.getClientRects().length) cfg.reveal(e);
    }
    // ---- following: a sentence out of sight comes to the reading line. The reader's own scrolling stops it, and brings it back once the sentence is in sight again
    let quiet = 0,
      touched = 0;
    function follow(x) {
      const r = rectOf(x),
        t = topEdge() + 8,
        z = bottomEdge() - 8;
      if (!r || (r.height < z - t ? r.top >= t && r.bottom <= z : r.bottom > t + 40 && r.top < z - 40)) return;
      quiet = Date.now() + 900;
      emit('scroll', { ms: 900 }); // before its own scrolling: a tool whose bar hides on scrolling holds it
      PC.places.ownScroll(900);
      window.scrollBy({ top: r.top - (t + (z - t) / 3), behavior: calm() ? 'auto' : 'smooth' });
    }
    const PANEL =
      '.ra-bar, .ra-speed, .spm-panel, .cpm-panel, .ptm-panel, [role=dialog], [role=menu], dialog, header, select, input, textarea';
    const outside = (e) => !(e.target && e.target.closest && e.target.closest(PANEL));
    function scrolled() {
      const x = cur();
      if (S.st === 'idle' || !x || !x.range) return;
      const v = visible(x),
        f = S.follow;
      if (f) S.follow = false;
      else if (v && !S.was) S.follow = true;
      S.was = v;
      if (f !== S.follow) ui();
    }
    ['pointerdown', 'touchstart', 'keydown'].forEach((t) =>
      addEventListener(
        t,
        (e) => {
          if (outside(e)) touched = Date.now();
        },
        { capture: true, passive: true }
      )
    );
    ['wheel', 'touchmove'].forEach((t) =>
      addEventListener(
        t,
        (e) => {
          if (e.ctrlKey || !outside(e)) return;
          touched = Date.now();
          scrolled();
        },
        { passive: true }
      )
    );
    addEventListener(
      'scroll',
      () => {
        if (Date.now() >= quiet && Date.now() - touched < 1500) scrolled();
      },
      { passive: true }
    );

    // ================================================================ the last place, for this page: its block (the tool's key, else its id) and the sentence's first letters
    const keyOf = cfg.keyOf || ((b) => b.id || b.dataset.wmKey || ''),
      head = (x) => x.text.slice(0, 40);
    const recP = keep((cfg.key || 'read-aloud') + '@' + page + '.readPlace', {
      page: true,
      valid: (v) => isObj(v) && typeof v.text === 'string' && typeof v.n === 'number',
      value: () => PLACE,
      merge: (t, w) => {
        if (JSON.stringify(PLACE) === JSON.stringify(w)) PLACE = t;
      },
      clear: () => {
        PLACE = null;
      },
      failed: () => {},
    });
    CHOICE = recV.load() || {};
    BROKEN = recB.load() || {};
    RECCHOICE = recR.load() || {};
    PLACE = recP.load();
    function savePlace(done) {
      const s = S.src,
        x = s && !s.L && !s.alt ? cur() : null;
      if (!x || (done && !lastPart(s))) return;
      const v = { block: keyOf(x.b) || '', n: x.n, text: head(x), lang: x.lang, done: !!done };
      if (JSON.stringify(v) !== JSON.stringify(PLACE)) {
        PLACE = v;
        recP.save();
      }
    }
    function findPlace() {
      if (!PLACE) return null;
      const L = allBlocks(),
        own = PLACE.block ? L.filter((b) => keyOf(b) === PLACE.block && readable(b)) : [];
      // the sentence by its words; one kept without them (an earlier version) by its number
      for (const b of own.length ? own : L.filter(readable)) {
        const A = itemsOf(b),
          k = A.findIndex((x) => x.lang === PLACE.lang && (PLACE.text ? head(x) === PLACE.text : x.n === PLACE.n));
        if (k >= 0) return { b, k: sentenceStart(A, k), done: PLACE.done };
      }
      return own[0] && itemsOf(own[0]).length ? { b: own[0], k: 0, done: false } : null;
    }
    // keys of an earlier version, each state once: [{from: 'ttsRate:de', to: 'rate' | 'voice' | 'recorded' | 'place', lang, read(raw)}]. They stay (PageCore.former): another page of that version in this
    // browser goes on with them
    (cfg.migrate || []).forEach((m) => {
      const own = m.to === 'recorded' || m.to === 'place', // of this page; speed and voice are the tool's
        f = PC.former(m.from, { by: (cfg.key || 'read-aloud') + (own ? '@' + page : ''), page: own, store });
      if (!f) return;
      const raw = f.text;
      const v = m.read ? m.read(raw) : m.to === 'rate' ? parseFloat(raw) : raw;
      let rec = null,
        there = () => true;
      if (m.to === 'place') {
        if (v && !PLACE) {
          PLACE = v;
          rec = recP;
          there = (o) => !!o;
        }
      } else if (m.to === 'recorded') {
        if (v && !RECCHOICE[m.lang]) {
          RECCHOICE[m.lang] = v;
          rec = recR;
          there = (o) => !!o && o[m.lang] === v;
        }
      } else if (okChoice({ [m.to]: v })) {
        const c = (CHOICE[m.lang] = CHOICE[m.lang] || {});
        if (c[m.to] == null) {
          c[m.to] = v;
          rec = recV;
          there = (o) => !!o && !!o[m.lang] && o[m.lang][m.to] === v;
        }
      }
      if (!rec || (rec.save() !== false && there(rec.load()))) f.took();
    });

    // ================================================================ the sleep timer (not kept: every page starts with Off): reading pauses at the end of a sentence
    const SLEEP = { mode: 'off', until: 0 },
      sleeps = cfg.sleep || [15, 30, 'section'];
    function setSleep(v) {
      SLEEP.mode = String(v);
      SLEEP.until = +v > 0 ? Date.now() + v * 60000 : 0;
      sleepDraw();
      ui();
    }
    const sleepDue = (a, b) =>
      (SLEEP.until > 0 && Date.now() >= SLEEP.until) ||
      (SLEEP.mode === 'section' && !!a && !!b && !!a.b && !!b.b && secId(a.b) !== secId(b.b));

    // ================================================================ the player bar: closed until reading starts, ✕ closes it
    const B = document.createElement('div'),
      BT = {},
      rates = cfg.rates || [0.5, 0.75, 1, 1.25, 1.5, 2];
    B.className = 'ra-bar';
    B.hidden = true;
    B.setAttribute('role', 'region');
    B.innerHTML =
      '<div class="ra-line" role="slider" tabindex="0" aria-valuemin="1"><span></span></div><div class="ra-row"></div>';
    const row = B.querySelector('.ra-row'),
      line = B.querySelector('.ra-line'),
      count = document.createElement('span');
    const num = (r) => {
      try {
        return new Intl.NumberFormat(mt.lang(), { maximumFractionDigits: 2 }).format(r);
      } catch (e) {
        return String(r);
      }
    };
    const tip = (t) =>
      mt(t).replace(/\{key:([\w.]+)\}/g, (m, id) => {
        const k = PC.keys.shown(id);
        return k ? ' (' + k + ')' : '';
      });
    function btn(id, icon, run, label, title, wide) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'ra-b ra-' + id + ' pc-hit' + (wide ? ' ra-wide' : '');
      BT[id] = { el: b, icon, label, title, wide };
      b.addEventListener('mousedown', (e) => e.preventDefault()); // the mouse takes no focus: a marked text stays marked, Space does not press the button
      b.addEventListener('click', run);
      row.appendChild(b);
    }
    btn('prev', 'prev', () => nav(-1), 'Previous sentence', 'Goes back one sentence (←); ↑ goes back one paragraph');
    btn('play', 'play', () => toggle(), 'Play', '');
    btn('next', 'next', () => nav(1), 'Next sentence', 'Goes forward one sentence (→); ↓ goes forward one paragraph');
    btn(
      'other',
      'swap',
      () => other(),
      'Other language',
      'Goes on in the other language from the same sentence{key:readAloud.other}',
      true
    );
    btn('again', 'repeat', () => again(), 'Read Again', 'Reads the same text once more from where it began', true);
    btn(
      'sel',
      '',
      () => {
        const r = selection();
        if (r) readRange(r);
      },
      'Speak Selection',
      'Reads the marked text aloud{key:readAloud}',
      true
    );
    btn(
      'back',
      '',
      () => backTo(),
      'Back to the Reading',
      'Scrolls back to the sentence being read and follows it again',
      true
    );
    count.className = 'ra-count';
    row.appendChild(count);
    btn(
      'rep',
      'repeat',
      () => settingsOpen(),
      'Repeat',
      'Opens the repeat settings; the numbers say how often this was read again',
      true
    );
    (cfg.buttons || []).forEach((x) => {
      btn('own-' + x.id, '', () => x.run(cur()), x.label, x.title || x.label);
      BT['own-' + x.id].own = x;
    });
    btn(
      'rate',
      '',
      () => (speed.hidden ? speedOpen() : speedClose()),
      'Speed',
      'Changes how fast this language is read{key:readAloud.slower}{key:readAloud.faster}',
      true
    );
    BT.rate.el.setAttribute('aria-haspopup', 'dialog');
    btn(
      'set',
      'gear',
      () => settingsOpen(),
      'Audio settings',
      'Opens the settings for the voice, the pause, repeating and the sleep timer'
    );
    btn('close', 'close', () => close(), 'Close', 'Stops reading and closes the player; the place is kept (Esc)');
    function backTo() {
      S.follow = true;
      const x = cur();
      if (x && x.range) {
        if (!rectOf(x) && cfg.reveal) cfg.reveal(elementOf(x.range.startContainer));
        follow(x);
      }
      ui();
    }
    function ui() {
      const on = S.st !== 'idle',
        s = S.src,
        x = cur(),
        playing = S.st === 'play';
      if (navigator.mediaSession && recorded)
        navigator.mediaSession.playbackState = playing ? 'playing' : on ? 'paused' : 'none';
      if (button) button.setAttribute('aria-expanded', String(!B.hidden));
      if (B.hidden) return;
      const n = repN() - 1,
        q = on ? progress() : null,
        show = (id, v) => {
          BT[id].el.hidden = !v;
        };
      BT.play.icon = playing ? 'pause' : 'play';
      BT.play.label = playing ? 'Pause' : 'Play';
      BT.play.title = playing
        ? 'Pauses; Play goes on from here, also after scrolling{key:readAloud}'
        : on
          ? 'Goes on where it paused{key:readAloud}'
          : 'Reads from the sentence on the screen{key:readAloud}';
      show('prev', on);
      show('next', on);
      show('again', !on && !!S.ended);
      const to = on && !!cfg.pair && !!s && !s.L ? otherLang(s, x) : '';
      show('other', !!to);
      show('sel', !playing && !!selection());
      show('back', on && !S.follow && !!x && !!x.range);
      show('rep', on && n > 0);
      show('set', !!SP);
      Object.values(BT).forEach((b) => {
        const e = b.el,
          l = b.own ? mt.host(b.label) : mt(b.label),
          t = b.own ? mt.host(b.title) : tip(b.title),
          extra =
            b === BT.rate
              ? num(rateOf(langNow())) + '×'
              : b === BT.rep
                ? (s ? s.rep : 0) + ' / ' + n
                : b === BT.other
                  ? to.toUpperCase()
                  : '';
        if (b.own) e.hidden = !on || (!!b.own.shown && !b.own.shown(x));
        const h = b.own
          ? b.own.icon || ''
          : (b.icon ? svg(b.icon) : '') + (b.wide ? '<span>' + PC.esc(extra || l) + '</span>' : '');
        if (e._h !== h) {
          e.innerHTML = h;
          e._h = h;
        }
        e.setAttribute('aria-label', !extra ? l : l + ': ' + (b === BT.other ? langName(to) : extra));
        e.title = t || l;
      });
      BT.rate.el.setAttribute('aria-expanded', String(!speed.hidden));
      line.hidden = !q;
      const c = q
        ? q.i + 1 + ' / ' + q.n + (q.left != null ? ' · −' + mmss(q.left) : '')
        : !on && S.ended
          ? mt(S.ended.end ? 'End of the section' : 'End of the text')
          : '';
      count.textContent = c;
      if (q) {
        line.firstChild.style.width = ((q.i + 1) / q.n) * 100 + '%';
        line.setAttribute('aria-valuemax', q.n);
        line.setAttribute('aria-valuenow', q.i + 1);
        line.setAttribute('aria-valuetext', c);
      }
      B.lang = speed.lang = mt.lang();
      B.setAttribute('aria-label', mt('Read-aloud player'));
      line.setAttribute('aria-label', mt('Place in the text'));
      line.title = mt('Goes to a sentence of this section');
    }
    // where reading is in its section (a page without sections: in the page): {i: the sentence, n: how many, left: seconds, only when all of it is recorded}
    let PROG = null;
    function progress() {
      const s = S.src;
      if (!s) return null;
      let A = s.L,
        i = s.i;
      if (!A) {
        const id = secId(s.b);
        if (!PROG || PROG.id !== id || PROG.units !== UNITS || !PROG.set.has(s.b)) {
          const L = allBlocks().filter((b) => secId(b) === id && readable(b) && (!cfg.column || cfg.column(b, s.b)));
          PROG = { id, units: UNITS, set: new Set(L), A: L.flatMap(itemsOf) };
        }
        A = PROG.A;
        i = A.indexOf(U(s)[s.k]);
      }
      if (i < 0) return null;
      const first = [];
      let at = 0,
        left = null;
      A.forEach((x, j) => {
        if (!same(x, A[j - 1])) first.push(j);
        if (j === i) at = first.length - 1;
      });
      if (clip(A[i])) {
        left = 0;
        for (let j = i; j < A.length && left != null; j++) {
          const c = clip(A[j]);
          left = c ? left + (c[1] - c[0]) / rateOf(A[j].lang) : null;
        }
      }
      return { i: at, n: first.length, left, A, first };
    }
    function goTo(k) {
      const q = progress(),
        s = S.src;
      if (!q) return;
      const j = q.first[Math.max(0, Math.min(q.n - 1, k))],
        x = q.A[j];
      s.alt = 0;
      s.P = null;
      s.lim = null;
      if (s.L) s.i = j;
      else {
        s.b = x.b;
        s.U = null;
        s.k = Math.max(0, itemsOf(x.b).indexOf(x));
      }
      if (unit(s) !== 'whole') s.rep = 0;
      S.follow = true;
      moved();
    }
    line.addEventListener('click', (e) => {
      const q = progress(),
        r = line.getBoundingClientRect();
      if (q && e.detail) goTo(Math.floor(((e.clientX - r.left) / r.width) * q.n));
    });
    line.addEventListener('keydown', (e) => {
      const q = progress(),
        d = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[e.key];
      if (!q || (d == null && e.key !== 'Home' && e.key !== 'End')) return;
      e.preventDefault();
      e.stopPropagation();
      goTo(e.key === 'Home' ? 0 : e.key === 'End' ? q.n - 1 : q.i + d);
    });
    function again() {
      const s = S.ended;
      if (!s) return;
      if (s.L) {
        begin({ L: s.L, i: s.st.i, k: 0, lim: null, from: s.from });
        return;
      }
      if (s.st.b.isConnected) begin({ b: s.st.b, k: s.st.k, lim: s.lim });
      else start();
    }
    let free = null;
    function open() {
      if (!B.hidden) return;
      B.hidden = false;
      if (!B.isConnected) document.body.appendChild(B);
      free = PC.bottomBar(B, { order: cfg.barOrder || 0 });
      document.documentElement.classList.add('ra-open');
      ui();
      emit('bar', { open: true });
    }
    function close() {
      const had = B.contains(document.activeElement);
      speedClose();
      if (S.st !== 'idle') stop();
      S.ended = null;
      if (B.hidden) return;
      B.hidden = true;
      if (free) free();
      free = null;
      document.documentElement.classList.remove('ra-open');
      if (had && button) button.focus();
      ui();
      emit('bar', { open: false });
    }

    // ---- speed: kept for each language; a recording changes at once, the browser's voice goes on from the word reached
    const speed = document.createElement('div');
    speed.className = 'ra-speed';
    speed.hidden = true;
    speed.setAttribute('role', 'dialog');
    function speedDraw() {
      const l = langNow(),
        r = rateOf(l),
        e = (t) => PC.esc(t),
        b = (d, n, t, s) =>
          '<button type="button" class="pc-hit" data-d="' +
          d +
          '" aria-label="' +
          e(mt(n)) +
          '" title="' +
          e(tip(t)) +
          '">' +
          s +
          '</button>';
      speed.setAttribute('aria-label', mt('Speed'));
      speed.innerHTML =
        '<p class="ra-h">' +
        e(mt('Speed')) +
        ' · ' +
        e(langName(l)) +
        '</p><div class="ra-rates">' +
        rates
          .map(
            (x) =>
              '<button type="button" class="pc-hit" data-r="' +
              x +
              '" aria-pressed="' +
              (Math.abs(x - r) < 0.001) +
              '">' +
              num(x) +
              '×</button>'
          )
          .join('') +
        '</div><div class="ra-own">' +
        b(-0.05, 'Slower', 'Reads a little slower{key:readAloud.slower}', '−') +
        '<input type="number" min="0.1" max="10" step="any" inputmode="decimal" value="' +
        r +
        '" aria-label="' +
        e(mt('Speed')) +
        '"><span aria-hidden="true">×</span>' +
        b(0.05, 'Faster', 'Reads a little faster{key:readAloud.faster}', '+') +
        '</div>';
    }
    speed.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      const f = b.dataset.r ? 'r' : 'd',
        v = b.dataset[f];
      setRate(f === 'r' ? +v : rateOf(langNow()) + +v);
      const n = speed.querySelector('[data-' + f + '="' + v + '"]');
      if (n) n.focus();
    });
    speed.addEventListener('change', (e) => {
      if (e.target.localName === 'input') {
        setRate(parseFloat(e.target.value));
        const i = speed.querySelector('input');
        if (i) i.focus();
      }
    });
    speed.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        speedClose();
      }
    });
    function speedOpen() {
      PC.panels.closeOthers(speedClose);
      speedDraw();
      if (!speed.isConnected) document.body.appendChild(speed);
      speed.hidden = false;
      speedPlace();
      speed.querySelector('[aria-pressed="true"], input').focus();
      ui();
    }
    function speedPlace() {
      const r = BT.rate.el.getBoundingClientRect(),
        w = speed.offsetWidth;
      speed.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2)) + 'px';
    }
    function speedClose() {
      if (speed.hidden) return;
      const had = speed.contains(document.activeElement);
      speed.hidden = true;
      if (had) BT.rate.el.focus();
      ui();
    }
    PC.panels.add(speedClose);
    PC.lightDismiss(speed, speedClose, { inside: [BT.rate.el], when: () => !speed.hidden });
    addEventListener('resize', () => {
      if (!speed.hidden) speedPlace();
    }); // (a phone's keyboard resizes the window: the field stays)
    function setRate(r) {
      r = Math.round(r * 100) / 100;
      if (!(r > 0)) {
        if (!speed.hidden) speedDraw();
        return;
      }
      r = Math.min(10, Math.max(0.1, r)); // the Web Speech API's own limits
      const l = langNow(),
        a = AU.el;
      CHOICE[l] = Object.assign({}, CHOICE[l], { rate: r });
      recV.save();
      if (!speed.hidden) speedDraw();
      ui();
      PC.say(mt('Speed') + ' ' + num(r) + '×');
      if (a && ours()) {
        try {
          a.playbackRate = r;
        } catch (e) {}
        if (S.st === 'play') audArm();
        return;
      }
      if (S.st !== 'play' || !S.u) return;
      const from = S.boff + S.bi;
      S.gen++;
      S.u = null;
      clearTimeout(S.vt);
      cancel();
      clearTimeout(S.timer);
      S.timer = setTimeout(() => {
        if (S.st === 'play') sayCur(from);
      }, 80);
    }

    // ================================================================ settings (the settings module): the tab Audio. Without the module the defaults hold
    const tab = cfg.settingsTab || 'audio',
      L = (s) => () => mt(s);
    let voiceBox = null,
      sleepBox = null;
    const settingsOpen = () => {
      if (!SP) return;
      if (SP.isOpen()) SP.close();
      else SP.open(tab);
    };
    if (SP && SP.row) {
      const sw = (key, group, label, t, o) =>
        SP.row(
          Object.assign(
            { key, group: 'audio:' + group, type: 'switch', default: DEF[key], label: L(label), tip: L(t) },
            o
          )
        );
      SP.tab({
        id: tab,
        label: L('Audio'),
        info: () => [
          [
            mt('Voice and speed'),
            mt(
              'Kept for each language, for every page opened in this browser. An online voice sends the text it reads to its service.'
            ),
          ],
        ],
      });
      ['on', 'voice', 'order', 'gap', 'repeat', 'sleep'].forEach((g) =>
        SP.group({ id: 'audio:' + g, tab, note: false })
      );
      if (cfg.click !== 'none')
        sw(
          'readAloud',
          'on',
          'Read on a click',
          cfg.click === 'always'
            ? 'A click on a sentence reads it aloud; off: reading starts only with the button or the key'
            : 'While the player is open, a click on a sentence goes on from there; off: a click does nothing'
        );
      sw(
        'wordMark',
        'on',
        'Mark the word',
        'Marks the word being read inside its sentence, where the voice tells its place'
      );
      SP.row({
        key: 'raVoice',
        group: 'audio:voice',
        type: 'custom',
        render: (e) => {
          voiceBox = e;
          voicesDraw();
        },
      });
      sw(
        'continuous',
        'order',
        'Continuous reading',
        'Reads on to the end of the text; off: a click reads only that sentence or paragraph'
      );
      if (cfg.pair)
        sw(
          'bothLanguages',
          'order',
          'Both languages',
          'Reads each sentence in the language where reading started, then in the other one',
          { showIf: () => !cfg.paired || !!cfg.paired() }
        );
      if (cfg.stopAtSection)
        sw(
          'toDocumentEnd',
          'order',
          'Read to the end of the document',
          'Reads on into the next sections; off: stops at the end of the section shown',
          { showIf: () => !!cfg.stopAtSection() }
        );
      sw('pause', 'gap', 'Pause between sentences', 'Adds silence after each sentence, also between repeats');
      SP.row({
        key: 'pauseLength',
        group: 'audio:gap',
        type: 'number',
        min: 0.3,
        max: 60,
        step: 0.1,
        default: DEF.pauseLength,
        unit: 's',
        label: L('Pause length'),
        showIf: (g) => g('pause'),
        tip: L('Leaves time to repeat or think after each sentence'),
      });
      sw('repeat', 'repeat', 'Repeat', 'Reads the same again before it goes on');
      SP.row({
        key: 'repeatTimes',
        group: 'audio:repeat',
        type: 'number',
        min: 1,
        max: 99,
        step: 1,
        default: DEF.repeatTimes,
        unit: '×',
        label: L('Extra times'),
        showIf: (g) => g('repeat'),
        tip: L('Sets how often it is read again (1: read twice)'),
      });
      SP.row({
        key: 'repeatWhat',
        group: 'audio:repeat',
        type: 'segmented',
        wrap: true,
        default: DEF.repeatWhat,
        label: L('What is repeated'),
        showIf: (g) => g('repeat'),
        tip: L('Decides what is read again before reading goes on'),
        options: () => [
          ['each', mt('Sentence'), mt('Reads each sentence again')],
          ['block', mt('Paragraph'), mt('Reads each paragraph again')],
          ['whole', mt('Start to End'), mt('Reads everything again from where you started')],
        ],
      });
      SP.row({
        key: 'raSleep',
        group: 'audio:sleep',
        type: 'custom',
        render: (e) => {
          sleepBox = e;
          sleepDraw();
        },
      });
      SP.on('bothLanguages', (v) => {
        const s = S.src;
        if (!v && s && s.alt) {
          s.alt = 0;
          s.P = null;
        }
      });
      SP.on('continuous', (v) => {
        if (v && S.src) S.src.lim = null;
      });
      SP.on('wordMark', (v) => {
        if (!v && HL) HL['ra-word'].clear();
      });
      ['repeat', 'repeatTimes'].forEach((k) => SP.on(k, () => ui()));
    }
    const make = (t, c, x) => {
      const e = document.createElement(t);
      if (c) e.className = c;
      if (x != null) e.textContent = x;
      return e;
    };
    function voicesDraw() {
      if (!voiceBox) return;
      const all = hasTTS ? speechSynthesis.getVoices() : [],
        LL = langs(),
        opt = (v, t) => {
          const o = make('option', '', t);
          o.value = v;
          return o;
        },
        grp = (t, o) => {
          const g = make('optgroup');
          g.label = t;
          g.append(...o);
          return g;
        };
      voiceBox.classList.add('ra-rows');
      voiceBox.textContent = '';
      LL.forEach((l) => {
        const A = AUD[l],
          vs = byRank(voicesOf(l), l),
          w = make('label', 'ra-voice'),
          s = make('select');
        w.append(make('span', '', LL.length > 1 ? mt('Voice ({l})', { l: langName(l) }) : mt('Voice')), s);
        w.title = mt('Chooses the voice that reads this language');
        s.disabled = !vs.length && !A;
        if (A)
          s.append(
            grp(mt('Recorded voice: reads with the screen locked too'), [
              opt(
                'recorded',
                A.voice
                  ? String(A.voice).replace(/^[a-z]{2,3}-[A-Z]{2}-(\w+?)(?:Multilingual)?Neural$/, '$1 · Microsoft')
                  : mt('Recording')
              ),
            ])
          );
        if (!vs.length && !A)
          s.append(
            opt(
              '',
              !hasTTS ? mt('not available') : all.length ? mt('no voice for this language') : mt('loading voices…')
            )
          );
        if (vs.length) {
          const M = autoVoice(l, vs),
            on = vs.filter((v) => v.localService === false),
            dev = vs.filter((v) => v.localService !== false);
          s.append(
            grp(mt('Voices of this device'), [
              opt(A ? 'auto' : '', mt('Automatic') + (M ? ' (' + short(M) + ')' : '')),
              ...dev.map((v) => opt(v.voiceURI, short(v))),
            ])
          );
          if (on.length)
            s.append(
              grp(
                mt('Online voices'),
                on.map((v) => opt(v.voiceURI, short(v)))
              )
            );
        }
        s.value = chosen(l);
        if (s.selectedIndex < 0) s.selectedIndex = 0;
        s.addEventListener('change', () => {
          if (A) {
            if (chosen(l) === 'recorded' && s.value !== 'recorded')
              note(
                mt('Only the recorded voice reads on with the screen locked; this voice stops when the screen locks.')
              );
            if (s.value === 'recorded') delete RECCHOICE[l];
            else RECCHOICE[l] = s.value;
            recR.save();
          } else {
            const c = Object.assign({}, CHOICE[l]);
            if (s.value) c.voice = s.value;
            else delete c.voice;
            if (Object.keys(c).length) CHOICE[l] = c;
            else delete CHOICE[l];
            recV.save();
          }
          S.skip.clear();
          const x = cur();
          if (S.st === 'play' && x && x.lang === l) play();
        });
        voiceBox.append(w);
      });
      if (Object.keys(BROKEN).some(broken)) {
        const b = make('button', 'ra-try', mt('Try the Left-Out Voices Again'));
        b.type = 'button';
        b.title = mt('Puts the voices that did not work back into the list');
        b.addEventListener('click', () => {
          BROKEN = {};
          FAILS = {};
          S.skip.clear();
          recB.save();
          voicesDraw();
        });
        voiceBox.append(b);
      }
    }
    function sleepDraw() {
      if (!sleepBox) return;
      const all = ['off', ...sleeps].filter((v) => v !== 'section' || cfg.section).map(String),
        n = make('span', '', mt('Sleep timer')),
        g = make('div', 'spm-seg'),
        pick = (v) => {
          setSleep(v);
          const c = sleepBox.querySelector('[aria-checked="true"]');
          if (c) c.focus();
        };
      n.id = 'ra-sleep-l';
      g.setAttribute('role', 'radiogroup');
      g.setAttribute('aria-labelledby', n.id);
      all.forEach((v) => {
        const b = make(
            'button',
            '',
            v === 'off' ? mt('Off') : v === 'section' ? mt('End of Section') : mt('{n} min', { n: v })
          ),
          on = SLEEP.mode === v;
        b.type = 'button';
        b.setAttribute('role', 'radio');
        b.setAttribute('aria-checked', String(on));
        b.tabIndex = on ? 0 : -1;
        b.title =
          v === 'off'
            ? mt('Reads until you stop it')
            : v === 'section'
              ? mt('Pauses where the next section begins; Play goes on from there')
              : mt('Pauses at the end of a sentence when the time is up; Play goes on from there');
        b.addEventListener('click', () => pick(v));
        g.append(b);
      });
      g.addEventListener('keydown', (e) => {
        const d = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key];
        if (d) {
          e.preventDefault();
          e.stopPropagation();
          pick(all[(all.indexOf(SLEEP.mode) + d + all.length) % all.length]);
        }
      });
      sleepBox.classList.add('ra-rows');
      sleepBox.textContent = '';
      sleepBox.append(
        n,
        g,
        make(
          'span',
          'ra-when',
          SLEEP.until
            ? mt('Pauses at {t}', {
                t: new Date(SLEEP.until).toLocaleTimeString(mt.lang(), { hour: '2-digit', minute: '2-digit' }),
              })
            : ''
        )
      );
    }
    if (hasTTS && speechSynthesis.addEventListener)
      speechSynthesis.addEventListener('voiceschanged', () => voicesDraw());

    // ================================================================ click, keys, the tool's button and menu entry
    let clickT = 0;
    const PRESS =
      'a, button, input, select, textarea, label, summary, [contenteditable=""], [contenteditable=true], [role=button], [role=slider], .ra-bar, .ra-speed';
    document.addEventListener('click', (e) => {
      const how = cfg.click || 'open',
        t = e.target;
      if (e.detail > 1) {
        clearTimeout(clickT);
        return;
      } // a double-click is another command (a word's box): the first click does not read
      if (
        how === 'none' ||
        e.defaultPrevented ||
        e.button ||
        e.metaKey ||
        e.ctrlKey ||
        e.shiftKey ||
        (!e.altKey && (!get('readAloud') || (how === 'open' && B.hidden)))
      )
        return;
      if (
        !t.closest ||
        !scope().contains(t) ||
        t.closest(PRESS) ||
        String(getSelection()).trim() ||
        (cfg.canClick && !cfg.canClick(e))
      )
        return;
      const b = t.closest(selBlocks) && blockOf(t),
        x = e.clientX,
        y = e.clientY,
        alt = e.altKey;
      if (!b || !readable(b) || !itemsOf(b).length) return;
      const go = () => {
        if (!b.isConnected || !itemsOf(b).length) return;
        const k = atPoint(b, x, y),
          at = k < 0 ? 0 : sentenceStart(itemsOf(b), k),
          c = cur();
        if (k >= 0 && c && c.range === itemsOf(b)[at].range && !alt) {
          toggle();
          return;
        } // the sentence being read: pause, go on
        // a line under the text (the other language's) is read on its own; ⌥ click goes on from its counterpart
        const own = cfg.alone && cfg.alone(b);
        if (own && alt) {
          const P = pairItems(pairOf(itemsOf(b)[at]) || {});
          if (P.length && P[0].b) {
            begin({ b: P[0].b, k: Math.max(0, itemsOf(P[0].b).indexOf(P[0])), lim: null });
            return;
          }
        }
        begin({
          b,
          k: at,
          lim: alt ? null : own ? (own === true ? 'b' : own) : get('continuous') ? null : k >= 0 ? 's' : 'b',
        });
      };
      clearTimeout(clickT);
      const wait = alt ? 0 : (typeof cfg.wait === 'function' ? cfg.wait() : cfg.wait) || 0;
      if (wait) clickT = setTimeout(go, wait);
      else go();
    });
    // while reading is on (playing or paused) the page's Space, ← → and, playing, ↑ ↓ are the player's; Esc closes it when nothing else is open
    const BUSY =
      '[role=dialog], [role=menu], [role=radiogroup], [role=slider], [role=tablist], [role=listbox], [role=tree], select, dialog, .spm-panel';
    document.addEventListener('keydown', (e) => {
      if (B.hidden || e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey || e.isComposing) return;
      const a = document.activeElement || document.body,
        t = e.target.closest ? e.target : document.body;
      if (PC.editable(a) || PC.modalOpen() || (cfg.busy && cfg.busy())) return;
      if (e.key === 'Escape') {
        if (t.closest('.spm-panel, .cpm-panel, .ptm-panel, [role=dialog], [role=menu]') || (SP && SP.isOpen())) return;
        e.preventDefault();
        close();
        return;
      }
      if (S.st === 'idle' || t.closest(BUSY)) return;
      if (e.key === ' ') {
        if (t.closest('button, summary, a, [role=button]')) return;
        e.preventDefault();
        toggle();
        return;
      }
      const n = { ArrowLeft: [-1], ArrowRight: [1], ArrowUp: [-1, 'block'], ArrowDown: [1, 'block'] }[e.key];
      if (!n || (n[1] && S.st !== 'play')) return;
      e.preventDefault();
      nav(!n[1] && getComputedStyle(scope()).direction === 'rtl' ? -n[0] : n[0], n[1]);
    });
    const key = (k, f, id, l) => PC.keys.add(k, f, { id, label: L(l), owner: OWNER, standalone: !!cfg.standaloneKeys });
    key('r', () => press(), 'readAloud', 'Read aloud: start, pause, go on');
    key('<', () => setRate(rateOf(langNow()) - 0.1), 'readAloud.slower', 'Read slower');
    key('>', () => setRate(rateOf(langNow()) + 0.1), 'readAloud.faster', 'Read faster');
    if (cfg.pair) key('x', () => other(), 'readAloud.other', 'Read on in the other language');
    const infos = () =>
      [
        [mt('Space'), 'While reading: pause, go on'],
        ['← →', 'While reading: previous, next sentence'],
        ['↑ ↓', 'While reading: previous, next paragraph'],
        [PC.combo('alt', mt('click')), 'Read from this sentence to the end'],
      ].forEach((x) => PC.keys.info(x[0], L(x[1]), { owner: OWNER }));
    const button = el0(cfg.button),
      ABOUT = 'Reads the text aloud from the sentence on the screen; with a marked text, that text{key:readAloud}';
    if (button) {
      if (!button.innerHTML.trim()) button.innerHTML = svg('speaker');
      button.addEventListener('mousedown', (e) => e.preventDefault());
      button.addEventListener('click', () => press());
    }
    if (cfg.menuItem)
      cfg.menuItem({
        id: 'readAloud',
        key: 'readAloud',
        label: L('Read Aloud'),
        title: () => tip(ABOUT),
        run: () => press(),
      });
    // a marked text: Speak Selection in the bar. A touch on the button may take the mark away: the last one counts 1.5 s longer
    document.addEventListener('selectionchange', () => {
      const r = live();
      clearTimeout(S.selT);
      if (r) {
        S.sel = r.cloneRange();
        ui();
      } else if (S.sel)
        S.selT = setTimeout(() => {
          S.sel = null;
          ui();
        }, 1500);
    });

    // ================================================================ the rest: the screen stays on while it reads; the page comes back; its data is cleared
    async function wake(on) {
      try {
        if (!on) {
          const w = S.wl;
          S.wl = null;
          if (w) await w.release();
          return;
        }
        if (S.wl || !navigator.wakeLock || hidden()) return;
        const w = await navigator.wakeLock.request('screen');
        if (S.st !== 'play' || S.wl) {
          w.release();
          return;
        }
        S.wl = w;
        w.addEventListener('release', () => {
          if (S.wl === w) S.wl = null;
        });
      } catch (e) {}
    }
    document.addEventListener('visibilitychange', () => {
      if (hidden()) return;
      const a = AU.el; // the lock screen may have stopped or started the sound itself
      if (a && ours()) {
        if (!a.paused && S.st === 'pause') {
          setState('play');
          audArm();
        } else if (a.paused && S.st === 'play') {
          clearTimeout(AU.timer);
          setState('pause');
        }
        ui();
      }
      if (S.st === 'play') wake(true);
    });
    addEventListener('pagehide', () => {
      audStop();
      if (hasTTS && S.st !== 'idle') speechSynthesis.cancel();
    });
    PC.onClear(() => {
      PLACE = null;
      RECCHOICE = {};
      voicesDraw();
    });
    if (SP && SP.pageData)
      SP.pageData({ keys: () => recP.keys(), label: () => mt('The place where reading aloud stopped') });
    if (SP && SP.resetKeys) SP.resetKeys(['read-aloud.voices', 'read-aloud.broken']);
    function redraw() {
      if (FR) FR.again();
      if (button) {
        button.setAttribute('aria-label', mt('Read Aloud'));
        button.title = tip(ABOUT);
      }
      infos();
      voicesDraw();
      sleepDraw();
      if (!speed.hidden) speedDraw();
      ui();
    }
    PC.onLang(() => redraw());
    // the page's text or layout changed (another language, an edit): the items are made anew and reading goes on at the same sentence, in the other language when its
    // own is gone. to(block, range): where it goes on instead (its column shows another language now), as pair gives it
    function refresh(to) {
      const s = S.src,
        x = s && !s.L ? U(s)[s.k] : null,
        was = x && { text: head(x), n: x.n, b: x.b, r: x.range };
      UNITS = new WeakMap();
      PROG = null;
      if (!was) {
        ui();
        return;
      }
      const at = (b) => {
          const A = itemsOf(b),
            i = A.findIndex((q) => head(q) === was.text);
          return i >= 0 ? i : Math.min(was.n, A.length - 1);
        },
        there = (q) => {
          const P = q ? pairItems(q.nodeType ? { el: q } : q) : [];
          return P.length && P[0].b && readable(P[0].b) ? P[0] : null;
        };
      let b = was.b.isConnected && readable(was.b) ? was.b : null,
        k = -1,
        q = null;
      s.alt = 0;
      s.P = null;
      s.U = null;
      if (to && was.b.isConnected) q = there(to(was.b, (itemsOf(was.b)[at(was.b)] || {}).range));
      if (!q && !b) q = there(cfg.refind ? cfg.refind(was.b, was.r) : pairOf(x));
      if (q) {
        b = q.b;
        k = itemsOf(b).indexOf(q);
      } else if (b) k = at(b);
      if (!b || k < 0) {
        stop();
        return;
      }
      if (q || !s.st.b || !s.st.b.isConnected || !readable(s.st.b)) {
        const o = q && to && s.st.b && s.st.b !== was.b && s.st.b.isConnected ? there(to(s.st.b, null)) : null;
        s.st = o ? { b: o.b, k: itemsOf(o.b).indexOf(o) } : { b, k };
      }
      s.b = b;
      s.k = k;
      if (b === was.b && head(itemsOf(b)[k]) === was.text && S.u) {
        mark(cur());
        ui();
      } else moved();
    }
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
      // what there is to record: {language: [the texts said, in the page's order, each once]}; blocks(block), langs: which ones (hidden ones too)
      script: (o) => {
        const out = {};
        allBlocks()
          .filter(
            (b) => allowed(b) && (!o || ((!o.blocks || o.blocks(b)) && (!o.langs || o.langs.includes(langOf(b)))))
          )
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
    redraw();
    ALL.push(api);
    return api;
  }
  return { create, all: ALL, TEXT, VOICES, VERSION, version: VERSION };
})();
window.ReadAloud = ReadAloud;
