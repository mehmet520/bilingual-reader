// names_layout_test.mjs - standard names, switch rows (name left, switch right, one line), compact controls on a desktop (pointer: fine) and touch sizes on a
// touch screen, every command once, the palettes' buttons, and the display language changed in place (no reload: a moved file showed "File not found" after
// one) with the same texts as a fresh page in that language.
// Usage: [THEME=dark] [TOUCH=1] [SIZE=390,844] node names_layout_test.mjs <repo> [folder for screenshots]   -> page_test.mjs
import { HEIGHT, THEME, TOUCH, WIDTH, check, checkSoon, done, lesson, openPage } from './page_test.mjs'

const t = await openPage({ file: lesson(), width: WIDTH, height: HEIGHT, scale: 2, switches: ['--lang=en-US'] })
if (TOUCH) await t.touch(true)
await t.cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: THEME }] })
await t.reload()
const shot = (name) => t.shot(`n-${name}-${WIDTH}-${THEME}${TOUCH ? '-touch' : ''}`)
const settle = () => t.run(async () => void (await settled()))
// a real click at the middle of an element (the document's click handlers see it like a user's)
const click = async (sel) => {
  await t.run((sel) => document.querySelector(sel).scrollIntoView({ block: 'nearest' }), sel)
  const middle = (sel) => {
    const b = document.querySelector(sel).getBoundingClientRect()
    return [b.x + b.width / 2, b.y + b.height / 2]
  }
  await t.press(...(await t.still(middle, sel)))
  await t.frames()
}
const open = () => t.run(() => SET.isOpen())
const openTab = async (tab) => {
  if (!(await open())) await click('#menubtn')
  await t.when(() => SET.isOpen())
  await click(`.spm-tabs [role=tab][data-tab="${tab}"]`)
  await t.when((tab) => document.querySelector(`.spm-tabs [data-tab="${tab}"]`).getAttribute('aria-selected') === 'true', tab)
}

// -- names
await openTab('general')
const NAMES = {
  '.spm-item[data-key="toolbar"] .spm-l': 'Always show toolbar',
  'label[for=marks]': 'Differentiate without color',
  '.spm-item[data-key="uiLang"] .spm-l': 'Display language',
  '.spm-item[data-key="uiLang"] select option': 'Browser Language',
  '#moremenu-clear .pc-mname': "Clear This File's Browser Data…",
  '[data-key=raSleep] [role=radio]:last-child': 'End of Section',
  '#moremenu-corrections .pc-mname': 'Corrections (0)',
  '.spm-reset': 'Reset All Settings…',
  '.tp-palettes > .tp-h': 'Color Palettes',
  '.tp-menu [data-id=duplicate]': 'Duplicate Palette',
  '.tp-menu [data-id=rename]': 'Rename…',
  '#moremenu-print .pc-mname': 'Print…',
  '#moremenu-scratch .pc-mname': 'Scratchpad'
}
const textOf = (sels) => {
  for (let i = 0; i < 2; i++) document.querySelector('.tp-palettes [data-act=more]').click() // opened and closed: the palettes' menu is drawn too
  MORE.open() // its commands are drawn when it opens; the rows of Settings stay in the page
  const names = Object.fromEntries(sels.map((s) => [s, document.querySelector(s)?.textContent.trim()]))
  MORE.close()
  return names
}
check('names', 'the commands and rows have the template’s names', await t.run(textOf, Object.keys(NAMES)), NAMES)
const commands = await t.run(() => {
  MORE.open()
  const out = {
    menu: [...byId('moremenu').querySelectorAll('[role=menuitem]')].map((b) => b.dataset.id).join(),
    'without audio': !more('no-audio'),
    'needs the app': /needs the app on this Mac/.test(more('app').title),
    'reset to default': document.querySelectorAll('.rdef').length
  }
  MORE.close()
  return out
})
check('cmds', '⋯ More has every command once, in the template’s order; what this file has not is not there, what needs the app says so', commands, {
  menu: 'print,app,corrections,cards,scratch,files,timer,ask,send,copy-ai,answers,keys,how,clear',
  'without audio': true,
  'needs the app': true,
  'reset to default': 0
})

