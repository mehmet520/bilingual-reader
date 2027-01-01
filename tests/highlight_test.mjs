// highlight_test.mjs - the read-aloud highlight on each of the 12 sentence colours, light and dark: one sentence is read (readOn), one
// pixel of it is read from a screenshot and the text's contrast on it computed; the frame in every width and style; then the page's own colour settings (change,
// order, kept after a reload), the animation, the marks, and the text on the 12 colours in all 16 themes.
// Usage: node highlight_test.mjs <repo> [folder for screenshots]   -> page_test.mjs
import { SHOTS, check, done, openPage } from './page_test.mjs'

const line = 'Heute lernen wir eine neue Sprache. Das braucht vor allem Geduld. Jeden Tag lesen wir ein wenig.'
// (a real translation: each sentence has its counterpart, and so its colour)
const satir = 'Bugün yeni bir dil öğreniyoruz. Bunun için her şeyden önce sabır gerekir. Her gün biraz okuyoruz.'
const t = await openPage({
  source: Array(14).fill(line).join('\n\n'),
  name: 'hl.md',
  translation: { tr: () => Array(14).fill(satir).join('\n\n') + '\n' },
  width: 1100,
  height: 900
})
// the contents closed: at 1100 px the text has the whole width, as in the measurements this test was made with
await t.run(() => void CP.close())
await t.when(() => CP.state() === '')
const settle = () => t.run(async () => void (await settled()))
const hex = (p) => '#' + p.map((v) => v.toString(16).padStart(2, '0')).join('')
const light = (c) => {
  const f = (v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4)
  return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2])
}
const contrast = (a, b) => Math.round(((Math.max(light(a), light(b)) + 0.05) / (Math.min(light(a), light(b)) + 0.05)) * 10) / 10

