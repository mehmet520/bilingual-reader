// page_settings_test.mjs - ⚙ Settings of the reading page (the settings module's rows): the reader's choices of earlier versions are carried over once, a row
// works the page and a key the row, what has no effect is hidden, Reset All Settings… applies every default; the page's own controls have the panel's look.
// Usage: node page_settings_test.mjs <repo> [folder for screenshots]   -> page_test.mjs
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ENV, GERMAN, check, checkSoon, done, makePage, openPage } from './page_test.mjs'

const t = await openPage({ source: GERMAN, name: 'a.txt', words: true })
// starts the page again with this in the browser's storage and nothing else; of: entries of this file only
const startWith = async (entries, of = {}) => {
  const fill = (entries, of) => {
    localStorage.clear()
    for (const k in entries) localStorage.setItem(k, entries[k])
    for (const k in of) localStorage.setItem(FK(k), of[k])
  }
  await t.run(fill, entries, of)
  await t.reload()
}

// -- carried over from earlier versions
await startWith({ keys: '0', notices: 'longer', uiLang: 'de' })
check(
  'migrate',
  'Single-key shortcuts, Notices and Display language of the page before the settings module are taken over',
  await t.run(() => [SET.get('keys'), SET.get('notices'), SET.get('uiLang'), UIL, PC.keys.enabled()]),
  [false, 'longer', 'de', 'de', false]
)
await t.run(() => {
  SET.set('notices', 'standard')
  SET.set('keys', true)
})
await t.reload()
const later = await t.run(() => [SET.get('notices'), SET.get('keys'), localStorage.getItem('notices')])
check('once', 'they are taken over once: a later change stays', later, ['standard', true, 'longer'])
const tip = await t.run(() => document.querySelector('.spm-row:has(#two)').title)
check('twoTip', 'the tooltip of Two languages names the key V', tip, (v) => /\bV\b/.test(v) && !/\bS side\b/.test(v))
await startWith({ rmode: 'dark', rlight: 'fresh', rdark: 'dark' })
const theme = await t.run(() => {
  const now = () => document.documentElement.dataset.theme
  const first = [now(), SET.get('theme')]
  document.querySelector('.spm-theme [data-mode=light]').click()
  return [...first, now(), document.querySelectorAll('.spm-theme .spm-tile').length]
})
await t.reload()
theme.push(await t.run(() => document.documentElement.dataset.theme))
const taken = { mode: 'dark', light: 'fresh', dark: 'slate' }
check('theme', 'the theme of an earlier version is taken over once and is not back after a change', theme, ['slate', taken, 'fresh', 8, 'fresh'])

// -- rows without an effect
const shownRows = () =>
  [...document.querySelectorAll('.spm-item')].filter((e) => /^(view|layout|toolbar)$/.test(e.dataset.key) && e.offsetHeight).map((e) => e.dataset.key)
await t.run(() => void SET.open('appearance'))
const rows = [await t.soon(shownRows, ['toolbar', 'layout'])]
await t.run(() => void TL.set({ second: null }))
rows.push(await t.soon(shownRows, ['toolbar']), await t.run(() => !!document.querySelector('#layout').offsetHeight))
await t.run(() => {
  TL.set({ second: 'tr' })
  SET.close()
})
check('rows', 'one text has no View row, one language no Layout row', rows, [['toolbar', 'layout'], ['toolbar'], false])

