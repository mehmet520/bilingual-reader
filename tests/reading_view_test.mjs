// reading_view_test.mjs - the reading view module (okuma-duzeni-modulu) in a real reading file with two languages: the line read last after a reload, a new
// visit and the browser's Back, in both views; the toolbar; Mark as Read; Skip to Text; ⋯ and Tab; what earlier versions kept in the browser; the line that
// stays when the language, the layout or the text size changes. The module's own test has the rest.
// Usage: node reading_view_test.mjs <repo> [folder for screenshots]   -> page_test.mjs
import { copyFileSync } from 'node:fs'
import { join } from 'node:path'
import { FOLDER, LINKS, check, checkSoon, done, makePage, openPage } from './page_test.mjs'

const DE = [
  'Heute lernen wir gemeinsam eine neue Sprache, und das braucht vor allem Geduld und jeden Tag ein wenig Zeit.',
  'Die Kinder spielen im Garten, während die Eltern in der Küche das Essen vorbereiten.',
  'Nach dem Mittagessen gehen alle zusammen an den See, weil das Wetter endlich schön geworden ist.',
  'Am Abend erzählt die Großmutter eine lange Geschichte aus ihrer Jugend.',
  'Niemand möchte schon ins Bett gehen.'
]
const TR = [
  'Bugün birlikte yeni bir dil öğreniyoruz ve bunun için her şeyden önce sabır ve her gün biraz zaman gerekiyor.',
  'Çocuklar bahçede oynarken anne ve baba mutfakta yemeği hazırlıyor.',
  'Öğle yemeğinden sonra hep birlikte göle gidiyoruz, çünkü hava sonunda güzelleşti.',
  'Akşam büyükanne gençliğinden uzun bir hikâye anlatıyor.',
  'Kimse henüz yatmak istemiyor.'
]
const book = (title, text, S) =>
  `# ${title}\n\n` +
  [0, 1, 2, 3].map((t) => `## ${text} ${t + 1}\n\n` + [...Array(12)].map((_, p) => [...Array([2, 5, 3, 9, 4][p % 5])].map((_, i) => S[(p + i + t) % 5]).join(' ')).join('\n\n')).join('\n\n') + '\n'
const made = makePage({ name: 'book.md', source: book('Lesetexte', 'Text', DE), translation: { tr: () => book('Okuma metinleri', 'Metin', TR) } })
const t = await openPage({ file: made, width: 1100, height: 900 })
await t.point(550, 500)

// (the lines of the other language between the sentences do not count)
// the letter at the reading line as [text, paragraph, number of the letter], and where it stands: in the window, and under the toolbar
const letter = () => {
  const at = PC.places.atLine()
  const p = at.el.closest('[data-p]')
  const walk = document.createTreeWalker(p, NodeFilter.SHOW_TEXT, (x) => (x.parentElement.closest('.tl-sub') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT))
  let n = 0
  for (let x; (x = walk.nextNode()) && x !== at.range.startContainer;) n += x.data.length
  return [p.closest('article').id, p.dataset.p, n + at.range.startOffset]
}
const where = ([id, p, n]) => {
  const walk = document.createTreeWalker(document.querySelector(`#${id} [data-tl=main] [data-p="${p}"]`), NodeFilter.SHOW_TEXT, (x) =>
    x.parentElement.closest('.tl-sub') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT
  )
  let x
  for (let k = n; (x = walk.nextNode()); k -= x.data.length)
    if (k < x.data.length) {
      const r = document.createRange()
      r.setStart(x, k)
      r.setEnd(x, k + 1)
      const box = r.getClientRects()[0]
      return box ? [box.top, box.top - Math.max(0, document.querySelector('header').getBoundingClientRect().bottom)] : null
    }
}
const scrolled = () => t.still(() => Math.round(scrollY))
const kept = () => t.sleep(500) // the place is written 400 ms after the last movement
// turns the wheel until the page has gone that far (several turns at once may reach a busy page as one)
const wheel = async (dy, n = 1) => {
  const to = await t.run((d) => Math.max(0, Math.min(document.documentElement.scrollHeight - innerHeight, scrollY + d)), dy * n)
  for (let i = 0; i < 40 && Math.sign(dy) * (to - (await t.run(() => scrollY))) > 2; i++) {
    await t.mouse('mouseWheel', 550, 500, { deltaX: 0, deltaY: dy })
    await scrolled()
  }
  await kept()
}
// Enter on a link or button, with the character that makes the browser click it
const enter = async () => {
  const k = { key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 }
  await t.cdp('Input.dispatchKeyEvent', { type: 'keyDown', ...k, text: '\r' })
  await t.cdp('Input.dispatchKeyEvent', { type: 'keyUp', ...k })
  await t.frames()
}
const UNDER = 1 // the distance under the toolbar; 0: the place in the window
const moved = async (act, which = UNDER) => {
  const l = await t.run(letter)
  const a = await t.run(where, l)
  await act()
  await scrolled()
  const b = await t.run(where, l)
  return a && b ? Math.round(Math.abs(b[which] - a[which]) * 10) / 10 : [l, a, b]
}
const still = (limit) => (v) => Object.values(v).every((x) => typeof x === 'number' && x <= limit)
const empty = async (file = made) => {
  await t.run(() => localStorage.clear())
  await t.anew(file)
}
const view = (v) => t.run((v) => void SET.set('view', v), v)