// the palette "Test" with these values chosen; without values Original
const choose = (values) => t.run((values) => void choosePalette(values), values)
// one sentence of colour c (several sentences in its paragraph: drawn as boxes) highlighted: its fill, contrast and frame
const measure = async (c) => {
  const there = await t.run((c) => {
    const e = [...document.querySelectorAll(`[data-tl=main] span.s[data-c="${c}"]`)].find((x) => x.parentElement.querySelectorAll('span.s').length > 1)
    if (!e) return false
    e.scrollIntoView({ block: 'center', behavior: 'instant' })
    readOn(e)
    window.READ = e
    return true
  }, c)
  if (!there) return { c, missing: true }
  await settle()
  const at = await t.run(() => {
    const line = READ.getClientRects()[0] // the sentence's first line
    const frame = document.querySelector('.ra-over:not(.ra-two) .ra-line1')
    const fill = document.querySelector('.ra-under:not(.ra-two) .ra-fillshape').getBoundingClientRect()
    const spacing = (parseFloat(getComputedStyle(READ).lineHeight) - line.height) / 2 // the line's own room above and below the letters
    const edge = frame ? frame.getBoundingClientRect() : fill
    const dashes = frame?.getAttribute('stroke-dasharray')
    const [left, right] = [Math.max(fill.left, line.left), Math.min(fill.right, line.right)]
    return {
      x: (left + right) / 2 + scrollX,
      top: fill.top + scrollY,
      middle: fill.top + Math.min(fill.height, line.height) / 2 + scrollY,
      frameTop: edge.top + scrollY,
      frameLeft: edge.left + scrollX,
      width: frame ? +frame.getAttribute('stroke-width') : 0,
      style: !frame ? 'none' : !dashes ? 'solid' : dashes.split(' ')[0] === dashes.split(' ')[1] ? 'dotted' : 'dashed',
      inLine: edge.top >= line.top - spacing - 0.6, // the frame's top edge lies in the sentence's own line, never above it
      text: [Math.round(line.left + scrollX), Math.round(line.top + scrollY)].join(),
      color: getComputedStyle(READ, '::highlight(ra-sentence)')
        .color.match(/[0-9.]+/g)
        .slice(0, 3)
        .map(Number)
    }
  })
  // the fill is read in the sentence's first line (a sentence that wraps has a box wider than that line); the left side of the frame (where the neighbouring
  // sentence's colour hid it before) on the pixel its centre line covers most (a 1 px stroke on a fractional x is anti-aliased on both sides)
  const fill = await t.pixel(Math.round(at.x), Math.round(at.top + at.width + 1.5))
  const points = [
    [at.x, Math.floor(at.frameTop)],
    [at.frameLeft - 0.5, at.middle]
  ]
  const frame = []
  if (at.width) for (const [x, y] of points) frame.push(hex(await t.pixel(Math.round(x), Math.round(y))))
  return { c, rgb: hex(fill), contrast: contrast(fill, at.color), outline: `${at.style} ${at.width}`, frame, text: at.text, inLine: at.inLine }
}
const near = (a, b) => [1, 3, 5].every((i) => Math.abs(parseInt(a.slice(i, i + 2), 16) - parseInt(b.slice(i, i + 2), 16)) <= 24)
const readable = (v) => v.length === 12 && v.every((x) => x.contrast >= 7)
const PINK = '#d01060'
for (const mode of ['light', 'dark']) {
  await t.run((mode) => {
    document.querySelector(`.spm-theme [data-mode="${mode}"]`).click()
    setCol('s')
  }, mode)
  await choose({})
  await settle()
  const fills = []
  for (let c = 0; c < 12; c++) {
    fills.push(await measure(c))
    if (c === 3) await t.shot(`highlight-pink-${mode}`)
  }
  const one = (v) => v.length === 12 && v.every((x) => x.contrast >= 7) && new Set(v.map((x) => x.rgb)).size <= 2
  check(
    mode + ' fill',
    `${mode}: the highlight is one opaque colour on all 12 sentence colours (at most two tones by rounding), its text at least 7:1`,
    fills,
    one
  )
  // every style, Dashed first (Solid after Dashed did not come back)
  const wrong = []
  const places = new Set()
  for (const style of ['dashed', 'dotted', 'solid', 'none'])
    for (const width of [1, 2, 4]) {
      await choose({ style, width, frame: PINK })
      const m = await measure(3)
      places.add(m.text)
      const drawn = style === 'none' ? m.outline.startsWith('none') : m.outline === `${style} ${width}` && m.inLine
      if (!drawn || (style === 'solid' && !m.frame.every((p) => near(p, PINK)))) wrong.push([style, width, m])
      if (width === 4 && style !== 'none') await t.shot(`frame-${style}-4px-${mode}`)
    }
  const frameSentence = `${mode}: the frame has the chosen style, width (1, 2, 4 px) and colour and lies in the sentence’s own line; the text does not move`
  check(mode + ' frame', frameSentence + ' (the wrong ones, the places of the text)', [wrong, places.size], [[], 1])
  await choose({ fill: mode === 'dark' ? '#fff3b0ff' : '#203040ff' })
  const opposite = []
  for (let c = 0; c < 12; c++) opposite.push(await measure(c))
  await t.shot(`highlight-opposite-fill-${mode}`)
  await choose({})
  check(mode + ' opposite fill', `${mode}: on a ${mode === 'dark' ? 'light' : 'dark'} fill the text is at least 7:1 too`, opposite, readable)
}
await t.run(() => {
  RA.close()
  document.querySelector('.spm-theme [data-mode="light"]').click()
})
await settle()

