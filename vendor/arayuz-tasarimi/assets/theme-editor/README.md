# Theme editor module

A shared theme set (8 light, 8 dark) and an editor that lets the reader change four colours — **page**, **card**, **box**, **text** —
with a lock on each. The colour just changed and every locked colour stay; the unlocked ones are re-derived so the theme stays
harmonious and every pair keeps its contrast (WCAG 2): text **7.2:1**, lines and borders **3:1**, focus ring **4.5:1**; a meaning box
(`--warn-bg`, `--check-bg`, `--why-bg`, `--exam-bg`, `--short-bg`) stays **1.08:1** away from the page and the card, darker on a light
page, lighter on a dark one, hue kept (SPEC `separate`; `apply_theme.py --check` measures it, column `boxes`). If a colour
cannot reach the target, the editor says so, stores nothing and offers the nearest valid tone. Presets never change in the browser;
**Save Permanently** gives a Terminal command that writes the values into `themes.css` through `scripts/apply_theme.py`.

Used by the study page engine (calisma-sayfasi) and the Bilingual Reader reading page. No dependencies, no network.
Default themes: light **Ivory**, dark **Night** (`ThemeEditor.DEFAULTS`).

## Files

| File | What |
|---|---|
| `themes.css` | the 16 themes, one block per theme: `[data-theme-name="sepia"]{--paper:…;--surface:…;…}` |
| `theme-editor.js` | engine + editor UI + swatch; global `ThemeEditor`. Its `SPEC` block (roles, pairs, targets) is also read by `apply_theme.py` |
| `theme-editor.css` | editor and swatch styles (`.te`, `.te-sw`); fixed neutral colours, override with `--te-*` on `.te` |
| `../../scripts/apply_theme.py` | `--theme <id> --values <base64 JSON>` writes after measuring (backup in `backups/`); `--check` measures all themes |
| `../../tests/test_theme_editor.py`, `test_apply_theme.py` | headless editor test (Chrome or Edge) and script test on a temporary copy |

## Profiles

| Profile | Layers in the editor | Used by |
|---|---|---|
| `study` (default) | page `--paper`, card `--surface`, box (11 boxes), text `--ink`; special-meaning colours choice | study page engine |
| `reader` | page `--paper`, panel `--side` (with group box `--code`), text `--ink`; the tool's own language colours `--g-*` and `--err` are derived too, its sentence colours are `extra` constraints (language colours on them 7:1, the tool's own measure: target `lang`) | Bilingual Reader reading page |

`themes.css` holds the tokens of both profiles; `apply_theme.py --check` measures the pairs of both. Save Permanently derives the other
profile's tokens from the same page and text, so a save from either tool keeps both tools' pairs; the info box says so in a sentence.

## Tokens and layers