// -- the line read last
const places = {}
for (const v of ['scroll', 'single']) {
  await empty()
  await view(v)
  await t.key('n')
  await scrolled()
  await wheel(130, 6)
  places[v + ': reload'] = await moved(t.reload)
  places[v + ': new visit'] = await moved(t.anew)
  await wheel(90, 5)
  places[v + ': new visit, further down'] = await moved(t.anew)
}
check('place', 'the line read last stands under the toolbar as before after a reload and a new visit, in both views (px)', places, still(2))

await empty()
await view('single')
await t.key('n')
await scrolled()
await wheel(130, 5)
const back = { back: await moved(async () => {
  await t.key('n')
  await t.when(() => RV.current() === 'a0-2')
  await scrolled()
  await t.run(() => history.back())
  await t.when(() => RV.current() === 'a0-1')
}) }
check('back', 'Single Page: the browser’s Back brings the line that was left (px)', back, still(2))

// -- the toolbar
await empty()
await t.point(550, 500)
let hidden = -1
for (let i = 0; i < 60 && hidden < 0; i++) {
  await t.mouse('mouseWheel', 550, 500, { deltaX: 0, deltaY: 4 })
  await t.frames()
  if (!(await t.run(() => RV.bar()))) hidden = await t.run(() => scrollY)
}
check('slow', 'scrolled slowly the toolbar goes too (after how many px)', hidden, (v) => v > 30 && v < 120)
const end = await t.run(async () => {
  const frame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
  const e = document.querySelector('#a0-3 [data-p]')
  scrollTo(0, document.documentElement.scrollHeight - innerHeight - 2400)
  await frame()
  const y = e.getBoundingClientRect().top + scrollY
  const seen = []
  let off = 0
  for (let i = 0; i < 100; i++) {
    scrollBy(0, 25)
    await frame()
    off = Math.max(off, Math.abs(e.getBoundingClientRect().top + scrollY - y))
    const at = byId('hpos').textContent.split(' ·')[0]
    if (seen.at(-1) !== at) seen.push(at)
  }
  return { 'text moved by': Math.round(off), last: seen.at(-1), once: new Set(seen).size === seen.length, percent: RV.progress().percent }
})
check('end', 'at the end of the file the toolbar rests, the place is the last text and 100 %', end, { 'text moved by': 0, last: '4 / 4', once: true, percent: 100 })

