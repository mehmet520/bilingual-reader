// page_design_test.mjs - how the reading page behaves as it was designed: the tabs of Settings and its ⓘ, Find, the keys, layouts and language letters, the
// player's row and counter, a swipe in Single Page, colours on and off, and the frame of the sentence being read: one shape, never on other text.
// Usage: [THEME=dark] [SIZE=390,844] node page_design_test.mjs <repo> [folder for screenshots]   -> page_test.mjs
import { HEIGHT, THEME, WIDTH, check, checkSoon, done, lesson, openPage } from './page_test.mjs'

const t = await openPage({ file: lesson(), width: WIDTH, height: HEIGHT })
const shot = (name) => t.shot(`b-${name}-${WIDTH}-${THEME}`)
await t.run((mode) => document.querySelector(`.spm-theme [data-mode="${mode}"]`).click(), THEME)
const settingsOpen = () => SET.isOpen()
const blur = () => t.run(() => document.activeElement?.blur())

// -- ⚙ Settings is the settings module's panel; the page's own controls are mounted in its rows
const settings = await t.run(() => {
  SET.open('general')
  const panel = document.querySelector('.spm-panel')
  const there = (box, sel) => !!box.querySelector(sel)
  const out = {
    tabs: [...panel.querySelectorAll('.spm-tabs [role=tab]')].map((b) => b.dataset.tab).join(),
    button: [byId('menubtn').getAttribute('aria-label'), there(byId('menubtn'), 'svg')],
    'commands in it': ['#brprint', '#mFlags', '#resetfile', '#keylist'].filter((s) => there(panel, s)),
    'in ⋯ More': there(byId('moremenu'), '#mPrint') && there(byId('moremenu'), '#resetfile'),
    'highlight under the colours': there(byId('palbox'), '#pHi'),
    'voice under Audio': there(byId('bs-voice'), '#pVoice'),
    'player’s ⚙': [byId('pSet').getAttribute('aria-label'), byId('pSet').innerHTML.includes('i-gear')]
  }
  SET.close()
  return out
})
check('tabs', 'Settings has its tabs; the commands stand in ⋯ More, not in it; the highlight stands under the colours, the voice under Audio', settings, {
  tabs: 'general,appearance,audio,words,ai,languages',
  button: ['Settings', true],
  'commands in it': [],
  'in ⋯ More': true,
  'highlight under the colours': true,
  'voice under Audio': true,
  'player’s ⚙': ['Audio settings', true]
})
await t.run(() => {
  setTts(true)
  byId('pSet').click()
})
const shownTab = () => [SET.isOpen(), !byId('pContin').closest('[role=tabpanel]').hidden, byId('lang').closest('[role=tabpanel]').hidden]
await checkSoon(t, 'gearAudio', 'the player’s ⚙ opens the Audio tab', shownTab, [true, true, true])
await shot('menu-audio')
await t.key('Escape')
await checkSoon(t, 'escCloses', 'Esc closes Settings', settingsOpen, false)
const notes = await t.run(() => {
  SET.open('languages')
  const panel = document.querySelector('.spm-panel')
  const first = panel.querySelector('.spm-item[data-key="uiLang"] select')?.options[0].textContent.trim()
  SET.open('appearance')
  const out = [first, panel.querySelectorAll('.spm-tp:not([hidden]) .spm-note').length, !!panel.querySelector('.spm-ib')]
  SET.close()
  return out
})
const scoped = ([first, scopes, info]) => first === 'Browser Language' && scopes >= 2 && info
check('uiLang', 'Display language offers Browser Language first; groups kept for this file only say so; ⓘ in the title bar', notes, scoped)
// ⓘ opens under the tab strip: the tabs stay visible and usable; the focus goes to its title, Esc closes it and the focus goes back to ⓘ
await t.run(() => void SET.open('audio'))
await t.when(() => !!document.querySelector('.spm-panel .spm-ib')?.offsetParent)
await t.run(async () => {
  await settled()
  document.querySelector('.spm-panel .spm-ib').click()
  await settled()
})
const box = await t.run(() => {
  const panel = document.querySelector('.spm-panel')
  const info = panel.querySelector('.spm-ibox')
  const tab = panel.querySelector('[role=tab][data-tab="appearance"]')
  const r = tab.getBoundingClientRect()
  return {
    open: !info.hidden,
    'under the tabs': info.getBoundingClientRect().top >= panel.querySelector('.spm-tabsw').getBoundingClientRect().bottom - 0.5,
    focus: info.contains(document.activeElement),
    'a tab can be pressed': document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)?.closest('[role=tab]') === tab
  }
})
await t.key('Escape')
const closed = () => [
  document.querySelector('.spm-panel .spm-ibox').hidden,
  document.activeElement === document.querySelector('.spm-panel .spm-ib'),
  SET.isOpen()
]
check(
  'infoBox',
  'the ⓘ of Settings opens under the tabs, which stay usable; Esc closes only it and the focus is back on ⓘ',
  [box, await t.soon(closed, [true, true, true])],
  [{ open: true, 'under the tabs': true, focus: true, 'a tab can be pressed': true }, [true, true, true]]
)
await t.run(() => void SET.close())