// -- every choice of an earlier version, and its default again
const earlier = { lay: 'p', fs: '21', ls: '1.3', col: 's', font: 'serif', marks: '0', pin: '1', tts: '0', ttsCont: '0', ttsGapOn: '1', ttsGap: '2.5' }
await startWith({ ...earlier, ttsRep: '1', ttsRepX: '3', ttsRepAll: '1', lookup: '0' }, { lang: 'tr', side: 'de' })
const inForce = (colors) => {
  const b = document.body.classList
  const R = document.documentElement
  return {
    layout: TL.get().shown,
    size: getComputedStyle(R).getPropertyValue('--fs').trim(),
    spacing: R.style.getPropertyValue('--ls'),
    colors: b.contains(colors),
    serif: b.contains('serif'),
    marks: b.contains('marks'),
    reading: [SET.get('toolbar'), SET.get('readAloud'), SET.get('continuous'), SET.get('pause') ? SET.get('pauseLength') : 0, SET.get('repeat') ? 1 + SET.get('repeatTimes') : 1],
    lookup: LOOKUP,
    langs: TL.get().main + '/' + TL.get().second
  }
}
check(
  'carried',
  'every choice of the page before the settings module is in force',
  [await t.run(inForce, 'col-s'), await t.run(() => SET.values().repeatWhat)],
  [
    {
      layout: 'paragraph',
      size: '21px',
      spacing: '1.3',
      colors: true,
      serif: true,
      marks: false,
      reading: [true, false, false, 2.5, 4],
      lookup: false,
      langs: 'tr/de'
    },
    'whole'
  ]
)
await t.run(() => void SET.reset())
const DEFAULTS = {
  layout: 'side',
  size: '',
  spacing: '',
  colors: true,
  serif: false,
  marks: true,
  reading: [false, true, true, 0, 1],
  lookup: true,
  langs: 'de/tr'
}
await checkSoon(t, 'reset', 'Reset All Settings… applies every default at once', inForce, DEFAULTS, 'col-p')

// -- a row works the page, a key works the row
const pick = (id, lang) => {
  const s = byId(id)
  s.selectedIndex = LANGS.indexOf(lang)
  s.dispatchEvent(new Event('change', { bubbles: true }))
}
const langs = () => TL.get().main + (TL.get().second || '-')
const shown = (key) => !!document.querySelector(`.spm-item[data-key="${key}"]`).offsetHeight
const click = (id) => byId(id).click()
await t.run(() => void SET.open('languages'))
await t.when(shown, 'side')
await t.run(pick, 'side', 'de')
const bound = [await t.soon(langs, 'trde'), await t.run(() => ['lang', 'side'].map((id) => byId(id).selectedOptions[0].textContent).join('/'))]
await t.run(click, 'two')
bound.push(await t.soon(langs, (v) => v.endsWith('-')), await t.soon(shown, false, 'side'))
await t.run(click, 'two')
bound.push(await t.soon(langs, 'trde'))
await t.run(() => void SET.open('audio'))
await t.when(() => !!document.querySelector('.spm-item[data-key=pause]')?.offsetHeight)
bound.push(await t.run(shown, 'pauseLength'))
await t.run(() => document.querySelector('.spm-item[data-key=pause] input').click())
bound.push(await t.soon(shown, true, 'pauseLength'))
await t.run(() => {
  SET.close()
  TL.cycle()
})
bound.push(await t.soon(() => SET.get('layout'), 'paragraph'))
await t.run(() => void SET.set('textSize', 19))
bound.push(await t.soon(() => [SET.get('textSize'), byId('fsin').value], [19, '19']))
await t.run(() => void SET.reset())
check(
  'bound',
  'a language chosen twice swaps the two; Second language and Pause length are there only when they have an effect; the next layout and the text size change their rows',
  bound,
  ['trde', 'Türkçe/Deutsch', 'tr-', false, 'trde', false, true, 'paragraph', [19, '19']]
)

