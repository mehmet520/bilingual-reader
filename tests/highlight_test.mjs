// highlight_test.mjs - the read-aloud highlight on each of the 12 sentence colours, light and dark: one sentence is highlighted as the player does (ttsHi), one
// pixel of it is read from a screenshot and the text's contrast on it computed; the frame in every width and style; then the page's own colour settings (change,
// order, kept after a reload), the animation, the marks, and the text on the 12 colours in all 16 themes.
// Usage: node highlight_test.mjs <repo> [folder for screenshots]   -> page_test.mjs
import { SHOTS, check, done, openPage } from './page_test.mjs'

const line = 'Heute lernen wir eine neue Sprache. Das braucht vor allem Geduld. Jeden Tag lesen wir ein wenig.'
const t = await openPage({ source: Array(14).fill(line).join('\n\n'), name: 'hl.md', width: 1100, height: 900 })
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
const choose = (values) =>
  t.run((o) => {
    if (!Object.keys(o).length) return palSelect('original')
    let p = PALS.find((p) => p.id === 't')
    if (!p) PALS.push((p = { id: 't', name: 'Test' }))
    Object.assign(p, pvals(CF), o)
    palWrite()
    palSelect('t')
  }, values)
// one sentence of colour c (several sentences in its paragraph: drawn as boxes) highlighted: its fill, contrast and frame
const measure = async (c) => {
  const there = await t.run((c) => {
    const e = [...document.querySelectorAll(`.v.on span.s[data-c="${c}"]`)].find((x) => x.parentElement.querySelectorAll('span.s').length > 1)
    if (!e) return false
    e.scrollIntoView({ block: 'center', behavior: 'instant' })
    ttsHi({ el: e })
    window.READ = e
    return true
  }, c)
  if (!there) return { c, missing: true }
  await settle()
  const at = await t.run(() => {
    const line = READ.getClientRects()[0] // the sentence's first line
    const box = hlBox.find((x) => x.classList.contains('hlb'))
    const frame = hlBox.find((x) => x.classList.contains('hlf'))?.querySelector('.hfr')
    const fill = box.querySelector('.hfl').getBoundingClientRect()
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
      inLine: edge.top >= line.top - 0.6, // the frame's top edge lies in the sentence's own line, never above it
      text: [Math.round(line.left + scrollX), Math.round(line.top + scrollY)].join(),
      color: getComputedStyle(READ)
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
  ttsHi(null)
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
  const swatch = (i) => byId('sws').children[i].querySelector('input')
  palSelect('original')
  byId('palbox').open = true
  palK = 'light'
  palShow()
  set(swatch(0), '#123456', 'input')
  palMove('light', 0, 11)
  byId('palmode').querySelector('[data-k="dark"]').click()
  set(swatch(1), '#222244', 'input')
  byId('hiOp').value = 100
  set(byId('hiFill'), '#ff0000', 'input')
  set(byId('hiS'), 'dashed', 'change')
})
const changed = {
  'last colour': await color('--c11'),
  fill: await color('--spf'),
  dark: await t.run(() => eff().dark[1]),
  palette: await t.run(() => palById(palSel()).name),
  'Original as it was': await t.run(() => palById('original').light[0] === CF.light[0] && palById('original').fill === 'auto')
}
await t.reload()
const editor = { changed, 'after a reload': [await color('--c11'), await color('--spf')] }
const copy = await t.run(() => palSel())
await t.run(() => void palSelect('original'))
editor.Original = [await color('--c0'), await t.run(() => eff().fill), await t.run(() => byId('palDel').disabled)]
await t.run((copy) => void palSelect(copy), copy)
editor['the copy again'] = [await color('--c11'), await t.run(() => eff().fill)]
check('editor', 'a changed colour, its new place and the highlight are kept in “Original copy” for this file; Original stays as it is', editor, {
  changed: { 'last colour': '#123456', fill: '#ff0000ff', dark: '#222244', palette: 'Original copy', 'Original as it was': true },
  'after a reload': ['#123456', '#ff0000ff'],
  Original: [original, 'auto', true],
  'the copy again': ['#123456', '#ff0000ff']
})
if (SHOTS) {
  await t.run(() => {
    setCol('s')
    byId('menubtn').click()
    byId('palbox').open = true
    palK = 'dark'
    palShow()
    byId('palbox').scrollIntoView({ block: 'center' })
  })
  await settle()
  await t.shot('page-edit-colours')
  await t.run(() => {
    document.body.classList.add('player')
    const e = [...document.querySelectorAll('.v.on span.s[data-c="3"]')][1]
    e.scrollIntoView({ block: 'center' })
    ttsHi({ el: e })
    byId('pHi').scrollIntoView({ block: 'center' })
  })
  await settle()
  await t.shot('page-highlight-settings')
  await t.run(() => {
    document.body.classList.remove('player')
    SET.close()
  })
}
const animation = await t.run(() => {
  const choice = byId('hiAn')
  const has = (name) => document.body.classList.contains(name)
  const kept = () => JSON.parse(localStorage.getItem('palettes')).find((p) => p.id === palSel()).anim
  const set = (v) => {
    choice.value = v
    choice.dispatchEvent(new Event('change'))
  }
  const out = { first: [has('hla-fade'), choice.value] }
  set('none')
  out.none = [has('hla-none'), kept()]
  set('wipe')
  out.wipe = kept()
  set('fade')
  out.choices = choice.options.length
  return out
})
const ANIMATIONS = { first: [true, 'fade'], none: [true, false], wipe: 'wipe', choices: 6 }
check('anim', 'the highlight fades in at first; None stops it, another animation is kept by its name', animation, ANIMATIONS)
const marks = await t.run(() => {
  ttsHi(null)
  SET.set('two', true)
  setCol('s')
  const press = () => {
    document.querySelector('.v.on p[data-p] span.s').click()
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
  palSelect('original')
  const was = root.dataset.theme
  const e = document.querySelector('.v.on p[data-p] span.s[data-c]')
  const out = {}
  for (const theme of [...PageCore.THEMES.light, ...PageCore.THEMES.dark]) {
    root.dataset.theme = theme
    const text = cssRgb(getComputedStyle(e).color)
    out[theme] = Math.min(...[...Array(12).keys()].map((i) => Math.round(ctr(text, cssRgb(cv('--c' + i))) * 100) / 100))
  }
  if (was) root.dataset.theme = was
  else delete root.dataset.theme
  return out
})
const enough = (v) => Object.keys(v).length === 16 && Object.values(v).every((x) => x >= 7)
check('palette', 'the text on the 12 sentence colours is at least 7:1 in all 16 themes', themes, enough)
done()