// -- Find: a row of the top bar, "1 / n", Enter next, the contents count the matches of each text, Esc removes the marks
await t.run(() => void FIND.search('wir'))
await t.when(() => FIND.hits() >= 2)
const find = await t.run(() => {
  const bar = document.querySelector('.fnd-bar')
  const [n, at] = [FIND.hits(), FIND.current()]
  const before = bar.textContent
  FIND.next()
  return {
    matches: n >= 2,
    number: /\d+ \/ \d+/.test(before),
    next: FIND.current() === (at + 1) % n && bar.textContent.includes(FIND.current() + 1 + ' / ' + n),
    'in the contents': FIND.count(TEXTS[0].id) > 0,
    'in the top bar': !!bar.closest('header'),
    'texts hidden': document.querySelectorAll('article.hidden').length
  }
})
check('find', 'Find shows which match of how many, goes to the next, counts them in the contents and hides no text', find, {
  matches: true,
  number: true,
  next: true,
  'in the contents': true,
  'in the top bar': true,
  'texts hidden': 0
})
await shot('find')
await t.run(() => document.querySelector('.fnd-bar input').focus())
await t.key('Escape')
await checkSoon(t, 'findClose', 'Esc closes Find and its marks go', () => [FIND.isOpen(), FIND.hits()], [false, 0])

// -- keys
await blur()
await t.key('?')
const keyList = () => [CP.view(), document.querySelector('.cpm-panel h2').textContent, byId('keylist').querySelectorAll('li').length > 10]
await checkSoon(t, 'keys', '? opens Keyboard Shortcuts in the side panel', keyList, ['keys', 'Keyboard Shortcuts', true])
await shot('keys')
await t.run(() => {
  CP.show('toc')
  SET.close()
  CP.close()
  userStop()
  scrollTo(0, 0)
})
await blur()
await t.key(' ')
await t.sleep(300) // reading would have begun by now
check('spaceIdle', 'the space bar with nothing read scrolls and does not begin to read', await t.run(() => TS.st), 'idle')
await t.run(() => {
  setLang('de')
  setSide('tr')
})
await blur()
const langs = () => root.dataset.lang + '/' + root.dataset.side
const lastNotice = () => [...document.querySelectorAll('.pc-n .pc-nt')].map((x) => x.textContent).pop() || ''
await t.key('t')
const letters = [await t.soon(langs, 'tr/de'), await t.soon(lastNotice, (v) => /Main language/.test(v))]
await t.key('D', 8)
letters.push(await t.run(langs))
await t.key('d')
letters.push(await t.soon(langs, 'de/tr'))
check(
  'langKeys',
  'a letter chooses the main language and a notice says so; with ⇧ it chooses the second',
  letters,
  ([t_, said, D, d]) => t_ === 'tr/de' && /Main language/.test(said) && D === 'tr/de' && d === 'de/tr'
)

