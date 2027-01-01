// palette_test.mjs - the colour palettes of the reading page: File Colors and Original locked, this browser's palettes (localStorage, shared by every file), the
// app's embedded palettes taken once, each file's own choice, a new file with the palette chosen last, a change to a locked palette goes into a copy, + − ⋯
// (Duplicate Palette, Rename…), rename in place, older data become palettes, Reset All Settings keeps the palettes; the settings module's theme tiles.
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
  await t.when(() => !!byId('palList').checkVisibility())
}
const selected = () => palSel()
const firstColor = () => getComputedStyle(root).getPropertyValue('--c0').trim()
const renaming = () => (document.activeElement?.classList.contains('pren') ? document.activeElement.value : null)
const type = async (text) => {
  await t.run(() => document.activeElement.select())
  await t.cdp('Input.insertText', { text })
  await t.key('Enter')
}

// -- 1 the app's file: File Colors (its source palette's name under it), Original, the embedded palettes taken by this browser once
const MODE = await t.run(() => (isDark() ? 'dark' : 'light'))
const start = await t.run(() => ({
  selected: palSel(),
  'own colours': !!OWN,
  taken: localStorage.getItem('palettesIn'),
  kept: JSON.parse(localStorage.getItem('palettes')).length === PALS.length && PALS.length >= 2,
  'name under it': palSrc() !== '' && byId('palList').querySelector('[data-id=file] .psub')?.textContent === palSrc(),
  locked: byId('palDel').disabled && byId('palRen').disabled
}))
check('appStart', 'a file made in the app opens with File Colors, locked, and this browser takes the app’s palettes once', start, {
  selected: 'file',
  'own colours': true,
  taken: '1',
  kept: true,
  'name under it': true,
  locked: true
})
check('appColor', 'its first colour is the file’s', await t.run(firstColor), await t.run((mode) => CD[mode][0], MODE))
await openColors()
await shot('app')
const tile = await t.run(() => {
  const e = [...document.querySelectorAll('.spm-tile')].find((x) => x.offsetParent)
  const px = (sel) => parseFloat(getComputedStyle(e.querySelector(sel)).fontSize)
  return { height: Math.round(e.getBoundingClientRect().height), sample: px(e.querySelector('.aa') ? '.aa' : '.te-sw-c'), name: px('.spm-tn') }
})
check('tile', 'a theme tile is at least 44 px high, its sample 13 px, its name 12 px', tile, (v) => v.height >= 44 && v.sample >= 13 && v.name >= 12)

// a click on a row selects it: its colours at once, this file remembers it, it becomes the browser's last palette
const other = await t.run(() => PALS[1].id)
await click(`#palList [data-id="${other}"]`)
await checkSoon(
  t,
  'select',
  'a click selects a palette: its colours at once, kept for this file and as the last one chosen',
  (mode) => [
    palSel(),
    localStorage.getItem(FK('palette')),
    localStorage.getItem('lastPalette'),
    getComputedStyle(root).getPropertyValue('--c0').trim() === PALS[1][mode][0]
  ],
  [other, other, other, true],
  MODE
)
await t.run(() => byId('palList').querySelector('[aria-checked=true]').focus())
await t.key('ArrowDown')
const next = await t.run((other) => {
  const ids = palAll().map((p) => p.id)
  return ids[(ids.indexOf(other) + 1) % ids.length]
}, other)
const focusedRow = () => [palSel(), byId('palList').contains(document.activeElement), document.activeElement.getAttribute('aria-checked')]
await checkSoon(t, 'keys', '↓ selects the next palette and the focus goes with it', focusedRow, [next, true, 'true'])
await click(`#palList [data-id="${other}"]`)
await t.when((other) => palSel() === other, other)

// -- 2 a file without colours of its own opens with the palette chosen last; no File Colors; nothing imported again
await t.go(PLAIN)
const plain = await t.run(() => [!!OWN, palSel(), !!palById('file'), palAll()[0].id, localStorage.getItem(FK('palette'))])
check('plainStart', 'a file without colours of its own opens with the palette chosen last, without File Colors, and stores nothing', plain, [
  false,
  other,
  false,
  'original',
  null
])
await openColors()
await click('#palList [data-id=original]')
await t.when(() => palSel() === 'original')
await t.run((mode) => {
  byId('palbox').open = true
  palK = mode
  palShow()
  const i = byId('sws').children[0].querySelector('input')
  i.value = '#123456'
  i.dispatchEvent(new Event('input'))
}, MODE)
await checkSoon(
  t,
  'copy',
  'a change to Original goes into “Original copy”, which is then this file’s palette; Original stays, and a notice says so',
  (mode) => [
    palById(palSel()).name,
    palById('original')[mode][0] === CF[mode][0],
    eff()[mode][0],
    getComputedStyle(root).getPropertyValue('--c0').trim(),
    localStorage.getItem(FK('palette')) === palSel(),
    [...document.querySelectorAll('.pc-n .pc-nt')].some((n) => n.textContent.includes('Original copy')) || byId('note').textContent.includes('Original copy')
  ],
  ['Original copy', true, '#123456', '#123456', true, true],
  MODE
)

