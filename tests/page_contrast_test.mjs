// page_contrast_test.mjs - text on coloured ground in every state that is hard to see by eye: the paragraph colours and ✎ Edit Theme's measurement in the dark
// themes, and the mark that shows where a language change or a link has led (.flash) all the time it fades, also with Reduce Motion.
// Usage: node page_contrast_test.mjs <repo> [folder for screenshots]   -> page_test.mjs
import { GERMAN, check, done, openPage } from './page_test.mjs'

const t = await openPage({ source: GERMAN, name: 'a.txt', words: true })
const OWN = 7.2 // our own target, above WCAG AAA's 7:1

// colours as the screen mixes them: window.rgba(css) -> [r, g, b, alpha], window.contrast(a, b)
await t.cdp('Page.addScriptToEvaluateOnNewDocument', {
  source: `(${() => {
    const canvas = document.createElement('canvas').getContext('2d', { willReadFrequently: true })
    window.rgba = (css) => {
      canvas.clearRect(0, 0, 1, 1)
      canvas.fillStyle = css
      canvas.fillRect(0, 0, 1, 1)
      const [r, g, b, a] = canvas.getImageData(0, 0, 1, 1).data
      return [r, g, b, a / 255]
    }
    const light = (c) => {
      const f = (v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : Math.pow((v / 255 + 0.055) / 1.055, 2.4))
      return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2])
    }
    window.contrast = (a, b) => (Math.max(light(a), light(b)) + 0.05) / (Math.min(light(a), light(b)) + 0.05)
  }})()`
})
await t.reload()

const paragraphs = async (themes) => {
  const worst = []
  document.querySelectorAll('.flash').forEach((e) => e.classList.remove('flash'))
  for (const theme of themes) {
    document.documentElement.dataset.theme = theme
    await settled() // the colours change with a transition
    const colored = [...document.querySelectorAll('main .v [data-p][data-c]')].map((p) => getComputedStyle(p))
    const solid = colored.map((c) => [rgba(c.color), rgba(c.backgroundColor)]).filter((x) => x[1][3] === 1)
    worst.push(Math.round(Math.min(...solid.map((x) => contrast(...x))) * 100) / 100)
  }
  return worst
}
const dark = await t.run(paragraphs, ['night', 'quiet'])
check('dark', 'text on the paragraph colours of Night and Quiet: at least 7.2:1', dark, (v) => v.length === 2 && v.every((x) => x >= 7.2 && x < 99))

// ✎ Edit Theme measures the text on the sentence colours in the tone it has on screen (not the theme's text colour, which never stands there)
const measured = async (themes) => {
  const hex = (c) =>
    '#' +
    rgba(c)
      .slice(0, 3)
      .map((v) => v.toString(16).padStart(2, '0'))
      .join('')
  const out = []
  SET.set('coloring', 'p')
  for (const id of themes) {
    SET.set('theme', Object.assign({}, SET.get('theme'), { mode: 'dark', dark: id }))
    await settled()
    SET.open('appearance')
    document.querySelector('.spm-tedit').click()
    await settled()
    const own = themeEditor(id, {})
    const ink = (own.extraInk || getComputedStyle(root).getPropertyValue('--ink').trim()).toLowerCase()
    const onScreen = hex(getComputedStyle(document.querySelector('main .v.on [data-c]')).color)
    out.push([id, document.querySelector('.te-cr li .te-v').classList.contains('te-ok'), ink === onScreen])
    document.querySelector('.spm-tedit').click()
    SET.close()
  }
  return out
}
const inks = await t.run(measured, ['night', 'quiet', 'gray'])
check('themeInk', '✎ Edit Theme measures the text in the tone it has on screen and finds it readable (theme, readable, same tone)', inks, [
  ['night', true, true],
  ['quiet', true, true],
  ['gray', true, true]
])

// .flash: every 100 ms of its animation
const fading = () => {
  const under = (e) => {
    const grounds = []
    for (let x = e; x; x = x.parentElement) grounds.unshift(rgba(getComputedStyle(x).backgroundColor))
    return grounds.reduce((o, c) => o.map((p, i) => c[i] * c[3] + p * (1 - c[3])), [255, 255, 255])
  }
  let worst = 99
  document.querySelectorAll('.v.on [data-p="1"],.v.side [data-p="1"]').forEach((e) => {
    e.classList.add('flash')
    const sentence = e.querySelector('.s') || e
    const a = e.getAnimations()[0]
    a.pause()
    for (let at = 0; at < 1600; at += 100) {
      a.currentTime = at
      worst = Math.min(worst, contrast(rgba(getComputedStyle(sentence).color), under(sentence)))
    }
    e.classList.remove('flash')
  })
  return +worst.toFixed(1)
}
const flash = {}
for (const [mode, themes] of [
  ['light', ['ivory', 'sepia']],
  ['dark', ['night', 'slate', 'calm', 'forest']]
])
  for (const theme of themes) {
    const choice = { mode, light: mode === 'light' ? theme : 'ivory', dark: mode === 'dark' ? theme : 'night' }
    await t.run((choice) => {
      localStorage.clear()
      localStorage.setItem('reading-page.theme', JSON.stringify(choice))
    }, choice)
    await t.reload()
    flash[theme] = await t.run(fading)
  }
check(
  'flash',
  'the mark of a jump: the text at least 7.2:1 the whole time it fades, in six themes (99: nothing was measured)',
  flash,
  (v) => Object.values(v).length === 6 && Object.values(v).every((x) => x >= 7.2 && x < 99)
)

// with Reduce Motion the mark is a frame that stands still, in both languages, and it goes away too
await t.cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })
await t.when(() => matchMedia('(prefers-reduced-motion: reduce)').matches)
const still = await t.run(() => {
  flashPair(document.querySelector('main article'), 1)
  return [...document.querySelectorAll('.flash')].map((e) => {
    const look = () => {
      const c = getComputedStyle(e)
      return [c.outlineStyle, c.outlineWidth, c.outlineColor, c.backgroundColor].join()
    }
    const a = e.getAnimations()[0]
    if (!a) return 'no end: ' + look()
    a.pause()
    const looks = [0, 800, 1500].map((at) => {
      a.currentTime = at
      return look()
    })
    a.play()
    return (new Set(looks).size === 1 && /^solid,3px/.test(looks[0])) || looks
  })
})
const left = await t.soon(() => document.querySelectorAll('.flash').length, 0)
check('flashStill', 'with Reduce Motion the mark is a still frame in both languages and goes away', [still, left], [[true, true], 0])
done()