// -- ← → belong to the player while a text is read aloud, or paused; else they turn the page of Single Page
const arrows = {}
for (const v of ['single', 'scroll']) {
  await empty()
  await view(v)
  await t.run(() => void readOn(document.querySelector('#a0-0 [data-tl=main] [data-p="0"] span.s')))
  await t.soon(() => RA.state().status, 'playing')
  const at = () => t.run(() => [RV.current(), RA.state().status, RA.state().unit?.text.slice(0, 10) || ''])
  const seen = []
  for (const k of ['ArrowRight', 'ArrowLeft']) {
    await t.key(k)
    seen.push(await at())
  }
  await t.run(() => RA.pause())
  await t.key('ArrowRight')
  seen.push(await at())
  await t.run(() => RA.close())
  await t.key('ArrowRight')
  seen.push(await at())
  arrows[v] = seen
}
const [first, next] = [DE[0], DE[1]].map((x) => x.slice(0, 10))
const reading = [['a0-0', 'playing', next], ['a0-0', 'playing', first], ['a0-0', 'paused', next]]
check('arrows', 'while it reads and while it is paused ← → go from sentence to sentence; with the player closed → turns the page of Single Page', arrows, {
  single: [...reading, ['a0-1', 'idle', '']],
  scroll: [...reading, ['a0-0', 'idle', '']]
})

// -- Mark as Read, Skip to Text, ⋯
const marks = () => [...document.querySelectorAll('.rv-mark')].filter((b) => b.checkVisibility()).length
const buttons = [await t.run(marks)]
await view('single')
buttons.push(await t.soon(marks, 1))
check('markBoth', 'Mark as Read stands at the end of every text shown, in both views', buttons, [4, 1])
await view('scroll')
await t.run(() => scrollTo(0, 0))
await wheel(200, 7)
await t.reload()
await scrolled()
const y = await t.run(() => Math.round(scrollY))
const line = await t.run(letter)
await t.key('Tab', LINKS)
const skip = [await t.run(() => document.activeElement.textContent)]
await enter()
await scrolled()
skip.push(await t.run((y, l) => [Math.round(scrollY) - y, document.activeElement.closest('article')?.id === l[0] && document.activeElement.closest('[data-p]')?.dataset.p === l[1]], y, line))
check('skip', 'the first Tab stop is Skip to Text; it takes the focus to the paragraph being read, the page does not move', skip, ['Skip to Text', [0, true]])
await t.run(() => byId('morebtn').focus())
await enter()
await t.when(() => !byId('moremenu').hidden)
await t.shot('reading-view-more')
await t.key('Tab')
check('moreTab', 'Tab in ⋯ More closes it and goes on behind its button', await t.run(() => [byId('moremenu').hidden, !!document.activeElement.closest('main')]), [true, true])

// -- the line stays where it is in the window
await t.run(() => document.activeElement.blur())
await t.run(() => scrollTo(0, 0)) // Tab went to the first control of the text
await wheel(200, 7)
const stays = {}
const LINE = 0
for (const [name, act] of [
  ['text size', () => void SET.set('textSize', 22)],
  ['text size back', () => void SET.set('textSize', 17)],
  ['font', () => void SET.set('font', 'serif')],
  ['under each sentence', () => void SET.set('layout', 'sentence')],
  ['side by side', () => void SET.set('layout', 'side')],
  ['one language', () => void SET.set('two', false)],
  ['one text', () => void SET.set('view', 'single')],
  ['all texts', () => void SET.set('view', 'scroll')]
])
  stays[name] = await moved(async () => {
    await t.run(act)
    await t.run(async () => void (await settled()))
  }, LINE)
check('stays', 'the line being read stays in its place in the window when the text or its layout changes (px)', stays, still(2))
const swap = await t.run(async () => {
  const at = PC.places.atLine()
  const x = TL.textOf(at.range)
  const top = (r) => [...r.getClientRects()].find((b) => b.height).top
  const was = top(PC.sentences.of(x.unit, { lang: x.lang })[x.sentence]?.range || x.unit)
  const there = TL.pair(at.range, { lang: 'tr' })
  TL.set({ main: 'tr' })
  await settled()
  const now = TL.pair(TL.unit(x.text, x.key, 'de'), { lang: 'tr' }).el === there.el && top(PC.sentences.of(there.el, { lang: 'tr' })[x.sentence].range)
  return [TL.get().main, Math.round(Math.abs(now - was)), at.y > 0]
})
check('language', 'another main language: the same sentence stands where it was read, in the new language (px)', swap, ([l, d, ok]) => l === 'tr' && d <= 2 && ok)