// -- rows and sizes
await openTab('appearance')
const switchRows = await t.run(() =>
  [...document.querySelectorAll('.spm-panel .spm-row:has(#pin,#marks)')]
    .filter((row) => row.offsetParent)
    .map((row) => {
      const [label, input] = [row.querySelector('label'), row.querySelector('input')]
      const [R, L, I] = [row, label, input].map((e) => e.getBoundingClientRect())
      const look = getComputedStyle(label)
      const line = parseFloat(look.lineHeight) || parseFloat(look.fontSize) * 1.4
      const edge = R.right - parseFloat(getComputedStyle(row).paddingRight)
      return [L.height <= line * 1.5, L.left < I.left, Math.abs(I.right - edge) <= 2]
    })
)
const good = (v) => v.length > 0 && v.every((row) => row.every(Boolean))
check('swrow', 'a switch row: the name on one line at the left, the switch at the right edge (one line, left of it, at the edge)', switchRows, good)
await shot('general')
// (the page's own controls; the settings and contents modules' controls are sized by those modules and tested there)
const sizes = await t.run(() => {
  const height = (s) => Math.round(document.querySelector(s).getBoundingClientRect().height)
  const font = (s) => parseFloat(getComputedStyle(document.querySelector(s)).fontSize)
  const text = font('main p')
  const times = (s) => Math.round((font(s) / text) * 100) / 100
  return {
    'headings, times the text': [times('article h2'), times('article h3')],
    'language buttons': [height('article>.tl-bar button'), font('article>.tl-bar button')],
    'title px': font('header strong'),
    'heights: menu, list, button': [height('#menubtn'), height('#layout'), height('.tp-palettes [data-act=add]')],
    'list px': font('#layout')
  }
})
// 21 px above, below, left and right of the centre still hit the control (a point off the screen counts as hit)
const fingers = (sels) =>
  Object.fromEntries(
    sels
      .map((s) => [s, document.querySelector(s)])
      .filter(([, e]) => e?.getClientRects().length)
      .map(([s, e]) => {
        e.scrollIntoView({ block: 'center', inline: 'nearest' })
        const b = e.getBoundingClientRect()
        const [x, y] = [b.left + b.width / 2, b.top + b.height / 2]
        const hit = ([px, py]) => {
          if (py < 0 || py >= innerHeight || px < 0 || px >= innerWidth) return true
          const at = document.elementFromPoint(px, py)
          return !!at && (e.contains(at) || !!at.closest('label')?.contains(e))
        }
        return [
          s,
          [
            [x, y - 21],
            [x, y + 21],
            [x - 21, y],
            [x + 21, y]
          ].every(hit)
        ]
      })
  )
const reached = await t.run(fingers, ['.tp-palettes [data-act=add]']) // the controls in Settings with the panel open, the others with it closed
await t.run(() => {
  SET.close()
  readOn(document.querySelector('[data-tl=main] .s'))
})
await t.when(() => !SET.isOpen())
await settle()
Object.assign(reached, await t.run(fingers, ['#menubtn', '#morebtn', '#navbtn', '#findbtn', '#readbtn', '.ra-play', '.ra-set', '.ra-close', 'article>.tl-bar button', '.rv-mark']))
if (TOUCH)
  check(
    'sizeOk',
    'on a touch screen every control of the page answers a tap 21 px from its middle',
    reached,
    (v) => Object.keys(v).length > 5 && Object.values(v).every(Boolean)
  )
else
  check('sizeOk', 'on a desktop the page’s controls are as small as an app’s', sizes, (v) => {
    const [h2, h3] = v['headings, times the text']
    const [chip, chipFont] = v['language buttons']
    const [menu, list, button] = v['heights: menu, list, button']
    return h2 <= 1.32 && h3 <= 1.16 && chip <= 28 && chipFont === 13 && v['title px'] === 13 && menu <= 32 && list <= 28 && button <= 28 && v['list px'] === 13
  })