| Layer | Tokens |
|---|---|
| Page | `--paper` (the colour behind the theme's name) |
| Panel (reader) | `--side`, `--code`; with `--line`, `--outline`, `--link` |
| Card | `--surface`, `--step-bg`, `--sol-bg`, `--figure-bg`, `--tint`, `--short-bg`, `--ib-bg` |
| Box | `--task-bg`, `--figure-chrome`, `--why-bg`, `--check-bg`, `--warn-bg`, `--exam-bg`, `--exam-head`, `--exam-quote`, `--change-bg`, `--bad-bg`, `--cM`; special-meaning boxes: correct (check), warning, error (bad), exam |
| Text | `--ink`; derived: `--muted`, `--accent`, box inks, magnitude colours `--cE…--cG`, `--rule`, `--focus`, `--nav-fill`, `--nav-ink` … |

A tool whose own variables differ maps them once in its CSS (Bilingual Reader: `--bg:var(--paper);--fg:var(--ink)`; its other names are
the set's own).

## Embedding (single-file page)

Inline the three files when the page is built (no `<link>`, the page works offline):

```html
<style>/* theme-editor.css */</style>
<style id="te-themes">/* themes.css */</style>
<script>/* theme-editor.js */</script>
```

Select a theme by putting its attribute on the element the tokens apply to: `<html data-theme-name="sepia">`. A tool with its own
attribute may rewrite the selectors when it inlines the file (Bilingual Reader: `:root[data-theme="sepia"]`); `parseThemes` reads both.

Apply a stored edit before the first paint (in `<head>`, after the script):

```js
var t = ThemeEditor.stored('study-page.themes', 'sepia');   // tokens or null
if (t) for (var k in t) document.documentElement.style.setProperty('--' + k, t[k]);
```

Mount the editor (e.g. behind the ✎ button in Settings > Appearance):

```js
var presets = ThemeEditor.parseThemes(document.getElementById('te-themes').textContent);
var ed = ThemeEditor.mount({
  el: document.getElementById('theme-editor'),   // empty container
  preset: presets.sepia, themeId: 'sepia',
  lang: 'tr',                                      // 'en' | 'de' | 'tr'
  storageKey: 'study-page.themes',                 // localStorage key, one object {themeId: edit}
  onChange: function (tokens) { /* tokens, or null = preset: set them on the page */ }
});
```

Theme tiles: `ThemeEditor.swatch(tokens)` returns the tile picture — page colour as the field, a card inset in the card colour, "Aa"
in the text colour and a box stripe.

## API

| Call | Returns / does |
|---|---|
| `ThemeEditor.mount(cfg)` | editor UI; `cfg`: `el`, `preset`, `themeId` (default `DEFAULTS[dark ? 'dark' : 'light']`), `dark`, `profile` (`'study'` default, `'reader'`), `extra` (constraint-only colours `{name: hex}`), `fileTokens` (tokens of `themes.css`; only these go into the command), `lang`, `storageKey`, `onChange`, optional `themesFile`, `script` (paths shown in the save box). Returns `{engine, tokens(), command(), destroy()}` |
| `ThemeEditor.create(preset, saved, opts)` | engine without UI (`opts`: `profile`, `extra`): `set(layer, hex)`, `lock(layer, on)`, `setGap(percent)`, `setSemantic('keep'|'follow')`, `applySuggestion()`, `normalize()`, `reset()`, `tokens()`, `changed()`, `state()`, `measure()` |
| `ThemeEditor.parseThemes(cssText)` | `{id: {token: value}}` from `themes.css` |
| `ThemeEditor.stored(key, id)` | stored tokens of a theme or `null` |
| `ThemeEditor.swatch(tokens)` | tile HTML |
| `ThemeEditor.measure(tokens)` | lowest text / line / focus contrast with the pair, failing pairs, card/page ratio |
| `ThemeEditor.DEFAULTS` | `{light: 'ivory', dark: 'night'}` |
| `ThemeEditor.SPEC`, `PAIRS` | roles, pairs and targets |

## Behaviour

- **Layers follow each other:** page ↔ card keep the tone difference (slider, lightness %, default the preset's own; disabled while
  the card is locked; at most white); boxes follow the card; light ↔ dark flips mirror the lightness offsets.
- **Derivation:** OKLCH; a token keeps its preset tone while it still meets its targets on the same side (light or dark); else it keeps
  its hue and chroma and takes the lightness nearest to its original relation that meets its targets (the contrast-ratio → tone idea
  of Adobe Leonardo). The card-page difference is at most 8 % (next to black a small visible step is a large OKLCH step).
- **Special-meaning colours:** `Keep` (default) — correct, warning, error and exam boxes keep their hue when the box colour changes;
  `Match Chosen Colour` — they take it too.
- **Saving:** edits are stored per theme in the browser (`storageKey`); **Restore Default** removes the edit. **Save Permanently**
  copies `python3 ~/.agent-skills/arayuz-tasarimi/scripts/apply_theme.py --theme <id> --values <base64>` and shows the values to
  change (layer, token, now, new, contrast, tone), the file and its section, and the check command for hand edits. The script measures
  again, backs up the old file and writes; tools take the new colours when their pages are rebuilt.

## Tests

```bash
python3 tests/test_apply_theme.py
python3 tests/test_theme_editor.py --shots "$(mktemp -d)"
python3 scripts/apply_theme.py --check
```
