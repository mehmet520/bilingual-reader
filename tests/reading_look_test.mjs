// reading_look_test.mjs - small things of the reading page's look and housekeeping: nothing runs or watches all the time, Mark as Read under the text, the
// source line last on paper, names the interface template sets, titles and selections without glosses and links, the focus after Edit Text, the player's row on
// a phone, the player's error text in all 16 themes. Usage: node reading_look_test.mjs <repo> [folder for screenshots]   -> page_test.mjs
import { addNote, check, checkSoon, done, openPage } from './page_test.mjs'

const source = '# Eins\n\nHeute lernen wir eine schwierige Sprache. Das braucht Geduld.\n\n# Zwei\n\nWir spielen gemeinsam im Garten.\n'
const t = await openPage({ source, words: true, width: 1280, height: 900 })

// counts the timers that run all the time and the observers of the whole page, from the first line of the page on
await t.cdp('Page.addScriptToEvaluateOnNewDocument', {
  source: `(${() => {
    window.TICKS = []
    const set = setInterval
    window.setInterval = (f, ms, ...more) => {
      TICKS.push(ms + ' ' + String(f).slice(0, 60))
      return set(f, ms, ...more)
    }
    window.WATCHING = 0
    const on = new Set()
    const { observe, disconnect } = MutationObserver.prototype
    MutationObserver.prototype.observe = function (target, how) {
      if (target === document.body && how.childList && how.subtree) WATCHING = on.add(this).size
      return observe.call(this, target, how)
    }
    MutationObserver.prototype.disconnect = function () {
      on.delete(this)
      WATCHING = on.size
      return disconnect.call(this)
    }
  }})()`
})
await t.reload()
await t.run(() => {
  SET.set('uiLang', 'en')
  document.querySelector('.wm-tip button')?.click()
})
const ticks = await t.run(() => TICKS.filter((x) => /textContent!==/.test(x)))
check('ticks', 'no timer of the page runs all the time to compare its own numbers', ticks, [])

// the whole page is watched only while a part of it is lent to the side panel or to Print…
const watching = () => WATCHING
const before = await t.run(watching)
const watch = {}
await t.run(() => void CP.show('flags'))
watch.lent = await t.soon(watching, before + 1)
await t.run(() => void CP.show('toc'))
watch.back = [await t.soon(watching, before), await t.run(() => byId('sv-flags').parentElement.id)]
const pageBlock = () => !!document.querySelector('dialog[open] #brprint')
for (const time of ['first', 'second']) {
  await t.run(() => void PRN.open())
  watch[time] = await t.soon(pageBlock, true)
  await t.run(() => void PRN.close())
  await t.when(() => !PRN.isOpen())
  await t.frames()
}
watch.end = await t.soon(watching, before)
check('watch', 'the page is watched only while Translation Issues or the print block is lent; each comes back and can be lent again', watch, {
  lent: before + 1,
  back: [before, 'brviews'],
  first: true,
  second: true,
  end: before
})

// -- the text
const read = await t.run(() => {
  const a = [...document.querySelectorAll('main article')].pop()
  const parts = [...a.children].map((x) => x.id || x.className.split(' ')[0])
  RV.markRead(a.id, true)
  const at = (name) => parts.indexOf(name)
  return [at('rv-read') < at('wm-lists'), parts[at('rv-read') - 1], a.querySelector('.rv-state').textContent]
})
await t.run(() => document.querySelector('#wm-lists').scrollIntoView({ block: 'end' }))
await t.frames()
await t.shot('mark-as-read-1280')
await t.run(() => void RV.markRead([...document.querySelectorAll('main article')].pop().id, false))
check(
  'read',
  'Mark as Read stands right under the text, before the word lists; a read text says ✓ Read',
  read,
  ([above, , said]) => above === true && said === '✓ Read'
)
const names = ['Find', 'Word box', 'Search', 'Word window']
const listed = await t.run((names) => {
  const rows = keyGroups().flatMap((g) => g.rows.map((x) => x[0]))
  return names.filter((n) => rows.includes(n))
}, names)
check('keys', 'Keyboard Shortcuts uses the template’s names: Find and Word box, not Search or Word window', listed, ['Find', 'Word box'])
const texts = await t.run(() => {
  const p = document.querySelector('main [data-tl=main] [data-p="0"]')
  const gloss = document.createElement('span')
  gloss.className = 'gl'
  gloss.textContent = ' (zor)'
  p.append(gloss)
  getSelection().selectAllChildren(p)
  const spoken = selInfo().t
  gloss.remove()
  getSelection().removeAllRanges()
  const link = document.createElement('a')
  link.className = 'src'
  link.textContent = 'link'
  document.querySelector('main article :is(h2,h3)').append(link)
  const k = flagKey(p)
  flags.add(k)
  const title = flagText()
    .split('\n')
    .find((l) => l.startsWith('## '))
  flags.delete(k)
  link.remove()
  return [spoken, title]
})
check('texts', 'a selection is read aloud without the glosses in it, and the list of flags has the title without its link', texts, [
  'Heute lernen wir eine schwierige Sprache. Das braucht Geduld.',
  '## Eins · block 1'
])
await t.run(() => {
  setEditing(true)
  byId('findbtn').focus()
  openEdit(document.querySelector('main .v[data-v="de"] [data-p]'))
})
const edit = [await t.soon(() => byId('edbox').open, true)]
await t.run(() => byId('edcancel').click())
edit.push(await t.soon(() => document.activeElement === byId('findbtn'), true))
await t.run(() => void setEditing(false))
check('edit', 'Edit Text opens as a window, and after Cancel the focus is where it was', edit, [true, true])