// -- layout and text
await t.run(() => void setLay('p'))
const label = () => document.querySelector('article .v.on .ilc[data-lab]')?.dataset.lab
await checkSoon(t, 'ilcLabel', 'under each paragraph: the first block of the second language says which one it is', label, 'TR')
const swap = await t.run(() => {
  document.body.classList.add('player')
  ui()
  return [document.body.classList.contains('pmini'), !byId('pOther').hidden && getComputedStyle(byId('pOther')).display !== 'none']
})
check('h16', '⇄ is in the player there too (unless the player is one small row)', swap, ([small, shown]) => small || shown)
const where = await t.run(() => [byId('hpos').textContent, byId('prog').getAttribute('role')])
check(
  'hpos',
  'the place in the file stands under its name, the line is a progress bar',
  where,
  ([text, role]) => /^(\d+ \/ \d+( · \d+ %)?|\d+ %)$/.test(text) && role === 'progressbar'
)
const column = await t.run(() => {
  const s = getComputedStyle(document.querySelector('article .v.on'))
  return [parseFloat(s.maxWidth), parseFloat(s.fontSize)]
})
check('measure', 'one column is at most 68 characters wide (width, font size)', column, ([width, size]) => width > 0 && width <= size * 0.62 * 68 + 40)
const font = (name) =>
  t.run((name) => {
    SET.set('font', name)
    return [document.body.classList.contains('serif'), /serif/i.test(getComputedStyle(document.querySelector('.v.on p')).fontFamily)]
  }, name)
check('serif', 'Font: Serif sets the text in a serif font, Sans takes it back', [await font('serif'), (await font('sans'))[0]], [[true, true], false])

// -- the player
const row = await t.run(() => {
  userStop()
  ui()
  return [document.body.classList.contains('pmini'), getComputedStyle(byId('pPrev')).display, !!byId('pPlay').offsetParent]
})
check('mini', 'the player is one small row with ▶ until reading begins', row, [true, 'none', true])
await t.run(() => void startAt(document.querySelector('.v.on p[data-p] span.s'), true, true))
const counter = () => [/^\d+ \/ \d+/.test(byId('pCount').textContent), document.body.classList.contains('pmini')]
await checkSoon(t, 'count', 'while it reads, the player is whole and counts the sentences', counter, [true, false])
const voices = await t.run(() => [byId('pVoice').querySelectorAll('optgroup').length, byId('pVoice').disabled])
check('voices', 'the voices are listed in groups', voices, ([groups, off]) => groups >= 1 || off)
const sleepTimer = await t.run(() => {
  const end = byId('pSleep').querySelector('[data-m=end]')
  end.click()
  const on = end.getAttribute('aria-checked')
  byId('pSleep').querySelector('[data-m="0"]').click()
  return on
})
check('sleep', 'the sleep timer offers End of Text', sleepTimer, 'true')
await t.run(() => {
  userStop()
  setLay('sbs')
})
const swiped = await t.run(() => {
  setView('single')
  showText(TEXTS[0], true, false)
  const main = document.querySelector('main')
  const was = SP.cur
  const at = (x, y) => new Touch({ identifier: 1, target: main, clientX: x, clientY: y })
  main.dispatchEvent(new TouchEvent('touchstart', { touches: [at(300, 300)], changedTouches: [at(300, 300)], bubbles: true }))
  main.dispatchEvent(new TouchEvent('touchend', { touches: [], changedTouches: [at(180, 310)], bubbles: true }))
  const moved = SP.cur !== was
  setView('seamless')
  return moved
})
check('swipe', 'Single Page: a swipe changes the text', swiped, true)

// -- colours on and off: 3 and 7 off are skipped; two stay on; Original has them all on
await t.run(() => {
  // the palette "Test" with these values chosen; without values Original
  window.choose = (o) => {
    if (!Object.keys(o).length) return palSelect('original')
    let p = PALS.find((p) => p.id === 't')
    if (!p) PALS.push((p = { id: 't', name: 'Test' }))
    Object.assign(p, pvals(CF), o)
    palWrite()
    palSelect('t')
  }
})
const off = await t.run(() => {
  setCol('p')
  choose({ off: [2, 6] })
  const used = [...document.querySelectorAll('.v.on p[data-p]')].map((p) => +p.dataset.c)
  choose({ off: [0, 1, 2, 3, 4, 5, 6, 7, 8] })
  palShow()
  const press = (i) => byId('sws').children[i].querySelector('.swon').click()
  press(9)
  const ten = eff().off.length
  press(10)
  const still = eff().off.length
  palSelect('original')
  return {
    used: used.filter((c) => c === 2 || c === 6),
    'off after one more': ten,
    'off after the last but one': still,
    'off in Original': (eff().off || []).length
  }
})
check('colOff', 'colours that are off are not used; two always stay on; Original has all of them', off, {
  used: [],
  'off after one more': 10,
  'off after the last but one': 10,
  'off in Original': 0
})

