// page_tools_test.mjs - the tools of the reading page, each from its shared module: one ☰, the keys without a conflict, Find in a closed word list, S and
// ⇧ S, the timer, the views of the side panel, the contents beside the text only where the text has room, a file name with a %.
// Usage: node page_tools_test.mjs <repo> [folder for screenshots]   -> page_test.mjs
import { copyFileSync } from 'node:fs'
import { join } from 'node:path'
import { FOLDER, GERMAN, addNote, check, checkSoon, done, errors, openPage } from './page_test.mjs'

const t = await openPage({ source: GERMAN, name: 'a.txt', words: true })

check(
  'oneButton',
  'one ☰ with its icon, no peek button of the page, and every module has started',
  await t.run(() => [!!byId('navbtn')?.querySelector('svg'), !byId('navpeek'), [CP, FIND, PRN, NOTES, SCR, AI, TMR].every(Boolean)]),
  [true, true, true]
)
// every single key of a page with one text in two languages
const KEYS = [
  'ai.ask a',
  'ai.save G',
  'ai.send g',
  'contents c',
  'corrections.flag f',
  'find /',
  'languages.layout v',
  'languages.main1 1',
  'languages.main2 2',
  'readAloud r',
  'readAloud.faster >',
  'readAloud.slower <',
  'scratchpad S',
  'shortcutList ?',
  'stickyNote s'
]
check(
  'keys',
  'no key does two things, no key of a fixed meaning is used otherwise, and there is no other key',
  await t.run(() => {
    const own = PC.keys.all().filter((x) => !x.scope && x.label)
    return [PC.keys.conflicts(), PC.keys.misused(), own.map((x) => x.id + ' ' + x.key).sort()]
  }),
  (v) => !v[0].length && !v[1].length && JSON.stringify(v[2]) === JSON.stringify(KEYS)
)

// Find: a match inside a closed word list (Words)
await t.run(() => {
  CP.close()
  document.querySelectorAll('.wallbtn[aria-expanded="true"]').forEach((b) => b.click())
})
const closed = await t.run(() => byId('wl-word-p')?.hidden)
await t.key('/')
await t.cdp('Input.insertText', { text: 'gemeinsam' })
await t.when(() => FIND.hits() >= 2)
const inList = () => !!FIND.currentRange()?.startContainer.parentElement.closest('.wpan')
for (let i = await t.run(() => FIND.hits()); i > 0 && !(await t.run(inList)); i--) {
  await t.run(() => void FIND.next())
  await t.frames()
}
await checkSoon(
  t,
  'find',
  'Find reaches a match in a closed word list: the list opens and the match is in view',
  (closed) => {
    const list = FIND.currentRange()?.startContainer.parentElement.closest('.wpan')
    const b = FIND.currentRange()?.getBoundingClientRect()
    return [closed, FIND.hits() >= 2, list?.id, list && !list.hidden, b && b.top >= 0 && b.bottom <= innerHeight]
  },
  [true, true, 'wl-word-p', true, true],
  closed
)
await t.shot('find-in-word-list')
await t.key('Escape')

// S: a sticky note at the marked text; ⇧ S: the Scratchpad
await t.run(() => {
  const p = document.querySelector('main .v[data-v="de"] p[data-p="1"]')
  p.scrollIntoView({ block: 'center' })
  getSelection().selectAllChildren(p)
})
await t.key('s')
await checkSoon(t, 'note', 'S writes a sticky note at the marked text', () => [NOTES.notes().length, !!document.querySelector('dialog[open]')], [1, true])
await t.key('Escape')
await t.when(() => !document.querySelector('dialog[open]'))
await t.run(() => {
  getSelection().removeAllRanges()
  document.activeElement?.blur()
})
await t.key('S', 8)
await checkSoon(t, 'scratch', '⇧ S opens the Scratchpad', () => SCR.isOpen(), true)
await t.run(() => void SCR.close())
await t.when(() => !SCR.isOpen())

// what has no key: the menu, a button or the settings do it
const untouched = await t.run(() => [SET.get('textSize'), SET.get('toolbar'), TL.get().main])
for (const k of ['+', '-', 'h', 'z', 't', 'e', 'o', ',']) await t.key(k)
await t.key('Z', 8)
await t.frames()
check(
  'noKeys',
  '+, −, H, Z, a language’s letter and the comma do nothing',
  await t.run(() => [[SET.get('textSize'), SET.get('toolbar'), TL.get().main], TMR.isOpen(), TMR.state().status, SET.isOpen()]),
  [untouched, false, 'idle', false]
)

