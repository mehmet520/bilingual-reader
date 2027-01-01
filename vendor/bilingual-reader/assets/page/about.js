// What is said about the file only on request: How This Page Works (howHtml), who translated and checked it, its language level (buildinfo) and the second
// engine's check under the list of Corrections (showCheck). Uses: sentences.js. Shown by: modules.js (the Contents panel's views), corrections.js.

// The second engine's check is a step of making the file: nothing marks the text; How This Page Works says who translated and
// checked it, and Corrections lists under the reader's own what was corrected (closed until opened)
const CK = (() => {
  try {
    return JSON.parse(byId('buildinfo')?.textContent || '{}').check || null;
  } catch (e) {
    return null;
  }
})();
function checkLine(c) {
  const nm = c.names || {},
    d = new Date(c.date);
  return T('Translated by {a} and checked by {b} on {d}: {n} of {m} sentences corrected.', {
    a: nm[c.translator] || c.translator,
    b: nm[c.checker] || c.checker,
    d: isNaN(d) ? c.date : d.toLocaleDateString(UIL),
    n: c.corrected || 0,
    m: c.checked || 0,
  });
}
// Who made the page (shown on request: How This Page Works): the engine that translated it and, when a second engine checked it
// while it was made, that engine. Later small fixes (checks, retranslations, edits) stay in buildinfo "history" and are not shown.
// A page made before the history: its check's translator and checker.
const MAINTR = (() => {
  try {
    const b = JSON.parse(byId('buildinfo')?.textContent || '{}'),
      h = Array.isArray(b.history) ? b.history : null;
    if (h) {
      const i = h.findIndex((x) => x.a === 'translate');
      if (i < 0) return null;
      const t = h[i],
        c = h.slice(i + 1).find((x) => x.a === 'check' && x.main);
      return {
        t: (t.names || {})[t.engine] || t.engine,
        c: c ? (c.names || {})[c.engine] || c.engine : '',
        d: t.date || (c && c.date) || '',
      };
    }
    const c = b.check;
    return c
      ? {
          t: (c.names || {})[c.translator] || c.translator,
          c: (c.names || {})[c.checker] || c.checker,
          d: c.date || '',
        }
      : null;
  } catch (e) {
    return null;
  }
})();
// The language level (buildinfo "level"): shown on request only, like the engines
function levelLine() {
  let l = null;
  try {
    l = JSON.parse(byId('buildinfo')?.textContent || '{}').level;
  } catch (e) {}
  if (!l || !l.level) return '';
  const n = l.level === 'conv' ? T('Conversational') : l.level;
  return l.mode === 'simplify'
    ? T('Simplified ({l}): the original text was rewritten at this level, then translated.', { l: n })
    : T('Translated at level {l}.', { l: n });
}
function mainLine() {
  if (!MAINTR || !MAINTR.t) return '';
  const x = new Date(MAINTR.d),
    d = isNaN(x) ? '' : x.toLocaleDateString(UIL);
  return T(
    MAINTR.c
      ? d
        ? 'Translated by {e} and checked by {c} ({d}).'
        : 'Translated by {e} and checked by {c}.'
      : d
        ? 'Translated by {e} ({d}).'
        : 'Translated by {e}.',
    { e: MAINTR.t, c: MAINTR.c, d }
  );
}
// where a correction stands: the sentence of its language with its text (the number in the key counts the sentences as they were cut then), else the paragraph
function issueEl(x) {
  const [id, pp] = x.k.split(':'),
    [p, n] = (pp || '').split('.'),
    v = paraOf(id + ':' + p, x.lang || LANGS[0]),
    L = v ? TL.cuts(v, true) : [],
    texts = L.map(cleanText),
    at = [x.after, x.before]
      .filter(Boolean)
      .reduce((i, t) => (i >= 0 ? i : sentenceAt(texts, t.trim().slice(0, 60), +n || 0)), -1);
  return L[at] || v;
}
const CKBOX = document.createElement('details'); // the list draws itself again: this stays open or closed
function showCheck() {
  CKBOX.id = 'ckinfo';
  CKBOX.innerHTML = '<summary></summary><p id="cksum" class="muted"></p><ol id="cklist"></ol>';
  const [name, sum, L] = CKBOX.children;
  name.textContent = T('Second-Engine Check');
  sum.textContent = checkLine(CK);
  (CK.items || []).forEach((x) => {
    const li = document.createElement('li'),
      b = document.createElement('a');
    b.href = '#';
    b.textContent = (x.lang || '').toUpperCase() + ' · ' + x.problem;
    b.addEventListener('click', (ev) => {
      ev.preventDefault();
      const e = issueEl(x);
      if (!e) return;
      goToBlock(e);
    });
    li.appendChild(b);
    (x.hand
      ? [
          [T('Your translation (it stays)'), x.before],
          [T('Suggestion'), x.suggestion || '–'],
        ]
      : [
          [T('Before'), x.before],
          [T('Now'), x.after || T('unchanged')],
        ]
    ).forEach(([h, t]) => {
      const d = document.createElement('div');
      d.className = 'muted';
      d.textContent = h + ': ' + t;
      li.appendChild(d);
    });
    L.appendChild(li);
  });
}
if (CK) {
  showCheck();
  RELANG.push(showCheck);
}