// -- what earlier versions kept
const old = (entries) =>
  t.run((entries) => {
    localStorage.clear()
    for (const [k, v] of Object.entries(entries)) localStorage.setItem(k.replace('F:', FK('')).replace('P:', 'reading-page@' + PC.pagePath() + '.'), v)
  }, entries)
// the former records stay: a page of that version in this browser goes on with them
const left = () => Object.keys(localStorage).filter((k) => /^f:.*:(readMarks|pos|spText|view)$|^readMarks$|^reading-page@.*[.]view$/.test(k)).length
const state = async () => {
  await scrolled()
  return [await t.run(() => [RV.view(), RV.current(), TEXTS.filter((a) => RV.isRead(a.id)).map((a) => a.id).join()]), await t.run(left)]
}
const former = {}
await old({ 'F:readMarks': '["a0-0","a0-2"]', 'P:view': '"single"', 'F:spText': 'a0-2', 'F:pos': '{"a":"a0-2","p":"7"}' })
await t.anew()
former['Single Page'] = await state()
former['its paragraph at the line'] = await t.run(() => TL.textOf(PC.places.atLine().el).key)
await old({ readMarks: '["a0-1"]', 'F:view': 'seamless', 'F:pos': '{"a":"a0-1","p":"4"}' })
await t.anew()
former['all texts, the oldest marks'] = await state()
former['its paragraph there'] = await t.run(() => TL.textOf(PC.places.atLine().el).key)
await old({ readMarks: '["a0-1","x9-9"]' })
await t.anew()
former['marks of another file'] = await state()
await old({ 'F:readMarks': '["a0-0","a0-2"]' })
await t.anew()
await t.run(() => RV.markRead('a0-0', false))
await t.anew()
former['taken off here'] = (await state())[0][2]
await t.run(() => localStorage.setItem(FK('readMarks'), '["a0-0","a0-2","a0-1"]')) // a page of that version goes on
await t.anew()
former['one more there'] = (await state())[0][2]
check('former', 'read marks, the view and the place of earlier versions are taken over once and stay there; marks of another file are not taken', former, {
  'Single Page': [['single', 'a0-2', 'a0-0,a0-2'], 4],
  'its paragraph at the line': '7',
  'all texts, the oldest marks': [['scroll', 'a0-1', 'a0-1'], 3],
  'its paragraph there': '4',
  'marks of another file': [['scroll', 'a0-0', ''], 1],
  'taken off here': 'a0-2',
  'one more there': 'a0-1,a0-2'
})
// View is one for all files: the first old choice counts, a file opened later does not change it
const second = join(FOLDER, 'second.html')
copyFileSync(made, second)
await old({ 'P:view': '"single"' })
await t.anew()
const shared = [await t.run(() => RV.view())]
await t.anew(second)
shared.push(await t.run(() => RV.view()))
await t.run(() => {
  SET.set('view', 'scroll')
  localStorage.setItem('reading-page@' + PC.pagePath() + '.view', '"single"')
})
await t.anew(second)
shared.push(await t.run(() => [RV.view(), localStorage.getItem('reading-page@' + PC.pagePath() + '.view')]))
check('oneView', 'View is one choice for every reading file; an old choice of a single file is taken once and never comes back over the reader’s own', shared, ['single', 'single', ['scroll', '"single"']])
await t.run(() => void SET.confirmClearPage())
await checkSoon(t, 'named', 'Clear This File’s Browser Data… names the reading position', () => /reading position/.test(document.querySelector('dialog[open]')?.textContent || ''), true)
done()