// -- + − ⋯
await click('#palAdd')
await checkSoon(t, 'addRename', '+ opens the new palette’s name for a change in place', renaming, 'Original copy 2')
check('addName', '+ makes a copy of the selected palette', await t.run(() => palById(palSel()).name), 'Original copy 2')
await type('Mine')
await checkSoon(
  t,
  'renamed',
  'Return keeps the typed name, in this browser too, and the focus is on the row',
  () => [
    palById(palSel()).name,
    JSON.parse(localStorage.getItem('palettes')).some((p) => p.name === 'Mine'),
    document.activeElement?.getAttribute('aria-checked')
  ],
  ['Mine', true, 'true']
)
await click('#palMore')
await checkSoon(
  t,
  'menu',
  '⋯ opens the palettes’ menu and says so to a screen reader',
  () => [byId('palMenu').hidden, byId('palMore').getAttribute('aria-expanded')],
  [false, 'true']
)
await shot('menu')
await click('#palRen')
await t.when(renaming)
await type('Original')
const refusal = () => [...document.querySelectorAll('.pc-n .pc-nt')].some((x) => x.textContent === 'A color palette with that name already exists.')
check('taken', 'a name another palette has is refused and the field stays', [await t.soon(refusal, true), (await t.run(renaming)) !== null], [true, true])
await t.key('Escape')
const afterEsc = () => [palById(palSel()).name, !!byId('palList').querySelector('.pren'), SET.isOpen()]
await checkSoon(t, 'escKeeps', 'Esc leaves the name as it was; Settings stays open', afterEsc, ['Mine', false, true])
const before = await t.run(() => [palAll().map((p) => p.id), palSel()])
await click('#palDel')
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
await checkSoon(t, 'removed', 'it is gone and the next palette is selected', () => [palAll().map((p) => p.id), palSel()], [left, nextId])
await click('#palList [data-id=original]')
const lock = () => [byId('palDel').disabled, byId('palRen').disabled, !!byId('palList').querySelector('[data-id=original] .plk')]
await checkSoon(t, 'locked', 'Original can be neither removed nor renamed and shows a lock', lock, [true, true, true])
await shot('plain')
const rowHeight = await t.run(() => Math.round(byId('palList').querySelector('.prow').getBoundingClientRect().height))
if (TOUCH) check('rowHeight', 'on a touch screen a palette’s row is at least 44 px high', rowHeight, (v) => v >= 44)
await t.run(async () => void (await settled()))
const contrast = await t.run(() => {
  const list = byId('palList')
  const [on, off] = ['true', 'false'].map((x) => list.querySelector(`[aria-checked=${x}]`))
  const ground = getComputedStyle(on).backgroundColor
  const own = getComputedStyle(off).backgroundColor
  const page = own === 'rgba(0, 0, 0, 0)' ? getComputedStyle(list).backgroundColor : own
  const ratio = (a, b) => Math.round(ctr(cssRgb(a), cssRgb(b)) * 100) / 100
  const ring = (row) => getComputedStyle(row.querySelector('.prd')).borderTopColor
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
  palAll().find((p) => p.name === 'My Default Colors')?.light[0],
  palById(palSel()).name.startsWith('Colors of “'),
  eff().style,
  localStorage.getItem('myColors'),
  localStorage.getItem(FK('colors'))
])
check('migrate', 'colours of an earlier version become palettes once: the browser’s own and this file’s', older, ['#abcdef', true, 'dotted', null, null])

// -- 4 Reset All Settings: the palettes stay, the choices go
const number = await t.run(() => PALS.length)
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
    PALS.length,
    JSON.parse(localStorage.getItem('palettes')).length,
    localStorage.getItem('lastPalette'),
    localStorage.getItem(FK('palette')),
    palSel() === (palById('pastel') ? 'pastel' : 'original')
  ],
  [number, number, null, null, true]
)

// -- 5 another tab of this browser changes the palettes: this one follows (storage event)
const { targetId } = (await t.cdp('Target.createTarget', { url: 'file://' + APP })).result
const { sessionId } = (await t.cdp('Target.attachToTarget', { targetId, flatten: true })).result
await t.until(`document.readyState==='complete'&&typeof PALS!=='undefined'&&PALS.length>0`, 60000, sessionId)
const first = await t.run(() => {
  palSelect(PALS[0].id)
  return PALS[0].id
})
const change = (id, mode) => {
  const p = PALS.find((x) => x.id === id)
  if (!p) return 'the palette is not in the other tab'
  p[mode][0] = '#0a0b0c'
  palWrite()
  return 'changed'
}
const changed = await t.js(`(${change})(${JSON.stringify(first)}, ${JSON.stringify(MODE)})`, sessionId)
check('storage', 'a colour changed in another tab is here at once', [changed, await t.soon(firstColor, '#0a0b0c')], ['changed', '#0a0b0c'])
await t.cdp('Target.closeTarget', { targetId })
done()