// -- ⋯ More, the side panel, Print…
await t.run(() => scrollTo(0, 0)) // the toolbar is there again
await t.when(() => byId('morebtn').getBoundingClientRect().top >= 0)
await settle()
await click('#morebtn')
await checkSoon(t, 'more', '⋯ opens More and says so to a screen reader', () => [byId('moremenu').hidden, byId('morebtn').getAttribute('aria-expanded')], [
  false,
  'true'
])
await shot('more')
await click('#moremenu-corrections')
const issues = () => [byId('moremenu').hidden, CP.view(), !!document.querySelector('.cpm-panel .tc-list'), document.querySelector('.cpm-panel h2').textContent, CP.state() !== '']
await checkSoon(t, 'sideCorrections', 'Corrections opens as a view of the side panel', issues, [true, 'corrections', true, 'Corrections', true])
await settle()
await shot('corrections')
await click('.cpm-panel .cpm-back')
await checkSoon(t, 'sideBack', 'its back button leads to the contents', () => [CP.view(), !!document.querySelector('.cpm-panel .tc-list')], ['toc', false])
await t.run(() => void CP.close())
await settle()
await click('#morebtn')
await click('#moremenu-print')
const printBlock = () => [PRN.isOpen(), !!document.querySelector('dialog[open] #brprint'), !!document.querySelector('.spm-panel #brprint')]
await checkSoon(t, 'pdfDlg', 'Print… is a window with the page’s orientation, paper size and range; they are not in Settings', printBlock, [true, true, false])
await shot('pdf')
await t.run(() => void PRN.close())
await t.when(() => !PRN.isOpen())

// -- Reset All Settings… and Clear This File's Browser Data…, in place (no reload)
const confirm_ = async () => {
  await t.when(() => !!document.querySelector('dialog[open] .pc-danger'))
  await t.run(() => document.querySelector('dialog[open] .pc-danger').click())
  await t.when(() => !document.querySelector('dialog[open] .pc-danger'))
}
await t.run(() => {
  window.SAME = 7
  SET.set('textSize', 24)
  setCol('s')
  SET.set('bothLanguages', true)
  RV.markRead(TEXTS[0].id, true)
  SET.open('general')
  document.querySelector('.spm-reset').click()
})
await confirm_()
await checkSoon(
  t,
  'resetAll',
  'Reset All Settings… puts every value back without a reload; what the reader marked stays',
  () => [
    window.SAME,
    byId('fsin').value,
    col,
    document.querySelector('.spm-item[data-key=bothLanguages] input').checked,
    SET.get('textSize'),
    localStorage.getItem('reading-page.textSize'),
    RV.isRead(TEXTS[0].id)
  ],
  [7, '17', 'p', false, 17, null, true]
)
await t.run(() => {
  SET.close()
  more('clear').click()
})
await confirm_()
const marksLeft = () => [window.SAME, TEXTS.filter((a) => RV.isRead(a.id)).length, Object.keys(localStorage).filter((k) => /@.*[.]read$/.test(k)).length]
await checkSoon(t, 'clearData', 'Clear This File’s Browser Data… forgets the read marks without a reload', marksLeft, [7, 0, 0])

