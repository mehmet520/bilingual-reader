// settings_touch_test.mjs - the page's own rows in ⚙ Settings, with the mouse and on a touch screen: the ✓ of a chosen part, names and order, the palette menu,
// the ⓘ of a row, the areas a finger reaches, On / Off in its button. Usage: node settings_touch_test.mjs <repo> [folder for screenshots]   -> page_test.mjs
import { check, checkSoon, done, openPage } from './page_test.mjs'

const source = '# Eins\n\nHeute lernen wir eine schwierige Sprache. Das braucht Geduld.\n\n# Zwei\n\nWir spielen gemeinsam im Garten.\n'
const t = await openPage({ source, words: true, width: 1280, height: 900 })
await t.run(() => {
  SET.set('uiLang', 'en')
  document.querySelector('.wm-tip button')?.click()
})
const openTab = async (tab, row) => {
  await t.run((tab) => void SET.open(tab), tab)
  await t.when((row) => !!document.querySelector(row)?.checkVisibility(), row)
}
const settle = () => t.run(async () => void (await settled()))

// -- with the mouse
await openTab('audio', '[data-key=raSleep] [role=radio]')
const ticks = () => {
  const mark = getComputedStyle(document.querySelector('[data-key=raSleep] [aria-checked="true"]'), '::after').content
  return [/✓/.test(mark), document.querySelectorAll('.spm-panel .ck').length]
}
const tick = [await t.run(ticks)]
await t.run(() => void SET.set('marks', false))
tick.push(await t.soon(ticks, [false, 0]))
await t.run(() => void SET.set('marks', true))
check('tick', 'one ✓ on a chosen part, the settings module’s, and none with Differentiate without color off', tick, [
  [true, 0],
  [false, 0]
])
await t.shot('sleep-timer')
await openTab('appearance', '.spm-item[data-key=view]')
const view = await t.run(() => {
  const names = [...document.querySelectorAll('.spm-item[data-key=view] [role=radio]')].map((b) => b.textContent.replace('✓ ', ''))
  SET.close()
  return [names.join(), SET.get('view')]
})
check('view', 'View offers Single Page, then Continuous Scroll, which is the default', view, ['Single Page,Continuous Scroll', 'scroll'])
await t.run(() => {
  const slider = document.querySelector('.tp-rng input')
  slider.value = 40
  slider.dispatchEvent(new Event('input', { bubbles: true }))
})
const opacity = [await t.run(() => document.querySelector('.tp-rng output').textContent)]
await t.run(() => void PAL.select('original'))
opacity.push(await t.soon(() => document.querySelector('.tp-rng output').textContent === document.querySelector('.tp-rng input').value + '%', true))
check('opacity', 'the number beside Opacity follows the slider and the palette', opacity, ['40%', true])
await openTab('appearance', '.tp-palettes [data-act=more]')
const menuOpen = () => document.querySelector('.tp-menu')?.hidden === false
const press = () => t.run(() => document.querySelector('.tp-palettes [data-act=more]').click())
await press()
const menu = [await t.soon(menuOpen, true)]
await press()
menu.push(await t.soon(menuOpen, false))
await t.run(() => document.querySelector('.tp-palettes [data-act=more]').scrollIntoView({ block: 'center' }))
await press()
await t.when(menuOpen)
await t.press(
  ...(await t.still(() => {
    const r = document.querySelector('.spm-panel h2').getBoundingClientRect()
    return [r.left + 5, r.top + 5]
  }))
)
menu.push(await t.soon(menuOpen, false), await t.run(() => [document.querySelector('.tp-palettes [data-act=more]').getAttribute('aria-expanded'), SET.isOpen()]))
await t.run(() => void SET.close())
check('menu', 'the palettes’ ⋯ menu closes with its button and with a click elsewhere in Settings, which stays open', menu, [
  true,
  false,
  false,
  ['false', true]
])

// -- on a touch screen a row's explanation is behind its ⓘ
await t.touch(true)
await t.view(390, 844, true, 2)
await t.reload()
await t.run(() => {
  SET.set('uiLang', 'en')
  SET.set('repeat', true)
  SET.set('continuous', true)
})
const tipOf = async (tab, key) => {
  const row = `.spm-item[data-key="${key}"]`
  await openTab(tab, row)
  await settle()
  const buttons = await t.run((row) => document.querySelectorAll(row + ' .spm-tipb').length, row)
  if (buttons !== 1) return { buttons }
  const open = (row) => {
    const tip = document.querySelector(row + ' .spm-tip')
    return !!tip && !tip.hidden && tip.textContent.length > 40
  }
  if (!(await t.run(open, row))) await t.run((row) => document.querySelector(row + ' .spm-tipb').click(), row)
  return {
    buttons,
    open: await t.soon(open, true, row),
    name: await t.run((row) => document.querySelector(row + ' .spm-tipb').getAttribute('aria-label'), row)
  }
}
const tips = { font: await tipOf('appearance', 'font'), repeatWhat: await tipOf('audio', 'repeatWhat') }
await t.run(() => void SET.set('uiLang', 'de'))
// drawn again at once in the other language, and when it is opened again
const nowGerman = await t.soon(
  () => document.querySelector('.spm-item[data-key="repeatWhat"] .spm-tipb')?.getAttribute('aria-label'),
  (v) => /wiederholt/i.test(v)
)
tips.german = await tipOf('audio', 'repeatWhat')
await t.run(() => void SET.set('uiLang', 'en'))
const good = (x) => x.buttons === 1 && x.open === true
check(
  'tips',
  'the ⓘ of Font and What is repeated opens its text; drawn again in another language it is still there, with its name',
  { ...tips, nowGerman },
  (v) =>
    [v.font, v.repeatWhat, v.german].every(good) && /^About What is repeated/.test(v.repeatWhat.name) && /wiederholt/i.test(v.german.name) && v.german.name === v.nowGerman
)
await t.shot('repeat-tip-390')
const language = '.spm-item[data-key="aiLanguage"]'
await openTab('languages', language)
await settle()
const buttons = (row) => document.querySelectorAll(row + ' .spm-tipb').length
const aiTip = [await t.run(buttons, language)]
await t.run((row) => {
  const s = document.querySelector(row + ' select')
  s.value = 'tr'
  s.dispatchEvent(new Event('change', { bubbles: true }))
}, language)
await t.frames()
aiTip.push(await t.run(buttons, language))
await t.run((row) => document.querySelector(row + ' .spm-tipb').click(), language)
aiTip.push(
  await t.soon(
    (row) => {
      const tip = document.querySelector(row + ' .spm-tip')
      return !!tip && !tip.hidden && tip.textContent.length > 40
    },
    true,
    language
  )
)
check('aiTip', 'AI answer language has one ⓘ, also after a choice, and it opens', aiTip, [1, 1, true])