// -- the page's own colour settings: a colour, its order (the dark colours edited from the light theme), the highlight; Original stays: the change goes into
// "Original copy", this file's palette after a reload; back to Original and to the copy
const color = (name) => t.run((name) => getComputedStyle(root).getPropertyValue(name).trim(), name)
const original = await color('--c0')
await t.run(() => {
  const set = (input, value, type) => {
    input.value = value
    input.dispatchEvent(new Event(type))
  }
  SET.open('appearance')
  const list = document.querySelector('.tp-palettes')
  const swatch = (i) => list.querySelectorAll('.tp-slot .tp-col')[i]
  const value = (name) => list.querySelector(`.tp-fields [id$="f-${name}"]`)
  const style = value('style')
  PAL.select('original')
  list.querySelector('.tp-more').open = true
  list.querySelector('.tp-seg [data-k="light"]').click()
  set(swatch(0), '#d6ebff', 'input')
  for (let i = 0; i < 11; i++) swatch(i).dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', altKey: true, bubbles: true }))
  list.querySelector('.tp-seg [data-k="dark"]').click()
  set(swatch(1), '#222244', 'input')
  set(value('fill'), '#ffcc00', 'input')
  set(value('fill-o'), 100, 'input')
  set(style, [...style.options].findIndex((o) => o.textContent === 'Dashed'), 'change')
  SET.close()
})
const changed = {
  'last colour': await color('--c11'),
  fill: await color('--ra-fill'),
  dark: await t.run(() => PAL.current().dark[1]),
  palette: await t.run(() => PAL.current().name),
  style: await t.run(() => PAL.current().style)
}
await t.reload()
const editor = { changed, 'after a reload': [await color('--c11'), await color('--ra-fill')] }
const copy = await t.run(() => PAL.current().id)
await t.run(() => {
  SET.open('appearance')
  PAL.select('original')
})
editor.Original = [await color('--c0'), await t.run(() => PAL.current().fill), await t.run(() => document.querySelector('.tp-palettes [data-act=remove]').disabled)]
await t.run((copy) => void PAL.select(copy), copy)
editor['the copy again'] = [await color('--c11'), await t.run(() => PAL.current().fill)]
check('editor', 'a changed colour, its new place and the highlight are kept in “Original copy” for this file; Original stays as it is', editor, {
  changed: { 'last colour': '#d6ebff', fill: '#ffcc00', dark: '#222244', palette: 'Original copy', style: 'dashed' },
  'after a reload': ['#d6ebff', '#ffcc00'],
  Original: [original, 'auto', true],
  'the copy again': ['#d6ebff', '#ffcc00ff']
})
if (SHOTS) {
  await t.run(() => {
    setCol('s')
    SET.open('appearance')
    document.querySelector('.tp-more').open = true
    document.querySelector('.tp-seg [data-k="dark"]').click()
    document.querySelector('.tp-more').scrollIntoView({ block: 'center' })
  })
  await settle()
  await t.shot('page-edit-colours')
  await t.run(() => {
    const e = [...document.querySelectorAll('[data-tl=main] span.s[data-c="3"]')][1]
    e.scrollIntoView({ block: 'center' })
    readOn(e)
    document.querySelector('.tp-fields').scrollIntoView({ block: 'center' })
  })
  await settle()
  await t.shot('page-highlight-settings')
  await t.run(() => {
    RA.close()
    SET.close()
  })
}
const animation = await t.run(() => {
  SET.open('appearance')
  const choice = document.querySelector('.tp-fields [id$="f-anim"]')
  const has = (name) => document.body.classList.contains(name)
  const kept = () => JSON.parse(localStorage.getItem('palettes')).find((p) => p.id === PAL.current().id).anim
  const shown = () => choice.options[choice.selectedIndex].textContent
  const set = (name) => {
    choice.selectedIndex = [...choice.options].findIndex((o) => o.textContent === name)
    choice.dispatchEvent(new Event('change'))
  }
  const out = { first: [has('ra-an-fade'), shown()] }
  set('None')
  out.none = [has('ra-an-none'), kept()]
  set('Wipe')
  out.wipe = kept()
  set('Fade In')
  out.choices = choice.options.length
  SET.close()
  return out
})
const ANIMATIONS = { first: [true, 'Fade In'], none: [true, false], wipe: 'wipe', choices: 6 }
check('anim', 'the highlight fades in at first; None stops it, another animation is kept by its name', animation, ANIMATIONS)
const marks = await t.run(() => {
  RA.close()
  SET.set('two', true)
  setCol('s')
  const press = () => {
    document.querySelector('[data-tl=main] p[data-p] span.s').click()
    return [document.body.classList.contains('marks'), document.querySelectorAll('.match').length]
  }
  const on = press()
  byId('marks').click()
  const off = press()
  byId('marks').click()
  return { on, off }
})
check(
  'marks',
  'a click on a coloured sentence frames its counterpart; with Differentiate without color off it does not (on, frames)',
  marks,
  (v) => v.on[0] && v.on[1] > 0 && !v.off[0] && v.off[1] === 0
)
const themes = await t.run(() => {
  PAL.select('original')
  const was = root.dataset.theme
  const e = document.querySelector('[data-tl=main] p[data-p] span.s[data-c]')
  const out = {}
  for (const theme of [...PageCore.THEMES.light, ...PageCore.THEMES.dark]) {
    root.dataset.theme = theme
    PAL.refresh() // the palette follows the theme before the next drawing; here it is read at once
    const text = getComputedStyle(e).color
    const color = (i) => getComputedStyle(root).getPropertyValue('--c' + i).trim()
    out[theme] = Math.min(...[...Array(12).keys()].map((i) => Math.round(contrastOf(text, color(i)) * 100) / 100))
  }
  if (was) root.dataset.theme = was
  else delete root.dataset.theme
  return out
})
const enough = (v) => Object.keys(v).length === 16 && Object.values(v).every((x) => x >= 7)
check('palette', 'the text on the 12 sentence colours is at least 7:1 in all 16 themes', themes, enough)
done()