// -- one frame around a sentence over several lines, not on the letters of the lines above and below (1, 2, 4 px), in both layouts
const frame = async (layout, width) => {
  setLay(layout)
  setCol('s')
  choose({ width, style: 'solid', frame: '#d01060' })
  await settled()
  const e = [...document.querySelectorAll('.v.on p[data-p] span.s')].find((x) => x.getClientRects().length >= 2)
  if (!e) return { missing: 'no sentence over two lines' }
  e.scrollIntoView({ block: 'center' })
  ttsHi({ el: e })
  await settled()
  const shapes = (b) => (b.querySelector('.hfr').getAttribute('d').match(/M/g) || []).length
  const frames = hlBox.filter((b) => b.classList.contains('hlf'))
  const own = frames.find((b) => !b.classList.contains('hlf2'))
  // the frame's band (each edge of its path, as wide as the frame) against the letters of the other sentences of the paragraph
  const box = own.getBoundingClientRect()
  const points = own
    .querySelector('.hfr')
    .getAttribute('d')
    .split(/[MLZ]/)
    .filter(Boolean)
    .map((q) => q.trim().split(' ').map(Number))
  const band = points.map(([x1, y1], i) => {
    const [x2, y2] = points[(i + 1) % points.length]
    return {
      left: box.left + Math.min(x1, x2) - width / 2,
      right: box.left + Math.max(x1, x2) + width / 2,
      top: box.top + Math.min(y1, y2) - width / 2,
      bottom: box.top + Math.max(y1, y2) + width / 2
    }
  })
  const letters = (s) => {
    const out = []
    const walk = document.createTreeWalker(s, NodeFilter.SHOW_TEXT)
    for (let n; (n = walk.nextNode());) {
      if (n.parentElement.closest('.ilc') && !s.classList.contains('ilc')) continue
      for (let i = 0; i < n.nodeValue.length; i++) {
        if (/\s/.test(n.nodeValue[i])) continue
        const r = document.createRange()
        r.setStart(n, i)
        r.setEnd(n, i + 1)
        out.push(...r.getClientRects())
      }
    }
    return out
  }
  const overlap = (a, b) => Math.max(0, Math.min(Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top), Math.min(a.right, b.right) - Math.max(a.left, b.left)))
  const others = [...e.closest('[data-p]').querySelectorAll('span.s')].filter((x) => x !== e && !x.classList.contains('ilc'))
  const worst = Math.max(0, ...others.flatMap(letters).flatMap((l) => band.map((b) => overlap(l, b))))
  const mates = frames.filter((b) => b.classList.contains('hlf2'))
  return { shapes: frames.map(shapes), mates: mates.map(shapes), 'on other letters, px': Math.round(worst * 10) / 10 }
}
const frames = {}
for (const layout of ['sbs', 'p'])
  for (const width of [1, 2, 4]) {
    const v = await t.run(frame, layout, width)
    const good = v?.shapes?.length >= 1 && [...v.shapes, ...v.mates].every((n) => n === 1) && v['on other letters, px'] === 0
    if (!good) frames[`${layout} ${width} px`] = v
    if (width === 4) await shot(`frame-${layout}-4px`)
  }
check(
  'frameOk',
  'the frame of a sentence over several lines is one shape and touches no letter of the others, in both layouts, 1, 2 and 4 px (the wrong ones)',
  frames,
  {}
)
// (with Reduce Motion nothing fades: this check asks for motion itself, whatever the run has)
await t.cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] })
await t.when(() => !matchMedia('(prefers-reduced-motion: reduce)').matches)
const fade = await t.run(() => {
  setLay('sbs')
  setCol('s')
  choose({})
  ttsHi({ el: document.querySelector('.v.on p.sm span.s') })
  const own = hlBox.find((b) => b.classList.contains('hlf') && !b.classList.contains('hlf2'))
  const mate = hlBox.find((b) => b.classList.contains('hlf2'))
  const out = [own, mate].map((b) => b && getComputedStyle(b).animationName)
  ttsHi(null)
  return out
})
check('animOne', 'only the sentence being read fades in, its counterpart has its frame at once', fade, ['hlIn', 'none'])
const match = await t.run(() => {
  setTts(false)
  setCol('s')
  document.querySelector('.v.on p[data-p] span.s').click()
  return [...document.querySelectorAll('svg.mtf .hfr')].map((p) => p.getAttribute('stroke-width'))
})
check('match', 'a click on a coloured sentence frames its counterpart, 1.5 px', match, (v) => v.length > 0 && v.every((w) => w === '1.5'))
done()