// -- colours
const palettes = await t.run(() => ({
  'buttons of before': ['palfac', 'palsave', 'hiMine'].filter((id) => byId(id)),
  chosen: [PAL.current().id, document.querySelector('.tp-list [aria-checked=true]').dataset.id],
  'remove off': document.querySelector('.tp-palettes [data-act=remove]').disabled
}))
check('levels', 'palettes in place of Set as Default and Restore Original; Original is chosen and cannot be removed', palettes, {
  'buttons of before': [],
  chosen: ['original', 'original'],
  'remove off': true
})
const animation = await t.run(() => {
  const choice = document.querySelector('.tp-fields [id$="f-anim"]')
  const names = [...choice.options].map((o) => o.textContent)
  return [choice.localName, names.join(), names[choice.selectedIndex], document.body.classList.contains('ra-an-fade')]
})
check('anim', 'the highlight’s animation is a choice of six, Fade In at first', animation, [
  'select',
  'Fade In,Pulse Once,Underline Sweep,Wipe,Glow,None',
  'Fade In',
  true
])
await openTab('appearance')
const editor = () => [document.querySelector('.tp-more').open, SET.isOpen()]
await click('.tp-more summary')
await checkSoon(t, 'palOpen', 'Edit Colors… opens and Settings stays', editor, [true, true])
await settle()
await shot('appearance')
await click('.tp-slot .tp-on')
await settle()
check('swonKeepsOpen', 'On / Off of a colour is drawn again on a click, and Settings stays open', await open(), true)
await click('.tp-slot .tp-on')
await click('.tp-seg [data-k="dark"]')
await settle()
await click('.tp-more summary')
await checkSoon(t, 'palCloseKeepsOpen', 'Edit Colors… closes and Settings stays', editor, [false, true])
await t.run(() => void SET.close())

// -- the display language in place: the texts equal a fresh page's in that language
const texts = () => {
  const out = []
  const counters = '#brprint,.fnd-bar,.pc-ns,.ptm-chip,.ra-count,#hpos,.ra-when,#keylist,#howlist,script,style'
  for (const part of document.querySelectorAll('header,[data-key=raVoice],[data-key=raSleep],article>.tl-bar,.rv-read,.rv-skip')) {
    const walk = document.createTreeWalker(part, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT)
    for (let n; (n = walk.nextNode());) {
      if (n.nodeType === 3) {
        if (n.nodeValue.trim() && !n.parentElement.closest(counters)) out.push(n.nodeValue.trim())
      } else if (!n.closest('#brprint')) for (const a of ['title', 'aria-label', 'placeholder']) if (n.getAttribute(a)) out.push(a + '=' + n.getAttribute(a))
    }
  }
  return out
}
// what stands only in one of the two
const difference = (live, fresh) => {
  const n = new Map()
  for (const x of live) n.set(x, (n.get(x) || 0) + 1)
  for (const x of fresh) n.set(x, (n.get(x) || 0) - 1)
  return [...n].filter(([, k]) => k).map(([x, k]) => (k > 0 ? 'only live: ' : 'only fresh: ') + x.slice(0, 90))
}
const generalTab = () => {
  SET.open('general')
  const name = document.querySelector('.spm-tabs [role=tab][data-tab="general"]').textContent
  SET.close()
  return name
}
await t.run(() => {
  window.SAME = 1
  SET.set('uiLang', 'de')
})
await t.when(() => UIL === 'de')
await settle()
check('noReload', 'another display language needs no reload', await t.run(() => window.SAME), 1)
const german = await t.run(texts)
const paper = await t.run(() => byId('pdfsize').closest('label').textContent)
check('printDe', 'the print block is in the new language too', paper, (v) => v.includes('Papiergröße'))
check('liveTab', 'the tabs of Settings are in the new language', await t.run(generalTab), 'Allgemein')
await shot('display-language-de')
await t.reload() // uiLang=de is stored
check('deDiff', 'in German the texts are those of a page opened in German', difference(german, await t.run(texts)), [])
await t.run(() => {
  window.SAME = 2
  SET.set('uiLang', 'auto')
})
await t.when(() => UIL === 'en')
await settle()
const english = await t.run(texts)
const back = await t.run(() => [window.SAME, localStorage.getItem('reading-page.uiLang'), UIL])
check('backToBrowser', 'Browser Language leads back in place and stores nothing', [...back, await t.run(generalTab)], [2, null, 'en', 'General'])
await t.reload()
check('enDiff', 'and the texts are those of a page opened in English', difference(english, await t.run(texts)), [])
done()