// How This Page Works: what cannot be guessed
function howHtml() {
  const two = LANGS.length > 1,
    H = [
      ...(two
        ? [
            T('The language buttons above a text and the language keys change all texts, not only that one.'),
            T('The number of a language, in the order of the buttons, sets the main language; ⇧ + the number sets the second language.'),
          ]
        : []),
      T('A click on a sentence reads it aloud (Read on a click on); {alt}click reads from there to the end.', {
        alt: ALTK,
      }),
      T(
        'A change to a palette is saved at once and applies to every reading file that uses it; File Colors and Original are locked, so a change to them goes into a copy.'
      ),
      T('Drag a color number in Edit Colors to change the order; a switched-off color keeps its place and is skipped.'),
      T(
        'The palette chosen, flags, read marks, the reading position and the languages shown apply only to this reading file; the palettes themselves, the theme, the text size and the read-aloud settings apply to every reading file opened in this browser.'
      ),
      T(
        "Settings are kept in this browser. So is what you make here: notes, read marks, words and corrections; with a folder chosen in Saving and Backup… (⋯ More) it is also in files there, and your other browsers with that folder have it too. With an online voice the text read goes to that voice's service."
      ),
      T(
        'Sticky notes keep a note at a place: → Sticky Note near the marked text, S, or the + beside a line; the Scratchpad (⋯ More, ⇧ S) holds notes in tabs.'
      ),
      T(
        'Ask AI… (A, ✦ near the marked text, or ⌥ pressed and let go with text marked) saves the place with the paragraph and its translation for an AI, with your question; Ask … puts it into the input field of the AI service chosen in Settings > AI. G gives the place to that service at once, without the window.'
      ),
      T(
        "Print… (⋯ More, ⌘ P) chooses what to print, the word lists too, then opens the browser's print window; Save as PDF is there. The timer (⋯ More) shows in the top bar while it runs."
      ),
      ...(mainLine() ? [PC.esc(mainLine())] : []),
      ...(levelLine() ? [PC.esc(levelLine())] : []),
      ...(WORDS && WORDS.items
        ? [
            ...(wShow() === 'dblclick'
              ? []
              : [
                  T(
                    wShow() === 'alt'
                      ? 'Holding ⌥ while pointing at a word with a dotted underline shows its meaning.'
                      : 'Resting the pointer on a word with a dotted underline shows its meaning.'
                  ),
                ]),
            T(
              'A word with a meaning has a dotted underline everywhere in the text and opens at each of these places with the sentence it stands in; where it stands first in a section it is bold too.'
            ),
            T(
              'A double-click (a double tap on a phone) on a word shows its meaning, its sentence and Add to Word Cards; Settings > Words > Look up words switches this off.'
            ),
          ]
        : []),
    ];
  return '<ul>' + H.map((x) => '<li>' + x + '</li>').join('') + '</ul>';
}
