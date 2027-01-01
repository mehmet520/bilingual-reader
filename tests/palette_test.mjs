// palette_test.mjs - the colour palettes in the reading page (the theme module's palettes.js, with its own tests): what this page gives it and takes from it. File Colors
// and the app's palettes, each file's own choice, a new file with the palette chosen last, a change to a locked palette goes into a copy, a colour on which the text
// would not read, + − ⋯, older data become palettes, Reset All Settings keeps the palettes, two tabs; the settings module's theme tiles.
// Usage: [THEME=dark] [TOUCH=1] [SIZE=390,844] node palette_test.mjs <repo> [folder for screenshots]   -> page_test.mjs
import { HEIGHT, THEME, TOUCH, WIDTH, check, checkSoon, done, lesson, openPage, palettePage } from './page_test.mjs'

const APP = palettePage()
const PLAIN = lesson()
const t = await openPage({ file: APP, width: WIDTH, height: HEIGHT, scale: 2, switches: ['--lang=en-US'] })
if (TOUCH) await t.touch(true)
await t.cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: THEME }] })
await t.run(() => localStorage.clear())
await t.reload()
const shot = (name) => t.shot(`palettes-${name}-${WIDTH}-${THEME}${TOUCH ? '-touch' : ''}`)
// a real click (or a tap) at the middle of an element; centred: at 'nearest' a row could stop under the panel's sticky tab bar and the tap hit the tab
const click = async (sel) => {
  await t.run((sel) => document.querySelector(sel).scrollIntoView({ block: 'center' }), sel)
  const middle = (sel) => {
    const b = document.querySelector(sel).getBoundingClientRect()
    return [b.x + b.width / 2, b.y + b.height / 2]
  }
  const [x, y] = await t.still(middle, sel)
  if (TOUCH)
    for (const type of ['touchStart', 'touchEnd']) await t.cdp('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] })
  else await t.press(x, y)
  await t.frames()
}
const openColors = async () => {
  if (!(await t.run(() => SET.isOpen()))) await click('#menubtn')
  await t.when(() => SET.isOpen())
  await click('.spm-tabs [role=tab][data-tab="appearance"]')
  await t.when(() => !!document.querySelector('.tp-list')?.checkVisibility())
}
const selected = () => PAL.current().id
const firstColor = () => getComputedStyle(root).getPropertyValue('--c0').trim()
const renaming = () => (document.activeElement?.classList.contains('tp-ren') ? document.activeElement.value : null)
const type = async (text) => {
  await t.run(() => document.activeElement.select())
  await t.cdp('Input.insertText', { text })
  await t.key('Enter')
}

// -- 1 the app's file: File Colors (its source palette's name under it), Original, the embedded palettes taken by this browser once
const MODE = await t.run(() => (PAL.shown().dark ? 'dark' : 'light'))
const start = await t.run(() => ({
  selected: PAL.current().id,
  'own colours': PAL.list()[0].id === 'file',
  taken: JSON.parse(localStorage.getItem('palettesSeen')).length,
  kept: JSON.parse(localStorage.getItem('palettes')).map((p) => p.id).join() === localStorage.getItem('palettesSeen').replace(/["[\]]/g, ''),
  'name under it': PAL.list()[0].sub,
  locked: document.querySelector('.tp-palettes [data-act=remove]').disabled
}))
check('appStart', 'a file made in the app opens with File Colors, locked, and this browser takes the app’s palettes once', start, {
  selected: 'file',
  'own colours': true,
  taken: 4,
  kept: true,
  'name under it': 'Pastel',
  locked: true
})
check('appColor', 'its first colour is the file’s', await t.run(firstColor), await t.run((mode) => JSON.parse(byId('colorDefaults').textContent)[mode][0], MODE))
await openColors()
await shot('app')
const tile = await t.run(() => {
  const e = [...document.querySelectorAll('.spm-tile')].find((x) => x.offsetParent)
  const px = (sel) => parseFloat(getComputedStyle(e.querySelector(sel)).fontSize)
  return { height: Math.round(e.getBoundingClientRect().height), sample: px(e.querySelector('.aa') ? '.aa' : '.te-sw-c'), name: px('.spm-tn') }
})
check('tile', 'a theme tile is at least 44 px high, its sample 13 px, its name 12 px', tile, (v) => v.height >= 44 && v.sample >= 13 && v.name >= 12)

// a click on a row selects it: its colours at once, this file remembers it, it becomes the browser's last palette
const other = await t.run(() => PAL.list()[3].id)
await click(`.tp-list [data-id="${other}"]`)
await checkSoon(
  t,
  'select',
  'a click selects a palette: its colours at once, kept for this file and as the last one chosen',
  (mode) => [
    PAL.current().id,
    localStorage.getItem(FK('palette')),
    localStorage.getItem('lastPalette'),
    getComputedStyle(root).getPropertyValue('--c0').trim() === JSON.parse(localStorage.getItem('palettes'))[1][mode][0]
  ],
  [other, other, other, true],
  MODE
)
await t.run(() => document.querySelector('.tp-list [aria-checked=true]').focus())
await t.key('ArrowDown')
const next = await t.run((other) => {
  const ids = PAL.list().map((p) => p.id)
  return ids[(ids.indexOf(other) + 1) % ids.length]
}, other)
const focusedRow = () => [PAL.current().id, document.querySelector('.tp-list').contains(document.activeElement), document.activeElement.getAttribute('aria-checked')]
await checkSoon(t, 'keys', '↓ selects the next palette and the focus goes with it', focusedRow, [next, true, 'true'])
await click(`.tp-list [data-id="${other}"]`)
await t.when((other) => PAL.current().id === other, other)

// -- 2 a file without colours of its own opens with the palette chosen last; no File Colors; nothing imported again
await t.go(PLAIN)
const plain = await t.run(() => [PAL.current().id, PAL.list()[0].id, localStorage.getItem(FK('palette'))])
check('plainStart', 'a file without colours of its own opens with the palette chosen last, without File Colors, and stores nothing', plain, [
  other,
  'original',
  null
])
await openColors()
await click('.tp-list [data-id=original]')
await t.when(() => PAL.current().id === 'original')
// the first colour of the theme shown, as a picker gives it
const pick = (value) => {
  document.querySelector('.tp-more').open = true
  const field = document.querySelector('.tp-slot .tp-col')
  field.value = value
  field.dispatchEvent(new Event('input', { bubbles: true }))
}
const READS = { light: '#d6ebff', dark: '#123456' }[MODE]
await t.run(pick, READS)
await checkSoon(
  t,
  'copy',
  'a change to Original goes into “Original copy”, which is then this file’s palette; Original stays, and a notice says so',
  (mode) => [
    PAL.current().name,
    PAL.list().filter((p) => p.locked).length,
    PAL.current()[mode][0],
    getComputedStyle(root).getPropertyValue('--c0').trim(),
    localStorage.getItem(FK('palette')) === PAL.current().id,
    [...document.querySelectorAll('.pc-n .pc-nt')].some((n) => n.textContent.includes('Original copy'))
  ],
  ['Original copy', 1, READS, READS, true, true],
  MODE
)
// a colour on which neither the text nor a term in its language's colour would read: kept as chosen, the page shows its nearest readable tone
await t.run(pick, { light: '#1f4e79', dark: '#9fd0ff' }[MODE])
const tone = await t.run((mode) => {
  const style = getComputedStyle(root)
  const shown = style.getPropertyValue('--c0').trim()
  const texts = ['--cink', '--g-en', '--g-de', '--g-tr', '--g-es', '--g-nl', '--g-ar'].map((n) => style.getPropertyValue(n).trim()).filter(Boolean)
  if (!style.getPropertyValue('--cink').trim()) texts.push(style.getPropertyValue('--ink').trim())
  return [
    JSON.parse(localStorage.getItem('palettes')).find((p) => p.name === 'Original copy')[mode][0],
    texts.length,
    texts.every((c) => ThemeEditor.contrast(c, shown) >= 7),
    document.querySelector('.tp-notes').textContent.includes(shown)
  ]
}, MODE)
check('readable', 'a colour too dark or too light for its text is kept, and shown in a tone on which every text reads 7:1; the editor says which', tone, [
  { light: '#1f4e79', dark: '#9fd0ff' }[MODE],
  7,
  true,
  true
])
await shot('readable')
await t.run(pick, READS)

// -- + − ⋯
await click('.tp-palettes [data-act=add]')
await checkSoon(t, 'addRename', '+ opens the new palette’s name for a change in place', renaming, 'Original copy 2')
check('addName', '+ makes a copy of the selected palette', await t.run(() => PAL.current().name), 'Original copy 2')
await type('Mine')
await checkSoon(
  t,
  'renamed',
  'Return keeps the typed name, in this browser too, and the focus is on the row',
  () => [
    PAL.current().name,
    JSON.parse(localStorage.getItem('palettes')).some((p) => p.name === 'Mine'),
    document.activeElement?.getAttribute('aria-checked')
  ],
  ['Mine', true, 'true']
)
await click('.tp-palettes [data-act=more]')
await checkSoon(
  t,
  'menu',
  '⋯ opens the palettes’ menu and says so to a screen reader',
  () => [document.querySelector('.tp-menu').hidden, document.querySelector('.tp-palettes [data-act=more]').getAttribute('aria-expanded')],
  [false, 'true']
)
await shot('menu')
await click('.tp-menu [data-id=rename]')
await t.when(renaming)
await type('Original')
const refusal = () => [...document.querySelectorAll('.pc-n .pc-nt')].some((x) => x.textContent === 'A color palette with that name already exists.')
check('taken', 'a name another palette has is refused and the field stays', [await t.soon(refusal, true), (await t.run(renaming)) !== null], [true, true])
await t.key('Escape')
const afterEsc = () => [PAL.current().name, !!document.querySelector('.tp-ren'), SET.isOpen()]
await checkSoon(t, 'escKeeps', 'Esc leaves the name as it was; Settings stays open', afterEsc, ['Mine', false, true])
const before = await t.run(() => [PAL.list().map((p) => p.id), PAL.current().id])
await click('.tp-palettes [data-act=remove]')
await t.when(() => !!document.querySelector('dialog.pc-dlg[open]'))
const asked = await t.run(() => {
  const d = document.querySelector('dialog.pc-dlg[open]')
  const said = [d.querySelector('h2').textContent, [...d.querySelectorAll('button')].map((b) => b.textContent).join('|')]
  d.querySelector('.pc-danger').click()
  return said
})
check('asked', '− asks in the page’s dialog, with the palette’s name and the action on its button', asked, [
  'Remove color palette “Mine”?',
  'Cancel|Remove Palette'
])
const [all, mine] = before
const left = all.filter((id) => id !== mine)
const nextId = left[Math.min(all.indexOf(mine), left.length - 1)]
await checkSoon(t, 'removed', 'it is gone and the next palette is selected', () => [PAL.list().map((p) => p.id), PAL.current().id], [left, nextId])
await click('.tp-list [data-id=original]')
const lock = () => {
  const more = document.querySelector('.tp-palettes [data-act=more]')
  more.click() // a command that cannot run is marked when the menu opens
  const rename = document.querySelector('.tp-menu [data-id=rename]').getAttribute('aria-disabled') === 'true'
  more.click()
  const lock = document.querySelector('.tp-list [data-id=original] .tp-lock')
  return [document.querySelector('.tp-palettes [data-act=remove]').disabled, rename, lock.checkVisibility()]
}
await checkSoon(t, 'locked', 'Original can be neither removed nor renamed and shows a lock', lock, [true, true, true])
await shot('plain')
const rowHeight = await t.run(() => Math.round(document.querySelector('.tp-row').getBoundingClientRect().height))
if (TOUCH) check('rowHeight', 'on a touch screen a palette’s row is at least 44 px high', rowHeight, (v) => v >= 44)
await t.run(async () => void (await settled()))
const contrast = await t.run(() => {
  const list = document.querySelector('.tp-list')
  const [on, off] = ['true', 'false'].map((x) => list.querySelector(`[aria-checked=${x}]`))
  const ground = getComputedStyle(on).backgroundColor
  const own = getComputedStyle(off).backgroundColor
  const page = own === 'rgba(0, 0, 0, 0)' ? getComputedStyle(list).backgroundColor : own
  const ratio = (a, b) => Math.round(contrastOf(a, b) * 100) / 100
  const ring = (row) => getComputedStyle(row.querySelector('.tp-dot')).borderTopColor
  return { text: ratio(getComputedStyle(on).color, ground), mark: ratio(ring(on), ground), ring: ratio(ring(off), page) }
})
check(
  'contrast',
  'the selected row’s text at least 7:1, its mark and the other rows’ rings 4.5:1',
  contrast,
  (v) => v.text >= 7 && v.mark >= 4.5 && v.ring >= 4.5
)
const chosen = await t.run(selected)
await t.reload()
check('kept', 'the choice stays with this file after a reload', await t.run(selected), chosen)

// -- 3 older data become palettes once: the browser's Set as Default (myColors) and this file's own change (FK colors)
await t.run(() => {
  localStorage.setItem('myColors', JSON.stringify({ light: ['#abcdef'] }))
  localStorage.setItem(FK('colors'), JSON.stringify({ style: 'dotted' }))
  localStorage.removeItem(FK('palette'))
})
await t.reload()
const older = await t.run(() => [
  JSON.parse(localStorage.getItem('palettes')).find((p) => p.name === 'My Default Colors')?.light[0],
  PAL.current().name.startsWith('Colors of “'),
  PAL.current().style,
  localStorage.getItem('myColors'),
  localStorage.getItem(FK('colors'))
])
check('migrate', 'colours of an earlier version become palettes once: the browser’s own and this file’s', older, ['#abcdef', true, 'dotted', null, null])

// -- 4 Reset All Settings: the palettes stay, the choices go
const number = await t.run(() => JSON.parse(localStorage.getItem('palettes')).length)
await t.run(() => {
  SET.open('general')
  document.querySelector('.spm-reset').click()
})
await t.when(() => !!document.querySelector('dialog[open] .pc-danger'))
await t.run(() => document.querySelector('dialog[open] .pc-danger').click())
await checkSoon(
  t,
  'reset',
  'Reset All Settings… keeps the palettes and forgets the choices: the default again (Pastel when the app embedded it)',
  () => [
    PAL.list().filter((p) => !p.locked).length,
    JSON.parse(localStorage.getItem('palettes')).length,
    localStorage.getItem('lastPalette'),
    localStorage.getItem(FK('palette')),
    PAL.current().id === (PAL.list().some((p) => p.id === 'pastel') ? 'pastel' : 'original')
  ],
  [number, number, null, null, true]
)

// -- 5 another tab of this browser changes the palettes: this one follows (storage event)
const { targetId } = (await t.cdp('Target.createTarget', { url: 'file://' + APP })).result
const { sessionId } = (await t.cdp('Target.attachToTarget', { targetId, flatten: true })).result
await t.until(`document.readyState==='complete'&&typeof PAL!=='undefined'&&!!PAL&&PAL.list().length>2`, 60000, sessionId)
const first = await t.run(() => {
  const id = PAL.list().find((p) => !p.locked).id
  PAL.select(id)
  return id
})
const change = (id, mode, color) => {
  if (!PAL.select(id)) return 'the palette is not in the other tab'
  PAL.edit((p) => void (p[mode][0] = color))
  return 'changed'
}
const OTHER = { light: '#e0ffe0', dark: '#0a0b0c' }[MODE]
const changed = await t.js(`(${change})(${JSON.stringify(first)}, ${JSON.stringify(MODE)}, ${JSON.stringify(OTHER)})`, sessionId)
check('storage', 'a colour changed in another tab is here at once', [changed, await t.soon(firstColor, OTHER)], ['changed', OTHER])
await t.cdp('Target.closeTarget', { targetId })
done()