// -- the palettes' and the voice's controls on a touch screen: drawn as on a computer, areas of 44 px that do not meet
const areas = (sel) => {
  const all = [...document.querySelectorAll(sel)]
    .filter((e) => e.checkVisibility())
    .map((e) => {
      const r = e.getBoundingClientRect()
      const more = getComputedStyle(e, '::before') // the area a button adds around what is drawn
      const button = e.matches('button,summary')
      const w = button ? Math.max(r.width, parseFloat(more.width) || 0) : r.width
      const h = button ? Math.max(r.height, parseFloat(more.height) || 0) : r.height
      const [x, y] = [(r.left + r.right) / 2, (r.top + r.bottom) / 2]
      return {
        name: e.id || e.className || e.localName,
        large: button && r.height > 28,
        small: w < 43.5 || h < 43.5,
        left: x - w / 2,
        top: y - h / 2,
        right: x + w / 2,
        bottom: y + h / 2
      }
    })
  const bad = new Set()
  all.forEach((a, i) => {
    if (a.large) bad.add(a.name + ' drawn large')
    if (a.small) bad.add(a.name + ' area small')
    for (const b of all.slice(i + 1))
      if (a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5) bad.add(a.name + ' meets ' + b.name)
  })
  return [all.length, ...bad]
}
await openTab('appearance', '.tp-more')
await t.run(() => void (document.querySelector('.tp-more').open = true))
await settle()
const touch = [await t.run(areas, '.tp-bar>button,.tp-slot .tp-on,.tp-slot .tp-col,.tp-more summary,.tp-more select')]
await t.run(() => void (document.querySelector('.tp-more').open = false))
await openTab('audio', '[data-key=raVoice] select')
await settle()
touch.push(await t.run(areas, '[data-key=raVoice] select'))
check('touch', 'on a touch screen the palettes’ and the voice’s controls are drawn as on a computer, with areas of 44 px that do not meet', touch, [[33], [2]])
await checkSoon(
  t,
  'arrow',
  'the voice’s menu has the page’s arrow only, not the browser’s too',
  () => getComputedStyle(document.querySelector('[data-key=raVoice] select'), '::picker-icon').content,
  '""'
)

// -- On / Off under the colours of Edit Colors: the text in the middle and inside its button, in every language, on a touch screen and on a computer
const switches = () => {
  const all = [...document.querySelectorAll('.tp-slot .tp-on')].map((b) => {
    const r = document.createRange()
    r.selectNodeContents(b)
    const [text, x] = [r.getBoundingClientRect(), b.getBoundingClientRect()]
    return [Math.abs((text.left + text.right) / 2 - (x.left + x.right) / 2), text.left >= x.left && text.right <= x.right && text.height < x.height]
  })
  return [all.length, Math.max(...all.map((b) => b[0])) <= 1, all.every((b) => b[1])]
}
const on = {}
const onWanted = {}
for (const width of [390, 1280]) {
  await t.touch(width === 390)
  await (width === 390 ? t.view(390, 844, true, 2) : t.view())
  await t.when((width) => innerWidth === width && matchMedia('(pointer:coarse)').matches === (width === 390), width)
  for (const lang of ['en', 'tr', 'de']) {
    await t.run((lang) => {
      SET.set('uiLang', lang)
      SET.set('marks', true)
      SET.open('appearance')
      document.querySelector('.tp-more').open = true
    }, lang)
    await t.when((lang) => UIL === lang && !!document.querySelector('.tp-on')?.checkVisibility(), lang)
    await t.run(() => {
      const second = document.querySelectorAll('.tp-on')[1]
      if (second.getAttribute('aria-checked') === 'true') second.click() // both texts are there: On and Off
    })
    await settle()
    on[width + ' ' + lang] = await t.run(switches)
    onWanted[width + ' ' + lang] = [12, true, true]
  }
}
check('on', 'On and Off stand in the middle of their buttons and inside them, in three languages, on a touch screen and on a computer', on, onWanted)
done()