// -- on paper
await t.run(() => void NOTES.addAt(document.querySelector('main [data-tl=main] [data-p]')))
await t.when(() => !!document.querySelector('.pnt-colg'))
const colorTicks = await t.run(() => document.querySelectorAll('.pnt-colg .ck').length)
await t.key('Escape')
await t.when(() => !document.querySelector('dialog[open]'))
await addNote(t, 'n')
const paper = await t.run(() => {
  PRN.prepare()
  const parts = [...document.querySelector('main').children].filter((x) => !x.matches('script')).map((x) => x.className || x.localName)
  PRN.restore()
  return [parts.includes('pnt-print'), parts[parts.length - 1]]
})
check('print', 'the source line is the last on paper, after the notes; the note’s colour swatches have no ✓', [...paper, colorTicks], [true, 'muted', 0])

// -- the player on a phone: Speed, its box and the flag do not touch, the row does not run out of the screen (with text marked the row has one button more)
await t.run(() => {
  CP.close()
  SET.set('theme', { mode: 'light', light: 'ivory', dark: 'night' })
})
const playerRow = () => {
  const shown = [...document.querySelectorAll('#player .pr *')].filter(
    (e) => e.checkVisibility() && (e.matches('button,select,input,.val') || (!e.children.length && e.textContent.trim() && !e.closest('button,.val,select')))
  )
  const boxes = shown.filter((e) => !shown.some((o) => o !== e && o.contains(e))).map((e) => e.getBoundingClientRect())
  let gap = 99
  for (const a of boxes)
    for (const b of boxes) if (a !== b && a.top < b.bottom - 2 && b.top < a.bottom - 2 && b.left >= a.left + 1) gap = Math.min(gap, b.left - a.right)
  return {
    gap: Math.round(gap * 10) / 10,
    right: Math.round(Math.max(...boxes.map((b) => b.right))),
    scrolls: document.documentElement.scrollWidth > innerWidth
  }
}
const phone = {}
const ROWS = [
  [390, 'en'],
  [390, 'de'],
  [390, 'tr'],
  [360, 'de'],
  [320, 'de'],
  [390, 'de', 'marked'],
  [320, 'de', 'marked'],
  [320, 'en', 'marked']
]
for (const [width, lang, marked] of ROWS) {
  await t.view(width, 844, true, 2)
  await t.run(
    (lang, marked) => {
      SET.set('uiLang', lang)
      getSelection().removeAllRanges()
      if (marked) getSelection().selectAllChildren(document.querySelector('main [data-tl=main] [data-p]'))
    },
    lang,
    !!marked
  )
  await t.when((width, lang) => innerWidth === width && UIL === lang, width, lang)
  await t.run(async () => void (await settled()))
  const row = await t.still(playerRow)
  if (row.gap < (marked ? 2 : 6) || row.right > width || row.scrolls) phone[[width, lang, marked].filter(Boolean).join(' ')] = row
  if (width === 390 && !marked) await t.shot('player-390-' + lang)
}
check(
  'phone',
  'the player’s row on a phone: at least 6 px between its parts (2 px with text marked), inside the screen, in three widths and languages',
  phone,
  {}
)

// -- the player's error text in each of the 16 themes: our own target 7.2:1 on the player and on the page; ⚑ in the same colour on every sentence colour at least 4.5:1
await t.view()
const errorText = await t.run(async () => {
  const canvas = document.createElement('canvas').getContext('2d', { willReadFrequently: true })
  const light = (css) => {
    canvas.clearRect(0, 0, 1, 1)
    canvas.fillStyle = css
    canvas.fillRect(0, 0, 1, 1)
    const [r, g, b] = [...canvas.getImageData(0, 0, 1, 1).data].map((x) => (x / 255 <= 0.04045 ? x / 255 / 12.92 : ((x / 255 + 0.055) / 1.055) ** 2.4))
    return 0.2126 * r + 0.7152 * g + 0.0722 * b
  }
  const contrast = (a, b) => Math.floor(((Math.max(light(a), light(b)) + 0.05) / (Math.min(light(a), light(b)) + 0.05)) * 100) / 100
  const ground = (e) => {
    while (e && /^(transparent|rgba\(0, 0, 0, 0\))$/.test(getComputedStyle(e).backgroundColor)) e = e.parentElement
    return getComputedStyle(e).backgroundColor
  }
  const out = {}
  for (const mode of ['light', 'dark'])
    for (const id of PageCore.THEMES[mode]) {
      SET.set('theme', Object.assign({}, SET.get('theme'), { mode, [mode]: id }))
      await settled()
      const color = getComputedStyle(byId('pErr')).color
      const value = (name) => getComputedStyle(root).getPropertyValue(name).trim()
      const sentences = [...Array(12).keys()].map((i) => contrast(color, value('--c' + i)))
      out[id] = {
        shown: root.dataset.theme === id,
        player: Math.min(contrast(color, ground(byId('pErr'))), contrast(color, value('--side'))),
        page: contrast(color, getComputedStyle(document.body).backgroundColor),
        sentences: Math.min(...sentences)
      }
    }
  return out
})
const low = Object.fromEntries(Object.entries(errorText).filter(([, x]) => !(x.shown && x.player >= 7.2 && x.page >= 7.2 && x.sentences >= 4.5)))
check(
  'err',
  'the error text in all 16 themes: 7.2:1 on the player and the page, ⚑ 4.5:1 on every sentence colour (themes measured, the ones too low)',
  [Object.keys(errorText).length, low],
  [16, {}]
)
done()