// the views of the side panel and the timer come from their modules; Print… offers the sticky notes only when there are any
await t.reload()
const views = []
const body = '.cpm-body'
await t.run(() => void SET.showShortcuts())
await t.when((body) => CP.view() === 'keys' && !!document.querySelector(body + ' .pc-keys'), body)
views.push(
  ...(await t.run((body) => {
    const b = document.querySelector(body)
    return [CP.view(), b.querySelectorAll('.pc-keys').length >= 4 && /Main language/.test(b.textContent) && /⌘ P/.test(b.textContent)]
  }, body))
)
await t.run(() => void CP.show('how'))
views.push(await t.soon((body) => document.querySelectorAll(body + ' li').length >= 3, true, body))
await t.run(() => {
  WC.clear()
  WC.add({ w: 'Garten', lang: 'de', s: 'x' })
  more('cards').click()
})
views.push(await t.soon((body) => !!document.querySelector(body + ' .wcl-l'), true, body), await t.run(() => WC.label()))
await t.run(() => {
  WC.clear()
  CP.close()
  TMR.open()
})
views.push(await t.soon(() => document.querySelectorAll('.ptm-panel [role=radiogroup] [role=radio]').length, 3))
await t.run(() => void TMR.close())
const offered = () =>
  PRN.parts()
    .filter((p) => p.offered && /notes|ai-answers/.test(p.id))
    .map((p) => p.id)
    .join()
await t.run(() =>
  NOTES.notes()
    .slice()
    .forEach((n) => NOTES.remove(n.id))
)
views.push(await t.run(offered))
await addNote(t, 'Merken')
views.push(await t.soon(offered, 'notes'))
views.push(
  await t.run(() => {
    PRN.prepare()
    const s = document.querySelector('.pnt-print')
    const ok = !!s && /Merken/.test(s.textContent) && getComputedStyle(s).display === 'none'
    PRN.restore()
    NOTES.notes()
      .slice()
      .forEach((n) => NOTES.remove(n.id))
    document.querySelectorAll('.pc-n').forEach((n) => n.remove())
    return ok
  })
)
check(
  'views',
  'Keyboard Shortcuts, How This Page Works and Word Cards are views of the panel, the timer has three kinds, Print… offers the notes once there is one',
  views,
  ['keys', true, true, true, 'Word Cards (1)', 3, '', 'notes', true]
)

// Exam is not a kind here (a reading file has no tasks): a page left on it opens on Countdown, one running goes on as a countdown
await t.run(() => {
  const began = Date.now() - 60000
  const exam = { v: 2, mode: 'exam', dur: 2700, acc: 0, start: began, startedAt: began, setDur: 2700, examDur: 2700, fixedDur: true }
  localStorage.setItem(TMR.storageKey, JSON.stringify(exam))
})
await t.reload()
const kinds = () =>
  [...document.querySelectorAll('.ptm-modes [role=radio]')].map((b) => b.dataset.mode + (b.getAttribute('aria-checked') === 'true' ? '*' : '')).join()
const exam = await t.run(() => {
  const s = TMR.state()
  TMR.open()
  return [s.mode, s.status, Math.round(s.remaining / 60)]
})
exam.push(await t.soon(kinds, 'down*,up,pomo'))
await t.run(() => void TMR.reset())
exam.push(await t.soon(kinds, 'down*,up,pomo'), await t.run(() => TMR.state().dur))
await t.run(() => void TMR.close())
check('exam', 'a running exam of an earlier version goes on as a countdown', exam, ['down', 'running', 44, 'down*,up,pomo', 'down*,up,pomo', 2700])

// side by side at 1100 px the contents open over the text, with one column or at 1280 px beside it
await t.run(() => localStorage.clear())
await t.reload()
const state = () => CP.state()
const side = []
await t.view(1280, 860)
side.push(await t.soon(state, 'kept'))
await t.view(1100, 860)
side.push(await t.soon(state, ''))
await t.run(() => void TL.set({ layout: 'paragraph' }))
side.push(await t.soon(state, 'kept'))
await t.run(() => void TL.set({ layout: 'side' }))
side.push(await t.soon(state, ''))
await t.run(() => byId('navbtn').click())
side.push(await t.soon(state, 'peek'))
await t.run(() => void CP.close())
check('side', 'the contents stand beside the text only while the text has room, else they open over it', side, ['kept', '', 'kept', '', 'peek'])
await t.view()

// a file name with a % that is no code
const before = errors.length
copyFileSync(t.file, join(FOLDER, '100% Physik.html'))
await t.go('file://' + FOLDER + '/100%%20Physik.html')
const percent = await t.run(() => [
  location.pathname.endsWith('/100%%20Physik.html'),
  [CP, AI, NOTES, TMR].every(Boolean),
  noAudioName(),
  PC.pagePath().endsWith('/100% Physik.html')
])
percent.push(errors.length - before)
check('percent', 'a page with a % in its name starts, and its files and links have the real name', percent, [true, true, '100% Physik-no-audio.html', true, 0])
done()