// -- the look of the page's own controls in the panel
await t.reload()
const look = await t.run(async () => {
  const bad = []
  let n = 0
  SET.open()
  for (const tab of document.querySelectorAll('.spm-tabs [role=tab]')) {
    tab.click()
    await drawn()
    for (const e of document.querySelectorAll('.spm-panel :is(.ra-rows, .tp-palettes) :is(button,select)')) {
      if (!e.offsetWidth) continue
      n++
      const b = e.getBoundingClientRect()
      const r = document.createRange()
      r.selectNodeContents(e)
      const text = r.getBoundingClientRect()
      if (/outset|inset/.test(getComputedStyle(e).borderTopStyle)) bad.push((e.id || e.className) + ' default look')
      if (e.matches('.ctl button') && (text.left < b.left + 1 || text.right > b.right - 1)) bad.push(e.id + ' cut')
    }
    const voice = document.querySelector('[data-key=raVoice] select')
    if (voice && voice.offsetWidth) {
      const first = voice.options[0]
      const was = first.textContent
      first.textContent = 'Automatic (a voice with a long name · high quality)'
      voice.selectedIndex = 0
      await drawn()
      if (voice.scrollHeight > voice.clientHeight + 1) bad.push('voice cut')
      first.textContent = was
    }
  }
  SET.close()
  return [n > 3, bad]
})
check('look', 'no control in the browser’s default look, no cut text (A− / A+, a long voice name)', look, [true, []])
// the page's own segmented controls (the palette's appearance): the two ends as round as their frame, the joints square, no text cut; on touch each part answers
// a tap 21 px above and below its middle (44 px)
const segments = async () => {
  const bad = []
  const touch = matchMedia('(pointer:coarse)').matches
  let n = 0
  SET.open('appearance')
  document.querySelector('.tp-more').open = true
  await settled()
  for (const e of document.querySelectorAll('.spm-panel .tp-palettes *')) {
    const s = getComputedStyle(e)
    const line = parseFloat(s.borderTopWidth) > 0 && !(parseFloat(s.borderLeftWidth) > 0)
    if (e.offsetWidth && line && parseFloat(s.borderTopLeftRadius) > 0)
      bad.push('separator with round ends ' + (e.id || e.className || e.textContent.slice(0, 20)))
  }
  for (const g of document.querySelectorAll('.spm-panel .tp-more [role=radiogroup]')) {
    const c = getComputedStyle(g)
    const parts = [...g.querySelectorAll('[role=radio]')]
    const first = parts[0]
    const last = parts[parts.length - 1]
    if (!g.offsetWidth || !(parseFloat(c.borderTopWidth) > 0) || parts.length < 2) continue
    const id = g.id || g.getAttribute('aria-label')
    n++
    const radius = (b, corner) => parseFloat(getComputedStyle(b)['border' + corner + 'Radius'])
    const need = parseFloat(c.borderTopLeftRadius) - parseFloat(c.borderTopWidth) - 0.5
    const ends = Math.min(radius(first, 'TopLeft'), radius(first, 'BottomLeft'), radius(last, 'TopRight'), radius(last, 'BottomRight'))
    if (c.overflow === 'visible' && ends < need) bad.push(id + ' square end')
    if (parts.some((b) => (b !== first && radius(b, 'TopLeft')) || (b !== last && radius(b, 'TopRight')))) bad.push(id + ' round joint')
    g.scrollIntoView({ block: 'center' })
    await drawn()
    for (const b of parts) {
      const r = b.getBoundingClientRect()
      const q = document.createRange()
      q.selectNodeContents(b)
      const k = q.getBoundingClientRect()
      if (k.left < r.left || k.right > r.right || k.top < r.top || k.bottom > r.bottom || r.right > innerWidth) bad.push(id + ' cut ' + b.textContent)
      const answers = (dy) => document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2 + dy)?.closest('[role=radio]') === b
      if (touch && !(answers(-21) && answers(21))) bad.push(id + ' touch area ' + b.textContent)
    }
  }
  document.querySelector('.tp-more').open = false
  SET.close()
  return [n, touch, bad]
}
const seg = [await t.run(segments)]
await t.view(390, 844, true)
await t.touch(true)
await t.when(() => innerWidth === 390 && matchMedia('(pointer:coarse)').matches)
seg.push(await t.run(segments))
await t.run(() => void SET.set('uiLang', 'de'))
await t.when(() => UIL === 'de')
seg.push(await t.run(segments))
await t.run(() => void SET.set('uiLang', 'en'))
await t.touch(false)
await t.view()
const whole = [1, true, []]
check('seg', 'segmented controls: round ends, square joints, no cut text, with the mouse and on a phone (English, German)', seg, [[1, false, []], whole, whole])

// -- Settings > Languages > Your language level: one row for each language of this file, kept for the language, not for the file
const levels = () =>
  LANGS.map((l) => {
    const s = byId('level-' + l)
    const name = s?.closest('.spm-row').querySelector('label,.spm-l,span').textContent.trim()
    return s ? [name, s.selectedOptions[0].textContent, [...s.options].map((o) => o.textContent).join()] : null
  })
const toldTheAi = () => {
  const p = document.querySelector('main .v[data-v="de"] [data-p]')
  return (AI.record({ el: p, text: p.textContent }, 'Q', '', 'ask').match(/reader_level: .*/) || [''])[0].replace(/"/g, '')
}
await t.run(() => void SET.open('languages'))
const visible = await t.soon(() => !!byId('level-de')?.checkVisibility(), true)
const level = [await t.run(levels), visible]
await t.run(() => void SET.open('ai'))
const tickMarks = () =>
  [...document.querySelectorAll('.aib-seg [aria-checked="true"]')]
    .map((b) => b.querySelectorAll('.ck').length + ['::before', '::after'].filter((p) => getComputedStyle(b, p).content.includes('✓')).length)
    .join()
await checkSoon(t, 'oneTick', 'the chosen AI answer file carries one ✓, the module’s', tickMarks, '1')
await t.run(() => {
  const s = byId('level-de')
  s.selectedIndex = 3
  s.dispatchEvent(new Event('change', { bubbles: true }))
  localStorage.setItem('reading-page.level.es', JSON.stringify('A2'))
})
level.push(await t.soon(() => localStorage.getItem('reading-page.level.de'), '"B1"'), await t.run(toldTheAi))
await t.go(makePage({ source: '# Eins\n\nHeute lernen wir eine neue Sprache.\n\n# Zwei\n\nDie Kinder malen Bilder.\n', name: 'other.md' }))
level.push(await t.run(() => [SET.get('level.de'), SET.get('level.tr')]))
await t.run(() => void SET.reset())
level.push(await t.run(() => [SET.get('level.de'), localStorage.getItem('reading-page.level.de'), localStorage.getItem('reading-page.level.es')]))
level.push(await t.run(toldTheAi))
const OPTIONS = 'Not set,A1,A2,B1,B2,C1'
const unset = (name) => [name, 'Not set', OPTIONS]
check(
  'level',
  'the level of a language: Not set at first, told to the AI, the same in another file, gone after Reset All Settings… (also of a language this file has not)',
  level,
  [[unset('German'), unset('Turkish')], true, '"B1"', 'reader_level: B1', ['B1', ''], ['', null, null], '']
)
// -- ✎ Edit Theme offers Save Permanently only in a page made on a computer that has the script of the themes' owner
const folder = mkdtempSync(join(tmpdir(), 'theme-save-'))
const script = join(folder, 'apply_theme.py')
writeFileSync(script, '')
const offered = []
for (const path of [join(folder, 'gone.py'), script]) {
  ENV.THEME_SAVE_SCRIPT = path
  await t.go(makePage({ source: '# Eins\n\nDie Farben gehören zum Thema.\n', name: 'theme.md' }))
  offered.push(
    await t.run(() => {
      SET.open('appearance')
      document.querySelector('.spm-tedit').click()
      const buttons = [...document.querySelectorAll('.te-foot button')].map((b) => b.textContent)
      document.querySelector('.te-save')?.click()
      const box = (document.querySelector('.te-savebox')?.textContent || '').includes('apply_theme.py')
      const wide = document.querySelector('.spm-panel')
      const fits = wide.scrollWidth <= wide.clientWidth
      document.querySelector('.te-done')?.click()
      return [buttons, box && fits, /\.agent-skills|Agent-Works/.test(document.documentElement.outerHTML), !!document.querySelector('.spm-teditor').hidden]
    })
  )
}
delete ENV.THEME_SAVE_SCRIPT
rmSync(folder, { recursive: true })
const offer = [
  [['Restore This Theme', 'Done'], false, false, true],
  [['Restore This Theme', 'Save Permanently'], true, false, false]
]
check('save', 'Save Permanently only where its script is, its box inside the panel; else Done, which closes the editor, and no path of the maker in the page', offered, offer)
done()
